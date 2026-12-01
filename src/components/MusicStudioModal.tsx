import { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Dices,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Lock,
  Music,
  Play,
  ShieldCheck,
  Shuffle,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  AI_CATEGORY_TABS,
  AI_DURATION_OPTIONS,
  AI_PROMPT_TEMPLATES,
  generateRandomAiMusicIdea,
  resolveLyriaModelForDuration,
} from '../game/aiPromptLibrary';
import type {
  AiDurationSec,
  AiPromptCategory,
  LyriaModelId,
} from '../game/aiPromptLibrary';
import { analyzePcmSamples } from '../game/audioAnalyzer';
import { generateProportionalChart } from '../game/rhythmGenerator';
import { THEME_LIST, VISUAL_THEMES } from '../game/themes';
import type { VisualTheme } from '../game/themes';
import type {
  AudioAnalysisResult,
  BeatRatioKey,
  GeneratedRhythmChart,
  RatioScalePreset,
  StageConfig,
  ThemeId,
} from '../game/types';
import { audioPlayer } from '../utils/audioPlayer';
import {
  clearAndroidApiKey,
  fetchBackendHealth,
  getAndroidKeyStatus,
  requestLyriaMusic,
  saveAndroidApiKey,
} from '../utils/androidBridge';
import type {
  AndroidKeyStatus,
  ServerHealthStatus,
} from '../utils/androidBridge';

interface AnalyzedCustomTrack {
  title: string;
  source: 'upload' | 'lyria';
  audioBuffer: AudioBuffer;
  audioBytes: ArrayBuffer;
  mimeType: string;
  analysis: AudioAnalysisResult;
  chart: GeneratedRhythmChart;
  themeId: ThemeId;
  ratioScale: RatioScalePreset;
  lyrics?: string;
}

interface MusicStudioModalProps {
  open: boolean;
  initialTab: 'upload' | 'lyria';
  initialShowKeySettings?: boolean;
  activeTheme: VisualTheme;
  defaultRatioScale: RatioScalePreset;
  sessionApiKey: string;
  onChangeSessionApiKey: (nextKey: string) => void;
  androidKeyStatus: AndroidKeyStatus;
  onChangeAndroidKeyStatus: (nextStatus: AndroidKeyStatus) => void;
  onClose: () => void;
  onAdoptAndPlay: (
    stage: StageConfig,
    audioBuffer: AudioBuffer,
    audioBytes: ArrayBuffer,
    mimeType: string,
  ) => void;
}

const RATIO_ORDER: BeatRatioKey[] = ['1/4', '1/3', '1/2', '2/3', '1', '3/2', '2'];

