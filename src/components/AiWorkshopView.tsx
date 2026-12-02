import { useEffect, useRef, useState } from 'react';
import {
  Check,
  Dices,
  Download,
  Loader2,
  Music2,
  Palette,
  Play,
  RotateCcw,
  Settings,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  AI_CATEGORY_TABS,
  AI_DURATION_OPTIONS,
  AI_PROMPT_TEMPLATES,
  generateRandomAiMusicIdea,
  resolveLyriaModelForDuration,
  type AiDurationSec,
  type AiPromptCategory,
} from '../game/aiPromptLibrary';
import { analyzeAudioBuffer } from '../game/audioAnalyzer';
import { classifyMusicLightweight, MUSIC_CATEGORY_MAP } from '../game/musicTaxonomy';
import { generateProportionalChart } from '../game/rhythmGenerator';
import {
  drawProceduralBackdrop,
  drawSkinHitRing,
  drawSkinJudgmentLine,
  drawSkinParticle,
  drawSkinRhythmTile,
} from '../game/skinCanvasRenderer';
import {
  PIXEL_ARCADE_SKIN,
  SAMPLE_SKIN_PACKS,
  sanitizeGameSkinPack,
  type GameSkinPack,
} from '../game/skinEngine';
import { VISUAL_THEME_LIST } from '../game/themes';
import type {
  AiStyleProviderPrefs,
  RatioScalePreset,
  StageConfig,
  ThemeId,
} from '../game/types';
import {
  classifyMusicWithDecisionModel,
  generateAiSkinPack,
  requestLyriaMusic,
} from '../utils/androidBridge';
import { audioPlayer } from '../utils/audioPlayer';
import { triggerFileDownload } from '../utils/storage';

interface AiWorkshopViewProps {
  initialSubTab?: 'skin' | 'music';
  activeSkin: GameSkinPack;
  customSkins: GameSkinPack[];
  defaultRatioScale: RatioScalePreset;
  aiProviderPrefs: AiStyleProviderPrefs;
  sessionGeminiKey: string;
  sessionOpenAiKey: string;
  hasAndroidGeminiKey: boolean;
  hasAndroidOpenAiKey: boolean;
  envGeminiConfigured: boolean;
  onSelectSkin: (skin: GameSkinPack) => void;
  onResetToTheme: (themeId: ThemeId) => void;
  onAddCustomSkin: (skin: GameSkinPack) => void;
  onDeleteCustomSkin: (skinId: string) => void;
  onAdoptAiTrack: (
    stage: StageConfig,
    audioBuffer: AudioBuffer,
    audioBytes: ArrayBuffer,
    mimeType: string,
    autoPlay: boolean,
  ) => void;
  onGoToSettings: () => void;
}

const SKIN_STYLE_PROMPTS = [
  {
    label: '像素街机 8-Bit',
    prompt:
      '复古 8-Bit 像素街机风格：纯直角0px边框、硬像素阴影、3D像素斜边方块、像素抖动纹理、像素虚线判定线、方块粒子、像素星空与CRT扫描线。',
  },
  {
    label: '赛博矢量终端',
    prompt:
      '黑客赛博矢量终端风格：等宽字体、切角八边形方块、荧光青绿电路板纹理、激光双轨判定线、透视霓虹网格背景与菱形脉冲环。',
  },
  {
    label: '浮世绘版画',
    prompt:
      '和风浮世绘宣纸版画风格：浅暖纸色界面、衬线排版、粗野派实心墨框、斜纹木刻方块纹理、朱砂红重拍提示、水波浪几何背景。',
  },
  {
    label: '糖果波普漫画',
    prompt:
      '明快波普艺术漫画风格：粗黑描边硬阴影、网点半调纹理胶囊方块、琴键判定线、星形彩色粒子、高饱和青黄粉撞色。',
  },
];

