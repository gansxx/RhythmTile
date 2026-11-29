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

function getGeminiApiKey(): string | null {
  const key = process.env.GEMINI_API_KEY?.trim();
  if (!key || key === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return key;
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
    res.json({
      ok: true,
      lyriaConfigured: Boolean(getGeminiApiKey()),
      supportedModels: Array.from(ALLOWED_LYRIA_MODELS),
    });
  });

  app.post('/api/lyria/generate', async (req: Request, res: Response) => {
    const body = req.body as {
      prompt?: string;
      model?: string;
      styleHint?: string;
      bpmHint?: number;
    };

    const prompt = typeof body?.prompt === 'string' ? body.prompt.trim() : '';
    if (!prompt) {
      res.status(400).json({
        error: '请输入音乐创作提示词（例如曲风、乐器与情绪）。',
        code: 'INVALID_PROMPT',
      });
      return;
    }

    const requestedModel =
      typeof body?.model === 'string' && ALLOWED_LYRIA_MODELS.has(body.model)
        ? body.model
        : 'lyria-3-clip-preview';

    const apiKey = getGeminiApiKey();
    if (!apiKey) {
      res.status(503).json({
        error:
          'Google Lyria 接口需要付费 GEMINI_API_KEY。请在 AI Studio 的 Settings > Secrets 面板配置支持 Lyria 的付费密钥后重试；目前您可直接使用本地音乐导入或内置关卡游玩。',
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

    const fullPrompt = `${styleLine}${bpmLine}${prompt}`;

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
          error: 'Lyria 未返回有效音频流，请尝试更换提示词后重试。',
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
        prompt,
      });
    } catch (err: unknown) {
      const errorObj = err as { status?: number; message?: string };
      const status = typeof errorObj?.status === 'number' ? errorObj.status : 500;
      const message = errorObj?.message || 'Lyria 音乐生成失败';

      if (status === 403 || status === 400 || message.includes('API_KEY_INVALID')) {
        res.status(status).json({
          error:
            '当前 GEMINI_API_KEY 无权访问 Lyria 或密钥无效，请在 Settings > Secrets 中检查付费密钥配置。',
          code: 'API_KEY_INVALID',
          details: message,
        });
        return;
      }

      if (status === 429 || message.includes('RESOURCE_EXHAUSTED')) {
        res.status(429).json({
          error:
            'Lyria 模型配额已耗尽或当前密钥未开通付费层级，请在 Settings > Secrets 中切换付费 API Key。',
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
