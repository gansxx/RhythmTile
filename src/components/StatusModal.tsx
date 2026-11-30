import { ArrowRight, Home, Play, RotateCcw, Star, Trophy } from 'lucide-react';
import type { VisualTheme } from '../game/themes';
import type { GamePhase, RunStatsSnapshot, StageConfig } from '../game/types';

interface StatusModalProps {
  phase: GamePhase;
  stage: StageConfig;
  theme: VisualTheme;
  snapshot: RunStatsSnapshot;
  hasNextStage: boolean;
  isNewBest?: boolean;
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
  theme,
  snapshot,
  hasNextStage,
  isNewBest = false,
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
  const cardBg = theme.isLight
    ? 'rgba(255, 255, 255, 0.96)'
    : 'rgba(13, 20, 36, 0.95)';
  const tileBg = theme.isLight
    ? 'rgba(241, 245, 249, 0.95)'
    : 'rgba(24, 34, 56, 0.9)';
  const textMain = theme.isLight ? '#0f172a' : '#f8fafc';
  const textMuted = theme.isLight ? '#475569' : '#cbd5e1';
  const borderCol = theme.hudBorder;

  const heading =
    phase === 'paused'
      ? isEndless
        ? '无尽挑战已暂停'
        : '演奏已暂停'
      : phase === 'victory'
        ? '曲目演奏完成'
        : isEndless
          ? '无尽挑战结束'
          : '演奏中断';

