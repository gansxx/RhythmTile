import 'dotenv/config';
import express from 'express';
import type { Request, Response } from 'express';
import dns from 'node:dns/promises';
import net from 'node:net';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';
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
  'lyria-3-clip-preview',
  'lyria-3-pro-preview',
]);

const ALLOWED_GEMINI_SKIN_MODELS = new Set([
  'gemini-4-hydrogen',
  'gemini-3.1-flash-lite',
  'gemini-3.5-flash-lite',
  'gemini-4-neon',
]);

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

function resolveRequestApiKey(req: Request): {
  key: string | null;
  source: 'user-header' | 'env' | 'none';
} {
  const rawHeader = req.header('x-user-gemini-key');
  if (typeof rawHeader === 'string' && !isPlaceholderKey(rawHeader)) {
    return { key: rawHeader.trim(), source: 'user-header' };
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
    if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
    if (a >= 224) return true; // Multicast / reserved
    return false;
  }
  if (family === 6) {
    const lower = ip.toLowerCase();
    if (lower === '::1' || lower === '::') return true;
    if (lower.startsWith('fc') || lower.startsWith('fd')) return true; // Unique local
    if (lower.startsWith('fe8') || lower.startsWith('fe9') || lower.startsWith('fea') || lower.startsWith('feb')) {
      return true; // Link-local
    }
    if (lower.startsWith('::ffff:')) {
      return isPrivateOrBlockedIp(lower.slice('::ffff:'.length));
    }
    return false;
  }
  return true;
}

async function validateOpenAiBaseUrl(rawUrl: string): Promise<{ ok: true; baseUrl: string } | { ok: false; error: string }> {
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
  throw new Error('AI 返回的内容不是有效的皮肤 JSON 结构。');
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '10mb' }));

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
    });
  });

  // 1. Lyria 3 AI Music Generation
  app.post('/api/lyria/generate', async (req: Request, res: Response) => {
    const body = req.body as {
      prompt?: string;
      model?: string;
      styleHint?: string;
      bpmHint?: number;
      durationSec?: number;
      titleHint?: string;
    };

    const prompt = typeof body?.prompt === 'string' ? body.prompt.trim() : '';
    if (!prompt) {
      res.status(400).json({
        error: '请输入音乐创作提示词，或点击“随机 AI 音乐一键生成”。',
        code: 'INVALID_PROMPT',
      });
      return;
    }

    const durationSec =
      typeof body?.durationSec === 'number' && Number.isFinite(body.durationSec)
        ? Math.max(15, Math.min(120, Math.round(body.durationSec)))
        : 30;

    const defaultModelForDuration =
      durationSec > 30 ? 'lyria-3-pro-preview' : 'lyria-3-clip-preview';
    const requestedModel =
      typeof body?.model === 'string' && ALLOWED_LYRIA_MODELS.has(body.model)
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

    const styleLine =
      typeof body?.styleHint === 'string' && body.styleHint.trim()
        ? `Style direction: ${body.styleHint.trim()}. `
        : '';
    const bpmLine =
      typeof body?.bpmHint === 'number' && body.bpmHint >= 70 && body.bpmHint <= 180
        ? `Target tempo around ${Math.round(body.bpmHint)} BPM with clear rhythmic accents suitable for a piano tiles rhythm game. `
        : 'Include clear rhythmic phrasing and melodic dynamics suitable for a rhythm game. ';
    const durationLine = `Target track length: approximately ${durationSec} seconds with a clear intro, rhythmic progression, and natural ending around ${durationSec} seconds. `;

    const fullPrompt = `${durationLine}${styleLine}${bpmLine}${prompt}`;

    try {
      const ai = createBetaGenAiClient(apiKey);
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
        prompt,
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

  // 3. Dynamic External AI Frontend Skin Generator (Gemini OR OpenAI-Compatible API)
  app.post('/api/ai/generate-skin', async (req: Request, res: Response) => {
    const body = req.body as {
      prompt?: string;
      provider?: 'gemini' | 'openai';
      geminiModel?: string;
      openaiBaseUrl?: string;
      openaiModel?: string;
    };

    const userPrompt = typeof body?.prompt === 'string' ? body.prompt.trim().slice(0, 500) : '';
    if (!userPrompt) {
      res.status(400).json({ error: '请输入您想要的界面与方块风格描述。', code: 'INVALID_PROMPT' });
      return;
    }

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
      const timer = setTimeout(() => controller.abort(), 45_000);
      try {
        const upstream = await fetch(endpoint, {
          method: 'POST',
          signal: controller.signal,
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${openaiKey}`,
          },
          body: JSON.stringify({
            model: openaiModel,
            temperature: 0.9,
            response_format: { type: 'json_object' },
            messages: [
              { role: 'system', content: SKIN_JSON_SYSTEM_PROMPT },
              {
                role: 'user',
                content: `Design a bold, structurally distinct GameSkinPack JSON for this player theme request: "${userPrompt}". Change tile geometry, textures, particle shapes, judgment line style, typography, borders, shadows, and procedural backdrop — not just colors.`,
              },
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

    try {
      const ai = createBetaGenAiClient(apiKey);
      const response = await ai.models.generateContent({
        model: geminiModel,
        contents: `Design a bold, structurally distinct GameSkinPack JSON for this player theme request: "${userPrompt}". Transform tile geometry, textures, particle shapes, judgment line style, typography, border radius, shadows, scanlines, and procedural backdrop — not just colors.`,
        config: {
          systemInstruction: SKIN_JSON_SYSTEM_PROMPT,
          responseMimeType: 'application/json',
          temperature: 0.9,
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
      const errorObj = err as { status?: number; message?: string };
      const status = typeof errorObj?.status === 'number' ? errorObj.status : 500;
      const message = errorObj?.message || 'Gemini 风格生成失败';
      res.status(status >= 400 && status < 600 ? status : 502).json({
        error: `Gemini 动态风格生成失败：${message}`,
        code: 'GEMINI_SKIN_ERROR',
      });
    }
  });

  // 4. In-App GitHub Releases Update Checker (https://github.com/gansxx/RhythmTile/releases)
  app.get('/api/updates/check', async (_req: Request, res: Response) => {
    const baseApi = `https://api.github.com/repos/${GITHUB_REPO_OWNER}/${GITHUB_REPO_NAME}`;
    const headers: Record<string, string> = {
      Accept: 'application/vnd.github+json',
      'User-Agent': `RhythmTile-App/${APP_VERSION}`,
    };

    try {
      let resp = await fetch(`${baseApi}/releases/latest`, { headers });
      if (resp.status === 404) {
        // Repo may only have prereleases or no releases yet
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

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Rhythm Tiles server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
