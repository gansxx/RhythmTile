import type { AiDurationSec, LyriaModelId } from '../game/aiPromptLibrary';
import { sanitizeGameSkinPack, type GameSkinPack } from '../game/skinEngine';
import type { AiStyleProvider, MusicCategoryId } from '../game/types';
import {
  buildUpdateResultFromGithubRelease,
  GITHUB_RELEASES_URL,
  GITHUB_REPO_NAME,
  GITHUB_REPO_OWNER,
  isTrustedGithubReleaseUrl,
  type UpdateCheckResult,
} from './updateChecker';
import { logAppError, logAppWarn } from './errorLogger';
import { APP_VERSION } from '../version';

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
  getOpenAiKeyStatus?: () => string;
  saveOpenAiApiKey?: (rawKey: string) => string;
  clearOpenAiApiKey?: () => string;
  cancelRequest?: (requestId: string) => void;
  generateLyriaMusic?: (requestId: string, requestJson: string) => void;
  classifyMusic?: (requestId: string, requestJson: string) => void;
  generateAiSkin?: (requestId: string, requestJson: string) => void;
  generateBackdropImage?: (requestId: string, requestJson: string) => void;
  updateUserPreference?: (requestId: string, requestJson: string) => void;
  enhanceMusicPrompt?: (requestId: string, requestJson: string) => void;
  buildRemixBlueprint?: (requestId: string, requestJson: string) => void;
  generateRogueIdea?: (requestId: string, requestJson: string) => void;
  embedText?: (requestId: string, requestJson: string) => void;
  startRealtimeMusic?: (sessionId: string, requestJson: string) => void;
  sendRealtimeMusicCommand?: (commandJson: string) => void;
  stopRealtimeMusic?: () => void;
  checkGithubUpdates?: (requestId: string) => void;
  openTrustedUrl?: (url: string) => boolean;
  shareTextExport?: (filename: string, content: string) => boolean;
}

export class AiRequestCancelledError extends Error {
  public readonly code = 'ABORTED';
  constructor(message = '已提前结束请求。') {
    super(message);
    this.name = 'AiRequestCancelledError';
  }
}

export function isAbortError(err: unknown): boolean {
  if (!err) return false;
  if (err instanceof AiRequestCancelledError) return true;
  if (err instanceof Error) {
    return err.name === 'AbortError' || (err as { code?: string }).code === 'ABORTED';
  }
  return false;
}

export interface AiRequestControlOptions {
  signal?: AbortSignal;
  slowThresholdMs?: number;
  onSlowResponse?: (elapsedSec: number) => void;
}

interface NativeCallbackPayload {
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
  category?: MusicCategoryId;
  categoryLabel?: string;
  confidence?: number;
  energyLevel?: number;
  skinJson?: string;
  provider?: AiStyleProvider;
  releaseJson?: string;
  noReleasesYet?: boolean;
  enhancedPrompt?: string;
  suggestedTitle?: string;
  suggestedBpm?: number;
  remixPrompt?: string;
  styleSummary?: string;
  usedAudioAnalysis?: boolean;
  title?: string;
  prompt?: string;
  bpmHint?: number;
  styleTag?: string;
  imageBase64?: string;
  summary?: string;
  likedKeywords?: string[];
  dislikedKeywords?: string[];
  embedding?: number[];
  dimensions?: number;
}

export interface LyriaImageInput {
  mimeType: 'image/jpeg' | 'image/png' | 'image/webp';
  dataBase64: string;
}