  const subtext =
    phase === 'paused'
      ? isEndless
        ? `${stage.title} · 第 ${snapshot.endlessLap} 轮 (${snapshot.speedMultiplier.toFixed(2)}×)`
        : `${stage.title} · ${stage.bpm} BPM`
      : phase === 'victory'
        ? `${stage.title} · 已完成全部节奏模块`
        : isEndless
          ? `${stage.title} · 坚持 ${formatSurvival(snapshot.survivalSec)} · 峰值 ${snapshot.speedMultiplier.toFixed(2)}×`
          : snapshot.whiteTileCount > 0
            ? '踩中白块或漏击黑块耗尽了生命值'
            : '漏击黑块耗尽了生命值';

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center p-4"
      style={{ backgroundColor: 'rgba(2, 6, 23, 0.68)' }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="status-modal-title"
    >
      <div
        className="w-full max-w-md rounded-2xl border p-6 shadow-2xl space-y-5"
        style={{ backgroundColor: cardBg, borderColor: borderCol }}
      >
        <div className="text-center">
          <div className="text-xs font-medium" style={{ color: theme.accentHex }}>
            {isEndless ? '无尽模式' : stage.difficultyLabel} · {theme.name}
          </div>
          <h2
            id="status-modal-title"
            className="font-display text-2xl sm:text-3xl font-extrabold mt-1"
            style={{ color: textMain }}
          >
            {heading}
          </h2>
          <p className="text-xs sm:text-sm mt-1" style={{ color: textMuted }}>
            {subtext}
          </p>

          {phase !== 'paused' && isNewBest && (
            <div
              className="mt-2 inline-flex items-center justify-center gap-1.5 text-xs font-bold"
              style={{ color: theme.accentHex }}
            >
              <Trophy className="w-3.5 h-3.5" aria-hidden="true" />
              <span>已刷新{isEndless ? '无尽' : '关卡'}最高分纪录</span>
            </div>
          )}

          {phase === 'victory' && !isEndless && (
            <div
              className="flex items-center justify-center gap-2 mt-3"
              aria-label={`获得 ${snapshot.stars} 星评级`}
            >
              {[1, 2, 3].map((n) => (
                <Star
                  key={n}
                  className="w-7 h-7"
                  fill={n <= snapshot.stars ? theme.accentHex : 'none'}
                  stroke={n <= snapshot.stars ? theme.accentHex : textMuted}
                />
              ))}
            </div>
          )}
        </div>

        {/* 3 Compact Tabular-Nums Metrics */}
        <div className="grid grid-cols-3 gap-2.5 text-center">
          <div
            className="rounded-xl border p-3"
            style={{ backgroundColor: tileBg, borderColor: borderCol }}
          >
            <div className="text-[11px]" style={{ color: textMuted }}>
              本局得分
            </div>
            <div
              className="font-display text-lg font-extrabold tabular-nums mt-0.5"
              style={{ color: textMain }}
            >
              {snapshot.score.toLocaleString('zh-CN')}
            </div>
            <div className="text-[10px] font-mono-num" style={{ color: textMuted }}>
              最高 {Math.max(snapshot.bestScore, snapshot.score).toLocaleString('zh-CN')}
            </div>
          </div>

          <div
            className="rounded-xl border p-3"
            style={{ backgroundColor: tileBg, borderColor: borderCol }}
          >
            <div className="text-[11px]" style={{ color: textMuted }}>
              最大连击
            </div>
            <div
              className="font-display text-lg font-extrabold tabular-nums mt-0.5"
              style={{ color: theme.accentHex }}
            >
              {snapshot.maxCombo}
            </div>
            <div className="text-[10px] font-mono-num" style={{ color: textMuted }}>
              准确率 {snapshot.accuracy}%
            </div>
          </div>

          <div
            className="rounded-xl border p-3"
            style={{ backgroundColor: tileBg, borderColor: borderCol }}
          >
            <div className="text-[11px]" style={{ color: textMuted }}>
              {isEndless ? '完成轮次' : phase === 'victory' ? '完美判定' : '完成进度'}
            </div>
            <div
              className="font-display text-lg font-extrabold tabular-nums mt-0.5"
              style={{ color: textMain }}
            >
              {isEndless
                ? `第 ${snapshot.endlessLap} 轮`
                : phase === 'victory'
                  ? snapshot.perfectCount
                  : `${Math.round(snapshot.progressRatio * 100)}%`}
            </div>
            <div className="text-[10px] font-mono-num" style={{ color: textMuted }}>
              {isEndless
                ? `${formatSurvival(snapshot.survivalSec)} · ${snapshot.resolvedTiles} 块`
                : `${snapshot.resolvedTiles}/${snapshot.totalTiles} 块`}
            </div>
          </div>
        </div>

        {/* Focused Action CTAs */}
        <div className="space-y-2.5">
          {phase === 'paused' ? (
            <button
              type="button"
              onClick={onResume}
              className="w-full min-h-[48px] rounded-xl font-display text-base font-extrabold flex items-center justify-center gap-2 cursor-pointer"
              style={{
                backgroundColor: theme.accentHex,
                color: theme.accentTextHex,
              }}
            >
              <Play className="w-5 h-5 fill-current" />
              <span>继续演奏</span>
            </button>
          ) : phase === 'victory' && !isEndless && hasNextStage ? (
            <button
              type="button"
              data-start="true"
              onClick={onNextStage}
              className="w-full min-h-[48px] rounded-xl font-display text-base font-extrabold flex items-center justify-center gap-2 cursor-pointer"
              style={{
                backgroundColor: theme.accentHex,
                color: theme.accentTextHex,
              }}
            >
              <span>进入下一关</span>
              <ArrowRight className="w-5 h-5" />
            </button>
          ) : (
            <button
              type="button"
              data-start="true"
              onClick={onRestart}
              className="w-full min-h-[48px] rounded-xl font-display text-base font-extrabold flex items-center justify-center gap-2 cursor-pointer"
              style={{
                backgroundColor: theme.accentHex,
                color: theme.accentTextHex,
              }}
            >
              <RotateCcw className="w-5 h-5" />
              <span>{isEndless ? '再次挑战无尽' : '再试一次'}</span>
            </button>
          )}

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={onRestart}
              className="min-h-[44px] rounded-xl border text-xs sm:text-sm font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
              style={{
                backgroundColor: tileBg,
                borderColor: borderCol,
                color: textMain,
              }}
            >
              <RotateCcw className="w-4 h-4" />
              <span>重新开始</span>
            </button>

            <button
              type="button"
              onClick={onReturnTitle}
              className="min-h-[44px] rounded-xl border text-xs sm:text-sm font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
              style={{
                backgroundColor: tileBg,
                borderColor: borderCol,
                color: textMain,
              }}
            >
              <Home className="w-4 h-4" />
              <span>返回选曲</span>
            </button>
          </div>

          {phase !== 'paused' && (
            <button
              type="button"
              onClick={onOpenScoreHistory}
              className="w-full min-h-[42px] rounded-xl border text-xs sm:text-sm font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
              style={{
                backgroundColor: 'transparent',
                borderColor: borderCol,
                color: textMain,
              }}
            >
              <Trophy className="w-4 h-4" style={{ color: theme.accentHex }} />
              <span>查看历史战绩</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
