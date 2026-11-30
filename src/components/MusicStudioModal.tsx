import { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Loader2,
  Music,
  Play,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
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
  activeTheme: VisualTheme;
  defaultRatioScale: RatioScalePreset;
  onClose: () => void;
  onAdoptAndPlay: (
    stage: StageConfig,
    audioBuffer: AudioBuffer,
    audioBytes: ArrayBuffer,
    mimeType: string,
  ) => void;
}

const LYRIA_PROMPT_PRESETS = [
  {
    label: '午夜爵士钢琴',
    prompt:
      'Smooth midnight Tokyo jazz piano trio with warm upright bass and subtle brush snare swing, 122 BPM, clear melodic accents',
    bpmHint: 122,
  },
  {
    label: '东方竹笛电音',
    prompt:
      'Energetic melodic electronic dance track blending crisp bamboo flute arpeggios with punchy bass drops, 140 BPM',
    bpmHint: 140,
  },
  {
    label: '琉璃晨光圆舞',
    prompt:
      'Bright shimmering celesta and acoustic strings waltz with uplifting rhythmic piano motifs, 116 BPM',
    bpmHint: 116,
  },
];

const RATIO_ORDER: BeatRatioKey[] = ['1/4', '1/3', '1/2', '2/3', '1', '3/2', '2'];

export function MusicStudioModal({
  open,
  initialTab,
  activeTheme,
  defaultRatioScale,
  onClose,
  onAdoptAndPlay,
}: MusicStudioModalProps) {
  const [tab, setTab] = useState<'upload' | 'lyria'>(initialTab);

  useEffect(() => {
    if (open) {
      setTab(initialTab);
      setErrorMsg(null);
    }
  }, [open, initialTab]);
  const [ratioScale, setRatioScale] = useState<RatioScalePreset>(defaultRatioScale);
  const [analyzing, setAnalyzing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [analyzedTrack, setAnalyzedTrack] = useState<AnalyzedCustomTrack | null>(null);

  // Lyria form state
  const [lyriaPrompt, setLyriaPrompt] = useState(LYRIA_PROMPT_PRESETS[0].prompt);
  const [lyriaModel, setLyriaModel] = useState<'lyria-3-clip-preview' | 'lyria-3-pro-preview'>(
    'lyria-3-clip-preview',
  );
  const [lyriaBpmHint, setLyriaBpmHint] = useState<number>(122);
  const [lyriaLoading, setLyriaLoading] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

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
      // Reset file input so re-selecting same file triggers onChange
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

  const handleLyriaGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = lyriaPrompt.trim();
    if (!trimmed) {
      setErrorMsg('请输入 Lyria AI 音乐创作提示词。');
      return;
    }

    setErrorMsg(null);
    setLyriaLoading(true);

    try {
      const resp = await fetch('/api/lyria/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: trimmed,
          model: lyriaModel,
          bpmHint: lyriaBpmHint,
        }),
      });
      const data = (await resp.json()) as {
        audioDataUrl?: string;
        lyrics?: string;
        error?: string;
      };

      if (!resp.ok || !data.audioDataUrl) {
        throw new Error(data.error || `Lyria 请求失败 (${resp.status})`);
      }

      const { audioBuffer, monoPcm, sampleRate, rawBytes, mimeType } =
        await audioPlayer.decodeDataUrl(data.audioDataUrl);
      const shortTitle = `Lyria · ${trimmed.slice(0, 14)}${trimmed.length > 14 ? '…' : ''}`;
      const result = buildAnalyzedTrack(
        shortTitle,
        'lyria',
        audioBuffer,
        rawBytes,
        mimeType,
        monoPcm,
        sampleRate,
        ratioScale,
        data.lyrics,
      );
      setAnalyzedTrack(result);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Google Lyria 音乐生成失败。',
      );
    } finally {
      setLyriaLoading(false);
    }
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
          <div>
            <h2
              id="music-studio-heading"
              className="font-display text-lg font-bold"
              style={{ color: textMain }}
            >
              音乐工坊 · 节拍解析与 Lyria AI 接口
            </h2>
            <p className="text-xs mt-0.5" style={{ color: textMuted }}>
              导入本地音频或调用 Google Lyria 作曲，自动生成成比率的节奏模块并切换背景风格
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
        <div className="p-5 overflow-y-auto space-y-4">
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
                      自动检测 BPM 与音乐段落能量，生成多比率复合节奏模块与匹配视觉主题
                    </span>
                  )}
                </div>
              </label>
            </div>
          ) : (
            <form onSubmit={handleLyriaGenerate} className="space-y-3.5">
              <div>
                <label
                  htmlFor="lyria-prompt"
                  className="block text-xs font-medium mb-1.5"
                  style={{ color: textMuted }}
                >
                  音乐风格与情绪描述（将通过服务端调用 Google Lyria API）
                </label>
                <textarea
                  id="lyria-prompt"
                  rows={3}
                  value={lyriaPrompt}
                  onChange={(e) => setLyriaPrompt(e.target.value)}
                  placeholder="例如：轻快的午夜爵士钢琴独奏，带清脆鼓点，124 BPM..."
                  className="w-full rounded-xl border px-3.5 py-2.5 text-sm outline-none resize-none"
                  style={{
                    backgroundColor: innerBg,
                    borderColor: borderCol,
                    color: textMain,
                  }}
                />
                <div className="flex flex-wrap gap-1.5 mt-2">
                  {LYRIA_PROMPT_PRESETS.map((preset) => (
                    <button
                      key={preset.label}
                      type="button"
                      onClick={() => {
                        setLyriaPrompt(preset.prompt);
                        setLyriaBpmHint(preset.bpmHint);
                      }}
                      className="px-2.5 py-1.5 rounded-lg border text-xs font-medium cursor-pointer"
                      style={{
                        backgroundColor: innerBg,
                        borderColor: borderCol,
                        color: textMain,
                      }}
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="lyria-model"
                    className="block text-xs font-medium mb-1"
                    style={{ color: textMuted }}
                  >
                    Lyria 模型版本
                  </label>
                  <select
                    id="lyria-model"
                    value={lyriaModel}
                    onChange={(e) =>
                      setLyriaModel(
                        e.target.value as
                          | 'lyria-3-clip-preview'
                          | 'lyria-3-pro-preview',
                      )
                    }
                    className="w-full min-h-[42px] rounded-xl border px-3 text-xs sm:text-sm"
                    style={{
                      backgroundColor: innerBg,
                      borderColor: borderCol,
                      color: textMain,
                    }}
                  >
                    <option value="lyria-3-clip-preview">
                      Lyria Clip (lyria-3-clip-preview · 30秒)
                    </option>
                    <option value="lyria-3-pro-preview">
                      Lyria Pro (lyria-3-pro-preview · 完整曲目)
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

              <button
                type="submit"
                disabled={lyriaLoading}
                className="w-full min-h-[46px] rounded-xl font-semibold text-sm flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                style={{
                  backgroundColor: currentTheme.accentHex,
                  color: currentTheme.accentTextHex,
                }}
              >
                {lyriaLoading ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>正在调用 Google Lyria 生成音乐…</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="w-4 h-4" />
                    <span>调用 Lyria 生成音乐并自动编谱</span>
                  </>
                )}
              </button>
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
