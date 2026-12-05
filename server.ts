import 'dotenv/config';
import express from 'express';
import type { Request, Response } from 'express';
import dns from 'node:dns/promises';
import http from 'node:http';
import net from 'node:net';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';
import { WebSocketServer } from 'ws';
import { buildStructuredDurationPrompt } from './src/game/aiPromptLibrary';
import { DECISION_CATEGORY_CRITERIA, MUSIC_CATEGORY_MAP } from './src/game/musicTaxonomy';
import { SKIN_JSON_SYSTEM_PROMPT, sanitizeGameSkinPack } from './src/game/skinEngine';
import type { MusicCategoryId } from './src/game/types';
import {
  buildUpdateResultFromGithubRelease,
  GITHUB_REPO_NAME,
  GITHUB_REPO_OWNER,
} from './src/utils/updateChecker';
import { APP_VERSION } from './src/version';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const IS_PROD = process.env.NODE_ENV === 'production';

const ALLOWED_LYRIA_MODELS = new Set([
  'lyria-3.5',
  'lyria-3-clip-preview',
  'lyria-3-pro-preview',
]);

const ALLOWED_GEMINI_SKIN_MODELS = new Set([
  'gemini-4-hydrogen',
  'gemini-3.1-flash-lite',
  'gemini-3.5-flash-lite',
  'gemini-4-neon',
]);

const ALLOWED_GEMINI_IMAGE_MODELS = new Set([
  'gemini-nano-banana-2.1',
  'gemini-3.1-flash-image',
]);

const ALLOWED_IMAGE_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp']);

function isPlaceholderKey(val: string | undefined): boolean {
  if (!val) return true;
  const trimmed = val.trim();
  return !trimmed || trimmed === 'MY_GEMINI_API_KEY';
}

function getServerGeminiApiKey(): { key: string | null; envName: string | null } {
  const candidates: Array<[string, string | undefined]> = [
    ['g_api_key', process.env.g_api_key],
    ['G_API_KEY', process.env.G_API_KEY],
    ['GEMINI_API_KEY', process.env.GEMINI_API_KEY],
  ];
  for (const [envName, raw] of candidates) {
    if (!isPlaceholderKey(raw)) {
      return { key: raw!.trim(), envName };
    }
  }
  return { key: null, envName: null };
}

function resolveRequestApiKey(req: Request, bodyApiKey?: string): {
  key: string | null;
  source: 'user-header' | 'env' | 'none';
} {
  const rawHeader = req.header('x-user-gemini-key');
  if (typeof rawHeader === 'string' && !isPlaceholderKey(rawHeader)) {
    return { key: rawHeader.trim(), source: 'user-header' };
  }
  if (typeof bodyApiKey === 'string' && !isPlaceholderKey(bodyApiKey)) {
    return { key: bodyApiKey.trim(), source: 'user-header' };
  }
  const envResult = getServerGeminiApiKey();
  if (envResult.key) {
    return { key: envResult.key, source: 'env' };
  }
  return { key: null, source: 'none' };
}

