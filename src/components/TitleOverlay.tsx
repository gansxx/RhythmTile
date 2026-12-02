import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Flame,
  Infinity as InfinityIcon,
  Palette,
  Play,
  Shuffle,
  Sparkles,
  Trophy,
} from 'lucide-react';
import { MUSIC_CATEGORY_MAP } from '../game/musicTaxonomy';
import type { GameSkinPack } from '../game/skinEngine';
import type {
  DailyChallengeConfig,
  PlayMode,
  PlayerProgress,
  RatioScalePreset,
  StageConfig,
} from '../game/types';
import { TitleEmblem } from './TitleEmblem';

interface TitleOverlayProps {
  stages: StageConfig[];
  selectedStage: StageConfig;
  skin: GameSkinPack;
  ratioScale: RatioScalePreset;
  playMode: PlayMode;
  bestScore: number;
  recordCount: number;
  dailyChallenge: DailyChallengeConfig;
  dailyCompleted: boolean;
  playerProgress: PlayerProgress;
  onSelectStage: (stageId: string) => void;
  onShuffleStages: () => void;
  onChangeRatioScale: (scale: RatioScalePreset) => void;
  onChangePlayMode: (mode: PlayMode) => void;
  onStartGame: () => void;
  onStartDailyChallenge: () => void;
  onOpenScoreHistory: () => void;
  onGoToLibrary: () => void;
  onGoToSkinLab: () => void;
}

const RATIO_PRESETS: Array<{ value: RatioScalePreset; label: string }> = [
  { value: 0.75, label: '0.75×' },
  { value: 1.0, label: '1.0×' },
  { value: 1.25, label: '1.25×' },
  { value: 1.5, label: '1.5×' },
];

