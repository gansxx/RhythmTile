import { useMemo, useState } from 'react';
import { Award, Flame, Infinity as InfinityIcon, Star, Trash2, Trophy, X } from 'lucide-react';
import { VISUAL_THEMES } from '../game/themes';
import type { VisualTheme } from '../game/themes';
import type { PlayMode, ScoreRecord } from '../game/types';

interface ScoreHistoryModalProps {
  open: boolean;
  records: ScoreRecord[];
  activeTheme: VisualTheme;
  onClose: () => void;
  onClearRecords: () => void;
}

function formatDateTime(epochMs: number): string {
  try {
    const d = new Date(epochMs);
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    const hh = String(d.getHours()).padStart(2, '0');
    const mi = String(d.getMinutes()).padStart(2, '0');
    return `${mm}-${dd} ${hh}:${mi}`;
  } catch {
    return '';
  }
}

function formatSurvival(sec: number): string {
  const whole = Math.max(0, Math.floor(sec));
  const m = Math.floor(whole / 60);
  const s = whole % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function ScoreHistoryModal({
  open,
  records,
  activeTheme,
  onClose,
  onClearRecords,
}: ScoreHistoryModalProps) {
  const [filterMode, setFilterMode] = useState<'all' | PlayMode>('all');
  const [sortBy, setSortBy] = useState<'recent' | 'score'>('recent');
  const [confirmClear, setConfirmClear] = useState(false);

  const stats = useMemo(() => {
    let stageBest = 0;
    let endlessBest = 0;
    let accSum = 0;
    for (const r of records) {
      if (r.mode === 'endless') {
        if (r.score > endlessBest) endlessBest = r.score;
      } else {
        if (r.score > stageBest) stageBest = r.score;
      }
      accSum += r.accuracy;
    }
    return {
      totalRuns: records.length,
      stageBest,
      endlessBest,
      avgAccuracy: records.length > 0 ? Math.round(accSum / records.length) : 0,
    };
  }, [records]);

  const filteredRecords = useMemo(() => {
    const base =
      filterMode === 'all'
        ? records
        : records.filter((r) => r.mode === filterMode);
    if (sortBy === 'score') {
      return [...base].sort((a, b) => b.score - a.score || b.playedAt - a.playedAt);
    }
    return base;
  }, [records, filterMode, sortBy]);

  if (!open) return null;

  const surfaceBg = activeTheme.isLight
    ? 'rgba(255, 255, 255, 0.98)'
    : 'rgba(13, 20, 36, 0.97)';
  const innerBg = activeTheme.isLight
    ? 'rgba(241, 245, 249, 0.96)'
    : 'rgba(24, 34, 56, 0.92)';
  const textMain = activeTheme.isLight ? '#0f172a' : '#f8fafc';
  const textMuted = activeTheme.isLight ? '#475569' : '#cbd5e1';
  const borderCol = activeTheme.hudBorder;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4"
      style={{ backgroundColor: 'rgba(2, 6, 23, 0.72)' }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="score-history-heading"
    >
      <div
        className="w-full sm:max-w-2xl max-h-[90vh] rounded-t-3xl sm:rounded-2xl border flex flex-col overflow-hidden shadow-2xl"
        style={{ backgroundColor: surfaceBg, borderColor: borderCol }}
        data-testid="score-history-modal"
      >
        {/* Header */}
        <div
          className="px-5 py-4 border-b flex items-center justify-between gap-3 shrink-0"
          style={{ borderColor: borderCol }}
        >
          <div>
            <h2
              id="score-history-heading"
              className="font-display text-lg font-bold flex items-center gap-2"
              style={{ color: textMain }}
            >
              <Trophy className="w-5 h-5 shrink-0" style={{ color: activeTheme.accentHex }} />
              <span>分数记录与演奏历史</span>
            </h2>
            <p className="text-xs mt-0.5" style={{ color: textMuted }}>
              自动本地离线保存关卡模式与无尽模式的全部历史成绩与最佳纪录
            </p>
          </div>
          <button
            type="button"
            aria-label="关闭分数记录"
            onClick={() => {
              setConfirmClear(false);
              onClose();
            }}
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

        {/* Summary KPI Row */}
        <div className="px-5 pt-4 shrink-0">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-center">
            <div
              className="rounded-xl border p-2.5"
              style={{ backgroundColor: innerBg, borderColor: borderCol }}
            >
              <div className="text-[11px]" style={{ color: textMuted }}>
                累计游玩
              </div>
              <div
                className="font-display text-lg font-extrabold tabular-nums mt-0.5"
                style={{ color: textMain }}
                data-testid="history-total-runs"
              >
                {stats.totalRuns} 局
              </div>
            </div>

            <div
              className="rounded-xl border p-2.5"
              style={{ backgroundColor: innerBg, borderColor: borderCol }}
            >
              <div className="text-[11px]" style={{ color: textMuted }}>
                关卡最高分
              </div>
              <div
                className="font-display text-lg font-extrabold tabular-nums mt-0.5"
                style={{ color: activeTheme.accentHex }}
              >
                {stats.stageBest.toLocaleString('zh-CN')}
              </div>
            </div>

            <div
              className="rounded-xl border p-2.5"
              style={{ backgroundColor: innerBg, borderColor: borderCol }}
            >
              <div className="text-[11px]" style={{ color: textMuted }}>
                无尽最高分
              </div>
              <div
                className="font-display text-lg font-extrabold tabular-nums mt-0.5"
                style={{ color: activeTheme.accentHex }}
              >
                {stats.endlessBest.toLocaleString('zh-CN')}
              </div>
            </div>

            <div
              className="rounded-xl border p-2.5"
              style={{ backgroundColor: innerBg, borderColor: borderCol }}
            >
              <div className="text-[11px]" style={{ color: textMuted }}>
                平均准确率
              </div>
              <div
                className="font-display text-lg font-extrabold tabular-nums mt-0.5"
                style={{ color: textMain }}
              >
                {stats.totalRuns > 0 ? `${stats.avgAccuracy}%` : '—'}
              </div>
            </div>
          </div>

          {/* Filter & Sort Controls */}
          <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2">
            <div
              className="inline-flex items-center gap-1 p-1 rounded-xl"
              style={{ backgroundColor: innerBg }}
              role="tablist"
              aria-label="按游戏模式筛选"
            >
              {(
                [
                  { id: 'all', label: '全部' },
                  { id: 'stage', label: '关卡模式' },
                  { id: 'endless', label: '无尽模式' },
                ] as const
              ).map((tab) => {
                const active = filterMode === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setFilterMode(tab.id)}
                    className="min-h-[34px] px-3 py-1 rounded-lg text-xs font-semibold whitespace-nowrap cursor-pointer transition-colors"
                    style={{
                      backgroundColor: active ? activeTheme.accentHex : 'transparent',
                      color: active ? activeTheme.accentTextHex : textMuted,
                    }}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setSortBy(sortBy === 'recent' ? 'score' : 'recent')}
                className="min-h-[36px] px-3 rounded-lg border text-xs font-medium whitespace-nowrap cursor-pointer"
                style={{
                  backgroundColor: innerBg,
                  borderColor: borderCol,
                  color: textMain,
                }}
              >
                {sortBy === 'recent' ? '排序：最新优先' : '排序：高分优先'}
              </button>

              {records.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    if (!confirmClear) {
                      setConfirmClear(true);
                      return;
                    }
                    onClearRecords();
                    setConfirmClear(false);
                  }}
                  className="min-h-[36px] px-3 rounded-lg border text-xs font-medium flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                  style={{
                    backgroundColor: confirmClear
                      ? 'rgba(220, 38, 38, 0.16)'
                      : innerBg,
                    borderColor: confirmClear ? 'rgba(239, 68, 68, 0.5)' : borderCol,
                    color: confirmClear ? '#ef4444' : textMuted,
                  }}
                >
                  <Trash2 className="w-3.5 h-3.5 shrink-0" />
                  <span>{confirmClear ? '再次点击确认清空' : '清空记录'}</span>
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Scrollable History List */}
        <div className="p-5 overflow-y-auto space-y-2">
          {filteredRecords.length === 0 ? (
            <div
              className="rounded-xl border p-8 text-center"
              style={{ backgroundColor: innerBg, borderColor: borderCol }}
            >
              <Award
                className="w-8 h-8 mx-auto mb-2 opacity-60"
                style={{ color: activeTheme.accentHex }}
              />
              <div className="font-display text-sm font-bold" style={{ color: textMain }}>
                暂无演奏分数记录
              </div>
              <p className="text-xs mt-1" style={{ color: textMuted }}>
                完成任意关卡或无尽模式挑战后，得分、最大连击、准确率与星级会自动保存在这里。
              </p>
            </div>
          ) : (
            filteredRecords.map((rec, index) => {
              const recTheme = VISUAL_THEMES[rec.themeId] ?? activeTheme;
              return (
                <div
                  key={rec.id}
                  data-testid="score-record-row"
                  className="rounded-xl border px-3.5 py-3 flex items-center justify-between gap-3"
                  style={{ backgroundColor: innerBg, borderColor: borderCol }}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 text-xs" style={{ color: textMuted }}>
                      <span
                        className="font-mono-num font-bold"
                        style={{ color: recTheme.accentHex }}
                      >
                        #{index + 1}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="inline-flex items-center gap-1 font-medium whitespace-nowrap">
                        {rec.mode === 'endless' ? (
                          <>
                            <InfinityIcon className="w-3.5 h-3.5" />
                            <span>无尽 · 第 {rec.endlessLap} 轮</span>
                          </>
                        ) : (
                          <span>
                            关卡 · {rec.outcome === 'victory' ? '通关' : '中断'}
                          </span>
                        )}
                      </span>
                      {rec.isNewBest && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span
                            className="font-bold whitespace-nowrap"
                            style={{ color: activeTheme.accentHex }}
                          >
                            新纪录
                          </span>
                        </>
                      )}
                    </div>

                    <div
                      className="font-display text-sm sm:text-base font-bold truncate mt-0.5"
                      style={{ color: textMain }}
                    >
                      {rec.stageTitle}
                    </div>

                    <div
                      className="text-xs font-mono-num mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5"
                      style={{ color: textMuted }}
                    >
                      <span>{rec.bpm} BPM</span>
                      <span aria-hidden="true">·</span>
                      <span>{rec.ratioScale}x</span>
                      <span aria-hidden="true">·</span>
                      <span className="inline-flex items-center gap-0.5">
                        <Flame className="w-3 h-3 opacity-80" />
                        {rec.maxCombo} 连击
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>准确 {rec.accuracy}%</span>
                      {rec.mode === 'endless' && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>坚持 {formatSurvival(rec.survivalSec)}</span>
                        </>
                      )}
                    </div>
                  </div>

                  <div className="text-right shrink-0">
                    <div
                      className="font-display text-lg font-extrabold tabular-nums"
                      style={{ color: textMain }}
                    >
                      {rec.score.toLocaleString('zh-CN')}
                    </div>
                    {rec.mode === 'stage' && (
                      <div className="flex items-center justify-end gap-0.5 mt-0.5">
                        {[1, 2, 3].map((n) => (
                          <Star
                            key={n}
                            className="w-3.5 h-3.5"
                            fill={n <= rec.stars ? recTheme.accentHex : 'none'}
                            stroke={n <= rec.stars ? recTheme.accentHex : textMuted}
                          />
                        ))}
                      </div>
                    )}
                    <div className="text-[11px] font-mono-num mt-0.5" style={{ color: textMuted }}>
                      {formatDateTime(rec.playedAt)}
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
