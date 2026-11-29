import { Music2, Play, Shuffle, SlidersHorizontal, Sparkles } from 'lucide-react';
import { THEME_LIST, VISUAL_THEMES } from '../game/themes';
import type { VisualTheme } from '../game/themes';
import type { RatioScalePreset, StageConfig, ThemeId } from '../game/types';
import { TitleEmblem } from './TitleEmblem';

interface TitleOverlayProps {
  stages: StageConfig[];
  selectedStageId: string;
  activeTheme: VisualTheme;
  ratioScale: RatioScalePreset;
  bestScores: Record<string, number>;
  onSelectStage: (stageId: string) => void;
  onShuffleStages: () => void;
  onChangeRatioScale: (scale: RatioScalePreset) => void;
  onChangeThemeOverride: (themeId: ThemeId) => void;
  onStartGame: () => void;
  onOpenMusicStudio: (initialTab?: 'upload' | 'lyria') => void;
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
  bestScores,
  onSelectStage,
  onShuffleStages,
  onChangeRatioScale,
  onChangeThemeOverride,
  onStartGame,
  onOpenMusicStudio,
}: TitleOverlayProps) {
  const selectedStage =
    stages.find((s) => s.id === selectedStageId) ?? stages[0];
  const chart = selectedStage?.chart;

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
      className="fixed inset-0 z-30 flex flex-col justify-between px-4 pt-4 pb-24 lg:py-7 sm:px-8 overflow-y-auto"
      role="main"
      aria-label="主选曲界面"
    >
      {/* Top Row: Bespoke SVG Emblem + Quick Shuffle */}
      <div className="w-full max-w-5xl mx-auto flex items-center justify-between gap-4">
        <TitleEmblem theme={activeTheme} />

        <button
          type="button"
          onClick={onShuffleStages}
          className="min-h-[44px] px-4 py-2 rounded-xl border text-xs sm:text-sm font-medium flex items-center gap-2 whitespace-nowrap shrink-0 transition-transform active:scale-95 cursor-pointer"
          style={{
            backgroundColor: panelBg,
            borderColor: borderCol,
            color: textMain,
          }}
        >
          <Shuffle className="w-4 h-4 shrink-0" />
          <span>随机换3首关卡</span>
        </button>
      </div>

      {/* Center Content anchored cleanly over calm viewport space */}
      <div className="w-full max-w-5xl mx-auto my-4 grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        {/* Left/Main Column: 3 Default Music Stages + Imported Custom Stages */}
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
                默认三曲关卡配置
              </h2>
              <span className="text-xs font-mono-num" style={{ color: textMuted }}>
                共 {stages.length} 首可游玩
              </span>
            </div>

            <div className="mt-3 space-y-2.5">
              {stages.map((stage) => {
                const isSelected = stage.id === selectedStage.id;
                const stageTheme = VISUAL_THEMES[stage.themeId];
                const best = bestScores[stage.id] ?? 0;
                const ratioInfo = stage.chart
                  ? `${stage.chart.modules.length} 节奏模块 · 节拍锁定 ${Math.round(
                      stage.chart.metrics.beatLockRatio * 100,
                    )}%`
                  : `${stage.bpm} BPM`;

                return (
                  <button
                    key={stage.id}
                    type="button"
                    onClick={() => onSelectStage(stage.id)}
                    aria-pressed={isSelected}
                    className="w-full text-left rounded-xl border px-3.5 py-3 transition-all cursor-pointer min-h-[64px]"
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
                            0{stage.stageNumber}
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
                          {best > 0 ? best.toLocaleString('zh-CN') : `目标 ${stage.targetScore.toLocaleString('zh-CN')}`}
                        </div>
                        <div className="text-[11px] mt-0.5" style={{ color: textMuted }}>
                          {stage.source === 'upload'
                            ? '导入音频'
                            : stage.source === 'lyria'
                              ? 'Lyria AI'
                              : '内置默认'}
                        </div>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Segmented Speed / Proportional Ratio Multiplier Control */}
          <div className="mt-4 pt-3.5 border-t" style={{ borderColor: borderCol }}>
            <div className="flex items-center justify-between gap-2 mb-2">
              <span className="text-xs font-medium" style={{ color: textMuted }}>
                节奏比率倍率（保持原曲节拍比例）
              </span>
              <span className="text-xs font-mono-num" style={{ color: activeTheme.accentHex }}>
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

        {/* Right Column: Selected Stage Blueprint + Primary Start CTA + Music Studio Entry */}
        <section
          className="lg:col-span-5 rounded-2xl border p-4 sm:p-5 flex flex-col justify-between gap-4"
          style={{ backgroundColor: panelBg, borderColor: borderCol }}
          aria-label="当前关卡配置与开始"
        >
          <div className="space-y-4">
            <div>
              <div className="text-xs font-medium" style={{ color: activeTheme.accentHex }}>
                当前选中关卡 · {selectedStage.difficultyLabel}
              </div>
              <h3
                className="font-display text-xl sm:text-2xl font-extrabold mt-1 leading-snug"
                style={{ color: textMain }}
              >
                {selectedStage.title}
              </h3>
              <p className="text-xs sm:text-sm mt-1" style={{ color: textMuted }}>
                {selectedStage.subtitle}
              </p>
            </div>

            {/* Proportional Rhythm Module Summary */}
            {chart && (
              <div
                className="rounded-xl p-3 space-y-2 border"
                style={{ backgroundColor: subSurface, borderColor: borderCol }}
              >
                <div className="flex items-center justify-between text-xs">
                  <span style={{ color: textMuted }}>已生成节奏模块</span>
                  <span className="font-mono-num font-semibold" style={{ color: textMain }}>
                    {chart.tiles.length} 黑块 · {chart.metrics.holdTileCount} 长按 · {chart.metrics.chordPairCount} 双押
                  </span>
                </div>
                <div className="space-y-1.5 max-h-[116px] overflow-y-auto pr-1">
                  {chart.modules.slice(0, 4).map((mod) => (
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

            {/* Dynamic Background Style Selector */}
            <div>
              <div className="flex items-center justify-between text-xs mb-2">
                <span style={{ color: textMuted }}>动态背景风格（随曲风自动匹配）</span>
                <span className="font-medium" style={{ color: textMain }}>
                  {activeTheme.name}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                {THEME_LIST.map((t) => {
                  const isCurrent = t.id === activeTheme.id;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => onChangeThemeOverride(t.id)}
                      aria-pressed={isCurrent}
                      className="min-h-[40px] px-2.5 py-1.5 rounded-xl border text-xs font-medium text-left flex items-center justify-between gap-2 transition-colors cursor-pointer"
                      style={{
                        backgroundColor: isCurrent ? subSurface : 'transparent',
                        borderColor: isCurrent ? t.accentHex : borderCol,
                        color: textMain,
                      }}
                    >
                      <span className="truncate">{t.name}</span>
                      <span
                        className="w-3 h-3 rounded-sm shrink-0"
                        style={{ backgroundColor: t.accentHex }}
                        aria-hidden="true"
                      />
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Action Buttons (<= 3 menu actions, prominent primary Start CTA) */}
          <div className="space-y-2.5 pt-2">
            <button
              type="button"
              data-start="true"
              onClick={onStartGame}
              className="w-full min-h-[52px] px-5 py-3 rounded-xl font-display text-base sm:text-lg font-extrabold flex items-center justify-center gap-2.5 transition-transform active:scale-[0.98] cursor-pointer shadow-lg"
              style={{
                backgroundColor: activeTheme.accentHex,
                color: activeTheme.accentTextHex,
              }}
            >
              <Play className="w-5 h-5 fill-current shrink-0" />
              <span>开始演奏</span>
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
          触控四轨或按 D F J K 击打黑块 · 切勿踩白块 · Enter 开始 · P 暂停 · M 静音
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
          <Play className="w-4 h-4 fill-current shrink-0" />
          <span>开始演奏 · {selectedStage.bpm} BPM</span>
        </button>
      </div>
    </div>
  );
}
