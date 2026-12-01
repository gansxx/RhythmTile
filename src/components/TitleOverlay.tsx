import {
  Infinity as InfinityIcon,
  Music2,
  Play,
  Settings,
  Shuffle,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Trophy,
} from 'lucide-react';
import { THEME_LIST, VISUAL_THEMES } from '../game/themes';
import type { VisualTheme } from '../game/themes';
import type { PlayMode, RatioScalePreset, StageConfig, ThemeId } from '../game/types';
import { TitleEmblem } from './TitleEmblem';

interface TitleOverlayProps {
  stages: StageConfig[];
  selectedStageId: string;
  activeTheme: VisualTheme;
  ratioScale: RatioScalePreset;
  playMode: PlayMode;
  bestScores: Record<string, number>;
  recordCount: number;
  onSelectStage: (stageId: string) => void;
  onDeleteCustomStage: (stageId: string) => void;
  onShuffleStages: () => void;
  onChangeRatioScale: (scale: RatioScalePreset) => void;
  onChangePlayMode: (mode: PlayMode) => void;
  onChangeThemeOverride: (themeId: ThemeId) => void;
  onStartGame: () => void;
  onOpenMusicStudio: (initialTab?: 'upload' | 'lyria', showKeySettings?: boolean) => void;
  onOpenScoreHistory: () => void;
  hasSessionApiKey?: boolean;
  isAndroidNative?: boolean;
}

const RATIO_PRESETS: Array<{ value: RatioScalePreset; label: string }> = [
  { value: 0.75, label: '0.75x 舒缓' },
  { value: 1.0, label: '1.0x 标准' },
  { value: 1.25, label: '1.25x 进阶' },
  { value: 1.5, label: '1.5x 疾速' },
];