export interface LyriaGenerationRequest {
  prompt: string;
  model: LyriaModelId;
  bpmHint: number;
  durationSec: AiDurationSec;
  titleHint?: string;
  images?: LyriaImageInput[];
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

export interface DecisionClassificationRequest {
  title: string;
  subtitle?: string;
  prompt?: string;
  lyrics?: string;
  bpm?: number;
  brightness?: number;
  bassRatio?: number;
  dynamicRange?: number;
  averageEnergy?: number;
  userApiKey?: string;
}

export interface DecisionClassificationResponse {
  category: MusicCategoryId;
  categoryLabel: string;
  confidence: number;
  energyLevel: number;
  method: 'gemini-decision-1';
  model: string;
}

export interface GenerateSkinRequest {
  prompt: string;
  provider: AiStyleProvider;
  geminiModel: string;
  openaiBaseUrl: string;
  openaiModel: string;
  geminiApiKey?: string;
  openaiApiKey?: string;
  audioBase64?: string;
  audioMimeType?: string;
  baseSkin?: GameSkinPack;
  referenceImages?: LyriaImageInput[];
  musicMeta?: {
    title?: string;
    bpm?: number;
    category?: string;
    prompt?: string;
    lyrics?: string;
  };
  energySections?: Array<{
    intensity: string;
    startRatio: number;
    endRatio: number;
    meanEnergy: number;
  }>;
}

export interface GenerateSkinResponse {
  skin: GameSkinPack;
  provider: AiStyleProvider;
  model: string;
}

export interface GenerateBackdropImageRequest {
  prompt: string;
  skinName?: string;
  styleTag?: string;
  palette?: string[];
  model?: 'gemini-nano-banana-2.1' | 'gemini-3.1-flash-image';
  referenceImages?: LyriaImageInput[];
  userApiKey?: string;
}

export interface GenerateBackdropImageResponse {
  dataUrl: string;
  mimeType: string;
  model: string;
}

export interface UpdatePreferenceRequest {
  currentPreference: {
    summary: string;
    likedKeywords: string[];
    dislikedKeywords: string[];
  };
  trackTitle: string;
  trackPrompt?: string;
  trackCategory?: string;
  trackBpm?: number;
  feedback: 'like' | 'dislike';
  likedTracksSample?: string[];
  dislikedTracksSample?: string[];
  userApiKey?: string;
}

export interface UpdatePreferenceResponse {
  summary: string;
  likedKeywords: string[];
  dislikedKeywords: string[];
  model: string;
}

export interface EnhancePromptRequest {
  prompt: string;
  durationSec: number;
  bpmHint?: number;
  withLyrics?: boolean;
  userPreference?: string;
  userApiKey?: string;
}

export interface EnhancePromptResponse {
  enhancedPrompt: string;
  suggestedTitle: string;
  suggestedBpm: number;
  model: string;
}

export interface RemixBlueprintRequest {
  sourceTitle: string;
  sourceBpm: number;
  sourcePrompt?: string;
  sourceLyrics?: string;
  remixDirection: string;
  targetDurationSec: number;
  audioBase64?: string;
  audioMimeType?: string;
  userApiKey?: string;
}

export interface RemixBlueprintResponse {
  remixPrompt: string;
  suggestedTitle: string;
  suggestedBpm: number;
  styleSummary: string;
  usedAudioAnalysis: boolean;
  model: string;
}

export interface RogueIdeaRequest {
  avoidStyles: string;
  depth: number;
  userApiKey?: string;
}

export interface RogueIdeaResponse {
  title: string;
  prompt: string;
  bpmHint: number;
  styleTag: string;
  categoryLabel: string;
}

export interface RealtimeMusicStartParams {
  weightedPrompts: Array<{ text: string; weight: number }>;
  config: {
    bpm: number;
    density?: number;
    brightness?: number;
    temperature?: number;
  };
  userApiKey?: string;
  onReady: () => void;
  onAudioChunk: (base64Pcm: string, mimeType: string) => void;
  onError: (message: string) => void;
  onClose: () => void;
}

export interface RealtimeMusicSessionHandle {
  updatePrompts: (weightedPrompts: Array<{ text: string; weight: number }>) => void;
  updateConfig: (
    config: { bpm: number; density?: number; brightness?: number; temperature?: number },
    resetContext: boolean,
  ) => void;
  play: () => void;
  pause: () => void;
  stop: () => void;
}

type BridgeWindow = typeof window & {
  RhythmAndroidBridge?: NativeLyriaBridge;
  __rhythmAndroidLyriaCallback?: (requestId: string, payloadJson: string) => void;
  __rhythmAndroidAsyncCallback?: (requestId: string, payloadJson: string) => void;
  __rhythmAndroidRealtimeEvent?: (sessionId: string, payloadJson: string) => void;
};

const pendingNativeRequests = new Map<
  string,
  {
    resolve: (payload: NativeCallbackPayload) => void;
    reject: (err: Error) => void;
    timer: ReturnType<typeof setTimeout>;
    slowTimer?: ReturnType<typeof setInterval>;
    cleanupAbort?: () => void;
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

function parseKeyStatus(raw: string | undefined, availableFallback: boolean): AndroidKeyStatus {
  if (!raw) {
    return {
      available: availableFallback,
      hasSavedKey: false,
      maskedKey: '',
      backend: availableFallback ? 'Android Keystore (AES-256-GCM)' : '',
    };
  }
  try {
    const parsed = JSON.parse(raw) as Partial<AndroidKeyStatus>;
    return {
      available: Boolean(parsed.available ?? availableFallback),
      hasSavedKey: Boolean(parsed.hasSavedKey),
      maskedKey: typeof parsed.maskedKey === 'string' ? parsed.maskedKey : '',
      backend:
        typeof parsed.backend === 'string' && parsed.backend
          ? parsed.backend
          : 'Android Keystore (AES-256-GCM)',
    };
  } catch {
    return {
      available: availableFallback,
      hasSavedKey: false,
      maskedKey: '',
      backend: availableFallback ? 'Android Keystore (AES-256-GCM)' : '',
    };
  }
}

export function getAndroidKeyStatus(): AndroidKeyStatus {
  const bridge = getNativeBridge();
  if (!bridge || typeof bridge.getKeyStatus !== 'function') {
    return parseKeyStatus(undefined, false);
  }
  try {
    return parseKeyStatus(bridge.getKeyStatus(), true);
  } catch {
    return parseKeyStatus(undefined, true);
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
    const parsed = JSON.parse(raw) as { ok?: boolean };
    return { ok: Boolean(parsed.ok), status: parseKeyStatus(raw, true) };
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
    const parsed = JSON.parse(raw) as { ok?: boolean };
    return { ok: Boolean(parsed.ok), status: parseKeyStatus(raw, true) };
  } catch {
    return { ok: false, status: getAndroidKeyStatus() };
  }
}

export function getAndroidOpenAiKeyStatus(): AndroidKeyStatus {
  const bridge = getNativeBridge();
  if (!bridge || typeof bridge.getOpenAiKeyStatus !== 'function') {
    return parseKeyStatus(undefined, false);
  }
  try {
    return parseKeyStatus(bridge.getOpenAiKeyStatus(), true);
  } catch {
    return parseKeyStatus(undefined, true);
  }
}

export function saveAndroidOpenAiKey(rawKey: string): {
  ok: boolean;
  status: AndroidKeyStatus;
} {
  const bridge = getNativeBridge();
  if (!bridge || typeof bridge.saveOpenAiApiKey !== 'function') {
    return { ok: false, status: getAndroidOpenAiKeyStatus() };
  }
  try {
    const raw = bridge.saveOpenAiApiKey(rawKey.trim());
    const parsed = JSON.parse(raw) as { ok?: boolean };
    return { ok: Boolean(parsed.ok), status: parseKeyStatus(raw, true) };
  } catch {
    return { ok: false, status: getAndroidOpenAiKeyStatus() };
  }
}

export function clearAndroidOpenAiKey(): {
  ok: boolean;
  status: AndroidKeyStatus;
} {
  const bridge = getNativeBridge();
  if (!bridge || typeof bridge.clearOpenAiApiKey !== 'function') {
    return { ok: false, status: getAndroidOpenAiKeyStatus() };
  }
  try {
    const raw = bridge.clearOpenAiApiKey();
    const parsed = JSON.parse(raw) as { ok?: boolean };
    return { ok: Boolean(parsed.ok), status: parseKeyStatus(raw, true) };
  } catch {
    return { ok: false, status: getAndroidOpenAiKeyStatus() };
  }
}

export async function parseJsonResponseSafely<T>(
  resp: Pick<Response, 'text'>,
): Promise<
  | { ok: true; data: T }
  | { ok: false; rawText: string; reason: 'empty' | 'html' | 'invalid-json' }
> {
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
      return { platform: 'static-web', envKeyConfigured: false, envKeyName: null };
    }
    const parsed = await parseJsonResponseSafely<{
      ok?: boolean;
      platform?: string;
      envKeyConfigured?: boolean;
      envKeyName?: string | null;
    }>(resp);
    if (!parsed.ok) {
      return { platform: 'static-web', envKeyConfigured: false, envKeyName: null };
    }
    return {
      platform: parsed.data.platform === 'android-native' ? 'android-native' : 'web-server',
      envKeyConfigured: Boolean(parsed.data.envKeyConfigured),
      envKeyName: parsed.data.envKeyName ?? null,
    };
  } catch {
    return { platform: 'static-web', envKeyConfigured: false, envKeyName: null };
  }
}

