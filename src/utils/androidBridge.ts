import type { AiDurationSec, LyriaModelId } from '../game/aiPromptLibrary';

export interface AndroidKeyStatus {
  available: boolean;
  hasSavedKey: boolean;
  maskedKey: string;
  backend: string;
}

export interface ServerHealthStatus {
  platform: 'web-server' | 'android-native' | 'static-web';
  envKeyConfigured: boolean;
  envKeyName: string | null;
}

interface NativeLyriaBridge {
  isNativeAndroid?: () => boolean;
  getKeyStatus?: () => string;
  saveApiKey?: (rawKey: string) => string;
  clearApiKey?: () => string;
  generateLyriaMusic?: (requestId: string, requestJson: string) => void;
}

interface NativeLyriaCallbackPayload {
  ok?: boolean;
  audioUrl?: string;
  mimeType?: string;
  lyrics?: string;
  model?: string;
  durationSec?: number;
  error?: string;
  code?: string;
  keySaved?: boolean;
  maskedKey?: string;
}

export interface LyriaGenerationRequest {
  prompt: string;
  model: LyriaModelId;
  bpmHint: number;
  durationSec: AiDurationSec;
  titleHint?: string;
  userApiKey?: string;
  saveToAndroidKeystore?: boolean;
}

export type LyriaGenerationResponse =
  | {
      kind: 'bytes';
      audioBytes: ArrayBuffer;
      mimeType: string;
      lyrics?: string;
      model: string;
      durationSec: number;
      keySaved?: boolean;
      maskedKey?: string;
    }
  | {
      kind: 'dataUrl';
      audioDataUrl: string;
      mimeType: string;
      lyrics?: string;
      model: string;
      durationSec: number;
    };

type BridgeWindow = typeof window & {
  RhythmAndroidBridge?: NativeLyriaBridge;
  __rhythmAndroidLyriaCallback?: (requestId: string, payloadJson: string) => void;
};

const pendingNativeRequests = new Map<
  string,
  {
    resolve: (payload: NativeLyriaCallbackPayload) => void;
    reject: (err: Error) => void;
    timer: ReturnType<typeof setTimeout>;
  }
>();

function getBridgeWindow(): BridgeWindow | null {
  if (typeof window === 'undefined') return null;
  return window as BridgeWindow;
}

function getNativeBridge(): NativeLyriaBridge | null {
  const win = getBridgeWindow();
  const bridge = win?.RhythmAndroidBridge;
  if (!bridge) return null;
  try {
    if (typeof bridge.isNativeAndroid === 'function' && !bridge.isNativeAndroid()) {
      return null;
    }
  } catch {
    return null;
  }
  return bridge;
}

export function isAndroidNativeBridgeAvailable(): boolean {
  return getNativeBridge() !== null;
}

export function getAndroidKeyStatus(): AndroidKeyStatus {
  const bridge = getNativeBridge();
  if (!bridge || typeof bridge.getKeyStatus !== 'function') {
    return {
      available: false,
      hasSavedKey: false,
      maskedKey: '',
      backend: '',
    };
  }
  try {
    const raw = bridge.getKeyStatus();
    const parsed = JSON.parse(raw) as Partial<AndroidKeyStatus>;
    return {
      available: Boolean(parsed.available ?? true),
      hasSavedKey: Boolean(parsed.hasSavedKey),
      maskedKey: typeof parsed.maskedKey === 'string' ? parsed.maskedKey : '',
      backend:
        typeof parsed.backend === 'string' && parsed.backend
          ? parsed.backend
          : 'Android Keystore (AES-256-GCM)',
    };
  } catch {
    return {
      available: true,
      hasSavedKey: false,
      maskedKey: '',
      backend: 'Android Keystore (AES-256-GCM)',
    };
  }
}

export function saveAndroidApiKey(rawKey: string): {
  ok: boolean;
  status: AndroidKeyStatus;
} {
  const bridge = getNativeBridge();
  if (!bridge || typeof bridge.saveApiKey !== 'function') {
    return { ok: false, status: getAndroidKeyStatus() };
  }
  try {
    const raw = bridge.saveApiKey(rawKey.trim());
    const parsed = JSON.parse(raw) as {
      ok?: boolean;
      hasSavedKey?: boolean;
      maskedKey?: string;
      backend?: string;
    };
    return {
      ok: Boolean(parsed.ok),
      status: {
        available: true,
        hasSavedKey: Boolean(parsed.hasSavedKey),
        maskedKey: typeof parsed.maskedKey === 'string' ? parsed.maskedKey : '',
        backend:
          typeof parsed.backend === 'string' && parsed.backend
            ? parsed.backend
            : 'Android Keystore (AES-256-GCM)',
      },
    };
  } catch {
    return { ok: false, status: getAndroidKeyStatus() };
  }
}

