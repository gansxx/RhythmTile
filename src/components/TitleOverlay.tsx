import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Flame,
  GitBranch,
  Infinity as InfinityIcon,
  ListMusic,
  Palette,
  Play,
  Radio,
  Shuffle,
  Sparkles,
  Timer,
  Trophy,
} from 'lucide-react';
import { ARCADE_STYLE_PRESETS } from '../game/arcadeRealtimeEngine';
import { MUSIC_CATEGORY_MAP } from '../game/musicTaxonomy';
import type { GameSkinPack } from '../game/skinEngine';
import type {
  ArcadeSubMode,
  ArcadeTimedDurationSec,
  DailyChallengeConfig,
  EndlessRotationOrder,
  EndlessRotationSource,
  MusicFolder,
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
  folders: MusicFolder[];
  endlessSource: EndlessRotationSource;
  endlessOrder: EndlessRotationOrder;
  rogueBestDepth: number;
  arcadeSubMode: ArcadeSubMode;
  arcadeTimedSec: ArcadeTimedDurationSec;
  arcadeStyleId: string;
  arcadeConnecting?: boolean;
  arcadeError?: string | null;
  onChangeEndlessSource: (src: EndlessRotationSource) => void;
  onChangeEndlessOrder: (order: EndlessRotationOrder) => void;
  onChangeArcadeSubMode: (mode: ArcadeSubMode) => void;
  onChangeArcadeTimedSec: (sec: ArcadeTimedDurationSec) => void;
  onChangeArcadeStyleId: (styleId: string) => void;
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
  folders,
  endlessSource,
  endlessOrder,
  rogueBestDepth,
  arcadeSubMode,
  arcadeTimedSec,
  arcadeStyleId,
  arcadeConnecting = false,
  arcadeError = null,
  onChangeEndlessSource,
  onChangeEndlessOrder,
  onChangeArcadeSubMode,
  onChangeArcadeTimedSec,
  onChangeArcadeStyleId,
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
  const isRogue = playMode === 'rogue';
  const isArcade = playMode === 'arcade';
  const tileCount = selectedStage.chart?.tiles.length ?? 0;

  const endlessSourceValue =
    endlessSource.type === 'folder' ? `folder:${endlessSource.folderId}` : endlessSource.type;

  const handleSelectEndlessSource = (val: string) => {
    if (val === 'single' || val === 'all' || val === 'favorites') {
      onChangeEndlessSource({ type: val });
    } else if (val.startsWith('folder:')) {
      onChangeEndlessSource({ type: 'folder', folderId: val.slice('folder:'.length) });
    }
  };

  const startLabel = isEndless
    ? '开始无尽挑战'
    : isRogue
      ? '开始 Rogue 冒险'
      : isArcade
        ? arcadeConnecting
          ? '正在连接 Lyria 实时流...'
          : '连接 Lyria 实时街机'
        : '开始演奏';

  return (
    <div
      className="fixed inset-0 z-20 flex flex-col justify-between pb-20 overflow-y-auto pointer-events-none"
      data-testid="home-play-screen"
    >
      {/* Ultra-Clean Top Header Bar */}
      <header className="w-full max-w-2xl mx-auto px-4 pt-4 sm:pt-5 flex items-center justify-between gap-2 pointer-events-auto shrink-0">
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
      <main className="w-full max-w-md mx-auto px-4 my-auto py-2 flex flex-col gap-2.5 pointer-events-auto">
        {/* Compact Daily Challenge Banner */}
        <button
          type="button"
          data-testid="daily-challenge-btn"
          onClick={onStartDailyChallenge}
          className="skin-panel w-full px-3.5 py-2 flex items-center justify-between gap-3 text-left transition-transform active:scale-[0.99] cursor-pointer"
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

        {/* Primary Minimalist Track & Mode Card */}
        <section className="skin-panel p-4 space-y-3.5">
          {/* Selected Track Selector Row (hidden in Rogue/Arcade where tracks are dynamic) */}
          {!isRogue && !isArcade && (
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
                  {selectedStage.defaultSkinId ? ' · 专属风格' : ''}
                </div>
                <h2
                  data-testid="selected-stage-title"
                  className="font-display text-lg sm:text-xl font-extrabold truncate mt-0.5"
                  style={{ color: skin.ui.textPrimary }}
                >
                  {selectedStage.title}
                </h2>
                <div
                  className="text-xs mt-0.5 font-mono-num truncate"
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
          )}

          {/* 4-Mode Selector Grid */}
          <div className="space-y-2.5">
            <div
              className="grid grid-cols-2 sm:grid-cols-4 gap-1 p-1 border-solid"
              style={{
                backgroundColor: skin.ui.surfaceAltBg,
                borderColor: skin.ui.borderColor,
                borderWidth: `${skin.ui.borderWidthPx}px`,
                borderRadius: `${Math.min(12, skin.ui.borderRadiusPx)}px`,
              }}
            >
              {(
                [
                  { id: 'stage', label: '关卡模式', icon: Play, testId: 'mode-stage-btn' },
                  { id: 'endless', label: '无尽模式', icon: InfinityIcon, testId: 'mode-endless-btn' },
                  { id: 'rogue', label: 'Rogue', icon: GitBranch, testId: 'mode-rogue-btn' },
                  { id: 'arcade', label: '街机实时', icon: Radio, testId: 'mode-arcade-btn' },
                ] as const
              ).map((m) => {
                const Icon = m.icon;
                const active = playMode === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    data-testid={m.testId}
                    onClick={() => onChangePlayMode(m.id)}
                    className="h-9 text-xs font-bold flex items-center justify-center gap-1 cursor-pointer transition-colors"
                    style={{
                      borderRadius: `${Math.max(0, Math.min(8, skin.ui.borderRadiusPx - 2))}px`,
                      backgroundColor: active ? skin.ui.accentHex : 'transparent',
                      color: active ? skin.ui.accentTextHex : skin.ui.textMuted,
                    }}
                  >
                    <Icon className="w-3.5 h-3.5 shrink-0" />
                    <span>{m.label}</span>
                  </button>
                );
              })}
            </div>

            {/* Endless Playlist Rotation Bar */}
            {isEndless && (
              <div
                className="skin-card p-2.5 space-y-2"
                style={{ backgroundColor: skin.ui.surfaceAltBg }}
                data-testid="endless-rotation-panel"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-[11px] font-bold" style={{ color: skin.ui.textPrimary }}>
                    <ListMusic className="w-3.5 h-3.5" style={{ color: skin.ui.accentHex }} />
                    <span>无尽轮换歌单</span>
                  </div>
                  <div className="flex items-center gap-1">
                    {(
                      [
                        { id: 'sequential', label: '顺序' },
                        { id: 'shuffle', label: '随机' },
                      ] as const
                    ).map((ord) => {
                      const active = endlessOrder === ord.id;
                      return (
                        <button
                          key={ord.id}
                          type="button"
                          data-testid={`endless-order-${ord.id}`}
                          onClick={() => onChangeEndlessOrder(ord.id)}
                          className="skin-btn h-6 px-2 text-[10px] font-bold cursor-pointer"
                          style={{
                            backgroundColor: active ? skin.ui.accentHex : 'transparent',
                            borderColor: active ? skin.ui.accentHex : skin.ui.borderColor,
                            color: active ? skin.ui.accentTextHex : skin.ui.textMuted,
                          }}
                        >
                          {ord.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <select
                  aria-label="选择无尽轮换歌单范围"
                  data-testid="endless-source-select"
                  value={endlessSourceValue}
                  onChange={(e) => handleSelectEndlessSource(e.target.value)}
                  className="skin-btn w-full h-8 px-2 text-xs font-semibold outline-none"
                  style={{
                    backgroundColor: skin.ui.surfaceBg,
                    borderColor: skin.ui.borderColor,
                    color: skin.ui.textPrimary,
                  }}
                >
                  <option value="single">仅当前曲目循环</option>
                  <option value="all">全部曲库轮换 ({stages.length} 首)</option>
                  <option value="favorites">
                    我的收藏轮换 ({stages.filter((s) => s.favorite).length} 首)
                  </option>
                  {folders.map((f) => {
                    const cnt = stages.filter((s) => s.folderIds?.includes(f.id)).length;
                    return (
                      <option key={f.id} value={`folder:${f.id}`}>
                        收藏夹：{f.name} ({cnt} 首)
                      </option>
                    );
                  })}
                </select>
              </div>
            )}

            {/* Rogue Mode Card */}
            {isRogue && (
              <div
                className="skin-card p-3 space-y-1.5 text-left"
                style={{ backgroundColor: skin.ui.surfaceAltBg }}
                data-testid="rogue-info-panel"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-extrabold" style={{ color: skin.ui.textPrimary }}>
                    肉鸽音律远征 · 无限双分支
                  </span>
                  {rogueBestDepth > 0 && (
                    <span className="text-[11px] font-mono-num font-bold" style={{ color: skin.ui.accentHex }}>
                      最佳第 {rogueBestDepth} 关
                    </span>
                  )}
                </div>
                <p className="text-[11px] leading-relaxed" style={{ color: skin.ui.textMuted }}>
                  前 3 关从本地全曲库随机抽取热身（每过 1 关回复 1 生命）；第 3 关起每次通关开启双分支：延续当前风格加难，或由 AI 创作全新曲风与动态皮肤（约 3 分钟，永久入库）。
                </p>
              </div>
            )}

            {/* Arcade RealTime Mode Card */}
            {isArcade && (
              <div
                className="skin-card p-3 space-y-2 text-left"
                style={{ backgroundColor: skin.ui.surfaceAltBg }}
                data-testid="arcade-info-panel"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-extrabold" style={{ color: skin.ui.textPrimary }}>
                    Lyria RealTime 流式演奏
                  </span>
                  <span className="text-[10px] font-mono-num" style={{ color: skin.ui.accentHex }}>
                    自动变速 · 实录入库
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => onChangeArcadeSubMode('survival')}
                    className="skin-btn h-8 text-xs font-bold flex items-center justify-center gap-1 cursor-pointer"
                    style={{
                      backgroundColor: arcadeSubMode === 'survival' ? skin.ui.accentHex : skin.ui.surfaceBg,
                      borderColor: arcadeSubMode === 'survival' ? skin.ui.accentHex : skin.ui.borderColor,
                      color: arcadeSubMode === 'survival' ? skin.ui.accentTextHex : skin.ui.textPrimary,
                    }}
                  >
                    <InfinityIcon className="w-3.5 h-3.5" />
                    <span>生存街机</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onChangeArcadeSubMode('timed')}
                    className="skin-btn h-8 text-xs font-bold flex items-center justify-center gap-1 cursor-pointer"
                    style={{
                      backgroundColor: arcadeSubMode === 'timed' ? skin.ui.accentHex : skin.ui.surfaceBg,
                      borderColor: arcadeSubMode === 'timed' ? skin.ui.accentHex : skin.ui.borderColor,
                      color: arcadeSubMode === 'timed' ? skin.ui.accentTextHex : skin.ui.textPrimary,
                    }}
                  >
                    <Timer className="w-3.5 h-3.5" />
                    <span>限时街机</span>
                  </button>
                </div>

                {arcadeSubMode === 'timed' && (
                  <div className="grid grid-cols-3 gap-1">
                    {([120, 180, 300] as ArcadeTimedDurationSec[]).map((sec) => (
                      <button
                        key={sec}
                        type="button"
                        onClick={() => onChangeArcadeTimedSec(sec)}
                        className="skin-btn h-7 text-[11px] font-mono-num font-bold cursor-pointer"
                        style={{
                          backgroundColor: arcadeTimedSec === sec ? skin.ui.accentHex : 'transparent',
                          borderColor: arcadeTimedSec === sec ? skin.ui.accentHex : skin.ui.borderColor,
                          color: arcadeTimedSec === sec ? skin.ui.accentTextHex : skin.ui.textMuted,
                        }}
                      >
                        {sec / 60} 分钟
                      </button>
                    ))}
                  </div>
                )}

                <select
                  aria-label="选择街机初始曲风"
                  value={arcadeStyleId}
                  onChange={(e) => onChangeArcadeStyleId(e.target.value)}
                  className="skin-btn w-full h-8 px-2 text-xs font-semibold outline-none"
                  style={{
                    backgroundColor: skin.ui.surfaceBg,
                    borderColor: skin.ui.borderColor,
                    color: skin.ui.textPrimary,
                  }}
                >
                  <option value="random">初始风格：完全随机（动态混音）</option>
                  {ARCADE_STYLE_PRESETS.map((st) => (
                    <option key={st.id} value={st.id}>
                      初始风格：{st.label} ({st.bpmRange[0]}-{st.bpmRange[1]} BPM)
                    </option>
                  ))}
                </select>

                {arcadeError && (
                  <div className="text-[11px] font-medium" style={{ color: '#f87171' }}>
                    {arcadeError}
                  </div>
                )}
              </div>
            )}

            {/* Speed Ratio Controls (Stage & Endless) */}
            {!isRogue && !isArcade && (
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
            )}
          </div>

          {/* Dominant Primary Start CTA */}
          <button
            type="button"
            data-start="true"
            data-testid="start-game-btn"
            disabled={isArcade && arcadeConnecting}
            onClick={onStartGame}
            className="skin-accent-btn w-full min-h-[50px] font-display text-base sm:text-lg font-extrabold flex items-center justify-center gap-2.5 transition-transform active:scale-[0.98] cursor-pointer disabled:opacity-60"
          >
            <Play className="w-5 h-5 fill-current" />
            <span>{startLabel}</span>
          </button>

          {/* Clean Secondary Action Links */}
          <div className="flex items-center justify-between pt-0.5 text-xs">
            <button
              type="button"
              data-testid="shuffle-stages-btn"
              onClick={onShuffleStages}
              className="flex items-center gap-1.5 font-medium cursor-pointer py-1"
              style={{ color: skin.ui.textMuted }}
            >
              <Shuffle className="w-3.5 h-3.5" />
              <span>随机全曲库换曲</span>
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