function ensureNativeCallbacksRegistered(win: BridgeWindow): void {
  const handler = (requestId: string, payloadJson: string) => {
    const entry = pendingNativeRequests.get(requestId);
    if (!entry) return;
    pendingNativeRequests.delete(requestId);
    clearTimeout(entry.timer);
    if (entry.slowTimer) clearInterval(entry.slowTimer);
    entry.cleanupAbort?.();
    try {
      const parsed = JSON.parse(payloadJson) as NativeCallbackPayload;
      entry.resolve(parsed);
    } catch {
      entry.reject(new Error('Android 原生通道返回的数据格式异常，请重试。'));
    }
  };

  if (typeof win.__rhythmAndroidLyriaCallback !== 'function') {
    win.__rhythmAndroidLyriaCallback = handler;
  }
  if (typeof win.__rhythmAndroidAsyncCallback !== 'function') {
    win.__rhythmAndroidAsyncCallback = handler;
  }
}

function invokeNativeAsync(
  prefix: string,
  invoker: (requestId: string) => void,
  timeoutMs: number,
  timeoutMsg: string,
  control?: AiRequestControlOptions,
): Promise<NativeCallbackPayload> {
  if (control?.signal?.aborted) {
    return Promise.reject(new AiRequestCancelledError());
  }
  const win = getBridgeWindow();
  if (!win) {
    return Promise.reject(new Error('未检测到运行窗口。'));
  }
  ensureNativeCallbacksRegistered(win);
  const requestId = `${prefix}_${Date.now()}_${Math.floor(Math.random() * 1_000_000)}`;
  const startedAt = Date.now();
  const slowMs = control?.slowThresholdMs ?? 10_000;

  return new Promise<NativeCallbackPayload>((resolve, reject) => {
    let slowNotified = false;
    const slowTimer = control?.onSlowResponse
      ? setInterval(() => {
          const elapsedMs = Date.now() - startedAt;
          if (elapsedMs >= slowMs) {
            slowNotified = true;
            control.onSlowResponse?.(Math.floor(elapsedMs / 1000));
          } else if (slowNotified) {
            control.onSlowResponse?.(Math.floor(elapsedMs / 1000));
          }
        }, 1000)
      : undefined;

    const cleanupTimers = () => {
      clearTimeout(timer);
      if (slowTimer) clearInterval(slowTimer);
      pendingNativeRequests.get(requestId)?.cleanupAbort?.();
    };

    const timer = setTimeout(() => {
      pendingNativeRequests.delete(requestId);
      cleanupTimers();
      const err = new Error(timeoutMsg);
      logAppError(`native.${prefix}`, err, { code: 'TIMEOUT' });
      reject(err);
    }, timeoutMs);

    const onAbort = () => {
      if (!pendingNativeRequests.has(requestId)) return;
      pendingNativeRequests.delete(requestId);
      cleanupTimers();
      try {
        getNativeBridge()?.cancelRequest?.(requestId);
      } catch {
        // Ignore cancel failures
      }
      logAppWarn(`native.${prefix}`, '用户提前结束请求', { code: 'ABORTED' });
      reject(new AiRequestCancelledError());
    };

    let cleanupAbort: (() => void) | undefined;
    if (control?.signal) {
      control.signal.addEventListener('abort', onAbort, { once: true });
      cleanupAbort = () => control.signal?.removeEventListener('abort', onAbort);
    }

    pendingNativeRequests.set(requestId, {
      resolve,
      reject,
      timer,
      slowTimer,
      cleanupAbort,
    });

    try {
      invoker(requestId);
    } catch (err) {
      pendingNativeRequests.delete(requestId);
      cleanupTimers();
      const normalized = err instanceof Error ? err : new Error('调用 Android 原生接口失败。');
      logAppError(`native.${prefix}`, normalized);
      reject(normalized);
    }
  });
}

async function fetchWithControl(
  source: string,
  url: string,
  init: RequestInit,
  control?: AiRequestControlOptions,
): Promise<Response> {
  if (control?.signal?.aborted) {
    throw new AiRequestCancelledError();
  }
  const startedAt = Date.now();
  const slowMs = control?.slowThresholdMs ?? 10_000;
  const slowTimer = control?.onSlowResponse
    ? setInterval(() => {
        const elapsedMs = Date.now() - startedAt;
        if (elapsedMs >= slowMs) {
          control.onSlowResponse?.(Math.floor(elapsedMs / 1000));
        }
      }, 1000)
    : undefined;

  try {
    return await fetch(url, {
      ...init,
      signal: control?.signal ?? init.signal,
    });
  } catch (err) {
    if (isAbortError(err)) {
      logAppWarn(source, '用户提前结束请求', { code: 'ABORTED' });
      throw new AiRequestCancelledError();
    }
    logAppError(source, err, { code: 'NETWORK_ERROR' });
    throw err;
  } finally {
    if (slowTimer) clearInterval(slowTimer);
  }
}