export function TitleOverlay({
  stages,
  selectedStage,
  skin,
  ratioScale,
  playMode,
  bestScore,
  recordCount,
  dailyChallenge,
  dailyCompleted,
  playerProgress,
  onSelectStage,
  onShuffleStages,
  onChangeRatioScale,
  onChangePlayMode,
  onStartGame,
  onStartDailyChallenge,
  onOpenScoreHistory,
  onGoToLibrary,
  onGoToSkinLab,
}: TitleOverlayProps) {
  const currentIdx = Math.max(
    0,
    stages.findIndex((s) => s.id === selectedStage.id),
  );
  const goPrev = () => {
    const prevIdx = (currentIdx - 1 + stages.length) % stages.length;
    onSelectStage(stages[prevIdx].id);
  };
  const goNext = () => {
    const nextIdx = (currentIdx + 1) % stages.length;
    onSelectStage(stages[nextIdx].id);
  };

  const categoryLabel = selectedStage.category
    ? MUSIC_CATEGORY_MAP[selectedStage.category]?.label
    : selectedStage.difficultyLabel;

  const isEndless = playMode === 'endless';
  const tileCount = selectedStage.chart?.tiles.length ?? 0;

  return (
    <div
      className="fixed inset-0 z-20 flex flex-col justify-between pb-20 pointer-events-none"
      data-testid="home-play-screen"
    >
      {/* Ultra-Clean Top Header Bar */}
      <header className="w-full max-w-2xl mx-auto px-4 pt-4 sm:pt-6 flex items-center justify-between gap-2 pointer-events-auto">
        <TitleEmblem skin={skin} />

        <div className="flex items-center gap-2 shrink-0">
          {playerProgress.dailyStreak > 0 && (
            <div
              className="skin-btn h-11 px-3 flex items-center gap-1.5 text-xs font-bold tabular-nums"
              style={{
                backgroundColor: skin.ui.surfaceBg,
                borderColor: skin.ui.borderColor,
                color: skin.ui.accentHex,
              }}
              title="连续打卡天数"
            >
              <Flame className="w-4 h-4 shrink-0" />
              <span>{playerProgress.dailyStreak} 天</span>
            </div>
          )}

          <button
            type="button"
            onClick={onOpenScoreHistory}
            aria-label="查看战绩记录"
            className="skin-btn h-11 px-3 flex items-center gap-1.5 text-xs sm:text-sm font-semibold cursor-pointer whitespace-nowrap"
            style={{
              backgroundColor: skin.ui.surfaceBg,
              borderColor: skin.ui.borderColor,
              color: skin.ui.textPrimary,
            }}
          >
            <Trophy className="w-4 h-4 shrink-0" style={{ color: skin.ui.accentHex }} />
            <span className="hidden sm:inline">战绩</span>
            {recordCount > 0 && (
              <span className="font-mono-num text-[11px]" style={{ color: skin.ui.textMuted }}>
                {recordCount}
              </span>
            )}
          </button>
        </div>
      </header>

      {/* Spacious Centered Stage Focus Card */}
      <main className="w-full max-w-md mx-auto px-4 my-auto flex flex-col gap-3 pointer-events-auto">
        {/* Compact Daily Challenge Banner */}
        <button
          type="button"
          data-testid="daily-challenge-btn"
          onClick={onStartDailyChallenge}
          className="skin-panel w-full px-3.5 py-2.5 flex items-center justify-between gap-3 text-left transition-transform active:scale-[0.99] cursor-pointer"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            {dailyCompleted ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" style={{ color: '#22c55e' }} />
            ) : (
              <Sparkles className="w-4 h-4 shrink-0" style={{ color: skin.ui.accentHex }} />
            )}
            <div className="min-w-0">
              <div
                className="text-xs font-bold truncate"
                style={{ color: skin.ui.textPrimary }}
              >
                {dailyCompleted ? '今日挑战已完成' : `每日挑战 · ${dailyChallenge.stageTitle}`}
              </div>
              <div
                className="text-[11px] truncate"
                style={{ color: skin.ui.textMuted }}
              >
                {dailyChallenge.label}
              </div>
            </div>
          </div>
          <span
            className="text-xs font-bold shrink-0 whitespace-nowrap"
            style={{ color: dailyCompleted ? '#22c55e' : skin.ui.accentHex }}
          >
            {dailyCompleted ? '再玩一次' : '去挑战 →'}
          </span>
        </button>

        {/* Primary Minimalist Track Card */}
        <section className="skin-panel p-4 sm:p-5 space-y-4">
          {/* Selected Track Selector Row */}
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={goPrev}
              aria-label="上一首曲目"
              className="skin-btn w-10 h-10 flex items-center justify-center shrink-0 cursor-pointer"
              style={{
                backgroundColor: skin.ui.surfaceAltBg,
                borderColor: skin.ui.borderColor,
                color: skin.ui.textPrimary,
              }}
            >
              <ChevronLeft className="w-5 h-5" />
            </button>

            <div className="min-w-0 flex-1 text-center px-1">
              <div
                className="text-[11px] font-medium truncate"
                style={{ color: skin.ui.accentHex }}
              >
                {categoryLabel} · {Math.round(selectedStage.durationSec)}s
              </div>
              <h2
                data-testid="selected-stage-title"
                className="font-display text-xl sm:text-2xl font-extrabold truncate mt-0.5"
                style={{ color: skin.ui.textPrimary }}
              >
                {selectedStage.title}
              </h2>
              <div
                className="text-xs mt-1 font-mono-num truncate"
                style={{ color: skin.ui.textMuted }}
              >
                {bestScore > 0
                  ? `${isEndless ? '无尽' : '关卡'}最高 ${bestScore.toLocaleString('zh-CN')} · ${tileCount} 音符`
                  : `${selectedStage.composerTag} · ${tileCount} 音符`}
              </div>
            </div>

            <button
              type="button"
              onClick={goNext}
              aria-label="下一首曲目"
              className="skin-btn w-10 h-10 flex items-center justify-center shrink-0 cursor-pointer"
              style={{
                backgroundColor: skin.ui.surfaceAltBg,
                borderColor: skin.ui.borderColor,
                color: skin.ui.textPrimary,
              }}
            >
              <ChevronRight className="w-5 h-5" />
            </button>
          </div>

          {/* Mode Switch + Speed Ratio Controls */}
          <div className="space-y-2.5">
            <div
              className="grid grid-cols-2 p-1 border-solid"
              style={{
                backgroundColor: skin.ui.surfaceAltBg,
                borderColor: skin.ui.borderColor,
                borderWidth: `${skin.ui.borderWidthPx}px`,
                borderRadius: `${Math.min(12, skin.ui.borderRadiusPx)}px`,
              }}
            >
              <button
                type="button"
                data-testid="mode-stage-btn"
                onClick={() => onChangePlayMode('stage')}
                className="h-9 text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                style={{
                  borderRadius: `${Math.max(0, Math.min(9, skin.ui.borderRadiusPx - 2))}px`,
                  backgroundColor: !isEndless ? skin.ui.accentHex : 'transparent',
                  color: !isEndless ? skin.ui.accentTextHex : skin.ui.textMuted,
                }}
              >
                <Play className="w-3.5 h-3.5" />
                <span>关卡模式</span>
              </button>
              <button
                type="button"
                data-testid="mode-endless-btn"
                onClick={() => onChangePlayMode('endless')}
                className="h-9 text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                style={{
                  borderRadius: `${Math.max(0, Math.min(9, skin.ui.borderRadiusPx - 2))}px`,
                  backgroundColor: isEndless ? skin.ui.accentHex : 'transparent',
                  color: isEndless ? skin.ui.accentTextHex : skin.ui.textMuted,
                }}
              >
                <InfinityIcon className="w-4 h-4" />
                <span>无尽模式</span>
              </button>
            </div>

            <div className="grid grid-cols-4 gap-1.5">
              {RATIO_PRESETS.map((p) => {
                const active = ratioScale === p.value;
                return (
                  <button
                    key={p.value}
                    type="button"
                    onClick={() => onChangeRatioScale(p.value)}
                    className="skin-btn h-9 text-xs font-mono-num font-bold cursor-pointer transition-colors"
                    style={{
                      backgroundColor: active ? skin.ui.accentHex : skin.ui.surfaceAltBg,
                      borderColor: active ? skin.ui.accentHex : skin.ui.borderColor,
                      color: active ? skin.ui.accentTextHex : skin.ui.textPrimary,
                    }}
                  >
                    {p.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Dominant Primary Start CTA */}
          <button
            type="button"
            data-start="true"
            data-testid="start-game-btn"
            onClick={onStartGame}
            className="skin-accent-btn w-full min-h-[54px] font-display text-lg font-extrabold flex items-center justify-center gap-2.5 transition-transform active:scale-[0.98] cursor-pointer"
          >
            <Play className="w-5 h-5 fill-current" />
            <span>{isEndless ? '开始无尽挑战' : '开始演奏'}</span>
          </button>

          {/* Clean Secondary Action Links */}
          <div className="flex items-center justify-between pt-1 text-xs">
            <button
              type="button"
              onClick={onShuffleStages}
              className="flex items-center gap-1.5 font-medium cursor-pointer py-1"
              style={{ color: skin.ui.textMuted }}
            >
              <Shuffle className="w-3.5 h-3.5" />
              <span>换一批曲目</span>
            </button>

            <button
              type="button"
              onClick={onGoToLibrary}
              className="font-semibold cursor-pointer py-1"
              style={{ color: skin.ui.accentHex }}
            >
              打开曲库 ({stages.length}) →
            </button>
          </div>
        </section>

        {/* Subtle Active Skin Quick Switch Footer */}
        <div className="flex items-center justify-center">
          <button
            type="button"
            onClick={onGoToSkinLab}
            className="skin-btn px-3.5 py-2 flex items-center gap-2 text-xs font-semibold cursor-pointer"
            style={{
              backgroundColor: skin.ui.surfaceBg,
              borderColor: skin.ui.borderColor,
              color: skin.ui.textPrimary,
            }}
          >
            <Palette className="w-3.5 h-3.5 shrink-0" style={{ color: skin.ui.accentHex }} />
            <span>皮肤：{skin.name}</span>
            <span style={{ color: skin.ui.textMuted }}>· 切换 / AI 定制</span>
          </button>
        </div>
      </main>

      {/* Bottom spacer for fixed BottomNavBar */}
      <div className="h-2" />
    </div>
  );
}