function SkinLivePreviewCanvas({ skin }: { skin: GameSkinPack }) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let raf = 0;
    const startMs = performance.now();

    const draw = (nowMs: number) => {
      const t = (nowMs - startMs) / 1000;
      const w = canvas.clientWidth || 320;
      const h = canvas.clientHeight || 220;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.imageSmoothingEnabled = !skin.canvas.pixelateCanvas;

      const beatPulse = Math.pow(Math.max(0, 1 - ((t * 2) % 1) * 2.4), 2);
      ctx.clearRect(0, 0, w, h);

      if (skin.ui.backdropMode !== 'image') {
        drawProceduralBackdrop(ctx, w, h, skin, t, beatPulse);
      } else {
        ctx.fillStyle = skin.ui.canvasBaseColor;
        ctx.fillRect(0, 0, w, h);
      }

      const trackW = Math.min(240, w - 32);
      const trackX = Math.round((w - trackW) * 0.5);
      const judgeY = Math.round(h * 0.78);
      const laneW = trackW / 4;
      const tr = { x: trackX, y: 0, w: trackW, h, judgeY };

      for (let i = 0; i < 4; i++) {
        ctx.fillStyle = i % 2 === 0 ? skin.canvas.trackBg : skin.canvas.trackLaneAltBg;
        ctx.fillRect(trackX + i * laneW, 0, laneW, h);
      }

      ctx.strokeStyle = skin.canvas.laneDivider;
      ctx.lineWidth = skin.canvas.pixelateCanvas ? 2 : 1;
      for (let i = 1; i < 4; i++) {
        const lx = Math.round(trackX + i * laneW) + 0.5;
        ctx.beginPath();
        ctx.moveTo(lx, 0);
        ctx.lineTo(lx, h);
        ctx.stroke();
      }

      ctx.strokeStyle = skin.canvas.trackBorder;
      ctx.lineWidth = 2;
      ctx.strokeRect(trackX, 0, trackW, h);

      drawSkinJudgmentLine(ctx, tr, skin, beatPulse, beatPulse * 0.6, false);

      // Animate 4 sample notes (tap, hold, chord pair)
      const cycle = (t * 0.55) % 1;
      const y1 = ((cycle * (judgeY + 80)) % (judgeY + 80)) - 60;
      const y2 = (((cycle + 0.35) * (judgeY + 80)) % (judgeY + 80)) - 90;
      const y3 = (((cycle + 0.68) * (judgeY + 80)) % (judgeY + 80)) - 60;

      drawSkinRhythmTile(ctx, trackX + 4, y1, laneW - 8, 56, 'tap', '1/2', false, 0, false, skin);
      drawSkinRhythmTile(ctx, trackX + laneW + 4, y2, laneW - 8, 92, 'hold', '2', true, 0.55, false, skin);
      drawSkinRhythmTile(ctx, trackX + laneW * 2 + 4, y3, laneW - 8, 56, 'chord', '1', false, 0, false, skin);
      drawSkinRhythmTile(ctx, trackX + laneW * 3 + 4, y3, laneW - 8, 56, 'chord', '1', false, 0, false, skin);

      // Animated sample hit ring & particles
      const ringProgress = (t * 1.4) % 1;
      const ringX = trackX + laneW * 0.5;
      drawSkinHitRing(
        ctx,
        ringX,
        judgeY,
        10 + ringProgress * 26,
        skin.ui.accentHex,
        2,
        1 - ringProgress,
        skin.canvas.hitRingStyle,
      );
      for (let p = 0; p < 5; p++) {
        const ang = -Math.PI * 0.85 + p * 0.42;
        const dist = ringProgress * 32;
        drawSkinParticle(
          ctx,
          ringX + Math.cos(ang) * dist,
          judgeY + Math.sin(ang) * dist,
          3.2,
          skin.canvas.particleColors[p % 3],
          1 - ringProgress,
          skin.canvas.particleShape,
        );
      }

      raf = requestAnimationFrame(draw);
    };

    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [skin]);

  return (
    <div
      className="relative w-full h-52 overflow-hidden border-solid"
      style={{
        borderRadius: `${skin.ui.borderRadiusPx}px`,
        borderWidth: `${skin.ui.borderWidthPx}px`,
        borderColor: skin.ui.borderColor,
        backgroundColor: skin.ui.canvasBaseColor,
      }}
    >
      {skin.ui.backdropMode === 'image' && skin.ui.backdropUrl && (
        <img
          src={skin.ui.backdropUrl}
          alt={skin.name}
          className="absolute inset-0 w-full h-full object-cover opacity-80"
          style={{ imageRendering: skin.canvas.pixelateCanvas ? 'pixelated' : 'auto' }}
        />
      )}
      <canvas ref={canvasRef} className="relative z-10 block w-full h-full" />
      {skin.canvas.scanlineOpacity > 0.005 && (
        <div
          className="skin-scanlines absolute inset-0 z-20"
          style={{ opacity: skin.canvas.scanlineOpacity }}
        />
      )}
      <div
        className="absolute bottom-2 left-2 z-20 px-2 py-1 text-[10px] font-mono-num"
        style={{
          backgroundColor: skin.ui.surfaceBg,
          color: skin.ui.textPrimary,
          borderRadius: `${Math.min(6, skin.ui.borderRadiusPx)}px`,
        }}
      >
        方块: {skin.canvas.tileShape} · 纹理: {skin.canvas.tileTexture} · 粒子: {skin.canvas.particleShape}
      </div>
    </div>
  );
}

