import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Dices,
  Download,
  Eraser,
  Eye,
  FolderHeart,
  GitBranch,
  Heart,
  Image as ImageIcon,
  ImagePlus,
  Loader2,
  Music2,
  Palette,
  Pencil,
  Play,
  RotateCcw,
  Save,
  Search,
  Settings,
  Sliders,
  Sparkles,
  Trash2,
  Upload,
  Wand2,
  X,
} from 'lucide-react';
import {
  AI_CATEGORY_TABS,
  AI_DURATION_OPTIONS,
  AI_PROMPT_TEMPLATES,
  DEFAULT_AI_DURATION_SEC,
  generateRandomAiMusicIdea,
  type AiDurationSec,
  type AiPromptCategory,
} from '../game/aiPromptLibrary';
import { applyUserPreferenceToPrompt } from '../game/preferenceUtils';
import {
  drawProceduralBackdrop,
  drawSkinHitRing,
  drawSkinJudgmentLine,
  drawSkinParticle,
  drawSkinRhythmTile,
  resolveDynamicSkinFrame,
} from '../game/skinCanvasRenderer';
import {
  PIXEL_ARCADE_SKIN,
  SAMPLE_SKIN_PACKS,
  sanitizeGameSkinPack,
  type GameSkinPack,
  type SkinBackdropImageMotion,
  type SkinSectionIntensity,
} from '../game/skinEngine';
import { VISUAL_THEME_LIST } from '../game/themes';
import type {
  AiStyleProviderPrefs,
  BackgroundMusicJob,
  RatioScalePreset,
  StageConfig,
  ThemeId,
  UserMusicPreference,
} from '../game/types';
import {
  buildAiRemixBlueprint,
  enhanceMusicPrompt,
  generateAiSkinPack,
  generateSkinBackdropImage,
  isAbortError,
  type LyriaImageInput,
} from '../utils/androidBridge';
import { audioPlayer } from '../utils/audioPlayer';
import {
  exportTextFileCrossPlatform,
  saveSkinBackdropImage,
} from '../utils/storage';

export interface StartBgMusicRequest {
  prompt: string;
  titleHint: string;
  bpmHint: number;
  durationSec: AiDurationSec;
  autoPlay: boolean;
  autoGenerateSkin: boolean;
  images?: LyriaImageInput[];
  remixOfId?: string;
  includeUserPreference?: boolean;
}

interface AiWorkshopViewProps {
  initialSubTab?: 'skin' | 'music';
  activeSkin: GameSkinPack;
  customSkins: GameSkinPack[];
  stages: StageConfig[];
  defaultRatioScale: RatioScalePreset;
  aiProviderPrefs: AiStyleProviderPrefs;
  userMusicPreference: UserMusicPreference;
  onSaveUserMusicPreference: (next: UserMusicPreference) => void;
  preferenceSyncing?: boolean;
  backgroundMusicJobs: BackgroundMusicJob[];
  onStartBackgroundMusicGeneration: (req: StartBgMusicRequest) => void;
  onCancelBackgroundMusicJob: (jobId: string) => void;
  onDismissBackgroundMusicJob: (jobId: string) => void;
  onPlayStageById: (stageId: string) => void;
  sessionGeminiKey: string;
  sessionOpenAiKey: string;
  hasAndroidGeminiKey: boolean;
  hasAndroidOpenAiKey: boolean;
  envGeminiConfigured: boolean;
  onSelectSkin: (skin: GameSkinPack) => void;
  onResetToTheme: (themeId: ThemeId) => void;
  onAddCustomSkin: (skin: GameSkinPack) => void;
  onDeleteCustomSkin: (skinId: string) => void;
  onResolveTrackAudioBuffer: (stage: StageConfig) => Promise<AudioBuffer | null>;
  onGoToSettings: () => void;
}

const SKIN_STYLE_PROMPTS = [
  {
    label: '霓虹极光动态',
    prompt:
      '未来霓虹极光动态风格：渐变极光背景随段落流动、轨道与方块支持呼吸透明度脉动、切角荧光方块、激光双轨判定线与菱形粒子特效。',
  },
  {
    label: '像素街机 8-Bit',
    prompt:
      '复古 8-Bit 像素街机风格：纯直角0px边框、硬像素阴影、3D像素斜边方块、像素抖动纹理、像素虚线判定线、方块粒子、像素星空与CRT扫描线。',
  },
  {
    label: '浮世绘版画',
    prompt:
      '和风浮世绘宣纸版画风格：浅暖纸色界面、衬线排版、粗野派实心墨框、斜纹木刻方块纹理、朱砂红重拍提示、水波浪几何背景与段落呼吸变换。',
  },
  {
    label: '糖果波普漫画',
    prompt:
      '明快波普艺术漫画风格：粗黑描边硬阴影、网点半调纹理胶囊方块、琴键判定线、星形彩色粒子、高饱和青黄粉撞色与高潮色相脉冲。',
  },
];

const REMIX_DIRECTION_PRESETS = [
  { label: '赛博电音疾速化', dir: 'Transform into high-energy neon cyberpunk synthwave & future bass with driving four-on-the-floor kick and arpeggio drops.' },
  { label: '国风交响融合', dir: 'Reimagine with Chinese guzheng, bamboo flute, epic taiko drums, and sweeping orchestral strings.' },
  { label: '复古 8-Bit 街机', dir: 'Arrange as a fast-paced retro 8-bit chiptune arcade boss remix with crisp square-wave leads.' },
  { label: '爵士钢琴摇摆', dir: 'Rearrange into an upbeat Tokyo fusion jazz piano trio with walking bass and intricate swing percussion.' },
];

async function compressImageFileToJpeg(file: File): Promise<LyriaImageInput> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('读取图片失败'));
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('解析图片失败'));
    el.src = dataUrl;
  });

  const maxDim = 1024;
  const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
  const w = Math.max(1, Math.round(img.width * scale));
  const h = Math.max(1, Math.round(img.height * scale));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 不可用');
  ctx.drawImage(img, 0, 0, w, h);
  const compressedUrl = canvas.toDataURL('image/jpeg', 0.84);
  const commaIdx = compressedUrl.indexOf(',');
  return {
    mimeType: 'image/jpeg',
    dataBase64: commaIdx >= 0 ? compressedUrl.slice(commaIdx + 1) : compressedUrl,
  };
}

function SkinLivePreviewCanvas({ skin }: { skin: GameSkinPack }) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [previewPhaseLabel, setPreviewPhaseLabel] = useState('GROOVE');

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let raf = 0;
    const startMs = performance.now();
    const intensities: SkinSectionIntensity[] = ['calm', 'groove', 'chorus', 'drop'];
    let lastLabelIdx = -1;

    let backdropImg: HTMLImageElement | null = null;
    let backdropLoaded = false;
    if (skin.ui.backdropMode === 'image' && skin.ui.backdropUrl) {
      backdropImg = new Image();
      backdropImg.onload = () => {
        backdropLoaded = true;
      };
      backdropImg.src = skin.ui.backdropUrl;
    }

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

      const phaseIdx = Math.floor(t / 3) % 4;
      if (phaseIdx !== lastLabelIdx) {
        lastLabelIdx = phaseIdx;
        setPreviewPhaseLabel(intensities[phaseIdx].toUpperCase());
      }

      const beatPulse = Math.pow(Math.max(0, 1 - ((t * 2) % 1) * 2.4), 2);
      const dynFrame = resolveDynamicSkinFrame(
        skin,
        t,
        12,
        intensities[phaseIdx],
        beatPulse,
      );

      ctx.clearRect(0, 0, w, h);

      if (skin.ui.backdropMode === 'image' && backdropImg && backdropLoaded) {
        ctx.fillStyle = skin.ui.canvasBaseColor;
        ctx.fillRect(0, 0, w, h);
        const motion = skin.ui.backdropImageMotion ?? (dynFrame.enabled ? 'ken-burns' : 'none');
        const imgAspect = (backdropImg.width || 1) / Math.max(1, backdropImg.height || 1);
        const viewAspect = w / Math.max(1, h);
        const drawW = imgAspect > viewAspect ? h * imgAspect : w;
        const drawH = imgAspect > viewAspect ? h : w / imgAspect;
        let sc = 1.06;
        let ox = 0;
        let oy = 0;
        if (motion === 'beat-zoom') {
          sc = 1.06 + beatPulse * 0.06;
        } else if (motion === 'parallax-drift') {
          sc = 1.1;
          ox = Math.sin(t * 0.5) * 10;
          oy = Math.cos(t * 0.38) * 7;
        } else if (motion === 'breathing-pan') {
          sc = 1.08 + Math.sin(t * 0.7) * 0.035;
          oy = Math.sin(t * 0.45) * 6;
        } else if (motion === 'ken-burns') {
          sc = 1.1 + Math.sin(t * 0.25) * 0.04;
          ox = Math.sin(t * 0.2) * 8;
          oy = Math.cos(t * 0.15) * 5;
        }
        ctx.save();
        ctx.translate(w * 0.5 + ox, h * 0.5 + oy);
        ctx.scale(sc, sc);
        ctx.drawImage(backdropImg, -drawW * 0.5, -drawH * 0.5, drawW, drawH);
        ctx.restore();
        if (dynFrame.enabled) {
          ctx.save();
          ctx.globalAlpha = 0.28;
          drawProceduralBackdrop(ctx, w, h, skin, t, beatPulse, dynFrame);
          ctx.restore();
        }
      } else if (skin.ui.backdropMode !== 'image' || dynFrame.enabled) {
        drawProceduralBackdrop(ctx, w, h, skin, t, beatPulse, dynFrame);
      } else {
        ctx.fillStyle = skin.ui.canvasBaseColor;
        ctx.fillRect(0, 0, w, h);
      }

      const trackW = Math.min(240, w - 32);
      const trackX = Math.round((w - trackW) * 0.5);
      const judgeY = Math.round(h * 0.78);
      const laneW = trackW / 4;
      const tr = { x: trackX, y: 0, w: trackW, h, judgeY };

      ctx.save();
      ctx.globalAlpha = dynFrame.enabled ? dynFrame.trackOpacity : 1;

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

      const cycle = (t * 0.55) % 1;
      const y1 = ((cycle * (judgeY + 80)) % (judgeY + 80)) - 60;
      const y2 = (((cycle + 0.35) * (judgeY + 80)) % (judgeY + 80)) - 90;
      const y3 = (((cycle + 0.68) * (judgeY + 80)) % (judgeY + 80)) - 60;

      ctx.globalAlpha = dynFrame.enabled ? dynFrame.tileOpacity : 1;
      drawSkinRhythmTile(ctx, trackX + 4, y1, laneW - 8, 56, 'tap', '1/2', false, 0, false, skin);
      drawSkinRhythmTile(ctx, trackX + laneW + 4, y2, laneW - 8, 92, 'hold', '2', true, 0.55, false, skin);
      drawSkinRhythmTile(ctx, trackX + laneW * 2 + 4, y3, laneW - 8, 56, 'chord', '1', false, 0, false, skin);
      drawSkinRhythmTile(ctx, trackX + laneW * 3 + 4, y3, laneW - 8, 56, 'chord', '1', false, 0, false, skin);

      ctx.restore();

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
        方块: {skin.canvas.tileShape} · 纹理: {skin.canvas.tileTexture}
        {skin.dynamicEffects?.enabled ? ` · 动态段落: ${previewPhaseLabel}` : ''}
      </div>
    </div>
  );
}