export function TitleOverlay({
  stages,
  selectedStageId,
  activeTheme,
  ratioScale,
  playMode,
  bestScores,
  recordCount,
  onSelectStage,
  onDeleteCustomStage,
  onShuffleStages,
  onChangeRatioScale,
  onChangePlayMode,
  onChangeThemeOverride,
  onStartGame,
  onOpenMusicStudio,
  onOpenScoreHistory,
  hasSessionApiKey = false,
  isAndroidNative = false,
}: TitleOverlayProps) {
  const selectedStage =
    stages.find((s) => s.id === selectedStageId) ?? stages[0];
  const chart = selectedStage?.chart;
  const isEndless = playMode === 'endless';

  const panelBg = activeTheme.isLight
    ? 'rgba(255, 255, 255, 0.92)'
    : 'rgba(11, 18, 34, 0.88)';
  const subSurface = activeTheme.isLight
    ? 'rgba(241, 245, 249, 0.92)'
    : 'rgba(20, 29, 49, 0.86)';
  const textMain = activeTheme.isLight ? '#0f172a' : '#f8fafc';
  const textMuted = activeTheme.isLight ? '#475569' : '#cbd5e1';
  const borderCol = activeTheme.hudBorder;

  return (
    <div
      className="fixed inset-0 z-30 flex flex-col justify-between px-4 pt-3.5 pb-24 lg:py-5 sm:px-8 overflow-y-auto"
      role="main"
      aria-label="主选曲界面"
    >
      {/* Top Row: Bespoke SVG Emblem + Score History & Quick Shuffle */}
      <div className="w-full max-w-5xl mx-auto flex items-center justify-between gap-2 sm:gap-4">
        <TitleEmblem theme={activeTheme} />

        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <button
            type="button"
            data-testid="open-score-history"
            onClick={onOpenScoreHistory}
            className="min-h-[44px] px-2.5 sm:px-3.5 py-2 rounded-xl border text-xs sm:text-sm font-medium flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-transform active:scale-95 cursor-pointer"
            style={{
              backgroundColor: panelBg,
              borderColor: borderCol,
              color: textMain,
            }}
          >
            <Trophy className="w-4 h-4 shrink-0" style={{ color: activeTheme.accentHex }} />
            <span className="hidden sm:inline">战绩记录</span>
            <span className="sm:hidden">战绩</span>
            {recordCount > 0 && (
              <span className="font-mono-num text-[11px]" style={{ color: activeTheme.accentHex }}>
                ({recordCount})
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={onShuffleStages}
            className="min-h-[44px] px-2.5 sm:px-4 py-2 rounded-xl border text-xs sm:text-sm font-medium flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-transform active:scale-95 cursor-pointer"
            style={{
              backgroundColor: panelBg,
              borderColor: borderCol,
              color: textMain,
            }}
          >
            <Shuffle className="w-4 h-4 shrink-0" />
            <span className="hidden sm:inline">随机换3首关卡</span>
            <span className="sm:hidden">换曲</span>
          </button>

          <button
            type="button"
            data-testid="open-ai-settings"
            aria-label={isAndroidNative ? 'Android 安全密钥设置' : 'AI 临时密钥设置'}
            title={
              isAndroidNative
                ? '管理 Android Keystore 加密保存的 Gemini API Key'
                : '设置临时 Gemini API Key（不留存本地）'
            }
            onClick={() => onOpenMusicStudio('lyria', true)}
            className="w-11 h-11 rounded-xl border flex items-center justify-center shrink-0 transition-transform active:scale-95 cursor-pointer"
            style={{
              backgroundColor: panelBg,
              borderColor: hasSessionApiKey ? activeTheme.accentHex : borderCol,
              color: hasSessionApiKey ? activeTheme.accentHex : textMain,
            }}
          >
            <Settings className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Center Content anchored cleanly over calm viewport space */}
      <div className="w-full max-w-5xl mx-auto my-3 grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
        {/* Left/Main Column: 3 Default Music Stages + Persisted Imported Custom Stages */}
        <section
          className="lg:col-span-7 rounded-2xl border p-4 sm:p-5 flex flex-col justify-between"
          style={{ backgroundColor: panelBg, borderColor: borderCol }}
          aria-label="关卡曲目列表"
        >
          <div>
            <div className="flex items-baseline justify-between gap-2 pb-3 border-b" style={{ borderColor: borderCol }}>
              <h2
                className="font-display text-base sm:text-lg font-bold tracking-tight"
                style={{ color: textMain }}
              >
                默认三曲与本地曲库
              </h2>
              <span className="text-xs font-mono-num" style={{ color: textMuted }}>
                共 {stages.length} 首可游玩
              </span>
            </div>

            <div className="mt-3 space-y-2 lg:max-h-[352px] lg:overflow-y-auto lg:pr-0.5">
              {stages.map((stage) => {
                const isSelected = stage.id === selectedStage.id;
                const stageTheme = VISUAL_THEMES[stage.themeId];
                const best = bestScores[stage.id] ?? 0;
                const isCustom = stage.source !== 'builtin';
                const ratioInfo = stage.chart
                  ? `${stage.chart.modules.length} 节奏模块 · 节拍锁定 ${Math.round(
                      stage.chart.metrics.beatLockRatio * 100,
                    )}%`
                  : `${stage.bpm} BPM`;

                return (
                  <div
                    key={stage.id}
                    data-testid={`stage-item-${stage.id}`}
                    className="flex items-stretch gap-1.5"
                  >
                    <button
                      type="button"
                      onClick={() => onSelectStage(stage.id)}
                      aria-pressed={isSelected}
                      className="flex-1 min-w-0 text-left rounded-xl border px-3.5 py-2 transition-all cursor-pointer min-h-[60px]"
                      style={{
                        backgroundColor: isSelected
                          ? activeTheme.isLight
                            ? 'rgba(2, 132, 199, 0.1)'
                            : 'rgba(255, 255, 255, 0.08)'
                          : subSurface,
                        borderColor: isSelected ? activeTheme.accentHex : borderCol,
                      }}
                    >
                      <div className="flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 text-xs" style={{ color: textMuted }}>
                            <span className="font-mono-num font-semibold" style={{ color: activeTheme.accentHex }}>
                              {String(stage.stageNumber).padStart(2, '0')}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span className="truncate">{stage.difficultyLabel}</span>
                            <span aria-hidden="true">·</span>
                            <span className="whitespace-nowrap">{stageTheme.name}</span>
                          </div>
                          <div
                            className="font-display text-sm sm:text-base font-bold truncate mt-0.5"
                            style={{ color: textMain }}
                          >
                            {stage.title}
                          </div>
                          <div
                            className="text-xs truncate mt-0.5 font-mono-num"
                            style={{ color: textMuted }}
                          >
                            {stage.bpm} BPM · {ratioInfo}
                          </div>
                        </div>

                        <div className="text-right shrink-0">
                          <div
                            className="text-xs font-mono-num font-semibold"
                            style={{ color: textMain }}
                          >
                            {best > 0
                              ? `${isEndless ? '无尽 ' : '最高 '}${best.toLocaleString('zh-CN')}`
                              : `目标 ${stage.targetScore.toLocaleString('zh-CN')}`}
                          </div>
                          <div className="text-[11px] mt-0.5" style={{ color: isCustom ? activeTheme.accentHex : textMuted }}>
                            {stage.source === 'upload'
                              ? '离线已保存'
                              : stage.source === 'lyria'
                                ? 'Lyria 已保存'
                                : '内置默认'}
                          </div>
                        </div>
                      </div>
                    </button>

                    {isCustom && (
                      <button
                        type="button"
                        aria-label={`删除导入曲目 ${stage.title}`}
                        title="从本地曲库移除"
                        onClick={() => onDeleteCustomStage(stage.id)}
                        className="w-11 shrink-0 rounded-xl border flex items-center justify-center transition-colors cursor-pointer"
                        style={{
                          backgroundColor: subSurface,
                          borderColor: borderCol,
                          color: textMuted,
                        }}
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Segmented Speed / Proportional Ratio Multiplier Control */}
          <div className="mt-3.5 pt-3 border-t" style={{ borderColor: borderCol }}>
            <div className="flex items-center justify-between gap-2 mb-2">
              <span className="text-xs font-medium whitespace-nowrap" style={{ color: textMuted }}>
                <span className="hidden sm:inline">节奏比率倍率（保持原曲节拍比例）</span>
                <span className="sm:hidden">节奏比率倍率</span>
              </span>
              <span className="text-xs font-mono-num whitespace-nowrap shrink-0" style={{ color: activeTheme.accentHex }}>
                {chart
                  ? `均 ${chart.metrics.averageTilesPerBeat} 块/拍 · ${chart.metrics.uniqueRatiosUsed} 种比率`
                  : ''}
              </span>
            </div>
            <div
              className="grid grid-cols-4 gap-1.5 p-1 rounded-xl"
              style={{ backgroundColor: subSurface }}
              role="group"
              aria-label="节奏比率倍率"
            >
              {RATIO_PRESETS.map((preset) => {
                const active = ratioScale === preset.value;
                return (
                  <button
                    key={preset.value}
                    type="button"
                    onClick={() => onChangeRatioScale(preset.value)}
                    aria-pressed={active}
                    className="min-h-[38px] px-2 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer"
                    style={{
                      backgroundColor: active ? activeTheme.accentHex : 'transparent',
                      color: active ? activeTheme.accentTextHex : textMuted,
                    }}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>
          </div>
        </section>

        {/* Right Column: Mode Toggle + Selected Stage Blueprint + 8 Themes + Primary CTA */}
        <section
          className="lg:col-span-5 rounded-2xl border p-4 sm:p-5 flex flex-col justify-between gap-3.5"
          style={{ backgroundColor: panelBg, borderColor: borderCol }}
          aria-label="当前关卡配置与开始"
        >
          <div className="space-y-3.5">
            {/* Play Mode Switch: Stage Mode vs Endless Mode */}
            <div>
              <div
                className="grid grid-cols-2 gap-1.5 p-1 rounded-xl"
                style={{ backgroundColor: subSurface }}
                role="group"
                aria-label="游玩模式切换"
              >
                <button
                  type="button"
                  data-testid="mode-stage"
                  aria-pressed={!isEndless}
                  onClick={() => onChangePlayMode('stage')}
                  className="min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer"
                  style={{
                    backgroundColor: !isEndless ? activeTheme.accentHex : 'transparent',
                    color: !isEndless ? activeTheme.accentTextHex : textMuted,
                  }}
                >
                  <Play className="w-3.5 h-3.5 shrink-0" />
                  <span>关卡模式</span>
                </button>
                <button
                  type="button"
                  data-testid="mode-endless"
                  aria-pressed={isEndless}
                  onClick={() => onChangePlayMode('endless')}
                  className="min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer"
                  style={{
                    backgroundColor: isEndless ? activeTheme.accentHex : 'transparent',
                    color: isEndless ? activeTheme.accentTextHex : textMuted,
                  }}
                >
                  <InfinityIcon className="w-4 h-4 shrink-0" />
                  <span>无尽模式</span>
                </button>
              </div>
              {isEndless && (
                <div
                  className="mt-1.5 text-[11px] font-medium"
                  style={{ color: activeTheme.accentHex }}
                >
                  曲目无缝循环 · 每轮逐级加速 1.0×→1.45× · 整轮无伤回复 1 生命
                </div>
              )}
            </div>

            <div>
              <div className="text-xs font-medium" style={{ color: activeTheme.accentHex }}>
                当前选中曲目 · {selectedStage.difficultyLabel}
              </div>
              <h3
                className="font-display text-lg sm:text-xl font-extrabold mt-0.5 leading-snug truncate"
                style={{ color: textMain }}
              >
                {selectedStage.title}
              </h3>
              <p className="text-xs mt-0.5 truncate" style={{ color: textMuted }}>
                {selectedStage.subtitle}
              </p>
            </div>

            {/* Proportional Rhythm Module Summary */}
            {chart && (
              <div
                className="rounded-xl p-2.5 space-y-1.5 border"
                style={{ backgroundColor: subSurface, borderColor: borderCol }}
              >
                <div className="flex items-center justify-between text-xs">
                  <span style={{ color: textMuted }}>已生成节奏模块</span>
                  <span className="font-mono-num font-semibold" style={{ color: textMain }}>
                    {chart.tiles.length} 黑块 · {chart.metrics.holdTileCount} 长按 · {chart.metrics.chordPairCount} 双押
                  </span>
                </div>
                <div className="space-y-1 max-h-[82px] overflow-y-auto pr-1">
                  {chart.modules.slice(0, 3).map((mod) => (
                    <div
                      key={mod.index}
                      className="flex items-center justify-between gap-2 text-xs"
                    >
                      <span className="truncate font-medium" style={{ color: textMain }}>
                        {mod.name}
                      </span>
                      <span className="font-mono-num shrink-0" style={{ color: textMuted }}>
                        {mod.dominantRatios.join(' / ')}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Dynamic Background Style Selector (8 Curated Painterly Themes) */}
            <div>
              <div className="flex items-center justify-between text-xs mb-1.5">
                <span style={{ color: textMuted }}>动态背景风格（8 套主题）</span>
                <span className="font-medium" style={{ color: textMain }}>
                  {activeTheme.name}
                </span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-2 xl:grid-cols-4 gap-1.5">
                {THEME_LIST.map((t) => {
                  const isCurrent = t.id === activeTheme.id;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => onChangeThemeOverride(t.id)}
                      aria-pressed={isCurrent}
                      className="min-h-[36px] px-2 py-1 rounded-xl border text-xs font-medium text-left flex items-center justify-between gap-1.5 transition-colors cursor-pointer"
                      style={{
                        backgroundColor: isCurrent ? subSurface : 'transparent',
                        borderColor: isCurrent ? t.accentHex : borderCol,
                        color: textMain,
                      }}
                    >
                      <span className="truncate">{t.name}</span>
                      <span
                        className="w-2.5 h-2.5 rounded-sm shrink-0"
                        style={{ backgroundColor: t.accentHex }}
                        aria-hidden="true"
                      />
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Action Buttons */}
          <div className="space-y-2 pt-1">
            <button
              type="button"
              data-start="true"
              onClick={onStartGame}
              className="w-full min-h-[50px] px-5 py-2.5 rounded-xl font-display text-base sm:text-lg font-extrabold flex items-center justify-center gap-2.5 transition-transform active:scale-[0.98] cursor-pointer shadow-lg"
              style={{
                backgroundColor: activeTheme.accentHex,
                color: activeTheme.accentTextHex,
              }}
            >
              {isEndless ? (
                <InfinityIcon className="w-5 h-5 shrink-0" />
              ) : (
                <Play className="w-5 h-5 fill-current shrink-0" />
              )}
              <span>{isEndless ? '开始无尽挑战' : '开始演奏'}</span>
            </button>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => onOpenMusicStudio('upload')}
                className="min-h-[44px] px-3 py-2 rounded-xl border text-xs sm:text-sm font-semibold flex items-center justify-center gap-1.5 whitespace-nowrap transition-transform active:scale-95 cursor-pointer"
                style={{
                  backgroundColor: subSurface,
                  borderColor: borderCol,
                  color: textMain,
                }}
              >
                <Music2 className="w-4 h-4 shrink-0" />
                <span>导入音乐编谱</span>
              </button>

              <button
                type="button"
                onClick={() => onOpenMusicStudio('lyria')}
                className="min-h-[44px] px-3 py-2 rounded-xl border text-xs sm:text-sm font-semibold flex items-center justify-center gap-1.5 whitespace-nowrap transition-transform active:scale-95 cursor-pointer"
                style={{
                  backgroundColor: subSurface,
                  borderColor: borderCol,
                  color: textMain,
                }}
              >
                <Sparkles className="w-4 h-4 shrink-0" />
                <span>Lyria AI 作曲</span>
              </button>
            </div>
          </div>
        </section>
      </div>

      {/* Bottom Safe-Margin Flat Control Hint (Desktop) */}
      <div
        className="hidden lg:flex w-full max-w-5xl mx-auto text-center text-xs font-medium items-center justify-center gap-2"
        style={{ color: textMuted }}
      >
        <SlidersHorizontal className="w-3.5 h-3.5 shrink-0 opacity-75" aria-hidden="true" />
        <span>
          触控四轨或按 D F J K 击打黑块 · 实时早/晚节奏偏移反馈 · 切勿踩白块 · Enter 开始 · P 暂停 · M 静音
        </span>
      </div>

      {/* Mobile Android Thumb-Zone Sticky Action Bar (<=10% viewport height, always reachable above fold) */}
      <div
        className="lg:hidden fixed bottom-0 left-0 right-0 z-40 px-4 py-3 border-t flex items-center gap-2.5"
        style={{
          backgroundColor: panelBg,
          borderColor: borderCol,
        }}
      >
        <button
          type="button"
          onClick={() => onOpenMusicStudio('upload')}
          className="min-h-[46px] px-3.5 rounded-xl border text-xs font-semibold flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
          style={{
            backgroundColor: subSurface,
            borderColor: borderCol,
            color: textMain,
          }}
        >
          <Music2 className="w-4 h-4 shrink-0" />
          <span>导入音乐</span>
        </button>
        <button
          type="button"
          onClick={onStartGame}
          className="flex-1 min-h-[46px] px-4 rounded-xl font-display text-sm font-extrabold flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer shadow-md"
          style={{
            backgroundColor: activeTheme.accentHex,
            color: activeTheme.accentTextHex,
          }}
        >
          {isEndless ? (
            <InfinityIcon className="w-4 h-4 shrink-0" />
          ) : (
            <Play className="w-4 h-4 fill-current shrink-0" />
          )}
          <span>
            {isEndless ? `无尽挑战 · ${selectedStage.bpm} BPM` : `开始演奏 · ${selectedStage.bpm} BPM`}
          </span>
        </button>
      </div>
    </div>
  );
}