export function clearAndroidApiKey(): {
  ok: boolean;
  status: AndroidKeyStatus;
} {
  const bridge = getNativeBridge();
  if (!bridge || typeof bridge.clearApiKey !== 'function') {
    return { ok: false, status: getAndroidKeyStatus() };
  }
  try {
    const raw = bridge.clearApiKey();
    const parsed = JSON.parse(raw) as { ok?: boolean; backend?: string };
    return {
      ok: Boolean(parsed.ok),
      status: {
        available: true,
        hasSavedKey: false,
        maskedKey: '',
        backend:
          typeof parsed.backend === 'string' && parsed.backend
            ? parsed.backend
            : 'Android Keystore (AES-256-GCM)',
      },
    };
  } catch {
    return { ok: false, status: getAndroidKeyStatus() };
  }
}

/**
 * Safely parses an HTTP Response body as JSON without throwing Chrome/WebView's
 * opaque `Unexpected end of JSON input` error when an endpoint returns an empty
 * 404 body (e.g., WebViewAssetLoader) or an HTML fallback page.
 */
export async function parseJsonResponseSafely<T>(
  resp: Pick<Response, 'text'>,
): Promise<{ ok: true; data: T } | { ok: false; rawText: string; reason: 'empty' | 'html' | 'invalid-json' }> {
  const rawText = (await resp.text()).trim();
  if (!rawText) {
    return { ok: false, rawText: '', reason: 'empty' };
  }
  if (rawText.startsWith('<!') || rawText.startsWith('<html') || rawText.startsWith('<HTML')) {
    return { ok: false, rawText, reason: 'html' };
  }
  try {
    const parsed = JSON.parse(rawText) as T;
    return { ok: true, data: parsed };
  } catch {
    return { ok: false, rawText, reason: 'invalid-json' };
  }
}

export async function fetchBackendHealth(): Promise<ServerHealthStatus> {
  if (isAndroidNativeBridgeAvailable()) {
    return {
      platform: 'android-native',
      envKeyConfigured: false,
      envKeyName: null,
    };
  }
  try {
    const resp = await fetch('/api/health');
    if (!resp.ok) {
      return {
        platform: 'static-web',
        envKeyConfigured: false,
        envKeyName: null,
      };
    }
    const parsed = await parseJsonResponseSafely<{
      ok?: boolean;
      platform?: string;
      envKeyConfigured?: boolean;
      envKeyName?: string | null;
    }>(resp);
    if (!parsed.ok) {
      return {
        platform: 'static-web',
        envKeyConfigured: false,
        envKeyName: null,
      };
    }
    return {
      platform: parsed.data.platform === 'android-native' ? 'android-native' : 'web-server',
      envKeyConfigured: Boolean(parsed.data.envKeyConfigured),
      envKeyName: parsed.data.envKeyName ?? null,
    };
  } catch {
    return {
      platform: 'static-web',
      envKeyConfigured: false,
      envKeyName: null,
    };
  }
}

function ensureNativeCallbackRegistered(win: BridgeWindow): void {
  if (typeof win.__rhythmAndroidLyriaCallback === 'function') return;
  win.__rhythmAndroidLyriaCallback = (requestId: string, payloadJson: string) => {
    const entry = pendingNativeRequests.get(requestId);
    if (!entry) return;
    pendingNativeRequests.delete(requestId);
    clearTimeout(entry.timer);
    try {
      const parsed = JSON.parse(payloadJson) as NativeLyriaCallbackPayload;
      entry.resolve(parsed);
    } catch {
      entry.reject(new Error('Android 原生通道返回的数据格式异常，请重试。'));
    }
  };
}