export function AiWorkshopView({
  initialSubTab = 'skin',
  activeSkin,
  customSkins,
  stages,
  defaultRatioScale,
  aiProviderPrefs,
  userMusicPreference,
  onSaveUserMusicPreference,
  preferenceSyncing = false,
  backgroundMusicJobs,
  onStartBackgroundMusicGeneration,
  onCancelBackgroundMusicJob,
  onDismissBackgroundMusicJob,
  onPlayStageById,
  sessionGeminiKey,
  sessionOpenAiKey,
  hasAndroidGeminiKey,
  hasAndroidOpenAiKey,
  envGeminiConfigured,
  onSelectSkin,
  onResetToTheme,
  onAddCustomSkin,
  onDeleteCustomSkin,
  onResolveTrackAudioBuffer,
  onGoToSettings,
}: AiWorkshopViewProps) {
  const [subTab, setSubTab] = useState<'skin' | 'skin-library' | 'music'>(initialSubTab);

  // Skin library search & AI skin management state
  const [builtinSkinSearch, setBuiltinSkinSearch] = useState('');
  const [customSkinSearch, setCustomSkinSearch] = useState('');
  const [previewCustomSkinId, setPreviewCustomSkinId] = useState<string | null>(
    () => customSkins[0]?.id ?? null,
  );
  const [renamingSkinId, setRenamingSkinId] = useState<string | null>(null);
  const [renamingSkinName, setRenamingSkinName] = useState('');
  const [skinManagerNotice, setSkinManagerNotice] = useState<string | null>(null);

  // Skin Generator + 2nd-pass refinement + reference images state
  const [skinGenMode, setSkinGenMode] = useState<'create' | 'refine'>('create');
  const [refineTargetSkinId, setRefineTargetSkinId] = useState<string>(activeSkin.id);
  const [overwriteRefinedSkin, setOverwriteRefinedSkin] = useState<boolean>(false);
  const [backdropMotion, setBackdropMotion] = useState<SkinBackdropImageMotion>('ken-burns');
  const [skinPrompt, setSkinPrompt] = useState(SKIN_STYLE_PROMPTS[0].prompt);
  const [skinRefImages, setSkinRefImages] = useState<
    Array<LyriaImageInput & { previewUrl: string; name: string }>
  >([]);
  const skinRefImageInputRef = useRef<HTMLInputElement | null>(null);
  const skinAbortRef = useRef<AbortController | null>(null);
  const [generatingSkin, setGeneratingSkin] = useState(false);
  const [skinStatusNote, setSkinStatusNote] = useState<string | null>(null);
  const [skinSlowSec, setSkinSlowSec] = useState<number | null>(null);
  const [skinFeedback, setSkinFeedback] = useState<string | null>(null);
  const [skinError, setSkinError] = useState<string | null>(null);
  const skinImportRef = useRef<HTMLInputElement | null>(null);

  // AI Music Generator state
  const [musicComposeMode, setMusicComposeMode] = useState<'text' | 'remix' | 'image'>('text');
  const [templateCat, setTemplateCat] = useState<AiPromptCategory>('all');
  const [musicTitle, setMusicTitle] = useState(AI_PROMPT_TEMPLATES[0].title);
  const [musicPrompt, setMusicPrompt] = useState(AI_PROMPT_TEMPLATES[0].prompt);
  const [musicBpmHint, setMusicBpmHint] = useState<number>(AI_PROMPT_TEMPLATES[0].bpmHint);
  const [musicDuration, setMusicDuration] = useState<AiDurationSec>(DEFAULT_AI_DURATION_SEC);
  const [autoGenerateSkin, setAutoGenerateSkin] = useState<boolean>(true);
  const [usePreferenceForMusic, setUsePreferenceForMusic] = useState<boolean>(
    userMusicPreference.autoInjectToPrompts,
  );
  const [prefDraft, setPrefDraft] = useState<string>(userMusicPreference.summary);
  const [prefSavedMsg, setPrefSavedMsg] = useState<string | null>(null);
  const [enhanceWithLyrics, setEnhanceWithLyrics] = useState<boolean>(false);
  const [enhancingPrompt, setEnhancingPrompt] = useState<boolean>(false);
  const [enhanceSlowSec, setEnhanceSlowSec] = useState<number | null>(null);
  const enhanceAbortRef = useRef<AbortController | null>(null);
  const [preparingRemix, setPreparingRemix] = useState(false);
  const [remixSlowSec, setRemixSlowSec] = useState<number | null>(null);
  const remixAbortRef = useRef<AbortController | null>(null);
  const [musicStageNote, setMusicStageNote] = useState<string | null>(null);
  const [musicError, setMusicError] = useState<string | null>(null);

  // Image-to-Music state (up to 4 images)
  const imageInputRef = useRef<HTMLInputElement | null>(null);
  const [uploadedImages, setUploadedImages] = useState<
    Array<LyriaImageInput & { previewUrl: string; name: string }>
  >([]);

  // AI Audio Remix state
  const [remixSourceId, setRemixSourceId] = useState<string>(() => stages[0]?.id ?? '');
  const [remixDirection, setRemixDirection] = useState<string>(REMIX_DIRECTION_PRESETS[0].dir);

  useEffect(() => {
    setSubTab(initialSubTab);
  }, [initialSubTab]);

  useEffect(() => {
    setPrefDraft(userMusicPreference.summary);
  }, [userMusicPreference.summary]);

  useEffect(() => {
    if (!remixSourceId && stages[0]?.id) {
      setRemixSourceId(stages[0].id);
    }
  }, [remixSourceId, stages]);

  const allEditableSkins = [...customSkins, ...SAMPLE_SKIN_PACKS];
  const filteredSampleSkins = useMemo(() => {
    const q = builtinSkinSearch.trim().toLowerCase();
    if (!q) return SAMPLE_SKIN_PACKS;
    return SAMPLE_SKIN_PACKS.filter(
      (s) =>
        s.name.toLowerCase().includes(q) ||
        s.styleTag.toLowerCase().includes(q) ||
        s.description.toLowerCase().includes(q),
    );
  }, [builtinSkinSearch]);

  const filteredVisualThemes = useMemo(() => {
    const q = builtinSkinSearch.trim().toLowerCase();
    if (!q) return VISUAL_THEME_LIST;
    return VISUAL_THEME_LIST.filter(
      (t) => t.name.toLowerCase().includes(q) || t.id.toLowerCase().includes(q),
    );
  }, [builtinSkinSearch]);

  const filteredCustomSkins = useMemo(() => {
    const q = customSkinSearch.trim().toLowerCase();
    if (!q) return customSkins;
    return customSkins.filter(
      (s) =>
        s.name.toLowerCase().includes(q) ||
        s.styleTag.toLowerCase().includes(q) ||
        s.description.toLowerCase().includes(q) ||
        s.canvas.tileShape.toLowerCase().includes(q),
    );
  }, [customSkins, customSkinSearch]);

  const previewedCustomSkin = useMemo(() => {
    if (previewCustomSkinId) {
      const hit = customSkins.find((s) => s.id === previewCustomSkinId);
      if (hit) return hit;
    }
    return customSkins[0] ?? activeSkin;
  }, [previewCustomSkinId, customSkins, activeSkin]);

  const refineBaseSkin =
    allEditableSkins.find((s) => s.id === refineTargetSkinId) ?? activeSkin;

  const activeProviderReady =
    aiProviderPrefs.provider === 'openai'
      ? Boolean(sessionOpenAiKey.trim() || hasAndroidOpenAiKey)
      : Boolean(sessionGeminiKey.trim() || hasAndroidGeminiKey || envGeminiConfigured);

  const handleSelectSkinRefImages = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []).slice(0, 2 - skinRefImages.length);
    e.target.value = '';
    if (files.length === 0) return;
    try {
      const compressed = await Promise.all(
        files.map(async (f) => {
          const item = await compressImageFileToJpeg(f);
          return {
            ...item,
            previewUrl: `data:${item.mimeType};base64,${item.dataBase64}`,
            name: f.name,
          };
        }),
      );
      setSkinRefImages((prev) => [...prev, ...compressed].slice(0, 2));
      setSkinError(null);
    } catch {
      setSkinError('参考图片读取或压缩失败，请选择 JPG / PNG / WebP 图片。');
    }
  };

  const handleGenerateDynamicSkin = async () => {
    const isRefine = skinGenMode === 'refine';
    if (!skinPrompt.trim() && skinRefImages.length === 0) {
      setSkinError('请输入风格描述（或调整要求），或者上传参考图片。');
      return;
    }

    const controller = new AbortController();
    skinAbortRef.current = controller;
    setGeneratingSkin(true);
    setSkinSlowSec(null);
    setSkinError(null);
    setSkinFeedback(null);
    setSkinStatusNote(
      isRefine
        ? `正在基于「${refineBaseSkin.name}」执行 2 次微调...`
        : '正在调用 AI 设计分段动态皮肤结构与视觉配色...',
    );

    try {
      const refPayload = skinRefImages.map(({ mimeType, dataBase64 }) => ({
        mimeType,
        dataBase64,
      }));
      const resp = await generateAiSkinPack(
        {
          prompt: skinPrompt.trim(),
          provider: aiProviderPrefs.provider,
          geminiModel: aiProviderPrefs.geminiModel,
          openaiBaseUrl: aiProviderPrefs.openaiBaseUrl,
          openaiModel: aiProviderPrefs.openaiModel,
          geminiApiKey: sessionGeminiKey,
          openaiApiKey: sessionOpenAiKey,
          baseSkin: isRefine ? refineBaseSkin : undefined,
          referenceImages: refPayload.length > 0 ? refPayload : undefined,
        },
        {
          signal: controller.signal,
          slowThresholdMs: 10_000,
          onSlowResponse: (sec) => setSkinSlowSec(sec),
        },
      );

      let finalSkin: GameSkinPack = resp.skin;
      if (isRefine && overwriteRefinedSkin && refineBaseSkin.author !== 'builtin' && refineBaseSkin.author !== 'sample') {
        finalSkin = {
          ...finalSkin,
          id: refineBaseSkin.id,
        };
      }

      // Preserve existing backdrop image on 2nd-pass refine unless image gen produces a new one
      if (
        isRefine &&
        refineBaseSkin.ui.backdropMode === 'image' &&
        refineBaseSkin.ui.backdropUrl &&
        !aiProviderPrefs.enableImageGenForSkins
      ) {
        finalSkin = {
          ...finalSkin,
          ui: {
            ...finalSkin.ui,
            backdropMode: 'image',
            backdropUrl: refineBaseSkin.ui.backdropUrl,
            backdropImageAssetId: refineBaseSkin.ui.backdropImageAssetId,
            backdropImageMotion: refineBaseSkin.ui.backdropImageMotion ?? backdropMotion,
          },
        };
      }

      // Opt-in image generation model (#5 & #9): ONLY runs when explicitly enabled in Settings!
      let generatedBgNote = '';
      if (aiProviderPrefs.enableImageGenForSkins && !controller.signal.aborted) {
        try {
          setSkinSlowSec(null);
          setSkinStatusNote(`正在调用生图模型 (${aiProviderPrefs.geminiImageModel}) 绘制动态壁纸背景...`);
          const bgResp = await generateSkinBackdropImage(
            {
              prompt:
                skinPrompt.trim() ||
                `${finalSkin.name} · ${finalSkin.description}`,
              skinName: finalSkin.name,
              styleTag: finalSkin.styleTag,
              palette: [
                finalSkin.ui.canvasBaseColor,
                finalSkin.ui.accentHex,
                finalSkin.canvas.tileFillTop,
              ],
              model: aiProviderPrefs.geminiImageModel,
              referenceImages: refPayload.length > 0 ? refPayload : undefined,
              userApiKey: sessionGeminiKey,
            },
            {
              signal: controller.signal,
              slowThresholdMs: 10_000,
              onSlowResponse: (sec) => setSkinSlowSec(sec),
            },
          );
          const assetId = `bg-${Date.now()}-${Math.floor(Math.random() * 999)}`;
          await saveSkinBackdropImage(assetId, bgResp.dataUrl, bgResp.mimeType);
          finalSkin = sanitizeGameSkinPack(
            {
              ...finalSkin,
              ui: {
                ...finalSkin.ui,
                backdropMode: 'image',
                backdropUrl: bgResp.dataUrl,
                backdropImageAssetId: assetId,
                backdropImageMotion: backdropMotion,
              },
            },
            { id: finalSkin.id, author: finalSkin.author },
          );
          generatedBgNote = ` + 动态壁纸(${bgResp.model})`;
        } catch (bgErr) {
          if (isAbortError(bgErr)) throw bgErr;
          generatedBgNote = '（生图模型跳过，保留程序化动态背景）';
        }
      }

      onAddCustomSkin(finalSkin);
      onSelectSkin(finalSkin);
      setSkinFeedback(
        `${isRefine ? '2 次微调完成' : '已生成并应用'}「${finalSkin.name}」(${resp.model}${generatedBgNote})！`,
      );
    } catch (err) {
      if (isAbortError(err)) {
        setSkinFeedback('已提前结束样式生成请求。');
      } else {
        setSkinError(err instanceof Error ? err.message : 'AI 动态风格生成失败。');
      }
    } finally {
      skinAbortRef.current = null;
      setGeneratingSkin(false);
      setSkinStatusNote(null);
      setSkinSlowSec(null);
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

  const handleEnhancePrompt = async () => {
    if (!musicPrompt.trim()) return;
    const controller = new AbortController();
    enhanceAbortRef.current = controller;
    setEnhancingPrompt(true);
    setEnhanceSlowSec(null);
    setMusicError(null);
    setMusicStageNote('正在使用最低功耗 Gemini (3.1 Flash-Lite) 优化增强提示词...');
    try {
      const res = await enhanceMusicPrompt(
        {
          prompt: musicPrompt.trim(),
          durationSec: musicDuration,
          bpmHint: musicBpmHint,
          withLyrics: enhanceWithLyrics,
          userPreference: usePreferenceForMusic ? userMusicPreference.summary : '',
          userApiKey: sessionGeminiKey,
        },
        {
          signal: controller.signal,
          slowThresholdMs: 10_000,
          onSlowResponse: (sec) => setEnhanceSlowSec(sec),
        },
      );
      setMusicPrompt(res.enhancedPrompt);
      if (res.suggestedTitle) setMusicTitle(res.suggestedTitle);
      if (res.suggestedBpm) setMusicBpmHint(res.suggestedBpm);
      setMusicStageNote(`提示词已由 ${res.model} 优化增强！`);
    } catch (err) {
      if (isAbortError(err)) {
        setMusicStageNote('已提前结束提示词增强请求。');
      } else {
        setMusicError(err instanceof Error ? err.message : '提示词增强失败。');
      }
    } finally {
      enhanceAbortRef.current = null;
      setEnhancingPrompt(false);
      setEnhanceSlowSec(null);
    }
  };

  const handleSelectImages = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []).slice(0, 4 - uploadedImages.length);
    e.target.value = '';
    if (files.length === 0) return;

    try {
      const compressed = await Promise.all(
        files.map(async (f) => {
          const item = await compressImageFileToJpeg(f);
          return {
            ...item,
            previewUrl: `data:${item.mimeType};base64,${item.dataBase64}`,
            name: f.name,
          };
        }),
      );
      setUploadedImages((prev) => [...prev, ...compressed].slice(0, 4));
      setMusicError(null);
    } catch {
      setMusicError('图片读取或压缩失败，请尝试 JPG / PNG / WebP 图片。');
    }
  };

  const dispatchBackgroundMusic = (
    promptText: string,
    titleHint: string,
    bpmHint: number,
    durationSec: AiDurationSec,
    autoPlay: boolean,
    options?: {
      images?: LyriaImageInput[];
      remixOfId?: string;
    },
  ) => {
    setMusicError(null);
    const effectivePrompt = applyUserPreferenceToPrompt(
      promptText,
      {
        summary: prefDraft.trim() || userMusicPreference.summary,
        autoInjectToPrompts: usePreferenceForMusic,
      },
      usePreferenceForMusic,
    );
    onStartBackgroundMusicGeneration({
      prompt: effectivePrompt,
      titleHint,
      bpmHint,
      durationSec,
      autoPlay,
      autoGenerateSkin,
      images: options?.images,
      remixOfId: options?.remixOfId,
      includeUserPreference: usePreferenceForMusic,
    });
    setMusicStageNote(
      `已提交后台任务「${titleHint || 'AI 原创音律'}」，可自由切换页面或演奏其他曲目，完成后将弹窗提示！`,
    );
  };

  const handleRunAiAudioRemix = async (autoPlay: boolean) => {
    const srcStage = stages.find((s) => s.id === remixSourceId) ?? stages[0];
    if (!srcStage) {
      setMusicError('曲库中暂无可用于 Remix 的曲目。');
      return;
    }

    const controller = new AbortController();
    remixAbortRef.current = controller;
    setPreparingRemix(true);
    setRemixSlowSec(null);
    setMusicError(null);
    setMusicStageNote(`正在解析「${srcStage.title}」的音频与旋律结构...`);

    try {
      const buf = await onResolveTrackAudioBuffer(srcStage);
      const compact = buf ? audioPlayer.encodeAudioBufferToCompactBase64Wav(buf, 40) : null;

      const blueprint = await buildAiRemixBlueprint(
        {
          sourceTitle: srcStage.title,
          sourceBpm: srcStage.bpm,
          sourcePrompt: srcStage.aiPrompt,
          sourceLyrics: srcStage.lyrics,
          remixDirection: remixDirection.trim() || REMIX_DIRECTION_PRESETS[0].dir,
          targetDurationSec: musicDuration,
          audioBase64: compact?.base64,
          audioMimeType: compact?.mimeType,
          userApiKey: sessionGeminiKey,
        },
        {
          signal: controller.signal,
          slowThresholdMs: 10_000,
          onSlowResponse: (sec) => setRemixSlowSec(sec),
        },
      );

      dispatchBackgroundMusic(
        blueprint.remixPrompt,
        blueprint.suggestedTitle || `${srcStage.title} · Remix`,
        blueprint.suggestedBpm || srcStage.bpm,
        musicDuration,
        autoPlay,
        { remixOfId: srcStage.id },
      );
    } catch (err) {
      if (isAbortError(err)) {
        setMusicStageNote('已提前结束 AI Remix 分析。');
      } else {
        setMusicError(err instanceof Error ? err.message : 'AI Remix 失败。');
      }
    } finally {
      remixAbortRef.current = null;
      setPreparingRemix(false);
      setRemixSlowSec(null);
    }
  };

  const filteredTemplates =
    templateCat === 'all'
      ? AI_PROMPT_TEMPLATES
      : AI_PROMPT_TEMPLATES.filter((t) => t.category === templateCat);

  const selectedDurationOpt =
    AI_DURATION_OPTIONS.find((o) => o.seconds === musicDuration) ?? AI_DURATION_OPTIONS[2];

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
                动态特效皮肤模板 · Lyria 3.5 长曲 / 图片作曲 / 听音 Remix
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
            className="grid grid-cols-3 p-1 border-solid gap-1"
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
              className="h-10 px-1 text-[11px] sm:text-sm font-bold inline-flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap"
              style={{
                borderRadius: `${Math.max(0, Math.min(9, activeSkin.ui.borderRadiusPx - 2))}px`,
                backgroundColor: subTab === 'skin' ? activeSkin.ui.accentHex : 'transparent',
                color: subTab === 'skin' ? activeSkin.ui.accentTextHex : activeSkin.ui.textMuted,
              }}
            >
              <Palette className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
              <span>AI 皮肤工坊</span>
            </button>
            <button
              type="button"
              data-testid="ai-subtab-skin-library"
              onClick={() => setSubTab('skin-library')}
              className="h-10 px-1 text-[11px] sm:text-sm font-bold inline-flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap"
              style={{
                borderRadius: `${Math.max(0, Math.min(9, activeSkin.ui.borderRadiusPx - 2))}px`,
                backgroundColor: subTab === 'skin-library' ? activeSkin.ui.accentHex : 'transparent',
                color: subTab === 'skin-library' ? activeSkin.ui.accentTextHex : activeSkin.ui.textMuted,
              }}
            >
              <FolderHeart className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
              <span>皮肤管理 ({customSkins.length})</span>
            </button>
            <button
              type="button"
              data-testid="ai-subtab-music"
              onClick={() => setSubTab('music')}
              className="h-10 px-1 text-[11px] sm:text-sm font-bold inline-flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap"
              style={{
                borderRadius: `${Math.max(0, Math.min(9, activeSkin.ui.borderRadiusPx - 2))}px`,
                backgroundColor: subTab === 'music' ? activeSkin.ui.accentHex : 'transparent',
                color: subTab === 'music' ? activeSkin.ui.accentTextHex : activeSkin.ui.textMuted,
              }}
            >
              <Music2 className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
              <span>Lyria 3.5 作曲</span>
            </button>
          </div>
        </header>

        {/* SUBTAB 1: DYNAMIC AI SKIN STUDIO */}
        {subTab === 'skin' && (
          <div className="space-y-4">
            <section className="skin-panel p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <div className="text-xs font-bold" style={{ color: activeSkin.ui.accentHex }}>
                    当前生效风格 · {activeSkin.styleTag}
                    {activeSkin.dynamicEffects?.enabled ? ' · ✨ 动态特效' : ''}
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
                      exportTextFileCrossPlatform(
                        `${activeSkin.id}.skin.json`,
                        JSON.stringify(activeSkin, null, 2),
                        'application/json;charset=utf-8',
                      );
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

            {/* Built-in Dynamic + Structural Sample Skins */}
            <section className="skin-panel p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2
                  className="font-display text-sm sm:text-base font-extrabold"
                  style={{ color: activeSkin.ui.textPrimary }}
                >
                  皮肤库 · 预设动态效果 &amp; 结构变形皮肤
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

              {/* Skin Library Name Search */}
              <div className="relative">
                <Search
                  className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                  style={{ color: activeSkin.ui.textMuted }}
                />
                <input
                  type="text"
                  data-testid="builtin-skin-search-input"
                  value={builtinSkinSearch}
                  onChange={(e) => setBuiltinSkinSearch(e.target.value)}
                  placeholder="搜索皮肤库名称、风格或描述..."
                  className="skin-btn w-full h-9 pl-8 pr-8 text-xs outline-none"
                  style={{
                    backgroundColor: activeSkin.ui.surfaceAltBg,
                    borderColor: activeSkin.ui.borderColor,
                    color: activeSkin.ui.textPrimary,
                  }}
                />
                {builtinSkinSearch.length > 0 && (
                  <button
                    type="button"
                    aria-label="清空皮肤库搜索"
                    onClick={() => setBuiltinSkinSearch('')}
                    className="absolute right-2 top-1/2 -translate-y-1/2 p-1 cursor-pointer opacity-75 hover:opacity-100"
                    style={{ color: activeSkin.ui.textMuted }}
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              {filteredSampleSkins.length === 0 ? (
                <div
                  className="skin-card p-3 text-xs text-center"
                  style={{ backgroundColor: activeSkin.ui.surfaceAltBg, color: activeSkin.ui.textMuted }}
                >
                  未找到匹配的预设皮肤。
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                  {filteredSampleSkins.map((sample) => {
                  const selected = activeSkin.id === sample.id;
                  const isDynamic = Boolean(sample.dynamicEffects?.enabled);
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
                      <div className="flex items-center gap-1.5 pt-1 flex-wrap">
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
                        {isDynamic && (
                          <span
                            className="text-[9px] font-bold px-1.5 py-0.5 ml-auto"
                            style={{
                              backgroundColor: sample.ui.accentHex,
                              color: sample.ui.accentTextHex,
                              borderRadius: '4px',
                            }}
                          >
                            动态特效
                          </span>
                        )}
                      </div>
                    </button>
                  );
                })}
                </div>
              )}

              <div className="pt-2 border-t border-solid space-y-2" style={{ borderColor: activeSkin.ui.borderColor }}>
                <div className="text-xs font-semibold" style={{ color: activeSkin.ui.textMuted }}>
                  经典插画背景主题：
                </div>
                {filteredVisualThemes.length === 0 ? (
                  <div className="text-[11px]" style={{ color: activeSkin.ui.textMuted }}>
                    无匹配的经典插画主题。
                  </div>
                ) : (
                  <div className="flex flex-wrap gap-1.5">
                    {filteredVisualThemes.map((t) => {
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
                )}
              </div>
            </section>

            {/* AI Dynamic Skin Prompt Generator + 2nd-Pass Refinement + Image Ref + Opt-In Image Gen */}
            <section className="skin-panel p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2
                    className="font-display text-sm sm:text-base font-extrabold"
                    style={{ color: activeSkin.ui.textPrimary }}
                  >
                    {skinGenMode === 'refine' ? '对现有风格执行 2 次微调' : 'AI 生成全新分段动态风格'}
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

              {/* Create vs 2nd-Pass Refinement Toggle (#4) */}
              <div
                className="grid grid-cols-2 p-1 border-solid"
                style={{
                  backgroundColor: activeSkin.ui.surfaceAltBg,
                  borderColor: activeSkin.ui.borderColor,
                  borderWidth: `${activeSkin.ui.borderWidthPx}px`,
                  borderRadius: `${Math.min(10, activeSkin.ui.borderRadiusPx)}px`,
                }}
              >
                <button
                  type="button"
                  data-testid="skin-mode-create"
                  onClick={() => setSkinGenMode('create')}
                  className="h-8 text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  style={{
                    borderRadius: `${Math.max(0, Math.min(8, activeSkin.ui.borderRadiusPx - 2))}px`,
                    backgroundColor: skinGenMode === 'create' ? activeSkin.ui.accentHex : 'transparent',
                    color: skinGenMode === 'create' ? activeSkin.ui.accentTextHex : activeSkin.ui.textMuted,
                  }}
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>全新生成风格</span>
                </button>
                <button
                  type="button"
                  data-testid="skin-mode-refine"
                  onClick={() => {
                    setSkinGenMode('refine');
                    setRefineTargetSkinId(activeSkin.id);
                    setSkinPrompt('');
                  }}
                  className="h-8 text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  style={{
                    borderRadius: `${Math.max(0, Math.min(8, activeSkin.ui.borderRadiusPx - 2))}px`,
                    backgroundColor: skinGenMode === 'refine' ? activeSkin.ui.accentHex : 'transparent',
                    color: skinGenMode === 'refine' ? activeSkin.ui.accentTextHex : activeSkin.ui.textMuted,
                  }}
                >
                  <Sliders className="w-3.5 h-3.5" />
                  <span>2 次微调现有样式</span>
                </button>
              </div>

              {skinGenMode === 'refine' && (
                <div
                  className="skin-card p-3 space-y-2"
                  style={{ backgroundColor: activeSkin.ui.surfaceAltBg }}
                  data-testid="skin-refine-options"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <label className="text-xs font-semibold shrink-0" style={{ color: activeSkin.ui.textMuted }}>
                      基于现有风格：
                    </label>
                    <select
                      value={refineTargetSkinId}
                      onChange={(e) => setRefineTargetSkinId(e.target.value)}
                      className="skin-btn flex-1 h-8 px-2 text-xs outline-none"
                      style={{
                        backgroundColor: activeSkin.ui.surfaceBg,
                        borderColor: activeSkin.ui.borderColor,
                        color: activeSkin.ui.textPrimary,
                      }}
                    >
                      {customSkins.length > 0 && (
                        <optgroup label="我的定制皮肤">
                          {customSkins.map((cs) => (
                            <option key={cs.id} value={cs.id}>
                              {cs.name}
                            </option>
                          ))}
                        </optgroup>
                      )}
                      <optgroup label="预设动态皮肤">
                        {SAMPLE_SKIN_PACKS.map((sp) => (
                          <option key={sp.id} value={sp.id}>
                            {sp.name}
                          </option>
                        ))}
                      </optgroup>
                    </select>
                  </div>

                  {refineBaseSkin.author !== 'builtin' && refineBaseSkin.author !== 'sample' && (
                    <label className="flex items-center gap-2 text-[11px] cursor-pointer" style={{ color: activeSkin.ui.textMuted }}>
                      <input
                        type="checkbox"
                        checked={overwriteRefinedSkin}
                        onChange={(e) => setOverwriteRefinedSkin(e.target.checked)}
                      />
                      <span>直接覆盖更新原定制皮肤「{refineBaseSkin.name}」（不勾选则另存为新版本）</span>
                    </label>
                  )}
                </div>
              )}

              {/* Image-Reference Skin Generation (#11) */}
              <div
                className="skin-card p-3 space-y-2"
                style={{ backgroundColor: activeSkin.ui.surfaceAltBg }}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-xs" style={{ color: activeSkin.ui.textMuted }}>
                    <strong style={{ color: activeSkin.ui.textPrimary }}>风格参考图片（可选 1~2 张）</strong>
                    <span> · AI 将结合图片色调与质感设计样式</span>
                  </div>
                  <input
                    ref={skinRefImageInputRef}
                    type="file"
                    accept="image/*,.jpg,.jpeg,.png,.webp"
                    multiple
                    className="hidden"
                    onChange={(e) => void handleSelectSkinRefImages(e)}
                  />
                  <button
                    type="button"
                    data-testid="upload-skin-ref-image-btn"
                    disabled={skinRefImages.length >= 2}
                    onClick={() => skinRefImageInputRef.current?.click()}
                    className="skin-btn h-8 px-2.5 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                    style={{
                      backgroundColor: activeSkin.ui.surfaceBg,
                      borderColor: activeSkin.ui.accentHex,
                      color: activeSkin.ui.accentHex,
                    }}
                  >
                    <ImagePlus className="w-3.5 h-3.5" />
                    <span>添加参考图 ({skinRefImages.length}/2)</span>
                  </button>
                </div>

                {skinRefImages.length > 0 && (
                  <div className="flex gap-2">
                    {skinRefImages.map((img, idx) => (
                      <div
                        key={`skinref-${idx}`}
                        className="relative w-16 h-16 overflow-hidden border-solid"
                        style={{
                          borderColor: activeSkin.ui.borderColor,
                          borderWidth: `${activeSkin.ui.borderWidthPx}px`,
                          borderRadius: `${Math.min(8, activeSkin.ui.borderRadiusPx)}px`,
                        }}
                      >
                        <img src={img.previewUrl} alt={img.name} className="w-full h-full object-cover" />
                        <button
                          type="button"
                          aria-label="移除参考图"
                          onClick={() =>
                            setSkinRefImages((prev) => prev.filter((_, i) => i !== idx))
                          }
                          className="absolute top-0.5 right-0.5 w-5 h-5 rounded-full bg-black/75 text-white flex items-center justify-center cursor-pointer"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Dynamic Image Generation Status Banner & Motion Mode (#5 & #9) */}
              <div
                className="skin-card p-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
                style={{ backgroundColor: activeSkin.ui.surfaceAltBg }}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <ImageIcon className="w-4 h-4 shrink-0" style={{ color: activeSkin.ui.accentHex }} />
                  <span style={{ color: activeSkin.ui.textMuted }}>
                    AI 生图动态背景：
                    <strong
                      style={{
                        color: aiProviderPrefs.enableImageGenForSkins
                          ? '#22c55e'
                          : activeSkin.ui.textPrimary,
                      }}
                    >
                      {aiProviderPrefs.enableImageGenForSkins
                        ? `已开启 (${aiProviderPrefs.geminiImageModel})`
                        : '已关闭（需在设置中开启）'}
                    </strong>
                  </span>
                </div>
                {aiProviderPrefs.enableImageGenForSkins ? (
                  <select
                    aria-label="动态背景运镜模式"
                    value={backdropMotion}
                    onChange={(e) => setBackdropMotion(e.target.value as SkinBackdropImageMotion)}
                    className="skin-btn h-7 px-2 text-[11px] outline-none"
                    style={{
                      backgroundColor: activeSkin.ui.surfaceBg,
                      borderColor: activeSkin.ui.borderColor,
                      color: activeSkin.ui.textPrimary,
                    }}
                  >
                    <option value="ken-burns">运镜：电影缓慢推进</option>
                    <option value="beat-zoom">运镜：节拍重音缩放</option>
                    <option value="parallax-drift">运镜：视差飘移</option>
                    <option value="breathing-pan">运镜：呼吸感巡航</option>
                    <option value="none">静态贴图</option>
                  </select>
                ) : (
                  <button
                    type="button"
                    onClick={onGoToSettings}
                    className="text-[11px] font-bold cursor-pointer"
                    style={{ color: activeSkin.ui.accentHex }}
                  >
                    去设置开启 →
                  </button>
                )}
              </div>

              {skinGenMode === 'create' && (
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
              )}

              <div className="relative">
                <textarea
                  rows={3}
                  data-testid="skin-prompt-input"
                  value={skinPrompt}
                  onChange={(e) => setSkinPrompt(e.target.value)}
                  placeholder={
                    skinGenMode === 'refine'
                      ? '输入你的 2 次调整要求（例如：把判定线改成金色激光、方块更圆润透亮、高潮段背景改为红紫霓虹...）'
                      : '描述你想要的整体美学、方块几何形状、分段动态背景变换与透明度呼吸效果...'
                  }
                  className="skin-btn w-full p-3 pr-20 text-xs sm:text-sm outline-none resize-none"
                  style={{
                    backgroundColor: activeSkin.ui.surfaceAltBg,
                    borderColor: activeSkin.ui.borderColor,
                    color: activeSkin.ui.textPrimary,
                  }}
                />
                {skinPrompt.length > 0 && (
                  <button
                    type="button"
                    data-testid="clear-skin-prompt-btn"
                    onClick={() => setSkinPrompt('')}
                    aria-label="一键清空皮肤提示词"
                    className="skin-btn absolute top-2 right-2 h-7 px-2 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                    style={{
                      backgroundColor: activeSkin.ui.surfaceBg,
                      borderColor: activeSkin.ui.borderColor,
                      color: activeSkin.ui.textMuted,
                    }}
                  >
                    <Eraser className="w-3 h-3" />
                    <span>清空</span>
                  </button>
                )}
              </div>

              <div className="flex flex-col sm:flex-row gap-2">
                <button
                  type="button"
                  data-testid="generate-skin-btn"
                  disabled={generatingSkin || (!skinPrompt.trim() && skinRefImages.length === 0)}
                  onClick={() => void handleGenerateDynamicSkin()}
                  className="skin-accent-btn flex-1 min-h-[46px] text-sm font-extrabold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                >
                  {generatingSkin ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Sparkles className="w-4 h-4" />
                  )}
                  <span>
                    {generatingSkin
                      ? skinStatusNote || 'AI 正在设计样式...'
                      : skinGenMode === 'refine'
                        ? '应用 2 次微调并更新预览'
                        : 'AI 生成并立即应用动态风格'}
                  </span>
                </button>
                {generatingSkin && (
                  <button
                    type="button"
                    data-testid="cancel-skin-gen-btn"
                    onClick={() => skinAbortRef.current?.abort()}
                    className="skin-btn h-[46px] px-4 text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                    style={{
                      backgroundColor: activeSkin.ui.surfaceAltBg,
                      borderColor: activeSkin.ui.dangerHex,
                      color: activeSkin.ui.dangerHex,
                    }}
                  >
                    <X className="w-4 h-4" />
                    <span>提前结束</span>
                  </button>
                )}
              </div>

              {generatingSkin && skinSlowSec !== null && (
                <div
                  className="skin-card p-2.5 flex items-center justify-between gap-2 text-xs"
                  style={{ backgroundColor: activeSkin.ui.surfaceAltBg, borderColor: '#f59e0b', color: '#fbbf24' }}
                >
                  <div className="flex items-center gap-1.5">
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    <span>已等待 {skinSlowSec}s，模型接口响应较慢，可随时点击“提前结束”。</span>
                  </div>
                </div>
              )}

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

            {/* Quick Link to Dedicated AI Skin Management Menu */}
            <section className="skin-panel p-3.5 flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs" style={{ color: activeSkin.ui.textMuted }}>
                已保存 <strong style={{ color: activeSkin.ui.accentHex }}>{customSkins.length}</strong> 款 AI 定制皮肤，可前往独立管理菜单预览、保存、重命名或搜索。
              </div>
              <button
                type="button"
                onClick={() => setSubTab('skin-library')}
                className="skin-btn h-8 px-3 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                style={{
                  backgroundColor: activeSkin.ui.surfaceAltBg,
                  borderColor: activeSkin.ui.accentHex,
                  color: activeSkin.ui.accentHex,
                }}
              >
                <FolderHeart className="w-3.5 h-3.5" />
                <span>打开 AI 皮肤管理与预览 →</span>
              </button>
            </section>
          </div>
        )}

        {/* SUBTAB 2: DEDICATED AI SKIN SAVE, PREVIEW & SEARCH MANAGER */}
        {subTab === 'skin-library' && (
          <div className="space-y-4" data-testid="ai-skin-manager-view">
            {/* Live Preview & Save Toolbar */}
            <section className="skin-panel p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="text-xs font-bold" style={{ color: activeSkin.ui.accentHex }}>
                    AI 皮肤预览与管理 · {previewedCustomSkin.styleTag}
                    {previewedCustomSkin.dynamicEffects?.enabled ? ' · ✨ 动态特效' : ''}
                  </div>
                  <h2
                    className="font-display text-base sm:text-lg font-extrabold"
                    style={{ color: activeSkin.ui.textPrimary }}
                  >
                    {previewedCustomSkin.name}
                    {previewedCustomSkin.id === activeSkin.id && (
                      <span
                        className="ml-2 text-[10px] px-1.5 py-0.5 align-middle"
                        style={{
                          backgroundColor: activeSkin.ui.accentHex,
                          color: activeSkin.ui.accentTextHex,
                          borderRadius: '4px',
                        }}
                      >
                        当前使用中
                      </span>
                    )}
                  </h2>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    data-testid="save-active-skin-copy-btn"
                    onClick={() => {
                      const copyId = `ai-skin-copy-${Date.now()}`;
                      const copyAuthor = activeSkin.author === 'openai' ? 'openai' : 'gemini';
                      const snapshot = sanitizeGameSkinPack(
                        {
                          ...activeSkin,
                          id: copyId,
                          name: `${activeSkin.name} (收藏副本)`.slice(0, 32),
                          author: copyAuthor,
                        },
                        { id: copyId, author: copyAuthor },
                      );
                      onAddCustomSkin(snapshot);
                      setPreviewCustomSkinId(snapshot.id);
                      setSkinManagerNotice(`已将「${activeSkin.name}」保存为 AI 皮肤副本。`);
                    }}
                    className="skin-btn h-8 px-2.5 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                    style={{
                      backgroundColor: activeSkin.ui.surfaceAltBg,
                      borderColor: activeSkin.ui.accentHex,
                      color: activeSkin.ui.accentHex,
                    }}
                  >
                    <Save className="w-3.5 h-3.5" />
                    <span>保存当前皮肤副本</span>
                  </button>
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
                    <span>导入 JSON</span>
                  </button>
                </div>
              </div>

              <SkinLivePreviewCanvas skin={previewedCustomSkin} />

              <p className="text-xs" style={{ color: activeSkin.ui.textMuted }}>
                {previewedCustomSkin.description}
              </p>

              <div className="flex flex-wrap items-center gap-2 pt-1">
                <button
                  type="button"
                  data-testid="apply-previewed-skin-btn"
                  onClick={() => {
                    onSelectSkin(previewedCustomSkin);
                    setSkinManagerNotice(`已应用皮肤「${previewedCustomSkin.name}」。`);
                  }}
                  className="skin-accent-btn h-9 px-3.5 text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>应用到游戏</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSkinGenMode('refine');
                    setRefineTargetSkinId(previewedCustomSkin.id);
                    setSkinPrompt('');
                    setSubTab('skin');
                  }}
                  className="skin-btn h-9 px-3 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  style={{
                    backgroundColor: activeSkin.ui.surfaceAltBg,
                    borderColor: activeSkin.ui.borderColor,
                    color: activeSkin.ui.textPrimary,
                  }}
                >
                  <Sliders className="w-3.5 h-3.5" />
                  <span>2 次微调此皮肤</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    exportTextFileCrossPlatform(
                      `${previewedCustomSkin.id}.skin.json`,
                      JSON.stringify(previewedCustomSkin, null, 2),
                      'application/json;charset=utf-8',
                    );
                  }}
                  className="skin-btn h-9 px-3 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  style={{
                    backgroundColor: activeSkin.ui.surfaceAltBg,
                    borderColor: activeSkin.ui.borderColor,
                    color: activeSkin.ui.textPrimary,
                  }}
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>导出 JSON</span>
                </button>
              </div>

              {skinManagerNotice && (
                <div className="text-xs font-medium" style={{ color: activeSkin.ui.accentHex }}>
                  {skinManagerNotice}
                </div>
              )}
            </section>

            {/* Saved AI Skins List + Search */}
            <section className="skin-panel p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3
                  className="font-display text-sm sm:text-base font-extrabold"
                  style={{ color: activeSkin.ui.textPrimary }}
                >
                  已保存的 AI 生成皮肤 ({customSkins.length})
                </h3>
                <button
                  type="button"
                  onClick={() => setSubTab('skin')}
                  className="text-xs font-bold cursor-pointer"
                  style={{ color: activeSkin.ui.accentHex }}
                >
                  + 去生成新皮肤
                </button>
              </div>

              <div className="relative">
                <Search
                  className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                  style={{ color: activeSkin.ui.textMuted }}
                />
                <input
                  type="text"
                  data-testid="custom-skin-search-input"
                  value={customSkinSearch}
                  onChange={(e) => setCustomSkinSearch(e.target.value)}
                  placeholder="搜索 AI 皮肤名称、风格标签、形状或描述..."
                  className="skin-btn w-full h-9 pl-8 pr-8 text-xs outline-none"
                  style={{
                    backgroundColor: activeSkin.ui.surfaceAltBg,
                    borderColor: activeSkin.ui.borderColor,
                    color: activeSkin.ui.textPrimary,
                  }}
                />
                {customSkinSearch.length > 0 && (
                  <button
                    type="button"
                    aria-label="清空 AI 皮肤搜索"
                    onClick={() => setCustomSkinSearch('')}
                    className="absolute right-2 top-1/2 -translate-y-1/2 p-1 cursor-pointer opacity-75 hover:opacity-100"
                    style={{ color: activeSkin.ui.textMuted }}
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              {filteredCustomSkins.length === 0 ? (
                <div
                  className="skin-card p-4 text-xs text-center space-y-2"
                  style={{ backgroundColor: activeSkin.ui.surfaceAltBg, color: activeSkin.ui.textMuted }}
                >
                  <div>
                    {customSkins.length === 0
                      ? '暂无已保存的 AI 定制皮肤，可点击上方“保存当前皮肤副本”或前往“AI 皮肤工坊”生成。'
                      : '未找到匹配的 AI 定制皮肤。'}
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {filteredCustomSkins.map((cs) => {
                    const isApplied = activeSkin.id === cs.id;
                    const isPreviewing = previewedCustomSkin.id === cs.id;
                    const isRenaming = renamingSkinId === cs.id;
                    return (
                      <div
                        key={cs.id}
                        className="skin-card p-3 space-y-2"
                        style={{
                          backgroundColor: activeSkin.ui.surfaceAltBg,
                          borderColor: isPreviewing
                            ? activeSkin.ui.accentHex
                            : activeSkin.ui.borderColor,
                        }}
                      >
                        {isRenaming ? (
                          <div className="flex items-center gap-1.5">
                            <input
                              type="text"
                              value={renamingSkinName}
                              onChange={(e) => setRenamingSkinName(e.target.value)}
                              maxLength={32}
                              className="skin-btn flex-1 h-8 px-2 text-xs outline-none"
                              style={{
                                backgroundColor: activeSkin.ui.surfaceBg,
                                borderColor: activeSkin.ui.accentHex,
                                color: activeSkin.ui.textPrimary,
                              }}
                            />
                            <button
                              type="button"
                              onClick={() => {
                                const trimmed = renamingSkinName.trim();
                                if (trimmed) {
                                  onAddCustomSkin({ ...cs, name: trimmed });
                                  setSkinManagerNotice(`已重命名为「${trimmed}」。`);
                                }
                                setRenamingSkinId(null);
                              }}
                              className="skin-btn h-8 px-2 text-xs font-bold cursor-pointer"
                              style={{ borderColor: activeSkin.ui.accentHex, color: activeSkin.ui.accentHex }}
                            >
                              保存
                            </button>
                            <button
                              type="button"
                              onClick={() => setRenamingSkinId(null)}
                              className="skin-btn h-8 px-2 text-xs cursor-pointer"
                              style={{ color: activeSkin.ui.textMuted }}
                            >
                              取消
                            </button>
                          </div>
                        ) : (
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0 flex-1">
                              <div className="text-xs font-bold truncate" style={{ color: activeSkin.ui.textPrimary }}>
                                {cs.name}
                                {cs.dynamicEffects?.enabled ? ' ✨' : ''}
                                {isApplied ? ' · 使用中' : ''}
                              </div>
                              <div className="text-[11px] truncate" style={{ color: activeSkin.ui.textMuted }}>
                                {cs.styleTag} · {cs.canvas.tileShape} · {cs.author}
                              </div>
                            </div>
                            <div className="flex items-center gap-1 shrink-0">
                              <span
                                className="w-3.5 h-3.5 rounded-sm border"
                                style={{
                                  backgroundColor: cs.canvas.tileFillTop,
                                  borderColor: cs.canvas.tileBorderColor,
                                }}
                              />
                              <span
                                className="w-3.5 h-3.5 rounded-sm"
                                style={{ backgroundColor: cs.ui.accentHex }}
                              />
                            </div>
                          </div>
                        )}

                        <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                          <button
                            type="button"
                            onClick={() => setPreviewCustomSkinId(cs.id)}
                            className="skin-btn h-7 px-2 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                            style={{
                              backgroundColor: isPreviewing ? activeSkin.ui.accentHex : activeSkin.ui.surfaceBg,
                              borderColor: isPreviewing ? activeSkin.ui.accentHex : activeSkin.ui.borderColor,
                              color: isPreviewing ? activeSkin.ui.accentTextHex : activeSkin.ui.textPrimary,
                            }}
                          >
                            <Eye className="w-3 h-3" />
                            <span>{isPreviewing ? '预览中' : '预览'}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              onSelectSkin(cs);
                              setPreviewCustomSkinId(cs.id);
                              setSkinManagerNotice(`已应用皮肤「${cs.name}」。`);
                            }}
                            className="skin-btn h-7 px-2 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                            style={{
                              backgroundColor: activeSkin.ui.surfaceBg,
                              borderColor: activeSkin.ui.accentHex,
                              color: activeSkin.ui.accentHex,
                            }}
                          >
                            <Check className="w-3 h-3" />
                            <span>应用</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setRenamingSkinId(cs.id);
                              setRenamingSkinName(cs.name);
                            }}
                            aria-label={`重命名皮肤 ${cs.name}`}
                            className="skin-btn h-7 px-2 text-[11px] inline-flex items-center gap-1 cursor-pointer"
                            style={{
                              backgroundColor: activeSkin.ui.surfaceBg,
                              borderColor: activeSkin.ui.borderColor,
                              color: activeSkin.ui.textMuted,
                            }}
                          >
                            <Pencil className="w-3 h-3" />
                            <span>重命名</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              exportTextFileCrossPlatform(
                                `${cs.id}.skin.json`,
                                JSON.stringify(cs, null, 2),
                                'application/json;charset=utf-8',
                              );
                            }}
                            aria-label={`导出皮肤 ${cs.name}`}
                            className="skin-btn h-7 px-2 text-[11px] inline-flex items-center gap-1 cursor-pointer"
                            style={{
                              backgroundColor: activeSkin.ui.surfaceBg,
                              borderColor: activeSkin.ui.borderColor,
                              color: activeSkin.ui.textMuted,
                            }}
                          >
                            <Download className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteCustomSkin(cs.id)}
                            aria-label={`删除皮肤 ${cs.name}`}
                            className="skin-btn h-7 px-2 text-[11px] inline-flex items-center gap-1 cursor-pointer ml-auto"
                            style={{
                              backgroundColor: activeSkin.ui.surfaceBg,
                              borderColor: activeSkin.ui.borderColor,
                              color: activeSkin.ui.dangerHex,
                            }}
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          </div>
        )}

        {/* SUBTAB 2: AI LYRIA 3.5 MUSIC COMPOSER */}
        {subTab === 'music' && (
          <div className="space-y-4">
            <section className="skin-panel p-4 space-y-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2
                    className="font-display text-base font-extrabold"
                    style={{ color: activeSkin.ui.textPrimary }}
                  >
                    Google Lyria 3.5 AI 作曲
                  </h2>
                  <p className="text-xs" style={{ color: activeSkin.ui.textMuted }}>
                    默认 1 分半（最长支持 4 分钟）· 支持文字、听音 Remix 与多图创作
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    const idea = generateRandomAiMusicIdea(musicTitle);
                    setMusicComposeMode('text');
                    setMusicTitle(idea.title);
                    setMusicPrompt(idea.prompt);
                    setMusicBpmHint(idea.bpmHint);
                    dispatchBackgroundMusic(idea.prompt, idea.title, idea.bpmHint, musicDuration, false);
                  }}
                  className="skin-accent-btn h-10 px-3.5 text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  <Dices className="w-4 h-4" />
                  <span>随机灵感一键后台生成</span>
                </button>
              </div>

              {/* Active Background Music Tasks (#2 & #12) */}
              {backgroundMusicJobs.length > 0 && (
                <div className="space-y-2" data-testid="workshop-bg-music-jobs">
                  {backgroundMusicJobs.map((job) => {
                    const isRunning =
                      job.status === 'generating' ||
                      job.status === 'decoding' ||
                      job.status === 'skinning';
                    return (
                      <div
                        key={job.id}
                        className="skin-card p-3 space-y-1.5 text-xs"
                        style={{
                          backgroundColor: activeSkin.ui.surfaceAltBg,
                          borderColor:
                            job.status === 'done'
                              ? '#22c55e'
                              : job.status === 'error'
                                ? '#ef4444'
                                : job.isSlow
                                  ? '#f59e0b'
                                  : activeSkin.ui.accentHex,
                        }}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            {isRunning ? (
                              <Loader2 className="w-4 h-4 animate-spin shrink-0" style={{ color: activeSkin.ui.accentHex }} />
                            ) : job.status === 'done' ? (
                              <Check className="w-4 h-4 shrink-0" style={{ color: '#22c55e' }} />
                            ) : (
                              <AlertTriangle className="w-4 h-4 shrink-0" style={{ color: '#f87171' }} />
                            )}
                            <span className="font-bold truncate" style={{ color: activeSkin.ui.textPrimary }}>
                              {job.title}
                            </span>
                            {isRunning && (
                              <span className="font-mono-num text-[10px]" style={{ color: activeSkin.ui.textMuted }}>
                                {job.elapsedSec}s
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            {isRunning ? (
                              <button
                                type="button"
                                onClick={() => onCancelBackgroundMusicJob(job.id)}
                                className="skin-btn h-7 px-2 text-[11px] font-bold cursor-pointer"
                                style={{ borderColor: activeSkin.ui.dangerHex, color: activeSkin.ui.dangerHex }}
                              >
                                提前结束
                              </button>
                            ) : (
                              <>
                                {job.status === 'done' && job.resultStageId && (
                                  <button
                                    type="button"
                                    onClick={() => onPlayStageById(job.resultStageId!)}
                                    className="skin-accent-btn h-7 px-2.5 text-[11px] font-bold cursor-pointer"
                                  >
                                    立即演奏
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => onDismissBackgroundMusicJob(job.id)}
                                  className="p-1 cursor-pointer opacity-70 hover:opacity-100"
                                >
                                  <X className="w-3.5 h-3.5" />
                                </button>
                              </>
                            )}
                          </div>
                        </div>
                        <div className="text-[11px]" style={{ color: activeSkin.ui.textMuted }}>
                          {job.error || job.stageNote}
                        </div>
                        {isRunning && job.isSlow && (
                          <div className="flex items-center gap-1 text-[11px]" style={{ color: '#fbbf24' }}>
                            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                            <span>后台模型未响应或耗时较长，可继续操作其他页面，或点击“提前结束”。</span>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Visible & Editable User Music Preference Card (#3) */}
              <div
                className="skin-card p-3 space-y-2"
                style={{ backgroundColor: activeSkin.ui.surfaceAltBg }}
                data-testid="workshop-preference-card"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-xs font-bold" style={{ color: activeSkin.ui.textPrimary }}>
                    <Heart className="w-3.5 h-3.5" style={{ color: activeSkin.ui.accentHex }} />
                    <span>我的音乐偏好（同步保存于设置，可编辑）</span>
                    {preferenceSyncing && (
                      <span className="inline-flex items-center gap-1 text-[10px] font-normal" style={{ color: activeSkin.ui.accentHex }}>
                        <Loader2 className="w-3 h-3 animate-spin" />
                        <span>AI 提炼中</span>
                      </span>
                    )}
                  </div>
                  <label className="inline-flex items-center gap-1.5 text-[11px] cursor-pointer" style={{ color: activeSkin.ui.textMuted }}>
                    <input
                      type="checkbox"
                      checked={usePreferenceForMusic}
                      onChange={(e) => setUsePreferenceForMusic(e.target.checked)}
                    />
                    <span>融入本次作曲提示词</span>
                  </label>
                </div>

                <div className="flex gap-2">
                  <textarea
                    rows={2}
                    data-testid="workshop-preference-input"
                    value={prefDraft}
                    onChange={(e) => setPrefDraft(e.target.value)}
                    placeholder="暂无自动总结的音乐偏好，你也可手动输入（例如：喜欢 135BPM 日系电音与钢琴旋律，不喜欢沉重失真音色）..."
                    className="skin-btn flex-1 p-2 text-xs outline-none resize-none"
                    style={{
                      backgroundColor: activeSkin.ui.surfaceBg,
                      borderColor: activeSkin.ui.borderColor,
                      color: activeSkin.ui.textPrimary,
                    }}
                  />
                  <button
                    type="button"
                    data-testid="workshop-save-pref-btn"
                    onClick={() => {
                      onSaveUserMusicPreference({
                        ...userMusicPreference,
                        summary: prefDraft.trim(),
                        autoInjectToPrompts: usePreferenceForMusic,
                        updatedAt: Date.now(),
                        lastUpdatedBy: 'manual',
                      });
                      setPrefSavedMsg('偏好已更新并同步至设置。');
                    }}
                    className="skin-btn px-3 text-xs font-bold cursor-pointer self-stretch"
                    style={{
                      backgroundColor: activeSkin.ui.surfaceBg,
                      borderColor: activeSkin.ui.accentHex,
                      color: activeSkin.ui.accentHex,
                    }}
                  >
                    保存偏好
                  </button>
                </div>
                {prefSavedMsg && (
                  <div className="text-[11px]" style={{ color: activeSkin.ui.accentHex }}>
                    {prefSavedMsg}
                  </div>
                )}
              </div>

              {/* 3 Creation Modes: Text / AI Audio Remix / Image-to-Music */}
              <div
                className="grid grid-cols-3 p-1 border-solid"
                style={{
                  backgroundColor: activeSkin.ui.surfaceAltBg,
                  borderColor: activeSkin.ui.borderColor,
                  borderWidth: `${activeSkin.ui.borderWidthPx}px`,
                  borderRadius: `${Math.min(10, activeSkin.ui.borderRadiusPx)}px`,
                }}
              >
                {(
                  [
                    { id: 'text', label: '文字 / 模板作曲', icon: Sparkles },
                    { id: 'remix', label: 'AI 听音 Remix', icon: GitBranch },
                    { id: 'image', label: '图片灵感作曲', icon: ImagePlus },
                  ] as const
                ).map((mode) => {
                  const Icon = mode.icon;
                  const active = musicComposeMode === mode.id;
                  return (
                    <button
                      key={mode.id}
                      type="button"
                      data-testid={`compose-mode-${mode.id}`}
                      onClick={() => setMusicComposeMode(mode.id)}
                      className="h-9 text-xs font-bold inline-flex items-center justify-center gap-1 cursor-pointer"
                      style={{
                        borderRadius: `${Math.max(0, Math.min(8, activeSkin.ui.borderRadiusPx - 2))}px`,
                        backgroundColor: active ? activeSkin.ui.accentHex : 'transparent',
                        color: active ? activeSkin.ui.accentTextHex : activeSkin.ui.textMuted,
                      }}
                    >
                      <Icon className="w-3.5 h-3.5" />
                      <span>{mode.label}</span>
                    </button>
                  );
                })}
              </div>

              {/* Track Name + Extended Duration Selector (30s..240s, default 90s) */}
              <div className="space-y-2">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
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
                  <div className="flex items-center justify-between px-3 h-10 skin-btn text-xs" style={{ backgroundColor: activeSkin.ui.surfaceAltBg, borderColor: activeSkin.ui.borderColor, color: activeSkin.ui.textMuted }}>
                    <span>目标时长：{selectedDurationOpt.label}</span>
                    <span className="font-mono-num" style={{ color: activeSkin.ui.accentHex }}>
                      {selectedDurationOpt.recommendedModel}
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-4 sm:grid-cols-7 gap-1">
                  {AI_DURATION_OPTIONS.map((opt) => {
                    const active = musicDuration === opt.seconds;
                    return (
                      <button
                        key={opt.seconds}
                        type="button"
                        data-testid={`duration-opt-${opt.seconds}`}
                        onClick={() => setMusicDuration(opt.seconds)}
                        className="skin-btn py-1.5 px-1 text-center cursor-pointer"
                        style={{
                          backgroundColor: active ? activeSkin.ui.accentHex : activeSkin.ui.surfaceAltBg,
                          borderColor: active ? activeSkin.ui.accentHex : activeSkin.ui.borderColor,
                          color: active ? activeSkin.ui.accentTextHex : activeSkin.ui.textPrimary,
                        }}
                      >
                        <div className="text-[11px] font-mono-num font-bold">{opt.label}</div>
                        <div className="text-[9px] opacity-80">{opt.sublabel}</div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Synchronous Dynamic Skin Toggle */}
              <label
                className="skin-card p-2.5 flex items-center justify-between gap-2 cursor-pointer"
                style={{ backgroundColor: activeSkin.ui.surfaceAltBg }}
              >
                <div className="min-w-0">
                  <div className="text-xs font-bold" style={{ color: activeSkin.ui.textPrimary }}>
                    同步分析音乐并生成专属分段动态风格
                  </div>
                  <div className="text-[10.5px]" style={{ color: activeSkin.ui.textMuted }}>
                    生成音频后自动解析节奏段落与氛围，定制透明脉动与动态背景皮肤并绑定至该曲
                  </div>
                </div>
                <input
                  type="checkbox"
                  data-testid="auto-generate-skin-checkbox"
                  checked={autoGenerateSkin}
                  onChange={(e) => setAutoGenerateSkin(e.target.checked)}
                  className="w-4 h-4 accent-current shrink-0"
                  style={{ color: activeSkin.ui.accentHex }}
                />
              </label>

              {/* MODE A: TEXT & PRESET TEMPLATES (INCLUDING LYRICS TEMPLATES) */}
              {musicComposeMode === 'text' && (
                <>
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

                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 max-h-56 overflow-y-auto pr-1">
                    {filteredTemplates.map((tpl) => {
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
                          <div className="flex items-center justify-between gap-1">
                            <span className="text-xs font-bold truncate" style={{ color: activeSkin.ui.textPrimary }}>
                              {tpl.title}
                            </span>
                            {tpl.hasLyrics && (
                              <span
                                className="text-[9px] font-bold px-1 py-0.5 shrink-0"
                                style={{
                                  backgroundColor: activeSkin.ui.accentHex,
                                  color: activeSkin.ui.accentTextHex,
                                  borderRadius: '4px',
                                }}
                              >
                                含歌词
                              </span>
                            )}
                          </div>
                          <div className="text-[10px] font-mono-num mt-0.5" style={{ color: activeSkin.ui.textMuted }}>
                            {tpl.categoryLabel} · {tpl.bpmHint} BPM
                          </div>
                        </button>
                      );
                    })}
                  </div>

                  {/* Prompt Editor + Lowest-Tier Gemini Prompt Enhancement Toolbar */}
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-bold" style={{ color: activeSkin.ui.textPrimary }}>
                        音频提示词与歌词编排
                      </span>
                      <div className="flex items-center gap-2">
                        <label className="inline-flex items-center gap-1 text-[11px] cursor-pointer" style={{ color: activeSkin.ui.textMuted }}>
                          <input
                            type="checkbox"
                            checked={enhanceWithLyrics}
                            onChange={(e) => setEnhanceWithLyrics(e.target.checked)}
                          />
                          <span>含人声歌词</span>
                        </label>
                        <button
                          type="button"
                          data-testid="enhance-prompt-btn"
                          disabled={enhancingPrompt || !musicPrompt.trim()}
                          onClick={() => void handleEnhancePrompt()}
                          className="skin-btn h-8 px-2.5 text-xs font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-60"
                          style={{
                            backgroundColor: activeSkin.ui.surfaceAltBg,
                            borderColor: activeSkin.ui.accentHex,
                            color: activeSkin.ui.accentHex,
                          }}
                        >
                          {enhancingPrompt ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Wand2 className="w-3.5 h-3.5" />
                          )}
                          <span>AI 增强提示词 (3.1 Flash-Lite)</span>
                        </button>
                        {enhancingPrompt && (
                          <button
                            type="button"
                            onClick={() => enhanceAbortRef.current?.abort()}
                            className="skin-btn h-8 px-2 text-xs font-bold cursor-pointer"
                            style={{ borderColor: activeSkin.ui.dangerHex, color: activeSkin.ui.dangerHex }}
                          >
                            提前结束
                          </button>
                        )}
                      </div>
                    </div>

                    {enhancingPrompt && enhanceSlowSec !== null && (
                      <div className="text-[11px] flex items-center gap-1" style={{ color: '#fbbf24' }}>
                        <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                        <span>提示词增强已等待 {enhanceSlowSec}s，可点击“提前结束”。</span>
                      </div>
                    )}

                    <div className="relative">
                      <textarea
                        rows={4}
                        data-testid="music-prompt-input"
                        value={musicPrompt}
                        onChange={(e) => setMusicPrompt(e.target.value)}
                        placeholder="输入乐器、风格、情绪、节奏或 [Verse]/[Chorus] 歌词结构..."
                        className="skin-btn w-full p-3 pr-20 text-xs sm:text-sm outline-none resize-y"
                        style={{
                          backgroundColor: activeSkin.ui.surfaceAltBg,
                          borderColor: activeSkin.ui.borderColor,
                          color: activeSkin.ui.textPrimary,
                        }}
                      />
                      {musicPrompt.length > 0 && (
                        <button
                          type="button"
                          data-testid="clear-music-prompt-btn"
                          onClick={() => setMusicPrompt('')}
                          aria-label="一键清空音乐提示词"
                          className="skin-btn absolute top-2 right-2 h-7 px-2 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                          style={{
                            backgroundColor: activeSkin.ui.surfaceBg,
                            borderColor: activeSkin.ui.borderColor,
                            color: activeSkin.ui.textMuted,
                          }}
                        >
                          <Eraser className="w-3 h-3" />
                          <span>清空</span>
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <button
                      type="button"
                      disabled={!musicPrompt.trim()}
                      onClick={() =>
                        dispatchBackgroundMusic(musicPrompt, musicTitle, musicBpmHint, musicDuration, false)
                      }
                      className="skin-btn min-h-[46px] text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                      style={{
                        backgroundColor: activeSkin.ui.surfaceAltBg,
                        borderColor: activeSkin.ui.accentHex,
                        color: activeSkin.ui.accentHex,
                      }}
                    >
                      <Sparkles className="w-4 h-4" />
                      <span>后台生成并保存至曲库</span>
                    </button>

                    <button
                      type="button"
                      disabled={!musicPrompt.trim()}
                      onClick={() =>
                        dispatchBackgroundMusic(musicPrompt, musicTitle, musicBpmHint, musicDuration, true)
                      }
                      className="skin-accent-btn min-h-[46px] text-xs sm:text-sm font-extrabold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                    >
                      <Play className="w-4 h-4 fill-current" />
                      <span>后台生成 · 完成后通知/演奏</span>
                    </button>
                  </div>
                </>
              )}

              {/* MODE B: TWO-STAGE MULTIMODAL AI AUDIO REMIX */}
              {musicComposeMode === 'remix' && (
                <div className="space-y-3" data-testid="ai-remix-panel">
                  <div className="space-y-1.5">
                    <label className="text-xs font-bold block" style={{ color: activeSkin.ui.textPrimary }}>
                      选择要再创作的现有曲目（AI 将听取原曲音频并重编）：
                    </label>
                    <select
                      value={remixSourceId}
                      onChange={(e) => setRemixSourceId(e.target.value)}
                      className="skin-btn w-full h-10 px-3 text-xs sm:text-sm font-semibold outline-none"
                      style={{
                        backgroundColor: activeSkin.ui.surfaceAltBg,
                        borderColor: activeSkin.ui.borderColor,
                        color: activeSkin.ui.textPrimary,
                      }}
                    >
                      {stages.map((st) => (
                        <option key={st.id} value={st.id}>
                          {st.title} ({st.bpm} BPM · {Math.round(st.durationSec)}s)
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    {REMIX_DIRECTION_PRESETS.map((rp) => (
                      <button
                        key={rp.label}
                        type="button"
                        onClick={() => setRemixDirection(rp.dir)}
                        className="skin-btn h-8 px-2.5 text-xs font-semibold cursor-pointer"
                        style={{
                          backgroundColor: activeSkin.ui.surfaceAltBg,
                          borderColor: activeSkin.ui.borderColor,
                          color: activeSkin.ui.textPrimary,
                        }}
                      >
                        {rp.label}
                      </button>
                    ))}
                  </div>

                  <div className="relative">
                    <textarea
                      rows={3}
                      data-testid="remix-prompt-input"
                      value={remixDirection}
                      onChange={(e) => setRemixDirection(e.target.value)}
                      placeholder="描述你希望如何再创作这首曲子（例如：保留主旋律但改为赛博朋克电音或国风交响）..."
                      className="skin-btn w-full p-3 pr-20 text-xs sm:text-sm outline-none resize-none"
                      style={{
                        backgroundColor: activeSkin.ui.surfaceAltBg,
                        borderColor: activeSkin.ui.borderColor,
                        color: activeSkin.ui.textPrimary,
                      }}
                    />
                    {remixDirection.length > 0 && (
                      <button
                        type="button"
                        data-testid="clear-remix-prompt-btn"
                        onClick={() => setRemixDirection('')}
                        aria-label="一键清空 Remix 提示词"
                        className="skin-btn absolute top-2 right-2 h-7 px-2 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                        style={{
                          backgroundColor: activeSkin.ui.surfaceBg,
                          borderColor: activeSkin.ui.borderColor,
                          color: activeSkin.ui.textMuted,
                        }}
                      >
                        <Eraser className="w-3 h-3" />
                        <span>清空</span>
                      </button>
                    )}
                  </div>

                  {preparingRemix && remixSlowSec !== null && (
                    <div className="flex items-center justify-between gap-2 text-xs" style={{ color: '#fbbf24' }}>
                      <span>AI 听音分析已耗时 {remixSlowSec}s，响应较慢。</span>
                      <button
                        type="button"
                        onClick={() => remixAbortRef.current?.abort()}
                        className="skin-btn h-7 px-2 text-[11px] font-bold cursor-pointer"
                        style={{ borderColor: activeSkin.ui.dangerHex, color: activeSkin.ui.dangerHex }}
                      >
                        提前结束
                      </button>
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <button
                      type="button"
                      disabled={preparingRemix || stages.length === 0}
                      onClick={() => void handleRunAiAudioRemix(false)}
                      className="skin-btn min-h-[46px] text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                      style={{
                        backgroundColor: activeSkin.ui.surfaceAltBg,
                        borderColor: activeSkin.ui.accentHex,
                        color: activeSkin.ui.accentHex,
                      }}
                    >
                      {preparingRemix ? <Loader2 className="w-4 h-4 animate-spin" /> : <GitBranch className="w-4 h-4" />}
                      <span>AI 听音再创作（后台生成）</span>
                    </button>

                    <button
                      type="button"
                      disabled={preparingRemix || stages.length === 0}
                      onClick={() => void handleRunAiAudioRemix(true)}
                      className="skin-accent-btn min-h-[46px] text-xs sm:text-sm font-extrabold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                    >
                      {preparingRemix ? <Loader2 className="w-4 h-4 animate-spin" /> : <Play className="w-4 h-4 fill-current" />}
                      <span>AI 再创作 · 完成后提示演奏</span>
                    </button>
                  </div>
                </div>
              )}

              {/* MODE C: IMAGE-TO-MUSIC (LYRIA 3.5 MULTIMODAL INPUT) */}
              {musicComposeMode === 'image' && (
                <div className="space-y-3" data-testid="ai-image-music-panel">
                  <input
                    ref={imageInputRef}
                    type="file"
                    accept="image/*,.jpg,.jpeg,.png,.webp"
                    multiple
                    className="hidden"
                    onChange={(e) => void handleSelectImages(e)}
                  />

                  <div className="flex items-center justify-between gap-2">
                    <div className="text-xs" style={{ color: activeSkin.ui.textMuted }}>
                      上传 1~4 张风景、插画或写真，Lyria 3.5 将直接读取画面意境作曲
                    </div>
                    <button
                      type="button"
                      disabled={uploadedImages.length >= 4}
                      onClick={() => imageInputRef.current?.click()}
                      className="skin-btn h-9 px-3 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                      style={{
                        backgroundColor: activeSkin.ui.surfaceAltBg,
                        borderColor: activeSkin.ui.accentHex,
                        color: activeSkin.ui.accentHex,
                      }}
                    >
                      <ImagePlus className="w-4 h-4" />
                      <span>选择图片 ({uploadedImages.length}/4)</span>
                    </button>
                  </div>

                  {uploadedImages.length > 0 && (
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      {uploadedImages.map((img, idx) => (
                        <div
                          key={`${img.name}-${idx}`}
                          className="relative aspect-square overflow-hidden border-solid"
                          style={{
                            borderColor: activeSkin.ui.borderColor,
                            borderWidth: `${activeSkin.ui.borderWidthPx}px`,
                            borderRadius: `${Math.min(10, activeSkin.ui.borderRadiusPx)}px`,
                          }}
                        >
                          <img src={img.previewUrl} alt={img.name} className="w-full h-full object-cover" />
                          <button
                            type="button"
                            aria-label="移除图片"
                            onClick={() =>
                              setUploadedImages((prev) => prev.filter((_, i) => i !== idx))
                            }
                            className="absolute top-1 right-1 w-6 h-6 rounded-full bg-black/70 text-white flex items-center justify-center cursor-pointer"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}

                  <div className="relative">
                    <textarea
                      rows={3}
                      data-testid="image-music-prompt-input"
                      value={musicPrompt}
                      onChange={(e) => setMusicPrompt(e.target.value)}
                      placeholder="可选补充文字引导（例如：为这张落日照片创作一段温暖且节奏感强烈的城市流行曲）..."
                      className="skin-btn w-full p-3 pr-20 text-xs sm:text-sm outline-none resize-none"
                      style={{
                        backgroundColor: activeSkin.ui.surfaceAltBg,
                        borderColor: activeSkin.ui.borderColor,
                        color: activeSkin.ui.textPrimary,
                      }}
                    />
                    {musicPrompt.length > 0 && (
                      <button
                        type="button"
                        data-testid="clear-image-music-prompt-btn"
                        onClick={() => setMusicPrompt('')}
                        aria-label="一键清空图片作曲提示词"
                        className="skin-btn absolute top-2 right-2 h-7 px-2 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                        style={{
                          backgroundColor: activeSkin.ui.surfaceBg,
                          borderColor: activeSkin.ui.borderColor,
                          color: activeSkin.ui.textMuted,
                        }}
                      >
                        <Eraser className="w-3 h-3" />
                        <span>清空</span>
                      </button>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <button
                      type="button"
                      disabled={uploadedImages.length === 0}
                      onClick={() =>
                        dispatchBackgroundMusic(
                          musicPrompt,
                          musicTitle || '图片灵感音律',
                          musicBpmHint,
                          musicDuration,
                          false,
                          {
                            images: uploadedImages.map(({ mimeType, dataBase64 }) => ({
                              mimeType,
                              dataBase64,
                            })),
                          },
                        )
                      }
                      className="skin-btn min-h-[46px] text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                      style={{
                        backgroundColor: activeSkin.ui.surfaceAltBg,
                        borderColor: activeSkin.ui.accentHex,
                        color: activeSkin.ui.accentHex,
                      }}
                    >
                      <Sparkles className="w-4 h-4" />
                      <span>基于图片后台生成并入库</span>
                    </button>

                    <button
                      type="button"
                      disabled={uploadedImages.length === 0}
                      onClick={() =>
                        dispatchBackgroundMusic(
                          musicPrompt,
                          musicTitle || '图片灵感音律',
                          musicBpmHint,
                          musicDuration,
                          true,
                          {
                            images: uploadedImages.map(({ mimeType, dataBase64 }) => ({
                              mimeType,
                              dataBase64,
                            })),
                          },
                        )
                      }
                      className="skin-accent-btn min-h-[46px] text-xs sm:text-sm font-extrabold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                    >
                      <Play className="w-4 h-4 fill-current" />
                      <span>基于图片生成 · 完成后演奏</span>
                    </button>
                  </div>
                </div>
              )}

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
