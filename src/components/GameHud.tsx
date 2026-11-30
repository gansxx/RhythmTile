import { Pause, RotateCcw, Volume2, VolumeX } from 'lucide-react';
import type { VisualTheme } from '../game/themes';
import type { RunStatsSnapshot, StageConfig } from '../game/types';
import type { HudBridgeRef } from './GameCanvas';
import { VitalitySocket } from './TitleEmblem';

interface GameHudProps {
  stage: StageConfig;
  theme: VisualTheme;
  snapshot: RunStatsSnapshot;
  activeModuleName: string;
  muted: boolean;
  hudBridgeRef: React.MutableRefObject<HudBridgeRef>;
  onPause: () => void;
  onRestart: () => void;
  onToggleMute: () => void;
}

export function GameHud({
  stage,
  theme,
  snapshot,
  activeModuleName,
  muted,
  hudBridgeRef,
  onPause,
  onRestart,
  onToggleMute,
}: GameHudProps) {
  const isEndless = snapshot.mode === 'endless';

  return (
    <div
      className="fixed inset-0 z-20 pointer-events-none flex flex-col justify-between p-3 sm:p-5"
      aria-label="演奏状态栏"
    >
      {/* Top Perimeter HUD Bar — compact, world-matched rgba surfaces, zero backdrop-blur */}
      <div className="w-full max-w-6xl mx-auto flex items-start justify-between gap-2 sm:gap-4">
        {/* Top-Left Cluster: Vitality Sockets + Active Rhythm Module */}
        <div
          className="px-2.5 py-2 sm:px-3 rounded-xl border min-w-0 max-w-[132px] sm:max-w-[248px] overflow-hidden"
          style={{
            backgroundColor: theme.hudSurface,
            borderColor: theme.hudBorder,
          }}
        >
          <div
            className="flex items-center gap-1 sm:gap-1.5"
            aria-label={`剩余生命 ${snapshot.lives} / ${snapshot.maxLives}`}
          >
            {Array.from({ length: snapshot.maxLives }, (_, idx) => {
              const state =
                idx < snapshot.lives
                  ? 'full'
                  : idx === snapshot.lives
                    ? 'cracked'
                    : 'empty';
              return (
                <VitalitySocket
                  key={idx}
                  state={state}
                  accentHex={theme.accentHex}
                />
              );
            })}
            <span
              className="hidden sm:inline ml-1 text-[11px] font-mono-num whitespace-nowrap"
              style={{ color: theme.hudTextMuted }}
            >
              {isEndless ? `无尽 · ${stage.bpm} BPM` : `${stage.bpm} BPM`}
            </span>
          </div>

          <div
            className="mt-1.5 text-[11px] font-medium truncate"
            style={{ color: theme.hudTextPrimary }}
          >
            <span
              ref={(el) => {
                hudBridgeRef.current.moduleTextEl = el;
              }}
            >
              {activeModuleName}
            </span>
          </div>

          {/* Smooth 60Hz progress bar mutated via scaleX ref */}
          <div
            className="mt-1.5 h-1.5 w-full rounded-full overflow-hidden"
            style={{ backgroundColor: 'rgba(148, 163, 184, 0.25)' }}
          >
            <div
              ref={(el) => {
                hudBridgeRef.current.progressBarEl = el;
              }}
              className="h-full w-full origin-left"
              style={{
                backgroundColor: theme.accentHex,
                transform: `scaleX(${snapshot.progressRatio})`,
              }}
            />
          </div>
        </div>

        {/* Top-Center Hero Score & Combo Readout (~2.8:1 hero-to-kicker ratio) */}
        <div
          className="px-3.5 py-1.5 sm:px-6 sm:py-2 rounded-xl border text-center shrink-0"
          style={{
            backgroundColor: theme.hudSurface,
            borderColor: theme.hudBorder,
          }}
        >
          <div
            ref={(el) => {
              hudBridgeRef.current.kickerTextEl = el;
            }}
            data-testid="hud-kicker"
            className="text-[10px] font-mono-num font-medium tracking-wider whitespace-nowrap"
            style={{ color: isEndless ? theme.accentHex : theme.hudTextMuted }}
          >
            {isEndless
              ? `无尽第 ${snapshot.endlessLap} 轮 · ${snapshot.speedMultiplier.toFixed(2)}×`
              : `${stage.bpm} BPM · ${stage.ratioScale}x`}
          </div>
          <div
            className="font-display text-2xl sm:text-4xl font-extrabold leading-tight tabular-nums"
            style={{
              color: theme.hudTextPrimary,
              textShadow: theme.isLight
                ? 'none'
                : '0 2px 10px rgba(0,0,0,0.45)',
            }}
          >
            <span
              ref={(el) => {
                hudBridgeRef.current.scoreTextEl = el;
              }}
              data-testid="hud-score"
            >
              {snapshot.score.toLocaleString('zh-CN')}
            </span>
          </div>
          <div
            ref={(el) => {
              hudBridgeRef.current.comboWrapEl = el;
            }}
            className="text-xs font-bold tabular-nums transition-opacity duration-150"
            style={{
              color: theme.accentHex,
              opacity: snapshot.combo >= 2 ? 1 : 0,
            }}
          >
            <span
              ref={(el) => {
                hudBridgeRef.current.comboTextEl = el;
              }}
              data-testid="hud-combo"
            >
              {snapshot.combo >= 2 ? `${snapshot.combo} 连击` : '0 连击'}
            </span>
          </div>
        </div>

        {/* Top-Right Compact Utility Controls (>=44px Android touch targets, tabIndex=-1) */}
        <div className="flex items-center gap-1.5 sm:gap-2 pointer-events-auto shrink-0">
          <button
            type="button"
            tabIndex={-1}
            aria-label={muted ? '取消静音 (M)' : '静音 (M)'}
            title="静音 [M]"
            onClick={(e) => {
              e.currentTarget.blur();
              onToggleMute();
            }}
            className="w-11 h-11 rounded-xl border flex items-center justify-center transition-transform active:scale-95 cursor-pointer"
            style={{
              backgroundColor: theme.hudSurface,
              borderColor: theme.hudBorder,
              color: theme.hudTextPrimary,
            }}
          >
            {muted ? <VolumeX className="w-5 h-5" /> : <Volume2 className="w-5 h-5" />}
          </button>

          <button
            type="button"
            tabIndex={-1}
            aria-label="重新开始本关 (R)"
            title="重开 [R]"
            onClick={(e) => {
              e.currentTarget.blur();
              onRestart();
            }}
            className="w-11 h-11 rounded-xl border flex items-center justify-center transition-transform active:scale-95 cursor-pointer"
            style={{
              backgroundColor: theme.hudSurface,
              borderColor: theme.hudBorder,
              color: theme.hudTextPrimary,
            }}
          >
            <RotateCcw className="w-5 h-5" />
          </button>

          <button
            type="button"
            tabIndex={-1}
            aria-label="暂停游戏 (P)"
            title="暂停 [P]"
            onClick={(e) => {
              e.currentTarget.blur();
              onPause();
            }}
            className="w-11 h-11 rounded-xl border flex items-center justify-center transition-transform active:scale-95 cursor-pointer"
            style={{
              backgroundColor: theme.hudSurface,
              borderColor: theme.hudBorder,
              color: theme.hudTextPrimary,
            }}
          >
            <Pause className="w-5 h-5" />
          </button>
        </div>
      </div>

      {/* Bottom area stays 100% unobstructed for Android thumb play */}
      <div />
    </div>
  );
}