export async function requestLyriaMusic(
  req: LyriaGenerationRequest,
  control?: AiRequestControlOptions,
): Promise<LyriaGenerationResponse> {
  const nativeBridge = getNativeBridge();

  if (nativeBridge && typeof nativeBridge.generateLyriaMusic === 'function') {
    const nativeResp = await invokeNativeAsync(
      'lyria',
      (requestId) =>
        nativeBridge.generateLyriaMusic!(
          requestId,
          JSON.stringify({
            prompt: req.prompt,
            model: req.model,
            bpmHint: req.bpmHint,
            durationSec: req.durationSec,
            titleHint: req.titleHint ?? '',
            images: req.images ?? [],
            apiKeyOverride: req.userApiKey?.trim() ?? '',
            saveOverrideKey: Boolean(req.saveToAndroidKeystore && req.userApiKey?.trim()),
          }),
        ),
      260_000,
      'Google Lyria 生成超时，请尝试更换提示词或稍后重试。',
      control,
    );

    if (!nativeResp.ok || !nativeResp.audioUrl) {
      if (nativeResp.code === 'ABORTED') throw new AiRequestCancelledError(nativeResp.error);
      const err = new Error(nativeResp.error || 'Android 端 Google Lyria 音乐生成失败。');
      logAppError('lyria.native', err, { code: nativeResp.code });
      throw err;
    }

    const audioResp = await fetch(nativeResp.audioUrl, { signal: control?.signal });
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

  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  const ephemeralKey = req.userApiKey?.trim() ?? '';
  if (ephemeralKey) headers['x-user-gemini-key'] = ephemeralKey;

  const resp = await fetchWithControl(
    'lyria.web',
    '/api/lyria/generate',
    {
      method: 'POST',
      headers,
      body: JSON.stringify({
        prompt: req.prompt,
        model: req.model,
        bpmHint: req.bpmHint,
        durationSec: req.durationSec,
        titleHint: req.titleHint,
        images: req.images,
      }),
    },
    control,
  );

  const parsed = await parseJsonResponseSafely<{
    audioDataUrl?: string;
    mimeType?: string;
    lyrics?: string;
    model?: string;
    durationSec?: number;
    error?: string;
  }>(resp);

  if (!parsed.ok) {
    throw new Error(
      parsed.reason === 'empty' || parsed.reason === 'html'
        ? `当前环境未连接 AI 作曲服务端（HTTP ${resp.status}）。`
        : `AI 作曲接口返回了无法解析的响应格式（HTTP ${resp.status}）。`,
    );
  }

  if (!resp.ok || !parsed.data.audioDataUrl) {
    throw new Error(parsed.data.error || `Lyria 请求失败 (${resp.status})`);
  }

  return {
    kind: 'dataUrl',
    audioDataUrl: parsed.data.audioDataUrl,
    mimeType: parsed.data.mimeType || 'audio/mpeg',
    lyrics: parsed.data.lyrics,
    model: parsed.data.model || req.model,
    durationSec: parsed.data.durationSec || req.durationSec,
  };
}

export async function classifyMusicWithDecisionModel(
  req: DecisionClassificationRequest,
): Promise<DecisionClassificationResponse> {
  const nativeBridge = getNativeBridge();
  if (nativeBridge && typeof nativeBridge.classifyMusic === 'function') {
    const resp = await invokeNativeAsync(
      'classify',
      (requestId) =>
        nativeBridge.classifyMusic!(
          requestId,
          JSON.stringify({
            title: req.title,
            subtitle: req.subtitle ?? '',
            prompt: req.prompt ?? '',
            lyrics: req.lyrics ?? '',
            bpm: req.bpm ?? 120,
            brightness: req.brightness ?? 0.5,
            bassRatio: req.bassRatio ?? 0.4,
            dynamicRange: req.dynamicRange ?? 0.5,
            averageEnergy: req.averageEnergy ?? 0.5,
            apiKeyOverride: req.userApiKey?.trim() ?? '',
          }),
        ),
      40_000,
      'Google Decision Model 分类请求超时，请检查网络或切换离线轻量分类。',
    );
    if (!resp.ok || !resp.category) {
      throw new Error(resp.error || 'Android 原生分类请求失败。');
    }
    return {
      category: resp.category,
      categoryLabel: resp.categoryLabel || resp.category,
      confidence: typeof resp.confidence === 'number' ? resp.confidence : 0.9,
      energyLevel: typeof resp.energyLevel === 'number' ? resp.energyLevel : 0.5,
      method: 'gemini-decision-1',
      model: resp.model || 'gemini-decision-1',
    };
  }

  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  const ephemeralKey = req.userApiKey?.trim() ?? '';
  if (ephemeralKey) headers['x-user-gemini-key'] = ephemeralKey;

  const resp = await fetch('/api/ai/classify-music', {
    method: 'POST',
    headers,
    body: JSON.stringify({
      title: req.title,
      subtitle: req.subtitle,
      prompt: req.prompt,
      lyrics: req.lyrics,
      bpm: req.bpm,
      brightness: req.brightness,
      bassRatio: req.bassRatio,
      dynamicRange: req.dynamicRange,
      averageEnergy: req.averageEnergy,
    }),
  });

  const parsed = await parseJsonResponseSafely<{
    category?: MusicCategoryId;
    categoryLabel?: string;
    confidence?: number;
    energyLevel?: number;
    model?: string;
    error?: string;
  }>(resp);

  if (!parsed.ok) {
    throw new Error(`AI 分类接口返回异常（HTTP ${resp.status}），可改用离线轻量分类。`);
  }
  if (!resp.ok || !parsed.data.category) {
    throw new Error(parsed.data.error || `Google Decision Model 分类失败 (${resp.status})`);
  }

  return {
    category: parsed.data.category,
    categoryLabel: parsed.data.categoryLabel || parsed.data.category,
    confidence: typeof parsed.data.confidence === 'number' ? parsed.data.confidence : 0.9,
    energyLevel: typeof parsed.data.energyLevel === 'number' ? parsed.data.energyLevel : 0.5,
    method: 'gemini-decision-1',
    model: parsed.data.model || 'gemini-decision-1',
  };
}

export async function generateAiSkinPack(
  req: GenerateSkinRequest,
  control?: AiRequestControlOptions,
): Promise<GenerateSkinResponse> {
  const nativeBridge = getNativeBridge();
  if (nativeBridge && typeof nativeBridge.generateAiSkin === 'function') {
    const resp = await invokeNativeAsync(
      'skin',
      (requestId) =>
        nativeBridge.generateAiSkin!(
          requestId,
          JSON.stringify({
            prompt: req.prompt,
            provider: req.provider,
            geminiModel: req.geminiModel,
            openaiBaseUrl: req.openaiBaseUrl,
            openaiModel: req.openaiModel,
            geminiKeyOverride: req.geminiApiKey?.trim() ?? '',
            openaiKeyOverride: req.openaiApiKey?.trim() ?? '',
            audioBase64: req.audioBase64 ?? '',
            audioMimeType: req.audioMimeType ?? 'audio/wav',
            baseSkin: req.baseSkin,
            referenceImages: req.referenceImages ?? [],
            musicMeta: req.musicMeta,
            energySections: req.energySections,
          }),
        ),
      70_000,
      'AI 动态皮肤生成超时，请重试。',
      control,
    );
    if (!resp.ok || !resp.skinJson) {
      if (resp.code === 'ABORTED') throw new AiRequestCancelledError(resp.error);
      const err = new Error(resp.error || 'Android 原生皮肤生成失败。');
      logAppError('skin.native', err, { code: resp.code });
      throw err;
    }
    const rawSkin = JSON.parse(resp.skinJson) as Record<string, unknown>;
    const skin = sanitizeGameSkinPack(rawSkin, {
      id: req.baseSkin?.id || `skin-${req.provider}-${Date.now()}`,
      author: req.provider,
    });
    return {
      skin,
      provider: req.provider,
      model: resp.model || (req.provider === 'openai' ? req.openaiModel : req.geminiModel),
    };
  }

  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (req.geminiApiKey?.trim()) headers['x-user-gemini-key'] = req.geminiApiKey.trim();
  if (req.openaiApiKey?.trim()) headers['x-openai-api-key'] = req.openaiApiKey.trim();

  const resp = await fetchWithControl(
    'skin.web',
    '/api/ai/generate-skin',
    {
      method: 'POST',
      headers,
      body: JSON.stringify({
        prompt: req.prompt,
        provider: req.provider,
        geminiModel: req.geminiModel,
        openaiBaseUrl: req.openaiBaseUrl,
        openaiModel: req.openaiModel,
        audioBase64: req.audioBase64,
        audioMimeType: req.audioMimeType,
        baseSkin: req.baseSkin,
        referenceImages: req.referenceImages,
        musicMeta: req.musicMeta,
        energySections: req.energySections,
      }),
    },
    control,
  );

  const parsed = await parseJsonResponseSafely<{
    skin?: GameSkinPack;
    provider?: AiStyleProvider;
    model?: string;
    error?: string;
  }>(resp);

  if (!parsed.ok) {
    const err = new Error(`AI 皮肤生成接口返回异常（HTTP ${resp.status}）。`);
    logAppError('skin.web', err, { code: parsed.reason });
    throw err;
  }
  if (!resp.ok || !parsed.data.skin) {
    const err = new Error(parsed.data.error || `AI 皮肤生成失败 (${resp.status})`);
    logAppError('skin.web', err, { code: `HTTP_${resp.status}` });
    throw err;
  }

  return {
    skin: sanitizeGameSkinPack(parsed.data.skin, { author: req.provider }),
    provider: parsed.data.provider ?? req.provider,
    model: parsed.data.model ?? (req.provider === 'openai' ? req.openaiModel : req.geminiModel),
  };
}

export async function generateSkinBackdropImage(
  req: GenerateBackdropImageRequest,
  control?: AiRequestControlOptions,
): Promise<GenerateBackdropImageResponse> {
  const nativeBridge = getNativeBridge();
  if (nativeBridge && typeof nativeBridge.generateBackdropImage === 'function') {
    const resp = await invokeNativeAsync(
      'imgbg',
      (requestId) =>
        nativeBridge.generateBackdropImage!(
          requestId,
          JSON.stringify({
            prompt: req.prompt,
            skinName: req.skinName ?? '',
            styleTag: req.styleTag ?? '',
            palette: req.palette ?? [],
            model: req.model ?? 'gemini-nano-banana-2.1',
            referenceImages: req.referenceImages ?? [],
            apiKeyOverride: req.userApiKey?.trim() ?? '',
          }),
        ),
      80_000,
      'AI 背景图像生成超时，请重试。',
      control,
    );
    if (!resp.ok || !resp.imageBase64) {
      if (resp.code === 'ABORTED') throw new AiRequestCancelledError(resp.error);
      const err = new Error(resp.error || 'Android 原生背景生图失败。');
      logAppError('imageBackdrop.native', err, { code: resp.code });
      throw err;
    }
    const mime = resp.mimeType || 'image/png';
    return {
      dataUrl: `data:${mime};base64,${resp.imageBase64}`,
      mimeType: mime,
      model: resp.model || req.model || 'gemini-nano-banana-2.1',
    };
  }

  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (req.userApiKey?.trim()) headers['x-user-gemini-key'] = req.userApiKey.trim();

  const resp = await fetchWithControl(
    'imageBackdrop.web',
    '/api/ai/generate-backdrop-image',
    {
      method: 'POST',
      headers,
      body: JSON.stringify({
        prompt: req.prompt,
        skinName: req.skinName,
        styleTag: req.styleTag,
        palette: req.palette,
        model: req.model,
        referenceImages: req.referenceImages,
      }),
    },
    control,
  );
  const parsed = await parseJsonResponseSafely<{
    imageBase64?: string;
    mimeType?: string;
    model?: string;
    error?: string;
  }>(resp);
  if (!parsed.ok) {
    const err = new Error(`背景生图接口返回异常（HTTP ${resp.status}）。`);
    logAppError('imageBackdrop.web', err, { code: parsed.reason });
    throw err;
  }
  if (!resp.ok || !parsed.data.imageBase64) {
    const err = new Error(parsed.data.error || `AI 背景生图失败 (${resp.status})`);
    logAppError('imageBackdrop.web', err, { code: `HTTP_${resp.status}` });
    throw err;
  }
  const mime = parsed.data.mimeType || 'image/png';
  return {
    dataUrl: `data:${mime};base64,${parsed.data.imageBase64}`,
    mimeType: mime,
    model: parsed.data.model || req.model || 'gemini-nano-banana-2.1',
  };
}

export async function embedTextWithGemini(
  req: {
    text: string;
    model?: string;
    outputDimensionality?: number;
    userApiKey?: string;
  },
  control?: AiRequestControlOptions,
): Promise<{ embedding: number[]; model: string; dimensions: number }> {
  const cleanText = req.text.trim().slice(0, 4000);
  const model = req.model?.trim() || 'gemini-embedding-001';
  const outputDimensionality = req.outputDimensionality ?? 256;

  const nativeBridge = getNativeBridge();
  if (nativeBridge && typeof nativeBridge.embedText === 'function') {
    const resp = await invokeNativeAsync(
      'embed',
      (requestId) =>
        nativeBridge.embedText!(
          requestId,
          JSON.stringify({
            text: cleanText,
            model,
            outputDimensionality,
            apiKeyOverride: req.userApiKey?.trim() ?? '',
          }),
        ),
      35_000,
      '嵌入向量计算超时，请重试。',
      control,
    );
    if (!resp.ok || !Array.isArray(resp.embedding) || resp.embedding.length === 0) {
      if (resp.code === 'ABORTED') throw new AiRequestCancelledError(resp.error);
      const err = new Error(resp.error || 'Android 原生嵌入计算失败。');
      logAppError('embedText.native', err, { code: resp.code });
      throw err;
    }
    return {
      embedding: resp.embedding,
      model: resp.model || model,
      dimensions: resp.dimensions ?? resp.embedding.length,
    };
  }

  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (req.userApiKey?.trim()) headers['x-user-gemini-key'] = req.userApiKey.trim();

  const resp = await fetchWithControl(
    'embedText.web',
    '/api/ai/embed-text',
    {
      method: 'POST',
      headers,
      body: JSON.stringify({
        text: cleanText,
        model,
        outputDimensionality,
      }),
    },
    control,
  );
  const parsed = await parseJsonResponseSafely<{
    embedding?: number[];
    model?: string;
    dimensions?: number;
    error?: string;
  }>(resp);
  if (!parsed.ok) {
    const err = new Error(`嵌入接口返回异常（HTTP ${resp.status}）。`);
    logAppError('embedText.web', err, { code: parsed.reason });
    throw err;
  }
  if (!resp.ok || !Array.isArray(parsed.data.embedding) || parsed.data.embedding.length === 0) {
    const err = new Error(parsed.data.error || `嵌入计算失败 (${resp.status})`);
    logAppError('embedText.web', err, { code: `HTTP_${resp.status}` });
    throw err;
  }
  return {
    embedding: parsed.data.embedding,
    model: parsed.data.model || model,
    dimensions: parsed.data.dimensions ?? parsed.data.embedding.length,
  };
}

export async function updateUserMusicPreference(
  req: UpdatePreferenceRequest,
  control?: AiRequestControlOptions,
): Promise<UpdatePreferenceResponse> {
  const nativeBridge = getNativeBridge();
  if (nativeBridge && typeof nativeBridge.updateUserPreference === 'function') {
    const resp = await invokeNativeAsync(
      'pref',
      (requestId) =>
        nativeBridge.updateUserPreference!(
          requestId,
          JSON.stringify({
            currentPreference: req.currentPreference,
            trackTitle: req.trackTitle,
            trackPrompt: req.trackPrompt ?? '',
            trackCategory: req.trackCategory ?? '',
            trackBpm: req.trackBpm ?? 120,
            feedback: req.feedback,
            apiKeyOverride: req.userApiKey?.trim() ?? '',
          }),
        ),
      35_000,
      '用户偏好异步更新超时。',
      control,
    );
    if (!resp.ok) {
      if (resp.code === 'ABORTED') throw new AiRequestCancelledError(resp.error);
      const err = new Error(resp.error || '用户偏好模型更新失败。');
      logAppError('preference.native', err, { code: resp.code });
      throw err;
    }
    return {
      summary: resp.summary ?? req.currentPreference.summary,
      likedKeywords: Array.isArray(resp.likedKeywords) ? resp.likedKeywords : req.currentPreference.likedKeywords,
      dislikedKeywords: Array.isArray(resp.dislikedKeywords)
        ? resp.dislikedKeywords
        : req.currentPreference.dislikedKeywords,
      model: resp.model || 'gemini-3.1-flash-lite',
    };
  }

  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (req.userApiKey?.trim()) headers['x-user-gemini-key'] = req.userApiKey.trim();

  const resp = await fetchWithControl(
    'preference.web',
    '/api/ai/update-preference',
    {
      method: 'POST',
      headers,
      body: JSON.stringify({
        currentPreference: req.currentPreference,
        trackTitle: req.trackTitle,
        trackPrompt: req.trackPrompt,
        trackCategory: req.trackCategory,
        trackBpm: req.trackBpm,
        feedback: req.feedback,
        likedTracksSample: req.likedTracksSample,
        dislikedTracksSample: req.dislikedTracksSample,
      }),
    },
    control,
  );
  const parsed = await parseJsonResponseSafely<UpdatePreferenceResponse & { error?: string }>(resp);
  if (!parsed.ok) {
    throw new Error(`用户偏好接口返回异常 (${resp.status})。`);
  }
  if (!resp.ok) {
    throw new Error(parsed.data.error || `用户偏好更新失败 (${resp.status})`);
  }
  return parsed.data;
}

export async function enhanceMusicPrompt(
  req: EnhancePromptRequest,
  control?: AiRequestControlOptions,
): Promise<EnhancePromptResponse> {
  const nativeBridge = getNativeBridge();
  if (nativeBridge && typeof nativeBridge.enhanceMusicPrompt === 'function') {
    const resp = await invokeNativeAsync(
      'enhance',
      (requestId) =>
        nativeBridge.enhanceMusicPrompt!(
          requestId,
          JSON.stringify({
            prompt: req.prompt,
            durationSec: req.durationSec,
            bpmHint: req.bpmHint ?? 120,
            withLyrics: Boolean(req.withLyrics),
            userPreference: req.userPreference ?? '',
            apiKeyOverride: req.userApiKey?.trim() ?? '',
          }),
        ),
      40_000,
      '提示词增强请求超时，请重试。',
      control,
    );
    if (!resp.ok || !resp.enhancedPrompt) {
      if (resp.code === 'ABORTED') throw new AiRequestCancelledError(resp.error);
      const err = new Error(resp.error || '提示词增强失败。');
      logAppError('enhance.native', err, { code: resp.code });
      throw err;
    }
    return {
      enhancedPrompt: resp.enhancedPrompt,
      suggestedTitle: resp.suggestedTitle ?? '',
      suggestedBpm: typeof resp.suggestedBpm === 'number' ? resp.suggestedBpm : (req.bpmHint ?? 120),
      model: resp.model || 'gemini-3.1-flash-lite',
    };
  }

  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (req.userApiKey?.trim()) headers['x-user-gemini-key'] = req.userApiKey.trim();

  const resp = await fetchWithControl(
    'enhance.web',
    '/api/ai/enhance-prompt',
    {
      method: 'POST',
      headers,
      body: JSON.stringify({
        prompt: req.prompt,
        durationSec: req.durationSec,
        bpmHint: req.bpmHint,
        withLyrics: req.withLyrics,
        userPreference: req.userPreference,
      }),
    },
    control,
  );
  const parsed = await parseJsonResponseSafely<EnhancePromptResponse & { error?: string }>(resp);
  if (!parsed.ok) throw new Error(`提示词增强接口返回异常 (${resp.status})。`);
  if (!resp.ok || !parsed.data.enhancedPrompt) {
    throw new Error(parsed.data.error || `提示词增强失败 (${resp.status})`);
  }
  return parsed.data;
}

export async function buildAiRemixBlueprint(
  req: RemixBlueprintRequest,
  control?: AiRequestControlOptions,
): Promise<RemixBlueprintResponse> {
  const nativeBridge = getNativeBridge();
  if (nativeBridge && typeof nativeBridge.buildRemixBlueprint === 'function') {
    const resp = await invokeNativeAsync(
      'remixbp',
      (requestId) =>
        nativeBridge.buildRemixBlueprint!(
          requestId,
          JSON.stringify({
            sourceTitle: req.sourceTitle,
            sourceBpm: req.sourceBpm,
            sourcePrompt: req.sourcePrompt ?? '',
            sourceLyrics: req.sourceLyrics ?? '',
            remixDirection: req.remixDirection,
            targetDurationSec: req.targetDurationSec,
            audioBase64: req.audioBase64 ?? '',
            audioMimeType: req.audioMimeType ?? 'audio/wav',
            apiKeyOverride: req.userApiKey?.trim() ?? '',
          }),
        ),
      55_000,
      'AI 听音 Remix 分析超时，请重试。',
      control,
    );
    if (!resp.ok || !resp.remixPrompt) {
      if (resp.code === 'ABORTED') throw new AiRequestCancelledError(resp.error);
      const err = new Error(resp.error || 'AI 听音 Remix 分析失败。');
      logAppError('remix.native', err, { code: resp.code });
      throw err;
    }
    return {
      remixPrompt: resp.remixPrompt,
      suggestedTitle: resp.suggestedTitle || `${req.sourceTitle} · AI Remix`,
      suggestedBpm: typeof resp.suggestedBpm === 'number' ? resp.suggestedBpm : req.sourceBpm,
      styleSummary: resp.styleSummary || 'AI 听音重编',
      usedAudioAnalysis: Boolean(resp.usedAudioAnalysis),
      model: resp.model || 'gemini-3.5-flash-lite',
    };
  }

  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (req.userApiKey?.trim()) headers['x-user-gemini-key'] = req.userApiKey.trim();

  const resp = await fetchWithControl(
    'remix.web',
    '/api/ai/remix-blueprint',
    {
      method: 'POST',
      headers,
      body: JSON.stringify({
        sourceTitle: req.sourceTitle,
        sourceBpm: req.sourceBpm,
        sourcePrompt: req.sourcePrompt,
        sourceLyrics: req.sourceLyrics,
        remixDirection: req.remixDirection,
        targetDurationSec: req.targetDurationSec,
        audioBase64: req.audioBase64,
        audioMimeType: req.audioMimeType,
      }),
    },
    control,
  );
  const parsed = await parseJsonResponseSafely<RemixBlueprintResponse & { error?: string }>(resp);
  if (!parsed.ok) throw new Error(`AI Remix 接口返回异常 (${resp.status})。`);
  if (!resp.ok || !parsed.data.remixPrompt) {
    throw new Error(parsed.data.error || `AI Remix 分析失败 (${resp.status})`);
  }
  return parsed.data;
}

export async function generateRogueStyleIdea(
  req: RogueIdeaRequest,
  control?: AiRequestControlOptions,
): Promise<RogueIdeaResponse> {
  const nativeBridge = getNativeBridge();
  if (nativeBridge && typeof nativeBridge.generateRogueIdea === 'function') {
    const resp = await invokeNativeAsync(
      'rogueidea',
      (requestId) =>
        nativeBridge.generateRogueIdea!(
          requestId,
          JSON.stringify({
            avoidStyles: req.avoidStyles,
            depth: req.depth,
            apiKeyOverride: req.userApiKey?.trim() ?? '',
          }),
        ),
      35_000,
      '生成 Rogue 新风格超时。',
      control,
    );
    if (!resp.ok || !resp.prompt) {
      if (resp.code === 'ABORTED') throw new AiRequestCancelledError(resp.error);
      throw new Error(resp.error || '生成 Rogue 新风格失败。');
    }
    return {
      title: resp.title || '幻境变奏曲',
      prompt: resp.prompt,
      bpmHint: typeof resp.bpmHint === 'number' ? resp.bpmHint : 138,
      styleTag: resp.styleTag || '新风探索',
      categoryLabel: resp.categoryLabel || '电子疾速',
    };
  }

  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (req.userApiKey?.trim()) headers['x-user-gemini-key'] = req.userApiKey.trim();

  const resp = await fetchWithControl(
    'rogueIdea.web',
    '/api/ai/rogue-idea',
    {
      method: 'POST',
      headers,
      body: JSON.stringify({ avoidStyles: req.avoidStyles, depth: req.depth }),
    },
    control,
  );
  const parsed = await parseJsonResponseSafely<RogueIdeaResponse & { error?: string }>(resp);
  if (!parsed.ok) throw new Error(`Rogue 创意接口异常 (${resp.status})。`);
  if (!resp.ok || !parsed.data.prompt) {
    throw new Error(parsed.data.error || `生成 Rogue 风格失败 (${resp.status})`);
  }
  return parsed.data;
}

export function createRealtimeMusicBridge(
  params: RealtimeMusicStartParams,
): RealtimeMusicSessionHandle {
  const nativeBridge = getNativeBridge();
  const win = getBridgeWindow();

  if (nativeBridge && typeof nativeBridge.startRealtimeMusic === 'function' && win) {
    const sessionId = `rt_${Date.now()}_${Math.floor(Math.random() * 1_000_000)}`;
    let stopped = false;

    win.__rhythmAndroidRealtimeEvent = (sid: string, payloadJson: string) => {
      if (sid !== sessionId || stopped) return;
      try {
        const ev = JSON.parse(payloadJson) as {
          type?: string;
          data?: string;
          mimeType?: string;
          error?: string;
        };
        if (ev.type === 'ready') params.onReady();
        else if (ev.type === 'audio' && ev.data) {
          params.onAudioChunk(ev.data, ev.mimeType || 'audio/l16;rate=48000;channels=2');
        } else if (ev.type === 'error') {
          params.onError(ev.error || 'Lyria RealTime 流错误');
        } else if (ev.type === 'closed') {
          params.onClose();
        }
      } catch {
        // Ignore malformed native event
      }
    };

    nativeBridge.startRealtimeMusic(
      sessionId,
      JSON.stringify({
        weightedPrompts: params.weightedPrompts,
        config: params.config,
        apiKeyOverride: params.userApiKey?.trim() ?? '',
      }),
    );

    return {
      updatePrompts: (weightedPrompts) => {
        if (stopped) return;
        nativeBridge.sendRealtimeMusicCommand?.(
          JSON.stringify({ type: 'prompts', weightedPrompts }),
        );
      },
      updateConfig: (config, resetContext) => {
        if (stopped) return;
        nativeBridge.sendRealtimeMusicCommand?.(
          JSON.stringify({ type: 'config', config, resetContext }),
        );
      },
      play: () => {
        if (!stopped) nativeBridge.sendRealtimeMusicCommand?.(JSON.stringify({ type: 'play' }));
      },
      pause: () => {
        if (!stopped) nativeBridge.sendRealtimeMusicCommand?.(JSON.stringify({ type: 'pause' }));
      },
      stop: () => {
        if (stopped) return;
        stopped = true;
        nativeBridge.stopRealtimeMusic?.();
      },
    };
  }

  // Web WebSocket proxy (/ws/lyria-realtime)
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  const ws = new WebSocket(`${proto}//${window.location.host}/ws/lyria-realtime`);
  let stopped = false;

  ws.onopen = () => {
    if (stopped) return;
    ws.send(
      JSON.stringify({
        type: 'start',
        apiKey: params.userApiKey?.trim() || undefined,
        weightedPrompts: params.weightedPrompts,
        config: params.config,
      }),
    );
  };

  ws.onmessage = (event) => {
    if (stopped) return;
    try {
      const ev = JSON.parse(String(event.data)) as {
        type?: string;
        data?: string;
        mimeType?: string;
        error?: string;
      };
      if (ev.type === 'ready') params.onReady();
      else if (ev.type === 'audio' && ev.data) {
        params.onAudioChunk(ev.data, ev.mimeType || 'audio/l16;rate=48000;channels=2');
      } else if (ev.type === 'error') {
        params.onError(ev.error || 'Lyria RealTime 流错误');
      } else if (ev.type === 'closed') {
        params.onClose();
      }
    } catch {
      // Ignore malformed frame
    }
  };

  ws.onerror = () => {
    if (!stopped) params.onError('无法建立 Lyria RealTime WebSocket 连接，请检查服务端是否运行。');
  };

  ws.onclose = () => {
    if (!stopped) params.onClose();
  };

  const sendJson = (obj: Record<string, unknown>) => {
    if (!stopped && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(obj));
    }
  };

  return {
    updatePrompts: (weightedPrompts) => sendJson({ type: 'prompts', weightedPrompts }),
    updateConfig: (config, resetContext) => sendJson({ type: 'config', config, resetContext }),
    play: () => sendJson({ type: 'play' }),
    pause: () => sendJson({ type: 'pause' }),
    stop: () => {
      if (stopped) return;
      stopped = true;
      sendJson({ type: 'stop' });
      try {
        ws.close();
      } catch {
        // Ignore close errors
      }
    },
  };
}