export function AiWorkshopView({
  initialSubTab = 'skin',
  activeSkin,
  customSkins,
  defaultRatioScale,
  aiProviderPrefs,
  sessionGeminiKey,
  sessionOpenAiKey,
  hasAndroidGeminiKey,
  hasAndroidOpenAiKey,
  envGeminiConfigured,
  onSelectSkin,
  onResetToTheme,
  onAddCustomSkin,
  onDeleteCustomSkin,
  onAdoptAiTrack,
  onGoToSettings,
}: AiWorkshopViewProps) {
  const [subTab, setSubTab] = useState<'skin' | 'music'>(initialSubTab);

  // Skin Generator state
  const [skinPrompt, setSkinPrompt] = useState(SKIN_STYLE_PROMPTS[0].prompt);
  const [generatingSkin, setGeneratingSkin] = useState(false);
  const [skinFeedback, setSkinFeedback] = useState<string | null>(null);
  const [skinError, setSkinError] = useState<string | null>(null);
  const skinImportRef = useRef<HTMLInputElement | null>(null);

  // AI Music Generator state
  const [templateCat, setTemplateCat] = useState<AiPromptCategory>('all');
  const [musicTitle, setMusicTitle] = useState(AI_PROMPT_TEMPLATES[0].title);
  const [musicPrompt, setMusicPrompt] = useState(AI_PROMPT_TEMPLATES[0].prompt);
  const [musicBpmHint, setMusicBpmHint] = useState<number>(AI_PROMPT_TEMPLATES[0].bpmHint);
  const [musicDuration, setMusicDuration] = useState<AiDurationSec>(30);
  const [generatingMusic, setGeneratingMusic] = useState(false);
  const [musicStageNote, setMusicStageNote] = useState<string | null>(null);
  const [musicError, setMusicError] = useState<string | null>(null);

  useEffect(() => {
    setSubTab(initialSubTab);
  }, [initialSubTab]);

  const activeProviderReady =
    aiProviderPrefs.provider === 'openai'
      ? Boolean(sessionOpenAiKey.trim() || hasAndroidOpenAiKey)
      : Boolean(sessionGeminiKey.trim() || hasAndroidGeminiKey || envGeminiConfigured);

  const handleGenerateDynamicSkin = async () => {
    if (!skinPrompt.trim()) return;
    setGeneratingSkin(true);
    setSkinError(null);
    setSkinFeedback(null);

    try {
      const resp = await generateAiSkinPack({
        prompt: skinPrompt.trim(),
        provider: aiProviderPrefs.provider,
        geminiModel: aiProviderPrefs.geminiModel,
        openaiBaseUrl: aiProviderPrefs.openaiBaseUrl,
        openaiModel: aiProviderPrefs.openaiModel,
        geminiApiKey: sessionGeminiKey,
        openaiApiKey: sessionOpenAiKey,
      });

      onAddCustomSkin(resp.skin);
      onSelectSkin(resp.skin);
      setSkinFeedback(
        `已通过 ${resp.provider === 'openai' ? 'OpenAI 兼容 API' : 'Gemini'} (${resp.model}) 生成并应用「${resp.skin.name}」结构皮肤！`,
      );
    } catch (err) {
      setSkinError(err instanceof Error ? err.message : 'AI 动态风格生成失败。');
    } finally {
      setGeneratingSkin(false);
    }
  };

  const handleImportSkinJson = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const raw = JSON.parse(text) as unknown;
      const safe = sanitizeGameSkinPack(raw, { id: `skin-import-${Date.now()}` });
      onAddCustomSkin(safe);
      onSelectSkin(safe);
      setSkinFeedback(`已安全校验并导入皮肤「${safe.name}」。`);
      setSkinError(null);
    } catch {
      setSkinError('导入失败：请选择合法的 GameSkinPack JSON 文件。');
    }
  };

  const runLyriaGeneration = async (
    promptText: string,
    titleHint: string,
    bpmHint: number,
    durationSec: AiDurationSec,
    autoPlay: boolean,
  ) => {
    setGeneratingMusic(true);
    setMusicError(null);
    setMusicStageNote(`正在调用 Google Lyria 生成约 ${durationSec} 秒音乐...`);

    try {
      const model = resolveLyriaModelForDuration(durationSec);
      const res = await requestLyriaMusic({
        prompt: promptText,
        model,
        bpmHint,
        durationSec,
        titleHint,
        userApiKey: sessionGeminiKey,
      });

      setMusicStageNote('正在解码音频、提取节拍并自动编谱...');
      let audioBuffer: AudioBuffer;
      let rawBytes: ArrayBuffer;
      let finalMimeType = res.mimeType;
      if (res.kind === 'bytes') {
        const decoded = await audioPlayer.decodeAudioBytes(res.audioBytes, res.mimeType, durationSec);
        audioBuffer = decoded.audioBuffer;
        rawBytes = decoded.rawBytes;
        finalMimeType = decoded.mimeType;
      } else {
        const decoded = await audioPlayer.decodeDataUrl(res.audioDataUrl, durationSec);
        audioBuffer = decoded.audioBuffer;
        rawBytes = decoded.rawBytes;
        finalMimeType = decoded.mimeType;
      }
      void finalMimeType;

      const analysis = analyzeAudioBuffer(audioBuffer);
      const chart = generateProportionalChart(analysis, {
        ratioScale: defaultRatioScale,
        seed: Math.floor(Date.now() % 100000),
      });

      // Attempt Google Decision Model classification cleanly; fallback explicitly to acoustic-lite
      let categoryRes = classifyMusicLightweight({
        title: titleHint,
        prompt: promptText,
        bpm: analysis.detectedBpm,
        features: analysis.features,
      });
      let finalMethod: 'gemini-decision-1' | 'acoustic-lite' = 'acoustic-lite';
      try {
        setMusicStageNote('正在调用 Google Decision Model 自动分类曲风...');
        const dec = await classifyMusicWithDecisionModel({
          title: titleHint,
          prompt: promptText,
          lyrics: res.lyrics,
          bpm: analysis.detectedBpm,
          brightness: analysis.features.brightness,
          bassRatio: analysis.features.bassRatio,
          dynamicRange: analysis.features.dynamicRange,
          averageEnergy: analysis.features.averageEnergy,
          userApiKey: sessionGeminiKey,
        });
        categoryRes = {
          category: dec.category,
          confidence: dec.confidence,
          method: 'acoustic-lite',
        };
        finalMethod = 'gemini-decision-1';
      } catch {
        // Decision Model optional here; keep explicit acoustic-lite label
      }

      const maxPossibleScore = Math.max(2400, chart.tiles.length * 360);
      const newStage: StageConfig = {
        id: `lyria-${Date.now()}-${Math.floor(Math.random() * 999)}`,
        stageNumber: 99,
        title: titleHint.trim().slice(0, 32) || 'AI 原创音律',
        subtitle: `AI 作曲 · ${analysis.detectedBpm} BPM · ${Math.round(analysis.durationSec)}s`,
        composerTag: `Lyria (${res.model})`,
        source: 'lyria',
        difficultyLabel: `AI 原创 · ${defaultRatioScale}x`,
        targetScore: Math.round(maxPossibleScore * 0.62),
        starThresholds: [
          Math.round(maxPossibleScore * 0.35),
          Math.round(maxPossibleScore * 0.62),
          Math.round(maxPossibleScore * 0.85),
        ],
        themeId: analysis.suggestedThemeId,
        ratioScale: defaultRatioScale,
        bpm: analysis.detectedBpm,
        durationSec: analysis.durationSec,
        lyrics: res.lyrics,
        aiPrompt: promptText,
        chart,
        analysis,
        persistedOffline: true,
        category: categoryRes.category,
        categoryConfidence: categoryRes.confidence,
        categoryMethod: finalMethod,
        createdAt: Date.now(),
      };

      onAdoptAiTrack(newStage, audioBuffer, rawBytes, res.mimeType, autoPlay);
      setMusicStageNote(
        `已完成「${newStage.title}」并保存至本地曲库（分类：${MUSIC_CATEGORY_MAP[categoryRes.category].label} · ${finalMethod}）。`,
      );
    } catch (err) {
      setMusicError(err instanceof Error ? err.message : 'AI 音乐生成失败。');
    } finally {
      setGeneratingMusic(false);
    }
  };

  const filteredTemplates =
    templateCat === 'all'
      ? AI_PROMPT_TEMPLATES
      : AI_PROMPT_TEMPLATES.filter((t) => t.category === templateCat);

  return (
    <div
      className="fixed inset-0 z-20 overflow-y-auto pb-24 pt-4 px-3 sm:px-6"
      data-testid="ai-workshop-screen"
    >
      <div className="max-w-3xl mx-auto space-y-4">
        {/* Header & Sub-Tab Switch */}
        <header className="skin-panel p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h1
                className="font-display text-xl sm:text-2xl font-extrabold"
                style={{ color: skinColor(activeSkin, 'textPrimary') }}
              >
                AI 创作工坊
              </h1>
              <p className="text-xs mt-0.5" style={{ color: activeSkin.ui.textMuted }}>
                动态生成全新游戏界面与方块结构风格 · Lyria AI 原创作曲
              </p>
            </div>
            <button
              type="button"
              onClick={onGoToSettings}
              className="skin-btn h-9 px-3 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              style={{
                backgroundColor: activeSkin.ui.surfaceAltBg,
                borderColor: activeSkin.ui.borderColor,
                color: activeSkin.ui.textPrimary,
              }}
            >
              <Settings className="w-3.5 h-3.5" />
              <span>API 设置</span>
            </button>
          </div>

          <div
            className="grid grid-cols-2 p-1 border-solid"
            style={{
              backgroundColor: activeSkin.ui.surfaceAltBg,
              borderColor: activeSkin.ui.borderColor,
              borderWidth: `${activeSkin.ui.borderWidthPx}px`,
              borderRadius: `${Math.min(12, activeSkin.ui.borderRadiusPx)}px`,
            }}
          >
            <button
              type="button"
              data-testid="ai-subtab-skin"
              onClick={() => setSubTab('skin')}
              className="h-10 text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
              style={{
                borderRadius: `${Math.max(0, Math.min(9, activeSkin.ui.borderRadiusPx - 2))}px`,
                backgroundColor: subTab === 'skin' ? activeSkin.ui.accentHex : 'transparent',
                color: subTab === 'skin' ? activeSkin.ui.accentTextHex : activeSkin.ui.textMuted,
              }}
            >
              <Palette className="w-4 h-4" />
              <span>AI 界面与方块风格</span>
            </button>
            <button
              type="button"
              data-testid="ai-subtab-music"
              onClick={() => setSubTab('music')}
              className="h-10 text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
              style={{
                borderRadius: `${Math.max(0, Math.min(9, activeSkin.ui.borderRadiusPx - 2))}px`,
                backgroundColor: subTab === 'music' ? activeSkin.ui.accentHex : 'transparent',
                color: subTab === 'music' ? activeSkin.ui.accentTextHex : activeSkin.ui.textMuted,
              }}
            >
              <Music2 className="w-4 h-4" />
              <span>AI 音乐作曲 (Lyria)</span>
            </button>
          </div>
        </header>

        {/* SUBTAB 1: DYNAMIC AI SKIN STUDIO */}
        {subTab === 'skin' && (
          <div className="space-y-4">
            {/* Live Canvas Preview of Active Skin */}
            <section className="skin-panel p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <div className="text-xs font-bold" style={{ color: activeSkin.ui.accentHex }}>
                    当前生效风格 · {activeSkin.styleTag}
                  </div>
                  <h2
                    className="font-display text-base sm:text-lg font-extrabold"
                    style={{ color: activeSkin.ui.textPrimary }}
                  >
                    {activeSkin.name}
                  </h2>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      const blob = new Blob([JSON.stringify(activeSkin, null, 2)], {
                        type: 'application/json',
                      });
                      triggerFileDownload(blob, `${activeSkin.id}.skin.json`);
                    }}
                    className="skin-btn h-8 px-2.5 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                    style={{
                      backgroundColor: activeSkin.ui.surfaceAltBg,
                      borderColor: activeSkin.ui.borderColor,
                      color: activeSkin.ui.textPrimary,
                    }}
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>导出 JSON</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onResetToTheme('ink-nocturne')}
                    className="skin-btn h-8 px-2.5 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                    style={{
                      backgroundColor: activeSkin.ui.surfaceAltBg,
                      borderColor: activeSkin.ui.borderColor,
                      color: activeSkin.ui.textPrimary,
                    }}
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>恢复默认</span>
                  </button>
                </div>
              </div>

              <SkinLivePreviewCanvas skin={activeSkin} />

              <p className="text-xs" style={{ color: activeSkin.ui.textMuted }}>
                {activeSkin.description}
              </p>
            </section>

            {/* Built-in Structural Sample Showcase (Pixel Arcade 8-Bit Featured!) */}
            <section className="skin-panel p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2
                  className="font-display text-sm sm:text-base font-extrabold"
                  style={{ color: activeSkin.ui.textPrimary }}
                >
                  结构变形皮肤样例（非单纯换色）
                </h2>
                <button
                  type="button"
                  data-testid="quick-apply-pixel-skin"
                  onClick={() => onSelectSkin(PIXEL_ARCADE_SKIN)}
                  className="text-xs font-bold cursor-pointer"
                  style={{ color: activeSkin.ui.accentHex }}
                >
                  一键体验像素街机 →
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                {SAMPLE_SKIN_PACKS.map((sample) => {
                  const selected = activeSkin.id === sample.id;
                  return (
                    <button
                      key={sample.id}
                      type="button"
                      data-testid={`skin-card-${sample.id}`}
                      onClick={() => onSelectSkin(sample)}
                      className="skin-card p-3 text-left transition-transform active:scale-[0.98] cursor-pointer space-y-2"
                      style={{
                        backgroundColor: sample.ui.surfaceBg,
                        borderColor: selected ? activeSkin.ui.accentHex : sample.ui.borderColor,
                        borderRadius: `${sample.ui.borderRadiusPx}px`,
                        borderWidth: `${sample.ui.borderWidthPx}px`,
                        color: sample.ui.textPrimary,
                      }}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="font-display text-sm font-extrabold truncate">
                          {sample.name}
                        </span>
                        {selected && (
                          <Check className="w-4 h-4 shrink-0" style={{ color: sample.ui.accentHex }} />
                        )}
                      </div>
                      <p className="text-[11px] line-clamp-2" style={{ color: sample.ui.textMuted }}>
                        {sample.description}
                      </p>
                      <div className="flex items-center gap-1.5 pt-1">
                        <span
                          className="w-4 h-4 inline-block border"
                          style={{
                            backgroundColor: sample.canvas.tileFillTop,
                            borderColor: sample.canvas.tileBorderColor,
                            borderRadius: sample.canvas.tileShape === 'pixel-bevel' ? '0px' : '4px',
                          }}
                        />
                        <span
                          className="w-4 h-4 inline-block"
                          style={{
                            backgroundColor: sample.ui.accentHex,
                            borderRadius: sample.canvas.tileShape === 'pixel-bevel' ? '0px' : '4px',
                          }}
                        />
                        <span className="text-[10px] font-mono-num" style={{ color: sample.ui.accentHex }}>
                          {sample.canvas.tileShape}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Classic Illustrated Themes Row */}
              <div className="pt-2 border-t border-solid space-y-2" style={{ borderColor: activeSkin.ui.borderColor }}>
                <div className="text-xs font-semibold" style={{ color: activeSkin.ui.textMuted }}>
                  经典插画背景主题：
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {VISUAL_THEME_LIST.map((t) => {
                    const isCurrent = activeSkin.id === `theme-${t.id}`;
                    return (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => onResetToTheme(t.id)}
                        className="skin-btn h-8 px-2.5 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                        style={{
                          backgroundColor: isCurrent
                            ? activeSkin.ui.accentHex
                            : activeSkin.ui.surfaceAltBg,
                          borderColor: isCurrent
                            ? activeSkin.ui.accentHex
                            : activeSkin.ui.borderColor,
                          color: isCurrent ? activeSkin.ui.accentTextHex : activeSkin.ui.textPrimary,
                        }}
                      >
                        <span
                          className="w-2.5 h-2.5 rounded-full"
                          style={{ backgroundColor: t.accentHex }}
                        />
                        <span>{t.name}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </section>

            {/* AI Dynamic Skin Prompt Generator (Gemini OR OpenAI-Compatible API) */}
            <section className="skin-panel p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2
                    className="font-display text-sm sm:text-base font-extrabold"
                    style={{ color: activeSkin.ui.textPrimary }}
                  >
                    AI 生成全新动态前端样式
                  </h2>
                  <p className="text-[11px]" style={{ color: activeSkin.ui.textMuted }}>
                    当前引擎：
                    <strong style={{ color: activeSkin.ui.accentHex }}>
                      {aiProviderPrefs.provider === 'openai'
                        ? `OpenAI 兼容 (${aiProviderPrefs.openaiModel})`
                        : `Gemini (${aiProviderPrefs.geminiModel})`}
                    </strong>
                    {!activeProviderReady && ' · 尚未配置密钥'}
                  </p>
                </div>

                <div>
                  <input
                    ref={skinImportRef}
                    type="file"
                    accept="application/json,.json"
                    className="hidden"
                    onChange={(e) => void handleImportSkinJson(e)}
                  />
                  <button
                    type="button"
                    onClick={() => skinImportRef.current?.click()}
                    className="skin-btn h-8 px-2.5 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                    style={{
                      backgroundColor: activeSkin.ui.surfaceAltBg,
                      borderColor: activeSkin.ui.borderColor,
                      color: activeSkin.ui.textPrimary,
                    }}
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>导入皮肤 JSON</span>
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {SKIN_STYLE_PROMPTS.map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => setSkinPrompt(preset.prompt)}
                    className="skin-btn h-8 px-2.5 text-xs font-semibold cursor-pointer"
                    style={{
                      backgroundColor: activeSkin.ui.surfaceAltBg,
                      borderColor: activeSkin.ui.borderColor,
                      color: activeSkin.ui.textPrimary,
                    }}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>

              <textarea
                rows={3}
                data-testid="skin-prompt-input"
                value={skinPrompt}
                onChange={(e) => setSkinPrompt(e.target.value)}
                placeholder="描述你想要的整体前端美学、方块几何形状、纹理、判定线与粒子效果..."
                className="skin-btn w-full p-3 text-xs sm:text-sm outline-none resize-none"
                style={{
                  backgroundColor: activeSkin.ui.surfaceAltBg,
                  borderColor: activeSkin.ui.borderColor,
                  color: activeSkin.ui.textPrimary,
                }}
              />

              <button
                type="button"
                data-testid="generate-skin-btn"
                disabled={generatingSkin || !skinPrompt.trim()}
                onClick={() => void handleGenerateDynamicSkin()}
                className="skin-accent-btn w-full min-h-[46px] text-sm font-extrabold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
              >
                {generatingSkin ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Sparkles className="w-4 h-4" />
                )}
                <span>{generatingSkin ? 'AI 正在设计结构样式与方块...' : 'AI 生成并立即应用新风格'}</span>
              </button>

              {skinFeedback && (
                <div className="text-xs font-medium" style={{ color: activeSkin.ui.accentHex }}>
                  {skinFeedback}
                </div>
              )}
              {skinError && (
                <div className="text-xs font-medium" style={{ color: '#f87171' }}>
                  {skinError}
                </div>
              )}
            </section>

            {/* User Generated AI Skins Shelf */}
            {customSkins.length > 0 && (
              <section className="skin-panel p-4 space-y-2.5">
                <h3
                  className="font-display text-sm font-extrabold"
                  style={{ color: activeSkin.ui.textPrimary }}
                >
                  我的 AI 定制皮肤 ({customSkins.length})
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {customSkins.map((cs) => {
                    const selected = activeSkin.id === cs.id;
                    return (
                      <div
                        key={cs.id}
                        className="skin-card p-3 flex items-center justify-between gap-2"
                        style={{
                          backgroundColor: activeSkin.ui.surfaceAltBg,
                          borderColor: selected ? activeSkin.ui.accentHex : activeSkin.ui.borderColor,
                        }}
                      >
                        <button
                          type="button"
                          onClick={() => onSelectSkin(cs)}
                          className="min-w-0 flex-1 text-left cursor-pointer"
                        >
                          <div className="text-xs font-bold truncate" style={{ color: activeSkin.ui.textPrimary }}>
                            {cs.name}
                          </div>
                          <div className="text-[11px] truncate" style={{ color: activeSkin.ui.textMuted }}>
                            {cs.canvas.tileShape} · {cs.canvas.tileTexture} · {cs.author}
                          </div>
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteCustomSkin(cs.id)}
                          aria-label={`删除皮肤 ${cs.name}`}
                          className="p-1.5 cursor-pointer"
                          style={{ color: activeSkin.ui.dangerHex }}
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              </section>
            )}
          </div>
        )}

        {/* SUBTAB 2: AI LYRIA MUSIC COMPOSER */}
        {subTab === 'music' && (
          <div className="space-y-4">
            <section className="skin-panel p-4 space-y-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2
                    className="font-display text-base font-extrabold"
                    style={{ color: activeSkin.ui.textPrimary }}
                  >
                    Google Lyria AI 作曲
                  </h2>
                  <p className="text-xs" style={{ color: activeSkin.ui.textMuted }}>
                    生成完成后自动编谱、自动归类并永久保存至本地曲库
                  </p>
                </div>

                <button
                  type="button"
                  disabled={generatingMusic}
                  onClick={() => {
                    const idea = generateRandomAiMusicIdea(musicTitle);
                    setMusicTitle(idea.title);
                    setMusicPrompt(idea.prompt);
                    setMusicBpmHint(idea.bpmHint);
                    void runLyriaGeneration(idea.prompt, idea.title, idea.bpmHint, musicDuration, false);
                  }}
                  className="skin-accent-btn h-10 px-3.5 text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap disabled:opacity-60"
                >
                  <Dices className="w-4 h-4" />
                  <span>随机灵感一键生成</span>
                </button>
              </div>

              {/* Template Category Filter */}
              <div className="flex flex-wrap gap-1.5">
                {AI_CATEGORY_TABS.map((cat) => {
                  const active = templateCat === cat.id;
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => setTemplateCat(cat.id)}
                      className="skin-btn h-8 px-2.5 text-xs font-semibold cursor-pointer"
                      style={{
                        backgroundColor: active ? activeSkin.ui.accentHex : activeSkin.ui.surfaceAltBg,
                        borderColor: active ? activeSkin.ui.accentHex : activeSkin.ui.borderColor,
                        color: active ? activeSkin.ui.accentTextHex : activeSkin.ui.textPrimary,
                      }}
                    >
                      {cat.label}
                    </button>
                  );
                })}
              </div>

              {/* Prompt Templates Grid */}
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {filteredTemplates.slice(0, 6).map((tpl) => {
                  const selected = musicPrompt === tpl.prompt;
                  return (
                    <button
                      key={tpl.id}
                      type="button"
                      onClick={() => {
                        setMusicTitle(tpl.title);
                        setMusicPrompt(tpl.prompt);
                        setMusicBpmHint(tpl.bpmHint);
                        setMusicDuration(tpl.defaultDurationSec);
                      }}
                      className="skin-card p-2.5 text-left cursor-pointer"
                      style={{
                        backgroundColor: activeSkin.ui.surfaceAltBg,
                        borderColor: selected ? activeSkin.ui.accentHex : activeSkin.ui.borderColor,
                      }}
                    >
                      <div className="text-xs font-bold truncate" style={{ color: activeSkin.ui.textPrimary }}>
                        {tpl.title}
                      </div>
                      <div className="text-[10px] font-mono-num mt-0.5" style={{ color: activeSkin.ui.textMuted }}>
                        {tpl.categoryLabel} · {tpl.bpmHint} BPM
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Track Name + Duration Control */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <input
                  type="text"
                  value={musicTitle}
                  onChange={(e) => setMusicTitle(e.target.value)}
                  placeholder="为生成的 AI 曲目命名"
                  maxLength={32}
                  className="skin-btn h-10 px-3 text-xs sm:text-sm outline-none"
                  style={{
                    backgroundColor: activeSkin.ui.surfaceAltBg,
                    borderColor: activeSkin.ui.borderColor,
                    color: activeSkin.ui.textPrimary,
                  }}
                />
                <div className="grid grid-cols-5 gap-1">
                  {AI_DURATION_OPTIONS.map((opt) => {
                    const active = musicDuration === opt.seconds;
                    return (
                      <button
                        key={opt.seconds}
                        type="button"
                        onClick={() => setMusicDuration(opt.seconds)}
                        className="skin-btn h-10 text-[11px] font-mono-num font-bold cursor-pointer"
                        style={{
                          backgroundColor: active ? activeSkin.ui.accentHex : activeSkin.ui.surfaceAltBg,
                          borderColor: active ? activeSkin.ui.accentHex : activeSkin.ui.borderColor,
                          color: active ? activeSkin.ui.accentTextHex : activeSkin.ui.textPrimary,
                        }}
                      >
                        {opt.seconds}s
                      </button>
                    );
                  })}
                </div>
              </div>

              <textarea
                rows={3}
                value={musicPrompt}
                onChange={(e) => setMusicPrompt(e.target.value)}
                placeholder="输入乐器、风格、情绪与节奏提示词..."
                className="skin-btn w-full p-3 text-xs sm:text-sm outline-none resize-none"
                style={{
                  backgroundColor: activeSkin.ui.surfaceAltBg,
                  borderColor: activeSkin.ui.borderColor,
                  color: activeSkin.ui.textPrimary,
                }}
              />

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={generatingMusic || !musicPrompt.trim()}
                  onClick={() =>
                    void runLyriaGeneration(musicPrompt, musicTitle, musicBpmHint, musicDuration, false)
                  }
                  className="skin-btn min-h-[46px] text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                  style={{
                    backgroundColor: activeSkin.ui.surfaceAltBg,
                    borderColor: activeSkin.ui.accentHex,
                    color: activeSkin.ui.accentHex,
                  }}
                >
                  {generatingMusic ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
                  <span>生成并保存到曲库</span>
                </button>

                <button
                  type="button"
                  disabled={generatingMusic || !musicPrompt.trim()}
                  onClick={() =>
                    void runLyriaGeneration(musicPrompt, musicTitle, musicBpmHint, musicDuration, true)
                  }
                  className="skin-accent-btn min-h-[46px] text-xs sm:text-sm font-extrabold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                >
                  {generatingMusic ? <Loader2 className="w-4 h-4 animate-spin" /> : <Play className="w-4 h-4 fill-current" />}
                  <span>生成并立即演奏</span>
                </button>
              </div>

              {musicStageNote && (
                <div className="text-xs font-medium" style={{ color: activeSkin.ui.accentHex }}>
                  {musicStageNote}
                </div>
              )}
              {musicError && (
                <div className="text-xs font-medium" style={{ color: '#f87171' }}>
                  {musicError}
                </div>
              )}
            </section>
          </div>
        )}
      </div>
    </div>
  );
}

function skinColor(skin: GameSkinPack, key: 'textPrimary' | 'textMuted'): string {
  return skin.ui[key];
}
