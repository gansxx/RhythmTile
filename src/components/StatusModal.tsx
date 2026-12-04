import {
  AlertTriangle,
  ArrowRight,
  Award,
  CheckCircle2,
  Flame,
  GitBranch,
  Home,
  Loader2,
  Play,
  RotateCcw,
  Save,
  Sparkles,
  Star,
  ThumbsDown,
  ThumbsUp,
  Trophy,
  X,
  Zap,
} from 'lucide-react';
import { ACHIEVEMENT_CATALOG, computeMasteryRank } from '../game/engagement';
import type { RogueBranchChoice, RogueRunState } from '../game/rogueMode';
import type { GameSkinPack } from '../game/skinEngine';
import type {
  AchievementId,
  GamePhase,
  RunStatsSnapshot,
  StageConfig,
} from '../game/types';

interface StatusModalProps {
  phase: GamePhase;
  stage: StageConfig;
  skin: GameSkinPack;
  snapshot: RunStatsSnapshot;
  hasNextStage: boolean;
  isNewBest?: boolean;
  newlyUnlockedAchievements?: AchievementId[];
  dailyCompletedNow?: boolean;
  rogueState?: RogueRunState | null;
  rogueGeneratingBranch?: boolean;
  rogueBranchNote?: string | null;
  rogueBranchError?: string | null;
  rogueBranchSlow?: boolean;
  arcadeSavedTrackTitle?: string | null;
  onRogueChooseBranch?: (choice: RogueBranchChoice) => void;
  onCancelRogueBranch?: () => void;
  onRogueContinueLocal?: () => void;
  onSetTrackFeedback?: (stage: StageConfig, feedback: 'like' | 'dislike' | null) => void;
  onFinishArcade?: () => void;
  onResume: () => void;
  onRestart: () => void;
  onNextStage: () => void;
  onReturnTitle: () => void;
  onOpenScoreHistory: () => void;
}