export async function checkAppUpdateFromGithub(): Promise<UpdateCheckResult> {
  const nativeBridge = getNativeBridge();
  if (nativeBridge && typeof nativeBridge.checkGithubUpdates === 'function') {
    const resp = await invokeNativeAsync(
      'update',
      (requestId) => nativeBridge.checkGithubUpdates!(requestId),
      20_000,
      '检查 GitHub 版本更新超时，请检查网络连接。',
    );
    if (!resp.ok) {
      throw new Error(resp.error || '无法连接到 GitHub Releases。');
    }
    if (resp.noReleasesYet || !resp.releaseJson) {
      return buildUpdateResultFromGithubRelease(null, APP_VERSION);
    }
    const release = JSON.parse(resp.releaseJson) as Record<string, unknown>;
    return buildUpdateResultFromGithubRelease(release, APP_VERSION);
  }

  // Try backend proxy first
  try {
    const resp = await fetch('/api/updates/check');
    const parsed = await parseJsonResponseSafely<UpdateCheckResult & { error?: string }>(resp);
    if (parsed.ok && resp.ok && parsed.data.currentVersion) {
      return parsed.data;
    }
    if (parsed.ok && !resp.ok && parsed.data.error) {
      throw new Error(parsed.data.error);
    }
  } catch (err) {
    // If static-web without backend proxy, fallback directly to public GitHub Releases API
    if (err instanceof Error && err.message.includes('GitHub')) {
      throw err;
    }
  }

  const ghUrl = `https://api.github.com/repos/${GITHUB_REPO_OWNER}/${GITHUB_REPO_NAME}/releases/latest`;
  const ghResp = await fetch(ghUrl, {
    headers: { Accept: 'application/vnd.github+json' },
  });
  if (ghResp.status === 404) {
    const listResp = await fetch(
      `https://api.github.com/repos/${GITHUB_REPO_OWNER}/${GITHUB_REPO_NAME}/releases?per_page=1`,
      { headers: { Accept: 'application/vnd.github+json' } },
    );
    if (listResp.ok) {
      const list = (await listResp.json()) as Array<Record<string, unknown>>;
      return buildUpdateResultFromGithubRelease(list[0] ?? null, APP_VERSION);
    }
    return buildUpdateResultFromGithubRelease(null, APP_VERSION);
  }
  if (!ghResp.ok) {
    throw new Error(`无法连接 GitHub Releases（HTTP ${ghResp.status}）。`);
  }
  const release = (await ghResp.json()) as Record<string, unknown>;
  return buildUpdateResultFromGithubRelease(release, APP_VERSION);
}

export function openTrustedReleaseUrl(url: string): void {
  const safeTarget = isTrustedGithubReleaseUrl(url) ? url : GITHUB_RELEASES_URL;
  const nativeBridge = getNativeBridge();
  if (nativeBridge && typeof nativeBridge.openTrustedUrl === 'function') {
    nativeBridge.openTrustedUrl(safeTarget);
    return;
  }
  const anchor = document.createElement('a');
  anchor.href = safeTarget;
  anchor.target = '_blank';
  anchor.rel = 'noopener noreferrer';
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
}
