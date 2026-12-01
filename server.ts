import 'dotenv/config';
import express from 'express';
import type { Request, Response } from 'express';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const IS_PROD = process.env.NODE_ENV === 'production';

const ALLOWED_LYRIA_MODELS = new Set([
  'lyria-3-clip-preview',
  'lyria-3-pro-preview',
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

function createLyriaClient(apiKey: string): GoogleGenAI {
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '10mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    const envInfo = getServerGeminiApiKey();
    res.json({
      ok: true,
      lyriaConfigured: Boolean(envInfo.key),
      envKeyConfigured: Boolean(envInfo.key),
      envKeyName: envInfo.envName,
      supportedModels: Array.from(ALLOWED_LYRIA_MODELS),
    });
  });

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
          '未检测到可用的 Gemini API Key。请在环境 Secrets 中配置 g_api_key / GEMINI_API_KEY，或在“临时 API Key 设置”中传入您的密钥（仅当前会话有效，不留存）。',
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
      const ai = createLyriaClient(apiKey);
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