function callAndroidNativeLyria(
  bridge: NativeLyriaBridge,
  payload: Record<string, unknown>,
  timeoutMs = 190_000,
): Promise<NativeLyriaCallbackPayload> {
  const win = getBridgeWindow();
  if (!win || typeof bridge.generateLyriaMusic !== 'function') {
    return Promise.reject(new Error('当前 Android 客户端版本不支持原生 Lyria 通道，请更新 APK。'));
  }

  ensureNativeCallbackRegistered(win);
  const requestId = `lyria_${Date.now()}_${Math.floor(Math.random() * 1_000_000)}`;

  return new Promise<NativeLyriaCallbackPayload>((resolve, reject) => {
    const timer = setTimeout(() => {
      pendingNativeRequests.delete(requestId);
      reject(new Error('Google Lyria 生成超时，请尝试选择 15s/30s 短曲或检查网络后重试。'));
    }, timeoutMs);

    pendingNativeRequests.set(requestId, { resolve, reject, timer });

    try {
      bridge.generateLyriaMusic!(requestId, JSON.stringify(payload));
    } catch (err) {
      pendingNativeRequests.delete(requestId);
      clearTimeout(timer);
      reject(
        err instanceof Error
          ? err
          : new Error('调用 Android 原生 Lyria 接口失败。'),
      );
    }
  });
}

export async function requestLyriaMusic(
  req: LyriaGenerationRequest,
): Promise<LyriaGenerationResponse> {
  const nativeBridge = getNativeBridge();

  // Route 1: Android APK Native Bridge (Android Keystore + native HTTPS + same-origin binary audio)
  if (nativeBridge && typeof nativeBridge.generateLyriaMusic === 'function') {
    const nativeResp = await callAndroidNativeLyria(nativeBridge, {
      prompt: req.prompt,
      model: req.model,
      bpmHint: req.bpmHint,
      durationSec: req.durationSec,
      titleHint: req.titleHint ?? '',
      apiKeyOverride: req.userApiKey?.trim() ?? '',
      saveOverrideKey: Boolean(req.saveToAndroidKeystore && req.userApiKey?.trim()),
    });

    if (!nativeResp.ok || !nativeResp.audioUrl) {
      throw new Error(nativeResp.error || 'Android 端 Google Lyria 音乐生成失败。');
    }

    const audioResp = await fetch(nativeResp.audioUrl);
    if (!audioResp.ok) {
      throw new Error(`读取 Android 原生音频缓存失败 (${audioResp.status})，请重新生成。`);
    }
    const audioBytes = await audioResp.arrayBuffer();
    if (!audioBytes || audioBytes.byteLength === 0) {
      throw new Error('Android 原生通道返回的音频流为空，请重试。');
    }

    return {
      kind: 'bytes',
      audioBytes,
      mimeType: nativeResp.mimeType || 'audio/mpeg',
      lyrics: nativeResp.lyrics,
      model: nativeResp.model || req.model,
      durationSec: nativeResp.durationSec || req.durationSec,
      keySaved: nativeResp.keySaved,
      maskedKey: nativeResp.maskedKey,
    };
  }

  // Route 2: Full-stack Web Express backend (/api/lyria/generate)
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  const ephemeralKey = req.userApiKey?.trim() ?? '';
  if (ephemeralKey) {
    headers['x-user-gemini-key'] = ephemeralKey;
  }

  const resp = await fetch('/api/lyria/generate', {
    method: 'POST',
    headers,
    body: JSON.stringify({
      prompt: req.prompt,
      model: req.model,
      bpmHint: req.bpmHint,
      durationSec: req.durationSec,
      titleHint: req.titleHint,
    }),
  });

  const parsed = await parseJsonResponseSafely<{
    audioDataUrl?: string;
    mimeType?: string;
    lyrics?: string;
    model?: string;
    durationSec?: number;
    error?: string;
  }>(resp);

  if (!parsed.ok) {
    if (parsed.reason === 'empty' || parsed.reason === 'html') {
      throw new Error(
        `当前环境未连接 AI 作曲服务端（HTTP ${resp.status} 返回空响应）。如在 Android 安装包内运行，请更新至支持原生 Lyria 通道的最新 APK；如在网页端运行，请通过完整服务端启动。`,
      );
    }
    throw new Error(`AI 作曲接口返回了无法解析的响应格式（HTTP ${resp.status}），请稍后重试。`);
  }

  const data = parsed.data;
  if (!resp.ok || !data.audioDataUrl) {
    throw new Error(data.error || `Lyria 请求失败 (${resp.status})`);
  }

  return {
    kind: 'dataUrl',
    audioDataUrl: data.audioDataUrl,
    mimeType: data.mimeType || 'audio/mpeg',
    lyrics: data.lyrics,
    model: data.model || req.model,
    durationSec: data.durationSec || req.durationSec,
  };
}