function createBetaGenAiClient(apiKey: string): GoogleGenAI {
  return new GoogleGenAI({
    apiKey,
    apiVersion: 'v1beta',
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function isPrivateOrBlockedIp(ip: string): boolean {
  const family = net.isIP(ip);
  if (family === 4) {
    const parts = ip.split('.').map((n) => parseInt(n, 10));
    if (parts.length !== 4 || parts.some((n) => Number.isNaN(n))) return true;
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a >= 224) return true;
    return false;
  }
  if (family === 6) {
    const lower = ip.toLowerCase();
    if (lower === '::1' || lower === '::') return true;
    if (lower.startsWith('fc') || lower.startsWith('fd')) return true;
    if (
      lower.startsWith('fe8') ||
      lower.startsWith('fe9') ||
      lower.startsWith('fea') ||
      lower.startsWith('feb')
    ) {
      return true;
    }
    if (lower.startsWith('::ffff:')) {
      return isPrivateOrBlockedIp(lower.slice('::ffff:'.length));
    }
    return false;
  }
  return true;
}

async function validateOpenAiBaseUrl(
  rawUrl: string,
): Promise<{ ok: true; baseUrl: string } | { ok: false; error: string }> {
  const trimmed = rawUrl.trim().replace(/\/+$/, '');
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { ok: false, error: 'OpenAI 兼容接口地址格式无效，请输入完整的 HTTPS 地址。' };
  }

  if (parsed.protocol !== 'https:') {
    return { ok: false, error: '出于安全限制，OpenAI 兼容接口必须使用 HTTPS 协议。' };
  }
  if (parsed.username || parsed.password) {
    return { ok: false, error: '接口地址不得包含内嵌用户名或密码。' };
  }

  const host = parsed.hostname.toLowerCase();
  if (
    !host ||
    host === 'localhost' ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host.endsWith('.localhost')
  ) {
    return { ok: false, error: '禁止访问本机或内网保留地址。' };
  }

  if (net.isIP(host) !== 0) {
    if (isPrivateOrBlockedIp(host)) {
      return { ok: false, error: '禁止访问私有网段或环回 IP 地址。' };
    }
  } else {
    try {
      const records = await dns.lookup(host, { all: true });
      if (!records.length || records.some((r) => isPrivateOrBlockedIp(r.address))) {
        return { ok: false, error: '目标域名解析至受限私有网络，已被安全策略拦截。' };
      }
    } catch {
      return { ok: false, error: `无法解析外部 API 域名 (${host})，请检查接口地址是否正确。` };
    }
  }

  return { ok: true, baseUrl: `${parsed.origin}${parsed.pathname}`.replace(/\/+$/, '') };
}

function extractJsonObjectText(raw: string): Record<string, unknown> {
  const cleaned = raw
    .trim()
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  try {
    const direct = JSON.parse(cleaned) as unknown;
    if (direct && typeof direct === 'object' && !Array.isArray(direct)) {
      return direct as Record<string, unknown>;
    }
  } catch {
    // Fall through to first {...} extraction
  }

  const start = cleaned.indexOf('{');
  const end = cleaned.lastIndexOf('}');
  if (start >= 0 && end > start) {
    const sliced = cleaned.slice(start, end + 1);
    const parsed = JSON.parse(sliced) as unknown;
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
  }
  throw new Error('AI 返回的内容不是有效的 JSON 结构。');
}

function extractInteractionAudioAndLyrics(interaction: unknown): {
  audioDataBase64: string;
  mimeType: string;
  lyrics: string;
} {
  const obj = interaction as {
    output_audio?: { data?: string; mime_type?: string; mimeType?: string };
    output_text?: string;
    steps?: Array<{
      content?: Array<{
        type?: string;
        data?: string;
        mime_type?: string;
        mimeType?: string;
        text?: string;
      }>;
    }>;
  };

  let audioDataBase64 = obj?.output_audio?.data || '';
  let mimeType = obj?.output_audio?.mime_type || obj?.output_audio?.mimeType || 'audio/mpeg';
  const lyricsParts: string[] = [];

  if (typeof obj?.output_text === 'string' && obj.output_text.trim()) {
    lyricsParts.push(obj.output_text.trim());
  }

  if (Array.isArray(obj?.steps)) {
    for (const step of obj.steps) {
      if (!Array.isArray(step?.content)) continue;
      for (const block of step.content) {
        if (block?.type === 'audio' && block.data && !audioDataBase64) {
          audioDataBase64 = block.data;
          mimeType = block.mime_type || block.mimeType || mimeType;
        } else if (block?.type === 'text' && block.text && lyricsParts.length === 0) {
          lyricsParts.push(block.text.trim());
        }
      }
    }
  }

  return {
    audioDataBase64,
    mimeType,
    lyrics: lyricsParts.join('\n').trim(),
  };
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '25mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    const envInfo = getServerGeminiApiKey();
    res.json({
      ok: true,
      version: APP_VERSION,
      lyriaConfigured: Boolean(envInfo.key),
      envKeyConfigured: Boolean(envInfo.key),
      envKeyName: envInfo.envName,
      supportedModels: Array.from(ALLOWED_LYRIA_MODELS),
      supportedSkinModels: Array.from(ALLOWED_GEMINI_SKIN_MODELS),
      realtimeSupported: true,
    });
  });

  // 1. Lyria 3.5 / Lyria 3 AI Music Generation (supports 30s-240s + multimodal images)
  app.post('/api/lyria/generate', async (req: Request, res: Response) => {
    const body = req.body as {
      prompt?: string;
      model?: string;
      styleHint?: string;
      bpmHint?: number;
      durationSec?: number;
      titleHint?: string;
      images?: Array<{ mimeType?: string; dataBase64?: string }>;
    };

    const rawImages = Array.isArray(body?.images) ? body.images.slice(0, 4) : [];
    const validImages: Array<{ mimeType: 'image/jpeg' | 'image/png' | 'image/webp'; dataBase64: string }> = [];
    for (const img of rawImages) {
      const mime = typeof img?.mimeType === 'string' ? img.mimeType.trim().toLowerCase() : '';
      const dataB64 = typeof img?.dataBase64 === 'string' ? img.dataBase64.trim() : '';
      if (ALLOWED_IMAGE_MIMES.has(mime) && dataB64.length > 0 && dataB64.length <= 8_000_000) {
        validImages.push({
          mimeType: mime as 'image/jpeg' | 'image/png' | 'image/webp',
          dataBase64: dataB64,
        });
      }
    }

    const prompt = typeof body?.prompt === 'string' ? body.prompt.trim() : '';
    if (!prompt && validImages.length === 0) {
      res.status(400).json({
        error: '请输入音乐创作提示词，或上传灵感图片后再生成。',
        code: 'INVALID_PROMPT',
      });
      return;
    }

    const effectivePrompt =
      prompt ||
      'Compose an expressive rhythm game soundtrack inspired by the atmosphere, colors, and story of these images, with clear beat pulse.';

    const durationSec =
      typeof body?.durationSec === 'number' && Number.isFinite(body.durationSec)
        ? Math.max(15, Math.min(240, Math.round(body.durationSec)))
        : 90;

    const defaultModelForDuration =
      validImages.length > 0 || durationSec > 30 ? 'lyria-3.5' : 'lyria-3-clip-preview';
    const requestedModel =
      validImages.length > 0
        ? 'lyria-3.5'
        : typeof body?.model === 'string' && ALLOWED_LYRIA_MODELS.has(body.model)
          ? body.model
          : defaultModelForDuration;

    const { key: apiKey, source: keySource } = resolveRequestApiKey(req);
    if (!apiKey) {
      res.status(503).json({
        error:
          '未检测到可用的 Gemini API Key。请在环境 Secrets 中配置 g_api_key / GEMINI_API_KEY，或在“设置”中传入您的临时密钥。',
        code: 'API_KEY_MISSING',
        model: requestedModel,
      });
      return;
    }

    const fullPrompt = buildStructuredDurationPrompt(
      effectivePrompt,
      durationSec,
      body?.bpmHint,
      body?.styleHint,
    );

    try {
      const ai = createBetaGenAiClient(apiKey);
      const useInteractions = requestedModel === 'lyria-3.5' || validImages.length > 0;

      if (useInteractions) {
        const inputPayload =
          validImages.length > 0
            ? [
                { type: 'text' as const, text: fullPrompt },
                ...validImages.map((img) => ({
                  type: 'image' as const,
                  mime_type: img.mimeType,
                  data: img.dataBase64,
                })),
              ]
            : fullPrompt;

        const interaction = await ai.interactions.create({
          model: 'lyria-3.5',
          input: inputPayload as unknown as string,
        });

        const extracted = extractInteractionAudioAndLyrics(interaction);
        if (!extracted.audioDataBase64) {
          res.status(502).json({
            error: 'Lyria 3.5 未返回有效音频数据，请尝试更换提示词后重试。',
            code: 'EMPTY_AUDIO_STREAM',
            model: 'lyria-3.5',
          });
          return;
        }

        res.json({
          audioDataUrl: `data:${extracted.mimeType};base64,${extracted.audioDataBase64}`,
          mimeType: extracted.mimeType,
          lyrics: extracted.lyrics,
          model: 'lyria-3.5',
          durationSec,
          titleHint: typeof body?.titleHint === 'string' ? body.titleHint.trim() : undefined,
          keySource,
          prompt: effectivePrompt,
        });
        return;
      }

      // Legacy Lyria 3 Clip / Pro SSE fallback
      const response = await ai.models.generateContentStream({
        model: requestedModel,
        contents: fullPrompt,
      });

      const audioChunks: Buffer[] = [];
      let lyrics = '';
      let mimeType = 'audio/mpeg';

      for await (const chunk of response) {
        const parts = chunk.candidates?.[0]?.content?.parts;
        if (!parts) continue;
        for (const part of parts) {
          if (part.inlineData?.data) {
            if (audioChunks.length === 0 && part.inlineData.mimeType) {
              mimeType = part.inlineData.mimeType;
            }
            audioChunks.push(Buffer.from(part.inlineData.data, 'base64'));
          }
          if (part.text) {
            lyrics += part.text;
          }
        }
      }

      if (audioChunks.length === 0) {
        res.status(502).json({
          error: 'Lyria 未返回有效音频流，请尝试更换提示词或缩短时长后重试。',
          code: 'EMPTY_AUDIO_STREAM',
          model: requestedModel,
        });
        return;
      }

      const audioBase64 = Buffer.concat(audioChunks).toString('base64');
      res.json({
        audioDataUrl: `data:${mimeType};base64,${audioBase64}`,
        mimeType,
        lyrics: lyrics.trim(),
        model: requestedModel,
        durationSec,
        titleHint: typeof body?.titleHint === 'string' ? body.titleHint.trim() : undefined,
        keySource,
        prompt: effectivePrompt,
      });
    } catch (err: unknown) {
      const errorObj = err as { status?: number; message?: string };
      const status = typeof errorObj?.status === 'number' ? errorObj.status : 500;
      const message = errorObj?.message || 'Lyria 音乐生成失败';

      if (status === 403 || status === 400 || message.includes('API_KEY_INVALID')) {
        res.status(status).json({
          error:
            keySource === 'user-header'
              ? '您传入的临时 API Key 无效或无权访问 Lyria 模型，请检查密钥是否正确并已开通付费层级。'
              : '服务端环境变量密钥无效或无权访问 Lyria 模型，请检查 Settings > Secrets 中的 g_api_key 配置。',
          code: 'API_KEY_INVALID',
          details: message,
        });
        return;
      }

      if (status === 429 || message.includes('RESOURCE_EXHAUSTED')) {
        res.status(429).json({
          error:
            'Lyria 模型配额已耗尽或当前密钥未开通付费层级，请检查密钥配额或切换付费 API Key。',
          code: 'RESOURCE_EXHAUSTED',
          details: message,
        });
        return;
      }

      res.status(status >= 400 && status < 600 ? status : 500).json({
        error: `Google Lyria 生成失败：${message}`,
        code: 'LYRIA_ERROR',
      });
    }
  });

  // 1b. Prompt Enhancement (defaults to lowest-tier Gemini model: gemini-3.1-flash-lite)
  app.post('/api/ai/enhance-prompt', async (req: Request, res: Response) => {
    const body = req.body as {
      prompt?: string;
      durationSec?: number;
      bpmHint?: number;
      withLyrics?: boolean;
      userPreference?: string;
    };
    const prompt = typeof body?.prompt === 'string' ? body.prompt.trim().slice(0, 1200) : '';
    if (!prompt) {
      res.status(400).json({ error: '请先输入简短提示词再进行增强。', code: 'INVALID_PROMPT' });
      return;
    }

    const { key: apiKey } = resolveRequestApiKey(req);
    if (!apiKey) {
      res.status(503).json({ error: '未配置 Gemini API Key，无法调用提示词增强。', code: 'API_KEY_MISSING' });
      return;
    }

    const durationSec = Math.max(30, Math.min(240, Math.round(Number(body?.durationSec || 90))));
    const bpmHint = Math.max(70, Math.min(180, Math.round(Number(body?.bpmHint || 120))));
    const withLyrics = Boolean(body?.withLyrics);
    const userPref = typeof body?.userPreference === 'string' ? body.userPreference.trim().slice(0, 400) : '';
    const model = 'gemini-3.1-flash-lite';

    try {
      const ai = createBetaGenAiClient(apiKey);
      const response = await ai.models.generateContent({
        model,
        contents:
          `Expand and polish this rhythm game music prompt for Google Lyria 3.5 (~${durationSec}s, around ${bpmHint} BPM): "${prompt}"` +
          (userPref ? `\nRespect user's saved musical preference profile: ${userPref}` : ''),
        config: {
          systemInstruction: `You are a Google Lyria 3.5 music prompt engineer for a 4-lane piano tiles rhythm game. Enhance the user's idea into a vivid, musically specific prompt with instrumentation, tempo/BPM, rhythmic groove, mood transitions, and structure for ~${durationSec}s. ${
            withLyrics
              ? 'Include structured [Verse 1], [Chorus], [Verse 2], [Bridge] lyrics matching the theme and language of the input.'
              : 'Keep it instrumental with articulate rhythmic accents.'
          } Return ONLY valid JSON: {"enhancedPrompt":"...","suggestedTitle":"Chinese title <=12 chars","suggestedBpm":70..175}`,
          responseMimeType: 'application/json',
          temperature: 0.75,
        },
      });
      const parsed = extractJsonObjectText(response.text || '{}');
      res.json({
        enhancedPrompt:
          typeof parsed.enhancedPrompt === 'string' && parsed.enhancedPrompt.trim()
            ? parsed.enhancedPrompt.trim()
            : prompt,
        suggestedTitle:
          typeof parsed.suggestedTitle === 'string' ? parsed.suggestedTitle.trim().slice(0, 24) : '',
        suggestedBpm:
          typeof parsed.suggestedBpm === 'number' && Number.isFinite(parsed.suggestedBpm)
            ? Math.max(70, Math.min(175, Math.round(parsed.suggestedBpm)))
            : bpmHint,
        model,
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : '提示词增强失败';
      res.status(502).json({ error: `提示词增强失败：${msg}`, code: 'ENHANCE_ERROR' });
    }
  });

  // 1c. Two-Stage Multimodal AI Remix Blueprint (listens to audio + produces Lyria 3.5 prompt)
  app.post('/api/ai/remix-blueprint', async (req: Request, res: Response) => {
    const body = req.body as {
      sourceTitle?: string;
      sourceBpm?: number;
      sourcePrompt?: string;
      sourceLyrics?: string;
      remixDirection?: string;
      targetDurationSec?: number;
      audioBase64?: string;
      audioMimeType?: string;
    };

    const { key: apiKey } = resolveRequestApiKey(req);
    if (!apiKey) {
      res.status(503).json({ error: '未配置 Gemini API Key，无法执行 AI 听音 Remix。', code: 'API_KEY_MISSING' });
      return;
    }

    const sourceTitle = String(body?.sourceTitle || '原曲').slice(0, 60);
    const sourceBpm = Math.max(70, Math.min(180, Math.round(Number(body?.sourceBpm || 120))));
    const remixDirection = String(body?.remixDirection || 'Energetic electronic remix').slice(0, 400);
    const targetDurationSec = Math.max(30, Math.min(240, Math.round(Number(body?.targetDurationSec || 90))));
    const audioB64 = typeof body?.audioBase64 === 'string' ? body.audioBase64.trim() : '';
    const audioMime = typeof body?.audioMimeType === 'string' && body.audioMimeType.trim()
      ? body.audioMimeType.trim()
      : 'audio/wav';
    const usedAudioAnalysis = audioB64.length > 0 && audioB64.length <= 6_000_000;

    const textPrompt = [
      `Analyze the source track ${usedAudioAnalysis ? '(listen closely to the attached audio)' : ''} and compose a detailed Lyria 3.5 Remix prompt.`,
      `Source Title: ${sourceTitle}`,
      `Source BPM: ${sourceBpm}`,
      body?.sourcePrompt ? `Original Prompt: ${String(body.sourcePrompt).slice(0, 400)}` : '',
      body?.sourceLyrics ? `Original Lyrics: ${String(body.sourceLyrics).slice(0, 300)}` : '',
      `Remix Direction: ${remixDirection}`,
      `Target Duration: ~${targetDurationSec}s`,
      `Return ONLY JSON: {"remixPrompt":"detailed Lyria 3.5 prompt preserving recognizable melodic/harmonic DNA while re-imagining arrangement in the remix style","suggestedTitle":"Chinese <=14 chars","suggestedBpm":75..175,"styleSummary":"Chinese <=28 chars"}`,
    ]
      .filter(Boolean)
      .join('\n');

    const parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [
      { text: textPrompt },
    ];
    if (usedAudioAnalysis) {
      parts.push({ inlineData: { mimeType: audioMime, data: audioB64 } });
    }

    const model = 'gemini-3.5-flash-lite';
    try {
      const ai = createBetaGenAiClient(apiKey);
      const response = await ai.models.generateContent({
        model,
        contents: [{ role: 'user', parts }],
        config: {
          systemInstruction: 'You are a master music producer and remix arranger.',
          responseMimeType: 'application/json',
          temperature: 0.8,
        },
      });
      const parsed = extractJsonObjectText(response.text || '{}');
      res.json({
        remixPrompt:
          typeof parsed.remixPrompt === 'string' && parsed.remixPrompt.trim()
            ? parsed.remixPrompt.trim()
            : remixDirection,
        suggestedTitle:
          typeof parsed.suggestedTitle === 'string' && parsed.suggestedTitle.trim()
            ? parsed.suggestedTitle.trim().slice(0, 28)
            : `${sourceTitle} · AI Remix`,
        suggestedBpm:
          typeof parsed.suggestedBpm === 'number' && Number.isFinite(parsed.suggestedBpm)
            ? Math.max(75, Math.min(175, Math.round(parsed.suggestedBpm)))
            : sourceBpm,
        styleSummary:
          typeof parsed.styleSummary === 'string' && parsed.styleSummary.trim()
            ? parsed.styleSummary.trim().slice(0, 40)
            : 'AI 听音重编',
        usedAudioAnalysis,
        model,
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'AI Remix 分析失败';
      res.status(502).json({ error: `AI Remix 分析失败：${msg}`, code: 'REMIX_ANALYSIS_ERROR' });
    }
  });

  // 1d. Rogue Contrasting Style Idea Generator (gemini-3.1-flash-lite)
  app.post('/api/ai/rogue-idea', async (req: Request, res: Response) => {
    const body = req.body as { avoidStyles?: string; depth?: number };
    const { key: apiKey } = resolveRequestApiKey(req);
    if (!apiKey) {
      res.status(503).json({ error: '未配置 Gemini API Key。', code: 'API_KEY_MISSING' });
      return;
    }
    const avoidStyles = String(body?.avoidStyles || '').slice(0, 400);
    const depth = Math.max(1, Math.round(Number(body?.depth || 4)));
    const model = 'gemini-3.1-flash-lite';

    try {
      const ai = createBetaGenAiClient(apiKey);
      const response = await ai.models.generateContent({
        model,
        contents: `Design a fresh contrasting music stage #${depth} distinct from recent styles: [${avoidStyles}]`,
        config: {
          systemInstruction:
            'You are a rhythm game director designing Rogue-like music stages for Lyria 3.5 (~180s). Return ONLY JSON: {"title":"Chinese <=12 chars","prompt":"vivid English Lyria 3.5 prompt with instruments, groove, and dynamic arc","bpmHint":100..168,"styleTag":"Chinese <=8 chars","categoryLabel":"Chinese <=6 chars"}',
          responseMimeType: 'application/json',
          temperature: 0.95,
        },
      });
      const parsed = extractJsonObjectText(response.text || '{}');
      res.json({
        title: typeof parsed.title === 'string' && parsed.title.trim() ? parsed.title.trim() : '幻境新章',
        prompt:
          typeof parsed.prompt === 'string' && parsed.prompt.trim()
            ? parsed.prompt.trim()
            : 'Energetic electro-orchestral fusion with bright piano runs and punchy drums, 140 BPM.',
        bpmHint:
          typeof parsed.bpmHint === 'number' && Number.isFinite(parsed.bpmHint)
            ? Math.max(96, Math.min(170, Math.round(parsed.bpmHint)))
            : 138,
        styleTag: typeof parsed.styleTag === 'string' ? parsed.styleTag.trim() : '新风探索',
        categoryLabel: typeof parsed.categoryLabel === 'string' ? parsed.categoryLabel.trim() : '电子疾速',
        model,
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : '生成 Rogue 风格失败';
      res.status(502).json({ error: msg, code: 'ROGUE_IDEA_ERROR' });
    }
  });

  // 2. Google Decision Model (gemini-decision-1) Automatic Music Categorization
  app.post('/api/ai/classify-music', async (req: Request, res: Response) => {
    const body = req.body as {
      title?: string;
      subtitle?: string;
      prompt?: string;
      lyrics?: string;
      bpm?: number;
      brightness?: number;
      bassRatio?: number;
      dynamicRange?: number;
      averageEnergy?: number;
    };

    const title = typeof body?.title === 'string' ? body.title.trim().slice(0, 120) : '';
    if (!title) {
      res.status(400).json({ error: '缺少曲目名称，无法执行分类。', code: 'INVALID_INPUT' });
      return;
    }

    const { key: apiKey, source: keySource } = resolveRequestApiKey(req);
    if (!apiKey) {
      res.status(503).json({
        error: '未配置 Gemini API Key，无法调用 Google Decision Model。您可以改用“离线轻量分类”或在设置中配置密钥。',
        code: 'API_KEY_MISSING',
      });
      return;
    }

    const summaryLines = [
      `Track Title: ${title}`,
      body?.subtitle ? `Subtitle: ${String(body.subtitle).slice(0, 140)}` : '',
      body?.prompt ? `AI Composition Prompt: ${String(body.prompt).slice(0, 400)}` : '',
      body?.lyrics ? `Lyrics Snippet: ${String(body.lyrics).slice(0, 240)}` : '',
      typeof body?.bpm === 'number' ? `Tempo: ${Math.round(body.bpm)} BPM` : '',
      typeof body?.brightness === 'number' ? `Spectral Brightness: ${body.brightness.toFixed(2)}` : '',
      typeof body?.bassRatio === 'number' ? `Bass Ratio: ${body.bassRatio.toFixed(2)}` : '',
      typeof body?.dynamicRange === 'number' ? `Dynamic Range: ${body.dynamicRange.toFixed(2)}` : '',
      typeof body?.averageEnergy === 'number' ? `Average Energy: ${body.averageEnergy.toFixed(2)}` : '',
    ].filter(Boolean);

    const ENERGY_RUBRIC = [
      'Very calm, slow ballad or serene ambient piece.',
      'Gentle lyrical groove with moderate steady pulse.',
      'Upbeat energetic track with lively rhythmic momentum.',
      'High-speed intense drop, boss theme, or peak arcade energy.',
    ];

    try {
      const decisionsAi = createBetaGenAiClient(apiKey);
      const response = await decisionsAi.decisions.create({
        model: 'gemini-decision-1',
        input: summaryLines.join('\n'),
        questions: {
          music_category: {
            type: 'choice',
            instructions:
              'Classify this rhythm game track into the single best matching musical category.',
            criteria: DECISION_CATEGORY_CRITERIA,
          },
          energy_level: {
            type: 'score',
            instructions: 'Rate the track rhythmic intensity and energy level.',
            criteria: ENERGY_RUBRIC,
          },
        },
      });

      const catAnswer = response.answers?.music_category;
      if (!catAnswer || catAnswer.type !== 'choice' || !(catAnswer.choice in MUSIC_CATEGORY_MAP)) {
        res.status(502).json({
          error: 'Google Decision Model 未返回有效的分类标签，请重试。',
          code: 'INVALID_DECISION_OUTPUT',
        });
        return;
      }

      const category = catAnswer.choice as MusicCategoryId;
      const choiceProb = catAnswer.probabilities?.[category];
      const confidence =
        typeof choiceProb === 'number'
          ? Number(choiceProb.toFixed(3))
          : typeof catAnswer.confidence === 'number'
            ? Number(catAnswer.confidence.toFixed(3))
            : 0.9;

      const energyAnswer = response.answers?.energy_level;
      const energyLevel =
        energyAnswer?.type === 'score' && Number.isFinite(energyAnswer.score)
          ? Number(Math.max(0, Math.min(1, energyAnswer.score / (ENERGY_RUBRIC.length - 1))).toFixed(2))
          : 0.5;

      res.json({
        category,
        categoryLabel: MUSIC_CATEGORY_MAP[category].label,
        confidence,
        energyLevel,
        method: 'gemini-decision-1',
        model: 'gemini-decision-1',
        keySource,
      });
    } catch (err: unknown) {
      const errorObj = err as { status?: number; message?: string };
      const status = typeof errorObj?.status === 'number' ? errorObj.status : 500;
      const message = errorObj?.message || 'Google Decision Model 分类失败';
      res.status(status >= 400 && status < 600 ? status : 502).json({
        error: `Google Decision Model 分类失败：${message}`,
        code: 'DECISION_MODEL_ERROR',
      });
    }
  });

  // 2b. Asynchronous AI User Preference Updater (uses gemini-3.1-flash-lite on Like/Dislike)
  app.post('/api/ai/update-preference', async (req: Request, res: Response) => {
    const body = req.body as {
      currentPreference?: {
        summary?: string;
        likedKeywords?: string[];
        dislikedKeywords?: string[];
      };
      trackTitle?: string;
      trackPrompt?: string;
      trackCategory?: string;
      trackBpm?: number;
      feedback?: 'like' | 'dislike';
      likedTracksSample?: string[];
      dislikedTracksSample?: string[];
    };

    const feedback = body?.feedback === 'dislike' ? 'dislike' : 'like';
    const trackTitle = typeof body?.trackTitle === 'string' ? body.trackTitle.trim().slice(0, 80) : '未命名曲目';
    const { key: apiKey } = resolveRequestApiKey(req);
    if (!apiKey) {
      res.status(503).json({
        error: '未配置 Gemini API Key，无法更新用户偏好档案。',
        code: 'API_KEY_MISSING',
      });
      return;
    }

    const model = 'gemini-3.1-flash-lite';
    const promptLines = [
      `Player clicked "${feedback.toUpperCase()}" on track: "${trackTitle}"`,
      body?.trackCategory ? `Category: ${String(body.trackCategory).slice(0, 40)}` : '',
      typeof body?.trackBpm === 'number' ? `Tempo: ${Math.round(body.trackBpm)} BPM` : '',
      body?.trackPrompt ? `Track Prompt/Description: ${String(body.trackPrompt).slice(0, 320)}` : '',
      body?.currentPreference?.summary
        ? `Existing Preference Summary: ${String(body.currentPreference.summary).slice(0, 400)}`
        : 'Existing Preference Summary: (empty)',
      Array.isArray(body?.likedTracksSample) && body.likedTracksSample.length > 0
        ? `Recent Liked Tracks: ${body.likedTracksSample.slice(0, 8).join(', ')}`
        : '',
      Array.isArray(body?.dislikedTracksSample) && body.dislikedTracksSample.length > 0
        ? `Recent Disliked Tracks: ${body.dislikedTracksSample.slice(0, 8).join(', ')}`
        : '',
    ].filter(Boolean);

    try {
      const ai = createBetaGenAiClient(apiKey);
      const response = await ai.models.generateContent({
        model,
        contents: promptLines.join('\n'),
        config: {
          systemInstruction:
            'You maintain a concise, actionable musical taste profile for a rhythm-game player so future AI music generation matches their tastes. Synthesize the new like/dislike feedback with any existing preference summary. Output ONLY valid JSON: {"summary":"Concise Chinese summary <=180 chars describing preferred genres, instruments, tempo/BPM range, mood, and elements to avoid","likedKeywords":["3-8 short Chinese/English tags"],"dislikedKeywords":["0-6 short tags to avoid"]}',
          responseMimeType: 'application/json',
          temperature: 0.45,
        },
      });
      const parsed = extractJsonObjectText(response.text || '{}');
      const summary =
        typeof parsed.summary === 'string' && parsed.summary.trim()
          ? parsed.summary.trim().slice(0, 500)
          : body?.currentPreference?.summary || '';
      const likedKeywords = Array.isArray(parsed.likedKeywords)
        ? parsed.likedKeywords.filter((x): x is string => typeof x === 'string' && x.trim().length > 0).slice(0, 12)
        : body?.currentPreference?.likedKeywords ?? [];
      const dislikedKeywords = Array.isArray(parsed.dislikedKeywords)
        ? parsed.dislikedKeywords.filter((x): x is string => typeof x === 'string' && x.trim().length > 0).slice(0, 10)
        : body?.currentPreference?.dislikedKeywords ?? [];

      res.json({
        summary,
        likedKeywords,
        dislikedKeywords,
        model,
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : '用户偏好更新失败';
      res.status(502).json({ error: `用户偏好模型更新失败：${msg}`, code: 'PREFERENCE_UPDATE_ERROR' });
    }
  });

  // 3. Dynamic External AI Frontend Skin Generator (supports 2nd-pass refinement & reference images)
  app.post('/api/ai/generate-skin', async (req: Request, res: Response) => {
    const body = req.body as {
      prompt?: string;
      provider?: 'gemini' | 'openai';
      geminiModel?: string;
      openaiBaseUrl?: string;
      openaiModel?: string;
      audioBase64?: string;
      audioMimeType?: string;
      baseSkin?: Record<string, unknown>;
      referenceImages?: Array<{ mimeType?: string; dataBase64?: string }>;
      musicMeta?: {
        title?: string;
        bpm?: number;
        category?: string;
        prompt?: string;
        lyrics?: string;
      };
      energySections?: Array<{
        intensity?: string;
        startRatio?: number;
        endRatio?: number;
        meanEnergy?: number;
      }>;
    };

    const userPrompt = typeof body?.prompt === 'string' ? body.prompt.trim().slice(0, 700) : '';
    const refImages = Array.isArray(body?.referenceImages)
      ? body.referenceImages
          .slice(0, 2)
          .filter(
            (img): img is { mimeType: string; dataBase64: string } =>
              Boolean(
                img &&
                  typeof img.mimeType === 'string' &&
                  ALLOWED_IMAGE_MIMES.has(img.mimeType.trim().toLowerCase()) &&
                  typeof img.dataBase64 === 'string' &&
                  img.dataBase64.trim().length > 16 &&
                  img.dataBase64.length <= 3_500_000,
              ),
          )
      : [];
    const hasBaseSkin = Boolean(body?.baseSkin && typeof body.baseSkin === 'object');
    const hasMusicContext = Boolean(body?.musicMeta || (typeof body?.audioBase64 === 'string' && body.audioBase64));
    if (!userPrompt && !hasMusicContext && refImages.length === 0) {
      res.status(400).json({ error: '请输入您想要的界面与方块风格描述或上传参考图片。', code: 'INVALID_PROMPT' });
      return;
    }

    const contextLines: string[] = [];
    if (body?.musicMeta) {
      contextLines.push(
        `Track: ${body.musicMeta.title || 'Untitled'}, BPM: ${body.musicMeta.bpm || 120}, Category: ${body.musicMeta.category || 'music'}`,
      );
      if (body.musicMeta.prompt) contextLines.push(`Music Prompt: ${String(body.musicMeta.prompt).slice(0, 300)}`);
      if (body.musicMeta.lyrics) contextLines.push(`Lyrics Snippet: ${String(body.musicMeta.lyrics).slice(0, 200)}`);
    }
    if (Array.isArray(body?.energySections) && body.energySections.length > 0) {
      contextLines.push('Detected musical energy sections (align dynamicEffects.sections to these):');
      for (const sec of body.energySections.slice(0, 8)) {
        contextLines.push(
          `- ${sec.intensity || 'groove'} [${Number(sec.startRatio ?? 0).toFixed(2)}..${Number(sec.endRatio ?? 1).toFixed(2)}] energy=${Number(sec.meanEnergy ?? 0.5).toFixed(2)}`,
        );
      }
    }

    let baseSkinSnippet = '';
    if (hasBaseSkin && body.baseSkin) {
      try {
        const clone = JSON.parse(JSON.stringify(body.baseSkin)) as { ui?: { backdropUrl?: string } };
        if (clone.ui?.backdropUrl?.startsWith('data:image/')) {
          clone.ui.backdropUrl = undefined;
        }
        baseSkinSnippet = JSON.stringify(clone).slice(0, 6000);
      } catch {
        baseSkinSnippet = '';
      }
    }

    const designRequestText = hasBaseSkin && baseSkinSnippet
      ? `SECOND-PASS REFINEMENT: You are modifying an EXISTING GameSkinPack JSON based on the user's follow-up adjustment instructions: "${userPrompt || 'Polish colors and dynamic contrast'}". Preserve existing structural fields, name/style continuity, and color harmony unless the adjustment explicitly asks to change them.\n${
          refImages.length > 0 ? 'Also harmonize colors, lighting mood, texture, and typography with the attached reference image(s).\n' : ''
        }\nExisting Skin JSON:\n${baseSkinSnippet}` +
        (contextLines.length > 0 ? `\n\nMusic Analysis Context:\n${contextLines.join('\n')}` : '')
      : `Design a bold, structurally distinct GameSkinPack JSON with segmented dynamicEffects for: "${userPrompt || 'the provided reference image & music track'}". ` +
        `${refImages.length > 0 ? 'Study the attached reference image(s) carefully — extract their dominant color palette, lighting contrast, texture mood, and aesthetic genre to craft this rhythm-game skin! ' : ''}` +
        `Transform tile geometry, textures, particle shapes, judgment line style, typography, border radius, shadows, scanlines, procedural backdrop, AND dynamic opacity breathing & background motion across calm/groove/chorus/drop sections.` +
        (contextLines.length > 0 ? `\n\nMusic Analysis Context:\n${contextLines.join('\n')}` : '');

    const provider: 'gemini' | 'openai' = body?.provider === 'openai' ? 'openai' : 'gemini';

    if (provider === 'openai') {
      const openaiKey = (req.header('x-openai-api-key') || '').trim();
      if (!openaiKey) {
        res.status(400).json({
          error: '未提供 OpenAI 兼容 API Key，请在“设置”中填写后再生成风格。',
          code: 'OPENAI_KEY_MISSING',
        });
        return;
      }

      const rawBaseUrl =
        typeof body?.openaiBaseUrl === 'string' && body.openaiBaseUrl.trim()
          ? body.openaiBaseUrl.trim()
          : 'https://api.openai.com/v1';
      const urlCheck = await validateOpenAiBaseUrl(rawBaseUrl);
      if (!urlCheck.ok) {
        res.status(400).json({ error: urlCheck.error, code: 'INVALID_OPENAI_BASE_URL' });
        return;
      }

      const openaiModel =
        typeof body?.openaiModel === 'string' && body.openaiModel.trim()
          ? body.openaiModel.trim().slice(0, 80)
          : 'gpt-4o-mini';

      const endpoint = urlCheck.baseUrl.endsWith('/chat/completions')
        ? urlCheck.baseUrl
        : `${urlCheck.baseUrl}/chat/completions`;

      const controller = new AbortController();
      req.on('close', () => controller.abort());
      const timer = setTimeout(() => controller.abort(), 50_000);
      try {
        const openAiUserContent =
          refImages.length > 0
            ? [
                { type: 'text', text: designRequestText },
                ...refImages.map((img) => ({
                  type: 'image_url',
                  image_url: { url: `data:${img.mimeType.trim()};base64,${img.dataBase64.trim()}` },
                })),
              ]
            : designRequestText;

        const upstream = await fetch(endpoint, {
          method: 'POST',
          signal: controller.signal,
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${openaiKey}`,
          },
          body: JSON.stringify({
            model: openaiModel,
            temperature: hasBaseSkin ? 0.65 : 0.9,
            response_format: { type: 'json_object' },
            messages: [
              { role: 'system', content: SKIN_JSON_SYSTEM_PROMPT },
              { role: 'user', content: openAiUserContent },
            ],
          }),
        });

        const rawText = await upstream.text();
        if (!upstream.ok) {
          let detail = rawText.slice(0, 220);
          try {
            const parsedErr = JSON.parse(rawText) as { error?: { message?: string } };
            if (parsedErr?.error?.message) detail = parsedErr.error.message;
          } catch {
            // Keep raw slice
          }
          res.status(upstream.status >= 400 && upstream.status < 600 ? upstream.status : 502).json({
            error: `OpenAI 兼容接口调用失败 (${upstream.status})：${detail}`,
            code: 'OPENAI_UPSTREAM_ERROR',
          });
          return;
        }

        const parsedEnvelope = JSON.parse(rawText) as {
          choices?: Array<{ message?: { content?: string } }>;
        };
        const content = parsedEnvelope.choices?.[0]?.message?.content;
        if (typeof content !== 'string' || !content.trim()) {
          res.status(502).json({ error: '外部 OpenAI 接口未返回有效文本内容。', code: 'EMPTY_RESPONSE' });
          return;
        }

        const rawSkinObj = extractJsonObjectText(content);
        const skin = sanitizeGameSkinPack(rawSkinObj, {
          id: `skin-openai-${Date.now()}`,
          author: 'openai',
        });

        res.json({
          skin,
          provider: 'openai',
          model: openaiModel,
        });
        return;
      } catch (err: unknown) {
        if (res.headersSent) return;
        const msg = err instanceof Error ? err.message : '请求失败';
        res.status(502).json({
          error: `调用 OpenAI 兼容接口失败：${msg}`,
          code: 'OPENAI_REQUEST_FAILED',
        });
        return;
      } finally {
        clearTimeout(timer);
      }
    }

    // Provider === 'gemini'
    const { key: apiKey, source: keySource } = resolveRequestApiKey(req);
    if (!apiKey) {
      res.status(503).json({
        error: '未检测到可用的 Gemini API Key。请在“设置”中填入 Gemini Key，或切换为 OpenAI 兼容 API。',
        code: 'API_KEY_MISSING',
      });
      return;
    }

    const geminiModel =
      typeof body?.geminiModel === 'string' && ALLOWED_GEMINI_SKIN_MODELS.has(body.geminiModel)
        ? body.geminiModel
        : 'gemini-4-hydrogen';

    const userParts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [
      { text: designRequestText },
    ];
    for (const img of refImages) {
      userParts.push({
        inlineData: {
          mimeType: img.mimeType.trim().toLowerCase(),
          data: img.dataBase64.trim(),
        },
      });
    }
    if (typeof body?.audioBase64 === 'string' && body.audioBase64.trim() && body.audioBase64.length <= 6_000_000) {
      userParts.push({
        inlineData: {
          mimeType: body.audioMimeType?.trim() || 'audio/wav',
          data: body.audioBase64.trim(),
        },
      });
    }

    try {
      const ai = createBetaGenAiClient(apiKey);
      const response = await ai.models.generateContent({
        model: geminiModel,
        contents: [{ role: 'user', parts: userParts }],
        config: {
          systemInstruction: SKIN_JSON_SYSTEM_PROMPT,
          responseMimeType: 'application/json',
          temperature: hasBaseSkin ? 0.65 : 0.9,
        },
      });

      const text = response.text;
      if (!text || !text.trim()) {
        res.status(502).json({ error: 'Gemini 未返回皮肤 JSON 数据，请重试。', code: 'EMPTY_RESPONSE' });
        return;
      }

      const rawSkinObj = extractJsonObjectText(text);
      const skin = sanitizeGameSkinPack(rawSkinObj, {
        id: `skin-gemini-${Date.now()}`,
        author: 'gemini',
      });

      res.json({
        skin,
        provider: 'gemini',
        model: geminiModel,
        keySource,
      });
    } catch (err: unknown) {
      if (res.headersSent) return;
      const errorObj = err as { status?: number; message?: string };
      const status = typeof errorObj?.status === 'number' ? errorObj.status : 500;
      const message = errorObj?.message || 'Gemini 风格生成失败';
      res.status(status >= 400 && status < 600 ? status : 502).json({
        error: `Gemini 动态风格生成失败：${message}`,
        code: 'GEMINI_SKIN_ERROR',
      });
    }
  });

  // 3b. Opt-in AI Backdrop Image Generator (Nano Banana 2.1 / Gemini 3.1 Flash Image)
  app.post('/api/ai/generate-backdrop-image', async (req: Request, res: Response) => {
    const body = req.body as {
      prompt?: string;
      skinName?: string;
      styleTag?: string;
      palette?: string[];
      model?: string;
      referenceImages?: Array<{ mimeType?: string; dataBase64?: string }>;
    };

    const rawPrompt = typeof body?.prompt === 'string' ? body.prompt.trim().slice(0, 600) : '';
    const refImages = Array.isArray(body?.referenceImages)
      ? body.referenceImages
          .slice(0, 2)
          .filter(
            (img): img is { mimeType: string; dataBase64: string } =>
              Boolean(
                img &&
                  typeof img.mimeType === 'string' &&
                  ALLOWED_IMAGE_MIMES.has(img.mimeType.trim().toLowerCase()) &&
                  typeof img.dataBase64 === 'string' &&
                  img.dataBase64.trim().length > 16 &&
                  img.dataBase64.length <= 3_500_000,
              ),
          )
      : [];

    if (!rawPrompt && refImages.length === 0) {
      res.status(400).json({ error: '请提供背景图像创作描述或参考图。', code: 'INVALID_PROMPT' });
      return;
    }

    const { key: apiKey } = resolveRequestApiKey(req);
    if (!apiKey) {
      res.status(503).json({
        error: '生图模型需要有效的 Gemini API Key，请先在设置中配置。',
        code: 'API_KEY_MISSING',
      });
      return;
    }

    const model =
      typeof body?.model === 'string' && ALLOWED_GEMINI_IMAGE_MODELS.has(body.model)
        ? body.model
        : 'gemini-nano-banana-2.1';

    const paletteText = Array.isArray(body?.palette) && body.palette.length > 0
      ? `Color palette harmony: ${body.palette.slice(0, 4).join(', ')}. `
      : '';
    const backdropPrompt =
      `Atmospheric vertical 9:16 mobile rhythm-game background wallpaper art for theme "${body?.skinName || 'Rhythm Tiles'}" (${body?.styleTag || 'music visual'}). ` +
      `${paletteText}Visual concept: ${rawPrompt || 'Match reference aesthetic'}. ` +
      `Cohesive ambient lighting, dreamy depth, subtle center calm so 4 vertical piano lanes remain readable over it. NO text, NO logos, NO UI buttons, NO watermarks.`;

    const inputItems: Array<
      | { type: 'text'; text: string }
      | { type: 'image'; data: string; mime_type: string }
    > = [{ type: 'text', text: backdropPrompt }];

    for (const img of refImages) {
      inputItems.push({
        type: 'image',
        data: img.dataBase64.trim(),
        mime_type: img.mimeType.trim().toLowerCase(),
      });
    }

    const controller = new AbortController();
    req.on('close', () => controller.abort());
    const timer = setTimeout(() => controller.abort(), 75_000);

    try {
      const upstream = await fetch('https://generativelanguage.googleapis.com/v1beta/interactions', {
        method: 'POST',
        signal: controller.signal,
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey,
          'Api-Revision': '2026-05-20',
          'User-Agent': 'aistudio-build',
        },
        body: JSON.stringify({
          model,
          input: inputItems,
          response_format: {
            type: 'image',
            aspect_ratio: '9:16',
            image_size: '1K',
          },
        }),
      });

      const rawText = await upstream.text();
      if (!upstream.ok) {
        let msg = `生图接口返回异常 (${upstream.status})`;
        try {
          const parsedErr = JSON.parse(rawText) as { error?: { message?: string } };
          if (parsedErr?.error?.message) msg = parsedErr.error.message;
        } catch {
          // ignore
        }
        res.status(upstream.status >= 400 && upstream.status < 600 ? upstream.status : 502).json({
          error: `AI 背景生图失败：${msg}`,
          code: 'IMAGE_GEN_ERROR',
        });
        return;
      }

      const data = JSON.parse(rawText) as {
        output_image?: { data?: string; mime_type?: string; mimeType?: string };
        outputs?: Array<{
          type?: string;
          data?: string;
          mime_type?: string;
          mimeType?: string;
          inlineData?: { data?: string; mimeType?: string };
        }>;
        steps?: Array<{
          type?: string;
          content?: Array<{
            type?: string;
            data?: string;
            mime_type?: string;
            mimeType?: string;
            inlineData?: { data?: string; mimeType?: string };
          }>;
        }>;
        candidates?: Array<{
          content?: {
            parts?: Array<{
              inlineData?: { data?: string; mimeType?: string };
              inline_data?: { data?: string; mime_type?: string };
            }>;
          };
        }>;
      };
      let outData = data.output_image?.data || '';
      let outMime = data.output_image?.mime_type || data.output_image?.mimeType || 'image/png';

      if (!outData && Array.isArray(data.outputs)) {
        for (const item of data.outputs) {
          if (item?.type === 'image' && item?.data) {
            outData = item.data;
            outMime = item.mime_type || item.mimeType || 'image/png';
          } else if (item?.inlineData?.data) {
            outData = item.inlineData.data;
            outMime = item.inlineData.mimeType || 'image/png';
          }
        }
      }

      if (!outData && Array.isArray(data.steps)) {
        for (const step of data.steps) {
          if (!Array.isArray(step?.content)) continue;
          for (const block of step.content) {
            if (block?.type === 'image' && block?.data) {
              outData = block.data;
              outMime = block.mime_type || block.mimeType || 'image/png';
            } else if (block?.inlineData?.data) {
              outData = block.inlineData.data;
              outMime = block.inlineData.mimeType || 'image/png';
            }
          }
        }
      }

      if (!outData && Array.isArray(data.candidates)) {
        for (const cand of data.candidates) {
          const parts = cand?.content?.parts;
          if (!Array.isArray(parts)) continue;
          for (const part of parts) {
            const inline = part?.inlineData;
            const inlineSnake = part?.inline_data;
            if (inline?.data) {
              outData = inline.data;
              outMime = inline.mimeType || 'image/png';
            } else if (inlineSnake?.data) {
              outData = inlineSnake.data;
              outMime = inlineSnake.mime_type || 'image/png';
            }
          }
        }
      }

      if (!outData) {
        res.status(502).json({ error: '生图模型未返回图像数据，请重试。', code: 'EMPTY_IMAGE' });
        return;
      }

      res.json({
        imageBase64: outData,
        mimeType: outMime,
        model,
      });
    } catch (err: unknown) {
      if (res.headersSent) return;
      const msg = err instanceof Error ? err.message : '请求失败';
      res.status(502).json({ error: `AI 背景生图失败：${msg}`, code: 'IMAGE_GEN_FAILED' });
    } finally {
      clearTimeout(timer);
    }
  });

  // 3.5 Text Embedding API (gemini-embedding-001) for Song Vector Search
  app.post('/api/ai/embed-text', async (req: Request, res: Response) => {
    const { key: apiKey } = resolveRequestApiKey(req);
    if (!apiKey) {
      res.status(401).json({ error: '未配置 Gemini API Key，无法调用嵌入模型。' });
      return;
    }
    const rawBody = (req.body ?? {}) as {
      text?: unknown;
      model?: unknown;
      outputDimensionality?: unknown;
    };
    const text = typeof rawBody.text === 'string' ? rawBody.text.trim().slice(0, 4000) : '';
    if (!text) {
      res.status(400).json({ error: '嵌入文本不能为空。' });
      return;
    }
    const model =
      typeof rawBody.model === 'string' && rawBody.model.trim()
        ? rawBody.model.trim()
        : 'gemini-embedding-001';
    const rawDim = Number(rawBody.outputDimensionality);
    const outputDimensionality =
      Number.isFinite(rawDim) && rawDim >= 128 && rawDim <= 3072 ? Math.round(rawDim) : 256;

    const controller = new AbortController();
    req.on('close', () => controller.abort());
    const timer = setTimeout(() => controller.abort(), 30_000);

    try {
      const upstream = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:embedContent`,
        {
          method: 'POST',
          signal: controller.signal,
          headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': apiKey,
            'User-Agent': 'aistudio-build',
          },
          body: JSON.stringify({
            model: `models/${model}`,
            content: { parts: [{ text }] },
            outputDimensionality,
          }),
        },
      );

      const rawText = await upstream.text();
      if (!upstream.ok) {
        let msg = `嵌入模型返回异常 (${upstream.status})`;
        try {
          const parsedErr = JSON.parse(rawText) as { error?: { message?: string } };
          if (parsedErr?.error?.message) msg = parsedErr.error.message;
        } catch {
          // ignore
        }
        res.status(upstream.status >= 400 && upstream.status < 600 ? upstream.status : 502).json({
          error: `嵌入计算失败：${msg}`,
        });
        return;
      }

      const data = JSON.parse(rawText) as { embedding?: { values?: number[] } };
      const values = data?.embedding?.values;
      if (!Array.isArray(values) || values.length === 0) {
        res.status(502).json({ error: '嵌入模型未返回有效向量。', code: 'EMPTY_EMBEDDING' });
        return;
      }

      res.json({
        embedding: values,
        model,
        dimensions: values.length,
      });
    } catch (err: unknown) {
      if (res.headersSent) return;
      const msg = err instanceof Error ? err.message : '请求失败';
      res.status(502).json({ error: `嵌入计算失败：${msg}` });
    } finally {
      clearTimeout(timer);
    }
  });

  // 4. In-App GitHub Releases Update Checker
  app.get('/api/updates/check', async (_req: Request, res: Response) => {
    const baseApi = `https://api.github.com/repos/${GITHUB_REPO_OWNER}/${GITHUB_REPO_NAME}`;
    const headers: Record<string, string> = {
      Accept: 'application/vnd.github+json',
      'User-Agent': `RhythmTile-App/${APP_VERSION}`,
    };

    try {
      const resp = await fetch(`${baseApi}/releases/latest`, { headers });
      if (resp.status === 404) {
        const listResp = await fetch(`${baseApi}/releases?per_page=1`, { headers });
        if (listResp.ok) {
          const list = (await listResp.json()) as Array<Record<string, unknown>>;
          const first = Array.isArray(list) && list.length > 0 ? list[0] : null;
          res.json(buildUpdateResultFromGithubRelease(first, APP_VERSION));
          return;
        }
        res.json(buildUpdateResultFromGithubRelease(null, APP_VERSION));
        return;
      }

      if (!resp.ok) {
        res.status(resp.status).json({
          error: `无法连接 GitHub Releases（HTTP ${resp.status}），请稍后重试。`,
          code: 'GITHUB_API_ERROR',
        });
        return;
      }

      const release = (await resp.json()) as Record<string, unknown>;
      res.json(buildUpdateResultFromGithubRelease(release, APP_VERSION));
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : '网络请求失败';
      res.status(502).json({
        error: `检查 GitHub 更新失败：${msg}`,
        code: 'UPDATE_CHECK_FAILED',
      });
    }
  });

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      const indexPath = path.join(distDir, 'index.html');
      if (fs.existsSync(indexPath)) {
        res.sendFile(indexPath);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  const server = http.createServer(app);

  // 5. Lyria RealTime WebSocket Proxy (/ws/lyria-realtime)
  const wss = new WebSocketServer({ noServer: true });
  server.on('upgrade', (request, socket, head) => {
    const pathname = (request.url || '').split('?')[0];
    if (pathname === '/ws/lyria-realtime') {
      wss.handleUpgrade(request, socket, head, (ws) => {
        wss.emit('connection', ws, request);
      });
    } else {
      // Let Vite HMR or other upgrade listeners handle non-Lyria paths
      if (IS_PROD) {
        socket.destroy();
      }
    }
  });

  wss.on('connection', (clientWs) => {
    let liveSession: Awaited<ReturnType<GoogleGenAI['live']['music']['connect']>> | null = null;
    let closed = false;

    const sendSafe = (payload: Record<string, unknown>) => {
      if (closed || clientWs.readyState !== 1) return;
      clientWs.send(JSON.stringify(payload));
    };

    clientWs.on('message', async (raw) => {
      let msg: {
        type?: string;
        apiKey?: string;
        weightedPrompts?: Array<{ text: string; weight: number }>;
        config?: Record<string, unknown>;
        resetContext?: boolean;
      };
      try {
        msg = JSON.parse(raw.toString()) as typeof msg;
      } catch {
        return;
      }

      if (msg.type === 'start') {
        const keyFromMsg = typeof msg.apiKey === 'string' && !isPlaceholderKey(msg.apiKey)
          ? msg.apiKey.trim()
          : null;
        const apiKey = keyFromMsg || getServerGeminiApiKey().key;
        if (!apiKey) {
          sendSafe({
            type: 'error',
            code: 'API_KEY_MISSING',
            error: '未检测到可用的 Gemini API Key，无法启动 Lyria RealTime 街机模式。',
          });
          return;
        }

        try {
          const ai = createBetaGenAiClient(apiKey);
          liveSession = await ai.live.music.connect({
            model: 'models/lyria-realtime-exp',
            callbacks: {
              onmessage: (serverMsg) => {
                const chunks = serverMsg.serverContent?.audioChunks;
                if (Array.isArray(chunks)) {
                  for (const ch of chunks) {
                    if (ch?.data) {
                      sendSafe({
                        type: 'audio',
                        data: ch.data,
                        mimeType: ch.mimeType || 'audio/l16;rate=48000;channels=2',
                      });
                    }
                  }
                }
              },
              onerror: (err) => {
                sendSafe({
                  type: 'error',
                  code: 'REALTIME_STREAM_ERROR',
                  error: err instanceof Error ? err.message : 'Lyria RealTime 流异常中断',
                });
              },
              onclose: () => {
                sendSafe({ type: 'closed' });
              },
            },
          });

          const prompts =
            Array.isArray(msg.weightedPrompts) && msg.weightedPrompts.length > 0
              ? msg.weightedPrompts
              : [{ text: 'Energetic electronic rhythm game synthwave', weight: 1.0 }];

          await liveSession.setWeightedPrompts({ weightedPrompts: prompts });
          if (msg.config) {
            await liveSession.setMusicGenerationConfig({
              musicGenerationConfig: msg.config,
            });
          }
          liveSession.play();
          sendSafe({ type: 'ready' });
        } catch (err: unknown) {
          sendSafe({
            type: 'error',
            code: 'REALTIME_CONNECT_FAILED',
            error: `连接 Lyria RealTime 失败：${err instanceof Error ? err.message : '未知错误'}`,
          });
        }
        return;
      }

      if (!liveSession) return;

      try {
        if (msg.type === 'prompts' && Array.isArray(msg.weightedPrompts) && msg.weightedPrompts.length > 0) {
          await liveSession.setWeightedPrompts({ weightedPrompts: msg.weightedPrompts });
        } else if (msg.type === 'config' && msg.config) {
          await liveSession.setMusicGenerationConfig({ musicGenerationConfig: msg.config });
          if (msg.resetContext) {
            liveSession.resetContext();
          }
        } else if (msg.type === 'play') {
          liveSession.play();
        } else if (msg.type === 'pause') {
          liveSession.pause();
        } else if (msg.type === 'stop') {
          liveSession.stop();
        } else if (msg.type === 'resetContext') {
          liveSession.resetContext();
        }
      } catch (err: unknown) {
        sendSafe({
          type: 'error',
          code: 'REALTIME_COMMAND_ERROR',
          error: err instanceof Error ? err.message : '发送实时调优指令失败',
        });
      }
    });

    clientWs.on('close', () => {
      closed = true;
      try {
        liveSession?.stop();
        liveSession?.close();
      } catch {
        // Ignore cleanup errors
      }
      liveSession = null;
    });
  });

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Rhythm Tiles server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