function formatSurvival(sec: number): string {
  const whole = Math.max(0, Math.floor(sec));
  const m = Math.floor(whole / 60);
  const s = whole % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function StatusModal({
  phase,
  stage,
  skin,
  snapshot,
  hasNextStage,
  isNewBest = false,
  newlyUnlockedAchievements = [],
  dailyCompletedNow = false,
  rogueState = null,
  rogueGeneratingBranch = false,
  rogueBranchNote = null,
  rogueBranchError = null,
  rogueBranchSlow = false,
  arcadeSavedTrackTitle = null,
  onRogueChooseBranch,
  onCancelRogueBranch,
  onRogueContinueLocal,
  onSetTrackFeedback,
  onFinishArcade,
  onResume,
  onRestart,
  onNextStage,
  onReturnTitle,
  onOpenScoreHistory,
}: StatusModalProps) {
  if (phase !== 'paused' && phase !== 'victory' && phase !== 'gameover') {
    return null;
  }

  const isEndless = snapshot.mode === 'endless';
  const isRogue = snapshot.mode === 'rogue';
  const isArcade = snapshot.mode === 'arcade';
  const rank = computeMasteryRank(
    snapshot.accuracy,
    snapshot.missCount,
    snapshot.whiteTileCount,
  );

  const heading =
    phase === 'paused'
      ? isEndless
        ? '无尽挑战已暂停'
        : isArcade
          ? '实时街机已暂停'
          : isRogue
            ? `Rogue 第 ${rogueState?.depth ?? 1} 关暂停`
            : '演奏已暂停'
      : phase === 'victory'
        ? isRogue
          ? `Rogue 第 ${rogueState?.depth ?? 1} 关通关!`
          : isArcade
            ? '限时街机挑战完成!'
            : '曲目演奏完成'
        : isEndless
          ? '无尽挑战结束'
          : isRogue
            ? 'Rogue 冒险结束'
            : isArcade
              ? '实时街机结束'
              : '演奏中断';

  const subtext =
    phase === 'paused'
      ? isEndless
        ? `${stage.title} · 第 ${snapshot.endlessLap} 轮 (${snapshot.speedMultiplier.toFixed(2)}×)`
        : isArcade
          ? `${snapshot.arcadeStyleLabel ?? '实时流'} · ${snapshot.arcadeBpm ?? 124} BPM`
          : `${stage.title} · ${stage.bpm} BPM`
      : phase === 'victory'
        ? isRogue
          ? rogueState?.status === 'branch-select'
            ? `已恢复 1 点生命 · 请选择下一条音乐分支路线`
            : `已恢复 1 点生命 · 准备进入第 ${(rogueState?.depth ?? 1)}/3 关`
          : `${stage.title} · 已完成全部节奏模块`
        : isEndless
          ? `${stage.title} · 坚持 ${formatSurvival(snapshot.survivalSec)} · 峰值 ${snapshot.speedMultiplier.toFixed(2)}×`
          : isRogue
            ? `到达第 ${rogueState?.depth ?? 1} 关 · 累计总分 ${(rogueState?.totalScore ?? snapshot.score).toLocaleString('zh-CN')} · 已永久保存 ${rogueState?.generatedTracksCount ?? 0} 首 AI 曲目`
            : isArcade
              ? `坚持 ${formatSurvival(snapshot.survivalSec)} · 实时演奏 ${snapshot.resolvedTiles} 音符`
              : snapshot.whiteTileCount > 0
                ? '踩中白块或漏击黑块耗尽了生命值'
                : '漏击黑块耗尽了生命值';

  const unlockedMeta = newlyUnlockedAchievements
    .map((id) => ACHIEVEMENT_CATALOG.find((a) => a.id === id))
    .filter(Boolean);

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center p-4"
      style={{ backgroundColor: 'rgba(2, 6, 23, 0.72)' }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="status-modal-title"
    >
      <div className="skin-panel w-full max-w-md p-6 space-y-5 max-h-[92vh] overflow-y-auto">
        <div className="text-center">
          <div className="text-xs font-medium" style={{ color: skin.ui.accentHex }}>
            {isEndless
              ? '无尽模式'
              : isRogue
                ? `Rogue 肉鸽 · 第 ${rogueState?.depth ?? 1} 关`
                : isArcade
                  ? 'Lyria RealTime 街机'
                  : stage.difficultyLabel}{' '}
            · {skin.name}
          </div>
          <h2
            id="status-modal-title"
            className="font-display text-2xl sm:text-3xl font-extrabold mt-1"
            style={{ color: skin.ui.textPrimary }}
          >
            {heading}
          </h2>
          <p className="text-xs sm:text-sm mt-1" style={{ color: skin.ui.textMuted }}>
            {subtext}
          </p>

          {phase !== 'paused' && (
            <div className="mt-3 flex items-center justify-center gap-3">
              <div
                className="skin-btn px-3 py-1 font-display text-lg font-extrabold"
                style={{
                  backgroundColor: skin.ui.surfaceAltBg,
                  borderColor: skin.ui.accentHex,
                  color: skin.ui.accentHex,
                }}
              >
                评级 {rank}
              </div>

              {phase === 'victory' && !isEndless && (
                <div
                  className="flex items-center gap-1.5"
                  aria-label={`获得 ${snapshot.stars} 星评级`}
                >
                  {[1, 2, 3].map((n) => (
                    <Star
                      key={n}
                      className="w-6 h-6"
                      fill={n <= snapshot.stars ? skin.ui.accentHex : 'none'}
                      stroke={n <= snapshot.stars ? skin.ui.accentHex : skin.ui.textMuted}
                    />
                  ))}
                </div>
              )}
            </div>
          )}

          {phase !== 'paused' && isNewBest && (
            <div
              className="mt-2 inline-flex items-center justify-center gap-1.5 text-xs font-bold"
              style={{ color: skin.ui.accentHex }}
            >
              <Trophy className="w-3.5 h-3.5" aria-hidden="true" />
              <span>已刷新{isEndless ? '无尽' : '关卡'}最高分纪录</span>
            </div>
          )}

          {dailyCompletedNow && (
            <div
              className="mt-2 flex items-center justify-center gap-1.5 text-xs font-bold"
              style={{ color: '#22c55e' }}
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>今日「每日节奏挑战」打卡达成!</span>
            </div>
          )}
        </div>

        {/* 3 Compact Tabular-Nums Metrics */}
        <div className="grid grid-cols-3 gap-2.5 text-center">
          <div
            className="skin-card p-3"
            style={{ backgroundColor: skin.ui.surfaceAltBg }}
          >
            <div className="text-[11px]" style={{ color: skin.ui.textMuted }}>
              本局得分
            </div>
            <div
              className="font-display text-lg font-extrabold tabular-nums mt-0.5"
              style={{ color: skin.ui.textPrimary }}
            >
              {snapshot.score.toLocaleString('zh-CN')}
            </div>
            <div className="text-[10px] font-mono-num" style={{ color: skin.ui.textMuted }}>
              最高 {Math.max(snapshot.bestScore, snapshot.score).toLocaleString('zh-CN')}
            </div>
          </div>

          <div
            className="skin-card p-3"
            style={{ backgroundColor: skin.ui.surfaceAltBg }}
          >
            <div className="text-[11px]" style={{ color: skin.ui.textMuted }}>
              最大连击
            </div>
            <div
              className="font-display text-lg font-extrabold tabular-nums mt-0.5"
              style={{ color: skin.ui.accentHex }}
            >
              {snapshot.maxCombo}
            </div>
            <div className="text-[10px] font-mono-num" style={{ color: skin.ui.textMuted }}>
              准确率 {snapshot.accuracy}%
            </div>
          </div>

          <div
            className="skin-card p-3"
            style={{ backgroundColor: skin.ui.surfaceAltBg }}
          >
            <div className="text-[11px]" style={{ color: skin.ui.textMuted }}>
              {isEndless ? '完成轮次' : 'FEVER / 完美'}
            </div>
            <div
              className="font-display text-lg font-extrabold tabular-nums mt-0.5 flex items-center justify-center gap-1"
              style={{ color: skin.ui.textPrimary }}
            >
              {isEndless ? (
                `第 ${snapshot.endlessLap} 轮`
              ) : (
                <>
                  <Flame className="w-4 h-4" style={{ color: '#facc15' }} />
                  <span>{snapshot.feverTriggeredCount}</span>
                </>
              )}
            </div>
            <div className="text-[10px] font-mono-num" style={{ color: skin.ui.textMuted }}>
              {isEndless
                ? `${formatSurvival(snapshot.survivalSec)} · ${snapshot.resolvedTiles} 块`
                : `完美 ${snapshot.perfectCount} · ${snapshot.resolvedTiles}/${snapshot.totalTiles}`}
            </div>
          </div>
        </div>

        {/* Newly Unlocked Achievements Callout */}
        {unlockedMeta.length > 0 && (
          <div
            className="skin-card p-3 space-y-1.5"
            style={{ backgroundColor: skin.ui.surfaceAltBg, borderColor: skin.ui.accentHex }}
          >
            <div
              className="text-xs font-bold flex items-center gap-1.5"
              style={{ color: skin.ui.accentHex }}
            >
              <Award className="w-4 h-4" />
              <span>解锁新成就</span>
            </div>
            {unlockedMeta.map((a) => (
              <div key={a!.id} className="text-xs" style={{ color: skin.ui.textPrimary }}>
                <strong>{a!.title}</strong> —{' '}
                <span style={{ color: skin.ui.textMuted }}>{a!.description}</span>
              </div>
            ))}
          </div>
        )}

        {/* Arcade RealTime Recorded WAV Banner */}
        {phase !== 'paused' && isArcade && arcadeSavedTrackTitle && (
          <div
            className="skin-card p-3 flex items-center gap-2 text-xs font-semibold"
            style={{ backgroundColor: skin.ui.surfaceAltBg, borderColor: skin.ui.accentHex, color: skin.ui.textPrimary }}
          >
            <CheckCircle2 className="w-4 h-4 shrink-0" style={{ color: '#22c55e' }} />
            <span>已自动保存街机流式录音「{arcadeSavedTrackTitle}」至本地曲库！</span>
          </div>
        )}

        {/* Rogue Dual-Branch Selection (Depth >= 3 Victory) */}
        {phase === 'victory' && isRogue && rogueState?.status === 'branch-select' && onRogueChooseBranch && (
          <div className="space-y-2.5" data-testid="rogue-branch-selector">
            <div className="text-xs font-bold flex items-center gap-1.5" style={{ color: skin.ui.accentHex }}>
              <GitBranch className="w-4 h-4" />
              <span>选择下一关演化分支（Lyria 3.5 · 约 3 分钟新曲 · 自动入库）</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                data-testid="rogue-branch-continue-btn"
                disabled={rogueGeneratingBranch}
                onClick={() => onRogueChooseBranch('continue-harder')}
                className="skin-card p-3 text-left space-y-1.5 cursor-pointer transition-transform active:scale-[0.98] disabled:opacity-60"
                style={{
                  backgroundColor: skin.ui.surfaceAltBg,
                  borderColor: skin.ui.borderColor,
                }}
              >
                <div className="flex items-center gap-1.5 text-xs font-extrabold" style={{ color: skin.ui.textPrimary }}>
                  <Zap className="w-4 h-4" style={{ color: skin.ui.accentHex }} />
                  <span>分支 A · 延续风格加难</span>
                </div>
                <p className="text-[11px] leading-snug" style={{ color: skin.ui.textMuted }}>
                  沿用当前音乐风格，由 Lyria 3.5 创作更高速狂澜续章并提升谱面密度。
                </p>
              </button>

              <button
                type="button"
                data-testid="rogue-branch-newstyle-btn"
                disabled={rogueGeneratingBranch}
                onClick={() => onRogueChooseBranch('new-style')}
                className="skin-card p-3 text-left space-y-1.5 cursor-pointer transition-transform active:scale-[0.98] disabled:opacity-60"
                style={{
                  backgroundColor: skin.ui.surfaceAltBg,
                  borderColor: skin.ui.accentHex,
                }}
              >
                <div className="flex items-center gap-1.5 text-xs font-extrabold" style={{ color: skin.ui.accentHex }}>
                  <Sparkles className="w-4 h-4" />
                  <span>分支 B · AI 探索新风格</span>
                </div>
                <p className="text-[11px] leading-snug" style={{ color: skin.ui.textMuted }}>
                  切换全新音乐流派，由 Lyria 3.5 作曲并同步生成全新动态视觉皮肤。
                </p>
              </button>
            </div>

            {rogueGeneratingBranch && (
              <div
                className="skin-card p-2.5 space-y-2 text-xs font-semibold"
                style={{ backgroundColor: skin.ui.surfaceAltBg, color: skin.ui.accentHex }}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                    <span className="truncate">{rogueBranchNote || '正在生成下一关音乐...'}</span>
                  </div>
                  {onCancelRogueBranch && (
                    <button
                      type="button"
                      onClick={onCancelRogueBranch}
                      className="skin-btn h-7 px-2 text-[11px] font-bold inline-flex items-center gap-1 shrink-0 cursor-pointer"
                      style={{ borderColor: skin.ui.dangerHex, color: skin.ui.dangerHex }}
                    >
                      <X className="w-3 h-3" />
                      <span>提前结束</span>
                    </button>
                  )}
                </div>
                {rogueBranchSlow && (
                  <div className="flex items-center gap-1.5 text-[11px]" style={{ color: '#fbbf24' }}>
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                    <span>后端模型响应较慢，可继续等待或点击“提前结束”中止请求。</span>
                  </div>
                )}
              </div>
            )}

            {rogueBranchError && (
              <div className="text-xs font-medium" style={{ color: '#f87171' }}>
                {rogueBranchError}
              </div>
            )}
          </div>
        )}

        {/* Track Like/Dislike Feedback on Victory / Gameover (#3) */}
        {phase !== 'paused' && onSetTrackFeedback && (
          <div className="flex items-center justify-center gap-2">
            <span className="text-[11px]" style={{ color: skin.ui.textMuted }}>
              觉得这首歌怎么样？
            </span>
            <button
              type="button"
              onClick={() => onSetTrackFeedback(stage, stage.feedback === 'like' ? null : 'like')}
              className="skin-btn h-8 px-2.5 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
              style={{
                backgroundColor: stage.feedback === 'like' ? 'rgba(16, 185, 129, 0.16)' : skin.ui.surfaceAltBg,
                borderColor: stage.feedback === 'like' ? '#10b981' : skin.ui.borderColor,
                color: stage.feedback === 'like' ? '#34d399' : skin.ui.textMuted,
              }}
            >
              <ThumbsUp className="w-3.5 h-3.5" />
              <span>喜欢</span>
            </button>
            <button
              type="button"
              onClick={() => onSetTrackFeedback(stage, stage.feedback === 'dislike' ? null : 'dislike')}
              className="skin-btn h-8 px-2.5 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
              style={{
                backgroundColor: stage.feedback === 'dislike' ? 'rgba(244, 63, 94, 0.16)' : skin.ui.surfaceAltBg,
                borderColor: stage.feedback === 'dislike' ? '#f43f5e' : skin.ui.borderColor,
                color: stage.feedback === 'dislike' ? '#fb7185' : skin.ui.textMuted,
              }}
            >
              <ThumbsDown className="w-3.5 h-3.5" />
              <span>不喜欢</span>
            </button>
          </div>
        )}

        {/* Focused Action CTAs */}
        <div className="space-y-2.5">
          {phase === 'paused' ? (
            <>
              <button
                type="button"
                onClick={onResume}
                className="skin-accent-btn w-full min-h-[48px] font-display text-base font-extrabold flex items-center justify-center gap-2 cursor-pointer"
              >
                <Play className="w-5 h-5 fill-current" />
                <span>继续演奏</span>
              </button>
              {isArcade && onFinishArcade && (
                <button
                  type="button"
                  onClick={onFinishArcade}
                  className="skin-btn w-full min-h-[44px] text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                  style={{
                    backgroundColor: skin.ui.surfaceAltBg,
                    borderColor: skin.ui.accentHex,
                    color: skin.ui.accentHex,
                  }}
                >
                  <Save className="w-4 h-4" />
                  <span>结束演奏并保存实录至曲库</span>
                </button>
              )}
            </>
          ) : phase === 'victory' && isRogue && rogueState?.status === 'branch-select' ? null : phase === 'victory' && isRogue && onRogueContinueLocal ? (
            <button
              type="button"
              data-start="true"
              data-testid="rogue-next-local-btn"
              onClick={onRogueContinueLocal}
              className="skin-accent-btn w-full min-h-[48px] font-display text-base font-extrabold flex items-center justify-center gap-2 cursor-pointer"
            >
              <span>进入第 {rogueState?.depth ?? 2}/3 关</span>
              <ArrowRight className="w-5 h-5" />
            </button>
          ) : phase === 'victory' && !isEndless && !isArcade && hasNextStage ? (
            <button
              type="button"
              data-start="true"
              onClick={onNextStage}
              className="skin-accent-btn w-full min-h-[48px] font-display text-base font-extrabold flex items-center justify-center gap-2 cursor-pointer"
            >
              <span>进入下一关</span>
              <ArrowRight className="w-5 h-5" />
            </button>
          ) : (
            <button
              type="button"
              data-start="true"
              onClick={onRestart}
              className="skin-accent-btn w-full min-h-[48px] font-display text-base font-extrabold flex items-center justify-center gap-2 cursor-pointer"
            >
              <RotateCcw className="w-5 h-5" />
              <span>{isEndless ? '再次挑战无尽' : isRogue ? '重新开始 Rogue' : isArcade ? '再来一局街机' : '再试一次'}</span>
            </button>
          )}

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={onRestart}
              className="skin-btn min-h-[44px] text-xs sm:text-sm font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
              style={{
                backgroundColor: skin.ui.surfaceAltBg,
                borderColor: skin.ui.borderColor,
                color: skin.ui.textPrimary,
              }}
            >
              <RotateCcw className="w-4 h-4" />
              <span>重新开始</span>
            </button>

            <button
              type="button"
              onClick={onReturnTitle}
              className="skin-btn min-h-[44px] text-xs sm:text-sm font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
              style={{
                backgroundColor: skin.ui.surfaceAltBg,
                borderColor: skin.ui.borderColor,
                color: skin.ui.textPrimary,
              }}
            >
              <Home className="w-4 h-4" />
              <span>返回主页</span>
            </button>
          </div>

          {phase !== 'paused' && (
            <button
              type="button"
              onClick={onOpenScoreHistory}
              className="skin-btn w-full min-h-[42px] text-xs sm:text-sm font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
              style={{
                backgroundColor: 'transparent',
                borderColor: skin.ui.borderColor,
                color: skin.ui.textPrimary,
              }}
            >
              <Trophy className="w-4 h-4" style={{ color: skin.ui.accentHex }} />
              <span>查看历史战绩</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