export function MusicStudioModal({
  open,
  initialTab,
  initialShowKeySettings = false,
  activeTheme,
  defaultRatioScale,
  sessionApiKey,
  onChangeSessionApiKey,
  androidKeyStatus,
  onChangeAndroidKeyStatus,
  onClose,
  onAdoptAndPlay,
}: MusicStudioModalProps) {
  const [tab, setTab] = useState<'upload' | 'lyria'>(initialTab);
  const [ratioScale, setRatioScale] = useState<RatioScalePreset>(defaultRatioScale);
  const [analyzing, setAnalyzing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [analyzedTrack, setAnalyzedTrack] = useState<AnalyzedCustomTrack | null>(null);

  // API Key Settings (Web: in-memory only; Android: hardware Keystore AES-256-GCM persistence)
  const [showKeySettings, setShowKeySettings] = useState(initialShowKeySettings);
  const [revealKey, setRevealKey] = useState(false);
  const [autoSaveAndroidKey, setAutoSaveAndroidKey] = useState(true);
  const [keyNotice, setKeyNotice] = useState<string | null>(null);
  const [serverHealth, setServerHealth] = useState<ServerHealthStatus>({
    platform: androidKeyStatus.available ? 'android-native' : 'web-server',
    envKeyConfigured: false,
    envKeyName: null,
  });

  // Lyria form state
  const [templateCategory, setTemplateCategory] = useState<AiPromptCategory>('all');
  const [activeTemplateId, setActiveTemplateId] = useState<string>(
    AI_PROMPT_TEMPLATES[0].id,
  );
  const [lyriaTitle, setLyriaTitle] = useState<string>(AI_PROMPT_TEMPLATES[0].title);
  const [lyriaPrompt, setLyriaPrompt] = useState<string>(AI_PROMPT_TEMPLATES[0].prompt);
  const [lyriaDurationSec, setLyriaDurationSec] = useState<AiDurationSec>(30);
  const [lyriaModel, setLyriaModel] = useState<LyriaModelId>('lyria-3-clip-preview');
  const [lyriaBpmHint, setLyriaBpmHint] = useState<number>(
    AI_PROMPT_TEMPLATES[0].bpmHint,
  );
  const [lyriaLoading, setLyriaLoading] = useState(false);
  const [lyriaStatusText, setLyriaStatusText] = useState<string>('');

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;
    setTab(initialTab);
    setErrorMsg(null);
    setKeyNotice(null);

    const latestAndroidStatus = getAndroidKeyStatus();
    onChangeAndroidKeyStatus(latestAndroidStatus);
    // On Android, expand key settings automatically if no key is saved yet
    setShowKeySettings(
      initialShowKeySettings ||
        (latestAndroidStatus.available && !latestAndroidStatus.hasSavedKey),
    );

    let cancelled = false;
    void fetchBackendHealth().then((health) => {
      if (!cancelled) {
        setServerHealth(health);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [open, initialTab, initialShowKeySettings, onChangeAndroidKeyStatus]);

  if (!open) return null;

  const currentTheme = analyzedTrack
    ? VISUAL_THEMES[analyzedTrack.themeId]
    : activeTheme;

  const surfaceBg = currentTheme.isLight
    ? 'rgba(255, 255, 255, 0.98)'
    : 'rgba(13, 20, 36, 0.97)';
  const innerBg = currentTheme.isLight
    ? 'rgba(241, 245, 249, 0.96)'
    : 'rgba(24, 34, 56, 0.92)';
  const textMain = currentTheme.isLight ? '#0f172a' : '#f8fafc';
  const textMuted = currentTheme.isLight ? '#475569' : '#cbd5e1';
  const borderCol = currentTheme.hudBorder;

  const filteredTemplates =
    templateCategory === 'all'
      ? AI_PROMPT_TEMPLATES
      : AI_PROMPT_TEMPLATES.filter((t) => t.category === templateCategory);

  const isAndroidNative = androidKeyStatus.available;
  const hasUserKey = sessionApiKey.trim().length > 0;
  const hasSavedAndroidKey = isAndroidNative && androidKeyStatus.hasSavedKey;

  const handleSaveAndroidKey = () => {
    const trimmed = sessionApiKey.trim();
    if (!trimmed) {
      setErrorMsg('请先输入您的 Gemini API Key，再点击加密保存。');
      return;
    }
    const { ok, status } = saveAndroidApiKey(trimmed);
    onChangeAndroidKeyStatus(status);
    if (ok && status.hasSavedKey) {
      // Clear plaintext from React state / DOM immediately after storing in Android Keystore
      onChangeSessionApiKey('');
      setRevealKey(false);
      setErrorMsg(null);
      setKeyNotice(
        `已通过 ${status.backend} 加密保存（${status.maskedKey}），下次打开无需重新输入。`,
      );
    } else {
      setErrorMsg('写入 Android 安全模块失败，请重试或检查系统锁屏安全状态。');
    }
  };

  const handleClearAndroidKey = () => {
    const { status } = clearAndroidApiKey();
    onChangeAndroidKeyStatus(status);
    onChangeSessionApiKey('');
    setKeyNotice('已从本机 Android 安全模块中彻底清除已保存的 API Key。');
  };

  const buildAnalyzedTrack = (
    title: string,
    source: 'upload' | 'lyria',
    audioBuffer: AudioBuffer,
    audioBytes: ArrayBuffer,
    mimeType: string,
    monoPcm: Float32Array,
    sampleRate: number,
    scale: RatioScalePreset,
    lyrics?: string,
  ): AnalyzedCustomTrack => {
    const analysis = analyzePcmSamples(monoPcm, sampleRate);
    const chart = generateProportionalChart(analysis, { ratioScale: scale });
    return {
      title,
      source,
      audioBuffer,
      audioBytes,
      mimeType,
      analysis,
      chart,
      themeId: analysis.suggestedThemeId,
      ratioScale: scale,
      lyrics,
    };
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg(null);
    setAnalyzing(true);

    try {
      const ab = await file.arrayBuffer();
      // Keep an untouched copy before decodeAudioData potentially detaches the ArrayBuffer
      const persistedBytes = ab.slice(0);
      const { audioBuffer, monoPcm, sampleRate } =
        await audioPlayer.decodeArrayBuffer(ab);
      const cleanName = file.name.replace(/\.[^/.]+$/, '') || '自定义上传音乐';
      const result = buildAnalyzedTrack(
        cleanName,
        'upload',
        audioBuffer,
        persistedBytes,
        file.type || 'audio/mpeg',
        monoPcm,
        sampleRate,
        ratioScale,
      );
      setAnalyzedTrack(result);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? `音频解码失败，请上传有效的 WAV / MP3 / OGG 音频文件（${err.message}）。`
          : '音频解码失败，请检查文件格式。',
      );
    } finally {
      setAnalyzing(false);
      e.target.value = '';
    }
  };

  const handleRegenerateWithScale = (nextScale: RatioScalePreset) => {
    setRatioScale(nextScale);
    if (!analyzedTrack) return;
    const nextChart = generateProportionalChart(analyzedTrack.analysis, {
      ratioScale: nextScale,
    });
    setAnalyzedTrack({
      ...analyzedTrack,
      ratioScale: nextScale,
      chart: nextChart,
    });
  };

  const handleSelectDuration = (nextDuration: AiDurationSec) => {
    setLyriaDurationSec(nextDuration);
    setLyriaModel(resolveLyriaModelForDuration(nextDuration));
  };

  const handleApplyTemplate = (tplId: string) => {
    const tpl = AI_PROMPT_TEMPLATES.find((t) => t.id === tplId);
    if (!tpl) return;
    setActiveTemplateId(tpl.id);
    setLyriaTitle(tpl.title);
    setLyriaPrompt(tpl.prompt);
    setLyriaBpmHint(tpl.bpmHint);
    setLyriaDurationSec(tpl.defaultDurationSec);
    setLyriaModel(resolveLyriaModelForDuration(tpl.defaultDurationSec));
    setErrorMsg(null);
  };

  const handleRollRandomIdea = () => {
    const idea = generateRandomAiMusicIdea(lyriaTitle);
    setActiveTemplateId('');
    setLyriaTitle(`随机 · ${idea.title}`);
    setLyriaPrompt(idea.prompt);
    setLyriaBpmHint(idea.bpmHint);
    setErrorMsg(null);
    return idea;
  };

  const runLyriaGeneration = async (params: {
    prompt: string;
    title: string;
    bpmHint: number;
    durationSec: AiDurationSec;
    model: LyriaModelId;
  }) => {
    const trimmed = params.prompt.trim();
    if (!trimmed) {
      setErrorMsg('请输入 Lyria AI 音乐创作提示词，或点击“随机 AI 音乐一键生成”。');
      return;
    }

    if (isAndroidNative && !hasSavedAndroidKey && !sessionApiKey.trim()) {
      setShowKeySettings(true);
      setErrorMsg(
        '尚未在 Android 安全模块中保存 Gemini API Key，请先在上方填入并加密保存。',
      );
      return;
    }

    setErrorMsg(null);
    setKeyNotice(null);
    setLyriaLoading(true);
    setLyriaStatusText(
      `正在${isAndroidNative ? '通过 Android 原生通道' : ''}调用 ${
        params.model === 'lyria-3-pro-preview' ? 'Lyria Pro' : 'Lyria Clip'
      } 生成 ${params.durationSec} 秒曲目…`,
    );

    try {
      const typedKey = sessionApiKey.trim();
      const lyriaResp = await requestLyriaMusic({
        prompt: trimmed,
        model: params.model,
        bpmHint: params.bpmHint,
        durationSec: params.durationSec,
        titleHint: params.title,
        userApiKey: typedKey || undefined,
        saveToAndroidKeystore: isAndroidNative && autoSaveAndroidKey && typedKey.length > 0,
      });

      if (isAndroidNative && typedKey && autoSaveAndroidKey && lyriaResp.kind === 'bytes') {
        const refreshed = getAndroidKeyStatus();
        onChangeAndroidKeyStatus(refreshed);
        if (refreshed.hasSavedKey) {
          onChangeSessionApiKey('');
          setKeyNotice(
            `已自动加密保存至 ${refreshed.backend}（${refreshed.maskedKey}）。`,
          );
        }
      }

      setLyriaStatusText('音频生成成功，正在解码并提取节拍模块…');
      const decoded =
        lyriaResp.kind === 'bytes'
          ? await audioPlayer.decodeAudioBytes(
              lyriaResp.audioBytes,
              lyriaResp.mimeType,
              params.durationSec,
            )
          : await audioPlayer.decodeDataUrl(
              lyriaResp.audioDataUrl,
              params.durationSec,
            );

      const cleanTitle = params.title.trim()
        ? `Lyria · ${params.title.trim()}`
        : `Lyria · ${trimmed.slice(0, 14)}${trimmed.length > 14 ? '…' : ''}`;

      const result = buildAnalyzedTrack(
        cleanTitle,
        'lyria',
        decoded.audioBuffer,
        decoded.rawBytes,
        decoded.mimeType,
        decoded.monoPcm,
        decoded.sampleRate,
        ratioScale,
        lyriaResp.lyrics,
      );
      setAnalyzedTrack(result);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Google Lyria 音乐生成失败。',
      );
    } finally {
      setLyriaLoading(false);
      setLyriaStatusText('');
    }
  };

  const handleLyriaGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    await runLyriaGeneration({
      prompt: lyriaPrompt,
      title: lyriaTitle,
      bpmHint: lyriaBpmHint,
      durationSec: lyriaDurationSec,
      model: lyriaModel,
    });
  };

  const handleRandomGenerateNow = async () => {
    const idea = handleRollRandomIdea();
    await runLyriaGeneration({
      prompt: idea.prompt,
      title: `随机 · ${idea.title}`,
      bpmHint: idea.bpmHint,
      durationSec: lyriaDurationSec,
      model: lyriaModel,
    });
  };

  const handleConfirmPlay = () => {
    if (!analyzedTrack) return;
    const maxScore = Math.max(2400, analyzedTrack.chart.tiles.length * 360);
    const stage: StageConfig = {
      id: `custom-${Date.now()}`,
      stageNumber: 4,
      title: analyzedTrack.title,
      subtitle: `${analyzedTrack.analysis.detectedBpm} BPM · ${analyzedTrack.chart.modules.length} 个成比率节奏模块`,
      composerTag:
        analyzedTrack.source === 'lyria'
          ? 'Google Lyria AI 创作'
          : '用户导入音频',
      source: analyzedTrack.source,
      difficultyLabel:
        analyzedTrack.source === 'lyria' ? 'AI 创作关卡' : '自定义导入关卡',
      targetScore: Math.round(maxScore * 0.6),
      starThresholds: [
        Math.round(maxScore * 0.35),
        Math.round(maxScore * 0.6),
        Math.round(maxScore * 0.85),
      ],
      themeId: analyzedTrack.themeId,
      ratioScale: analyzedTrack.ratioScale,
      bpm: analyzedTrack.analysis.detectedBpm,
      durationSec: analyzedTrack.analysis.durationSec,
      lyrics: analyzedTrack.lyrics,
      chart: analyzedTrack.chart,
      analysis: analyzedTrack.analysis,
      persistedOffline: true,
    };

    onAdoptAndPlay(
      stage,
      analyzedTrack.audioBuffer,
      analyzedTrack.audioBytes,
      analyzedTrack.mimeType,
    );
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4"
      style={{ backgroundColor: 'rgba(2, 6, 23, 0.72)' }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="music-studio-heading"
    >
      <div
        className="w-full sm:max-w-2xl max-h-[92vh] rounded-t-3xl sm:rounded-2xl border flex flex-col overflow-hidden shadow-2xl"
        style={{ backgroundColor: surfaceBg, borderColor: borderCol }}
      >
        {/* Modal Header */}
        <div
          className="px-5 py-4 border-b flex items-center justify-between gap-3 shrink-0"
          style={{ borderColor: borderCol }}
        >
          <div className="min-w-0">
            <h2
              id="music-studio-heading"
              className="font-display text-lg font-bold truncate"
              style={{ color: textMain }}
            >
              音乐工坊 · 节拍解析与 Lyria AI 作曲
            </h2>
            <p className="text-xs mt-0.5 truncate" style={{ color: textMuted }}>
              导入本地音频或用 AI 模板 / 随机灵感生成曲目，自动编谱并离线保存
            </p>
          </div>
          <button
            type="button"
            aria-label="关闭音乐工坊"
            onClick={onClose}
            className="w-11 h-11 rounded-xl border flex items-center justify-center shrink-0 cursor-pointer"
            style={{
              backgroundColor: innerBg,
              borderColor: borderCol,
              color: textMain,
            }}
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Mode Switch Tabs */}
        <div className="px-5 pt-3.5 shrink-0">
          <div
            className="grid grid-cols-2 gap-1.5 p-1 rounded-xl"
            style={{ backgroundColor: innerBg }}
            role="tablist"
          >
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'upload'}
              onClick={() => {
                setTab('upload');
                setErrorMsg(null);
              }}
              className="min-h-[42px] px-3 py-2 rounded-lg text-xs sm:text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer transition-colors"
              style={{
                backgroundColor:
                  tab === 'upload' ? currentTheme.accentHex : 'transparent',
                color: tab === 'upload' ? currentTheme.accentTextHex : textMuted,
              }}
            >
              <Upload className="w-4 h-4 shrink-0" />
              <span>本地音频导入</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'lyria'}
              onClick={() => {
                setTab('lyria');
                setErrorMsg(null);
              }}
              className="min-h-[42px] px-3 py-2 rounded-lg text-xs sm:text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer transition-colors"
              style={{
                backgroundColor:
                  tab === 'lyria' ? currentTheme.accentHex : 'transparent',
                color: tab === 'lyria' ? currentTheme.accentTextHex : textMuted,
              }}
            >
              <Sparkles className="w-4 h-4 shrink-0" />
              <span>Google Lyria AI 作曲</span>
            </button>
          </div>
        </div>

        {/* Scrollable Body */}
        <div className="p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] overflow-y-auto space-y-4">
          {tab === 'upload' ? (
            <div className="space-y-3">
              <input
                ref={fileInputRef}
                type="file"
                accept="audio/*,.wav,.mp3,.ogg,.m4a"
                data-testid="audio-file-input"
                onChange={handleFileChange}
                className="sr-only"
                id="local-audio-upload"
              />
              <label
                htmlFor="local-audio-upload"
                className={`block w-full rounded-2xl border-2 border-dashed text-center cursor-pointer transition-colors ${
                  analyzedTrack ? 'p-3.5' : 'p-6'
                }`}
                style={{
                  backgroundColor: innerBg,
                  borderColor: currentTheme.accentHex,
                }}
              >
                <div className="flex flex-col items-center gap-1.5">
                  {analyzing ? (
                    <Loader2
                      className="w-6 h-6 animate-spin"
                      style={{ color: currentTheme.accentHex }}
                    />
                  ) : (
                    <Music
                      className="w-6 h-6"
                      style={{ color: currentTheme.accentHex }}
                    />
                  )}
                  <span
                    className="font-display text-sm font-bold"
                    style={{ color: textMain }}
                  >
                    {analyzing
                      ? '正在解码并分析节拍起始点与频段能量…'
                      : analyzedTrack
                        ? '点击重新选择其他本地音乐文件（MP3 / WAV / OGG）'
                        : '点击选择本地音乐文件（MP3 / WAV / OGG）'}
                  </span>
                  {!analyzedTrack && (
                    <span className="text-xs" style={{ color: textMuted }}>
                      自动检测 BPM 与音乐段落能量，生成多比率复合节奏模块并持久化到本地曲库
                    </span>
                  )}
                </div>
              </label>
            </div>
          ) : (
            <form onSubmit={handleLyriaGenerate} className="space-y-4">
              {/* API Key Settings (Android: Keystore AES-256-GCM persistent; Web: Ephemeral In-Memory) */}
              <div
                className="rounded-xl border p-3 space-y-2.5"
                style={{ backgroundColor: innerBg, borderColor: borderCol }}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    {isAndroidNative ? (
                      <Lock
                        className="w-4 h-4 shrink-0"
                        style={{ color: currentTheme.accentHex }}
                      />
                    ) : (
                      <KeyRound
                        className="w-4 h-4 shrink-0"
                        style={{ color: currentTheme.accentHex }}
                      />
                    )}
                    <div className="min-w-0">
                      <div
                        className="text-xs font-semibold truncate"
                        style={{ color: textMain }}
                      >
                        {isAndroidNative
                          ? 'API 密钥设置（Android 安全模块加密保存）'
                          : 'API 密钥设置（临时会话 · 不留存密钥）'}
                      </div>
                      <div
                        className="text-[11px] truncate"
                        data-testid="api-key-status-text"
                        style={{ color: textMuted }}
                      >
                        {isAndroidNative
                          ? hasSavedAndroidKey
                            ? `已通过 ${androidKeyStatus.backend} 加密保存（${androidKeyStatus.maskedKey}），重启无需重输`
                            : 'Android 端直连 Google Lyria，请在此保存您的 Gemini API Key'
                          : hasUserKey
                            ? '当前优先使用您传入的临时密钥（刷新即清除）'
                            : serverHealth.envKeyConfigured
                              ? `已就绪 · 使用环境密钥 (${serverHealth.envKeyName ?? 'env'})`
                              : '未检测到环境密钥，可在此临时传入个人 Gemini API Key'}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    data-testid="toggle-key-settings"
                    onClick={() => setShowKeySettings((v) => !v)}
                    aria-expanded={showKeySettings}
                    className="min-h-[34px] px-2.5 rounded-lg border text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer"
                    style={{
                      backgroundColor: surfaceBg,
                      borderColor: borderCol,
                      color: textMain,
                    }}
                  >
                    {showKeySettings
                      ? '收起设置'
                      : isAndroidNative
                        ? hasSavedAndroidKey
                          ? '管理安全密钥'
                          : '配置密钥'
                        : hasUserKey
                          ? '修改临时密钥'
                          : '传入密钥'}
                  </button>
                </div>

                {showKeySettings && (
                  <div className="pt-2 border-t space-y-2.5" style={{ borderColor: borderCol }}>
                    <label
                      htmlFor="ephemeral-api-key-input"
                      className="block text-[11px] font-medium"
                      style={{ color: textMuted }}
                    >
                      {isAndroidNative
                        ? hasSavedAndroidKey
                          ? `当前已保存密钥：${androidKeyStatus.maskedKey}（输入新密钥可覆盖保存）`
                          : '输入 Gemini / Lyria API Key（将由 Android Keystore AES-256-GCM 硬件加密保存）'
                        : '自定义 Gemini / Lyria API Key（留空则自动使用服务端环境密钥）'}
                    </label>
                    <div className="flex items-center gap-1.5">
                      <input
                        id="ephemeral-api-key-input"
                        data-testid="ephemeral-api-key-input"
                        type={revealKey ? 'text' : 'password'}
                        value={sessionApiKey}
                        onChange={(e) => onChangeSessionApiKey(e.target.value)}
                        autoComplete="off"
                        autoCorrect="off"
                        autoCapitalize="off"
                        spellCheck={false}
                        placeholder={
                          isAndroidNative
                            ? hasSavedAndroidKey
                              ? '留空将直接使用安全模块中已保存的密钥'
                              : '粘贴 Gemini API Key，点击“加密保存”持久存储'
                            : '粘贴您的 Gemini API Key（仅本次会话内存生效）'
                        }
                        className="flex-1 min-h-[40px] rounded-xl border px-3 text-xs font-mono-num outline-none"
                        style={{
                          backgroundColor: surfaceBg,
                          borderColor: borderCol,
                          color: textMain,
                        }}
                      />
                      <button
                        type="button"
                        aria-label={revealKey ? '隐藏密钥' : '显示密钥'}
                        onClick={() => setRevealKey((v) => !v)}
                        className="w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 cursor-pointer"
                        style={{
                          backgroundColor: surfaceBg,
                          borderColor: borderCol,
                          color: textMain,
                        }}
                      >
                        {revealKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                      {!isAndroidNative && hasUserKey && (
                        <button
                          type="button"
                          onClick={() => onChangeSessionApiKey('')}
                          className="min-h-[40px] px-2.5 rounded-xl border text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer"
                          style={{
                            backgroundColor: surfaceBg,
                            borderColor: borderCol,
                            color: textMain,
                          }}
                        >
                          清除
                        </button>
                      )}
                    </div>

                    {isAndroidNative && (
                      <div className="space-y-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            data-testid="save-android-key-btn"
                            onClick={handleSaveAndroidKey}
                            disabled={!hasUserKey}
                            className="min-h-[38px] px-3 rounded-xl font-semibold text-xs flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                            style={{
                              backgroundColor: currentTheme.accentHex,
                              color: currentTheme.accentTextHex,
                            }}
                          >
                            <Lock className="w-3.5 h-3.5 shrink-0" />
                            <span>加密保存至本机</span>
                          </button>
                          {hasSavedAndroidKey && (
                            <button
                              type="button"
                              data-testid="clear-android-key-btn"
                              onClick={handleClearAndroidKey}
                              className="min-h-[38px] px-3 rounded-xl border text-xs font-medium flex items-center gap-1.5 cursor-pointer"
                              style={{
                                backgroundColor: surfaceBg,
                                borderColor: borderCol,
                                color: textMain,
                              }}
                            >
                              <Trash2 className="w-3.5 h-3.5 shrink-0" />
                              <span>清除安全密钥</span>
                            </button>
                          )}
                        </div>
                        <label
                          className="flex items-center gap-2 text-[11px] cursor-pointer select-none"
                          style={{ color: textMuted }}
                        >
                          <input
                            type="checkbox"
                            checked={autoSaveAndroidKey}
                            onChange={(e) => setAutoSaveAndroidKey(e.target.checked)}
                            className="rounded"
                          />
                          <span>直接点击生成时，自动将新输入的密钥加密保存至 Android Keystore</span>
                        </label>
                      </div>
                    )}

                    {keyNotice && (
                      <div
                        data-testid="api-key-notice"
                        className="flex items-center gap-1.5 text-[11px] font-medium"
                        style={{ color: currentTheme.accentHex }}
                      >
                        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                        <span>{keyNotice}</span>
                      </div>
                    )}

                    <div className="flex items-center gap-1.5 text-[11px]" style={{ color: textMuted }}>
                      <ShieldCheck
                        className="w-3.5 h-3.5 shrink-0"
                        style={{ color: currentTheme.accentHex }}
                      />
                      <span>
                        {isAndroidNative
                          ? '安全保护：密钥由 Android Keystore (AES-256-GCM) 加密存放于本机隔离区并禁止云备份，仅在原生网络层使用，不回传明文给页面。'
                          : '安全承诺：网页端密钥仅保留在当前页面内存，绝不写入 localStorage、IndexedDB 或服务器日志。'}
                      </span>
                    </div>
                  </div>
                )}
              </div>

              {/* 10 Categorized AI Prompt Templates */}
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-medium" style={{ color: textMuted }}>
                    AI 音乐提示词模板（{AI_PROMPT_TEMPLATES.length} 套曲风模板）
                  </span>
                  <div
                    className="flex items-center gap-1 flex-wrap"
                    role="tablist"
                    aria-label="提示词模板分类"
                  >
                    {AI_CATEGORY_TABS.map((cat) => {
                      const active = templateCategory === cat.id;
                      return (
                        <button
                          key={cat.id}
                          type="button"
                          role="tab"
                          aria-selected={active}
                          onClick={() => setTemplateCategory(cat.id)}
                          className="px-2 py-1 rounded-lg text-[11px] font-medium cursor-pointer transition-colors"
                          style={{
                            backgroundColor: active
                              ? currentTheme.accentHex
                              : innerBg,
                            color: active ? currentTheme.accentTextHex : textMuted,
                          }}
                        >
                          {cat.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5 max-h-[144px] overflow-y-auto pr-0.5">
                  {filteredTemplates.map((tpl) => {
                    const selected = activeTemplateId === tpl.id;
                    return (
                      <button
                        key={tpl.id}
                        type="button"
                        onClick={() => handleApplyTemplate(tpl.id)}
                        aria-pressed={selected}
                        className="rounded-xl border px-2.5 py-2 text-left transition-colors cursor-pointer"
                        style={{
                          backgroundColor: selected ? surfaceBg : innerBg,
                          borderColor: selected
                            ? currentTheme.accentHex
                            : borderCol,
                        }}
                      >
                        <div
                          className="text-xs font-semibold truncate"
                          style={{ color: textMain }}
                        >
                          {tpl.title}
                        </div>
                        <div
                          className="text-[10px] font-mono-num mt-0.5 truncate"
                          style={{ color: selected ? currentTheme.accentHex : textMuted }}
                        >
                          {tpl.bpmHint} BPM · {tpl.defaultDurationSec}s · {tpl.categoryLabel}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Prompt Editor + Quick Randomize Button */}
              <div>
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <label
                    htmlFor="lyria-prompt"
                    className="text-xs font-medium"
                    style={{ color: textMuted }}
                  >
                    音乐风格与情绪提示词（{lyriaTitle || '自定义创作'}）
                  </label>
                  <button
                    type="button"
                    data-testid="roll-random-prompt"
                    onClick={handleRollRandomIdea}
                    className="px-2.5 py-1 rounded-lg border text-xs font-medium flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                    style={{
                      backgroundColor: innerBg,
                      borderColor: borderCol,
                      color: textMain,
                    }}
                  >
                    <Shuffle className="w-3.5 h-3.5" style={{ color: currentTheme.accentHex }} />
                    <span>换个随机灵感</span>
                  </button>
                </div>
                <textarea
                  id="lyria-prompt"
                  rows={3}
                  value={lyriaPrompt}
                  onChange={(e) => {
                    setLyriaPrompt(e.target.value);
                    setActiveTemplateId('');
                  }}
                  placeholder="例如：轻快的午夜爵士钢琴独奏，带清脆鼓点，124 BPM..."
                  className="w-full rounded-xl border px-3.5 py-2.5 text-sm outline-none resize-none"
                  style={{
                    backgroundColor: innerBg,
                    borderColor: borderCol,
                    color: textMain,
                  }}
                />
              </div>

              {/* AI Music Duration Control Options */}
              <div>
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <span
                    className="text-xs font-medium flex items-center gap-1.5"
                    style={{ color: textMuted }}
                  >
                    <Clock className="w-3.5 h-3.5" />
                    <span>AI 生成音乐长度控制</span>
                  </span>
                  <span className="text-[11px] font-mono-num" style={{ color: currentTheme.accentHex }}>
                    {lyriaDurationSec <= 30
                      ? 'Lyria Clip · ≤30秒快速生成'
                      : 'Lyria Pro · 完整曲目生成'}
                  </span>
                </div>
                <div
                  className="grid grid-cols-5 gap-1.5"
                  role="group"
                  aria-label="音乐长度选择"
                >
                  {AI_DURATION_OPTIONS.map((opt) => {
                    const active = lyriaDurationSec === opt.seconds;
                    return (
                      <button
                        key={opt.seconds}
                        type="button"
                        data-testid={`duration-${opt.seconds}`}
                        aria-pressed={active}
                        onClick={() => handleSelectDuration(opt.seconds)}
                        className="min-h-[44px] px-1.5 py-1.5 rounded-xl border text-center transition-colors cursor-pointer"
                        style={{
                          backgroundColor: active
                            ? currentTheme.accentHex
                            : innerBg,
                          borderColor: active
                            ? currentTheme.accentHex
                            : borderCol,
                          color: active ? currentTheme.accentTextHex : textMain,
                        }}
                      >
                        <div className="text-xs font-mono-num font-bold">
                          {opt.label}
                        </div>
                        <div
                          className="text-[10px] truncate"
                          style={{
                            color: active
                              ? currentTheme.accentTextHex
                              : textMuted,
                            opacity: active ? 0.9 : 1,
                          }}
                        >
                          {opt.sublabel}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Model & BPM Controls */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="lyria-model"
                    className="block text-xs font-medium mb-1"
                    style={{ color: textMuted }}
                  >
                    Lyria 模型版本（随长度自动匹配）
                  </label>
                  <select
                    id="lyria-model"
                    value={lyriaModel}
                    onChange={(e) =>
                      setLyriaModel(e.target.value as LyriaModelId)
                    }
                    className="w-full min-h-[42px] rounded-xl border px-3 text-xs sm:text-sm"
                    style={{
                      backgroundColor: innerBg,
                      borderColor: borderCol,
                      color: textMain,
                    }}
                  >
                    <option value="lyria-3-clip-preview">
                      Lyria Clip (lyria-3-clip-preview · 15–30秒)
                    </option>
                    <option value="lyria-3-pro-preview">
                      Lyria Pro (lyria-3-pro-preview · 60–120秒)
                    </option>
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="lyria-bpm"
                    className="block text-xs font-medium mb-1"
                    style={{ color: textMuted }}
                  >
                    期望速度参考（BPM）
                  </label>
                  <input
                    id="lyria-bpm"
                    type="number"
                    min={76}
                    max={172}
                    value={lyriaBpmHint}
                    onChange={(e) => setLyriaBpmHint(Number(e.target.value) || 120)}
                    className="w-full min-h-[42px] rounded-xl border px-3 text-sm font-mono-num"
                    style={{
                      backgroundColor: innerBg,
                      borderColor: borderCol,
                      color: textMain,
                    }}
                  />
                </div>
              </div>

              {/* Action Buttons: Generate Current Prompt vs One-Click Random AI Music */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <button
                  type="submit"
                  data-testid="lyria-generate-btn"
                  disabled={lyriaLoading}
                  className="min-h-[46px] px-3 rounded-xl font-semibold text-xs sm:text-sm flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                  style={{
                    backgroundColor: currentTheme.accentHex,
                    color: currentTheme.accentTextHex,
                  }}
                >
                  {lyriaLoading ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                      <span className="truncate">{lyriaStatusText || '正在生成…'}</span>
                    </>
                  ) : (
                    <>
                      <Sparkles className="w-4 h-4 shrink-0" />
                      <span>生成 {lyriaDurationSec}s AI 音乐并编谱</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  data-testid="lyria-random-generate-btn"
                  disabled={lyriaLoading}
                  onClick={() => void handleRandomGenerateNow()}
                  className="min-h-[46px] px-3 rounded-xl border font-semibold text-xs sm:text-sm flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                  style={{
                    backgroundColor: innerBg,
                    borderColor: currentTheme.accentHex,
                    color: textMain,
                  }}
                >
                  <Dices
                    className="w-4 h-4 shrink-0"
                    style={{ color: currentTheme.accentHex }}
                  />
                  <span>随机 AI 音乐一键生成</span>
                </button>
              </div>
            </form>
          )}

          {/* Error Banner */}
          {errorMsg && (
            <div
              role="alert"
              className="rounded-xl border px-3.5 py-3 text-xs sm:text-sm flex items-start gap-2.5"
              style={{
                backgroundColor: 'rgba(220, 38, 38, 0.14)',
                borderColor: 'rgba(239, 68, 68, 0.45)',
                color: currentTheme.isLight ? '#991b1b' : '#fecaca',
              }}
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* Analyzed Rhythm Modules & Ratio Verification Blueprint */}
          {analyzedTrack && (
            <div
              data-testid="custom-analysis-result"
              className="rounded-2xl border p-4 space-y-4"
              style={{ backgroundColor: innerBg, borderColor: currentTheme.accentHex }}
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <div className="text-xs font-medium" style={{ color: currentTheme.accentHex }}>
                    解析完成 · 已生成成比率节奏模块
                  </div>
                  <h3
                    className="font-display text-base sm:text-lg font-bold mt-0.5"
                    style={{ color: textMain }}
                  >
                    {analyzedTrack.title}
                  </h3>
                </div>
                <div className="text-right font-mono-num text-xs" style={{ color: textMuted }}>
                  <div className="font-bold text-sm" style={{ color: textMain }}>
                    {analyzedTrack.analysis.detectedBpm} BPM
                  </div>
                  <div>
                    时长 {analyzedTrack.analysis.durationSec.toFixed(1)}s · 主题{' '}
                    {VISUAL_THEMES[analyzedTrack.themeId].name}
                  </div>
                </div>
              </div>

              {/* Key Quantitative Ratio Verification Strip */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center">
                <div
                  className="rounded-xl p-2.5 border"
                  style={{ backgroundColor: surfaceBg, borderColor: borderCol }}
                >
                  <div className="text-[11px]" style={{ color: textMuted }}>
                    原节奏比率锁定
                  </div>
                  <div
                    className="font-mono-num text-base font-bold mt-0.5"
                    data-testid="metric-beat-lock"
                    style={{ color: currentTheme.accentHex }}
                  >
                    {Math.round(analyzedTrack.chart.metrics.beatLockRatio * 100)}%
                  </div>
                </div>
                <div
                  className="rounded-xl p-2.5 border"
                  style={{ backgroundColor: surfaceBg, borderColor: borderCol }}
                >
                  <div className="text-[11px]" style={{ color: textMuted }}>
                    使用比率种类
                  </div>
                  <div
                    className="font-mono-num text-base font-bold mt-0.5"
                    data-testid="metric-unique-ratios"
                    style={{ color: textMain }}
                  >
                    {analyzedTrack.chart.metrics.uniqueRatiosUsed} 种
                  </div>
                </div>
                <div
                  className="rounded-xl p-2.5 border"
                  style={{ backgroundColor: surfaceBg, borderColor: borderCol }}
                >
                  <div className="text-[11px]" style={{ color: textMuted }}>
                    平均密度
                  </div>
                  <div
                    className="font-mono-num text-base font-bold mt-0.5"
                    data-testid="metric-tiles-per-beat"
                    style={{ color: textMain }}
                  >
                    {analyzedTrack.chart.metrics.averageTilesPerBeat} 块/拍
                  </div>
                </div>
                <div
                  className="rounded-xl p-2.5 border"
                  style={{ backgroundColor: surfaceBg, borderColor: borderCol }}
                >
                  <div className="text-[11px]" style={{ color: textMuted }}>
                    黑块总数
                  </div>
                  <div
                    className="font-mono-num text-base font-bold mt-0.5"
                    data-testid="metric-total-tiles"
                    style={{ color: textMain }}
                  >
                    {analyzedTrack.chart.metrics.totalTiles}
                  </div>
                </div>
              </div>

              {/* Ratio Multiplier Adjustment */}
              <div>
                <div className="text-xs font-medium mb-1.5" style={{ color: textMuted }}>
                  调整生成节奏倍率（实时重算成比率模块）
                </div>
                <div className="grid grid-cols-4 gap-1.5">
                  {([0.75, 1.0, 1.25, 1.5] as RatioScalePreset[]).map((sc) => (
                    <button
                      key={sc}
                      type="button"
                      onClick={() => handleRegenerateWithScale(sc)}
                      className="min-h-[38px] rounded-lg border text-xs font-mono-num font-semibold cursor-pointer"
                      style={{
                        backgroundColor:
                          ratioScale === sc ? currentTheme.accentHex : surfaceBg,
                        borderColor:
                          ratioScale === sc ? currentTheme.accentHex : borderCol,
                        color:
                          ratioScale === sc ? currentTheme.accentTextHex : textMain,
                      }}
                    >
                      {sc}x
                    </button>
                  ))}
                </div>
              </div>

              {/* Beat Ratio Histogram */}
              <div>
                <div className="text-xs font-medium mb-1.5" style={{ color: textMuted }}>
                  节拍比率分布（相对原曲 1 拍 B = {analyzedTrack.analysis.beatDurationSec.toFixed(2)}s）
                </div>
                <div className="grid grid-cols-7 gap-1 text-center font-mono-num">
                  {RATIO_ORDER.map((rk) => {
                    const count = analyzedTrack.chart.metrics.ratioHistogram[rk] ?? 0;
                    return (
                      <div
                        key={rk}
                        className="rounded-lg py-1.5 px-1 border"
                        style={{
                          backgroundColor: surfaceBg,
                          borderColor:
                            count > 0 ? currentTheme.accentHex : borderCol,
                          opacity: count > 0 ? 1 : 0.45,
                        }}
                      >
                        <div className="text-[10px]" style={{ color: textMuted }}>
                          {rk}B
                        </div>
                        <div className="text-xs font-bold" style={{ color: textMain }}>
                          {count}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Generated Rhythm Modules List */}
              <div>
                <div className="text-xs font-medium mb-1.5" style={{ color: textMuted }}>
                  段落节奏模块（高能段落自动提升黑块密度）
                </div>
                <div className="space-y-1.5 max-h-[140px] overflow-y-auto pr-1">
                  {analyzedTrack.chart.modules.map((mod) => (
                    <div
                      key={mod.index}
                      className="rounded-lg border px-3 py-2 flex items-center justify-between gap-2 text-xs"
                      style={{ backgroundColor: surfaceBg, borderColor: borderCol }}
                    >
                      <div className="min-w-0">
                        <div className="font-semibold truncate" style={{ color: textMain }}>
                          {mod.name}
                        </div>
                        <div className="text-[11px] truncate" style={{ color: textMuted }}>
                          {mod.ratioSignatureLabel}
                        </div>
                      </div>
                      <div className="text-right font-mono-num shrink-0" style={{ color: textMuted }}>
                        <div style={{ color: textMain }}>{mod.tileCount} 块</div>
                        <div>
                          {mod.startSec.toFixed(0)}s–{mod.endSec.toFixed(0)}s
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Theme Override Selector (8 themes) */}
              <div className="space-y-1.5">
                <div className="text-xs font-medium" style={{ color: textMuted }}>
                  背景风格（8 套主题可选）：
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                  {THEME_LIST.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() =>
                        setAnalyzedTrack({ ...analyzedTrack, themeId: t.id })
                      }
                      className="min-h-[36px] px-2.5 py-1 rounded-lg border text-xs font-medium cursor-pointer truncate"
                      style={{
                        backgroundColor:
                          analyzedTrack.themeId === t.id ? t.accentHex : surfaceBg,
                        borderColor:
                          analyzedTrack.themeId === t.id ? t.accentHex : borderCol,
                        color:
                          analyzedTrack.themeId === t.id ? t.accentTextHex : textMain,
                      }}
                    >
                      {t.name}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Pinned Footer CTA once track analysis completes */}
        {analyzedTrack && (
          <div
            className="px-5 py-3.5 border-t shrink-0"
            style={{ backgroundColor: surfaceBg, borderColor: borderCol }}
          >
            <button
              type="button"
              data-testid="play-custom-track"
              onClick={handleConfirmPlay}
              className="w-full min-h-[48px] rounded-xl font-display text-sm sm:text-base font-extrabold flex items-center justify-center gap-2 cursor-pointer"
              style={{
                backgroundColor: currentTheme.accentHex,
                color: currentTheme.accentTextHex,
              }}
            >
              <Play className="w-5 h-5 fill-current" />
              <span>载入新节奏模块并开始游玩</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
