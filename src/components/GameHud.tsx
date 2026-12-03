import { useMemo, useState } from 'react';
import { Flame, MessageSquareText, Pause, RotateCcw, Save, Volume2, VolumeX } from 'lucide-react';
import type { GameSkinPack } from '../game/skinEngine';
import type { RunStatsSnapshot, StageConfig } from '../game/types';
import type { HudBridgeRef } from './GameCanvas';
import { VitalitySocket } from './TitleEmblem';

interface GameHudProps {
  stage: StageConfig;
  skin: GameSkinPack;
  snapshot: RunStatsSnapshot;
  activeModuleName: string;
  muted: boolean;
  hudBridgeRef: React.MutableRefObject<HudBridgeRef>;
  onPause: () => void;
  onRestart: () => void;
  onToggleMute: () => void;
  onFinishArcade?: () => void;
}

export function GameHud({
  stage,
  skin,
  snapshot,
  activeModuleName,
  muted,
  hudBridgeRef,
  onPause,
  onRestart,
  onToggleMute,
  onFinishArcade,
}: GameHudProps) {
  const [showLyrics, setShowLyrics] = useState(true);
  const isEndless = snapshot.mode === 'endless';
  const isArcade = snapshot.mode === 'arcade';
  const isRogue = snapshot.mode === 'rogue';
  const isPixel = skin.ui.fontStyle === 'pixel' || skin.ui.borderRadiusPx === 0;

  const lyricLines = useMemo(() => {
    if (!stage.lyrics) return [];
    return stage.lyrics
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l.length > 0 && !/^\[.*\]$/.test(l));
  }, [stage.lyrics]);

  const activeLyricIdx =
    lyricLines.length > 0
      ? Math.min(
          lyricLines.length - 1,
          Math.floor(Math.max(0, Math.min(0.999, snapshot.progressRatio)) * lyricLines.length),
        )
      : 0;
  const radius = `${Math.min(14, skin.ui.borderRadiusPx)}px`;
  const borderWidth = `${skin.ui.borderWidthPx}px`;
  const boxShadow =
    skin.ui.shadowStyle === 'hard-pixel'
      ? '3px 3px 0px rgba(0, 0, 0, 0.88)'
      : skin.ui.shadowStyle === 'neon-glow'
        ? `0 0 12px ${skin.canvas.judgmentGlowColor}`
        : 'none';

  const surfaceStyle = {
    backgroundColor: skin.ui.surfaceBg,
    borderColor: snapshot.feverActive ? '#facc15' : skin.ui.borderColor,
    borderRadius: radius,
    borderWidth,
    boxShadow,
  };

  return (
    <div
      className="fixed inset-0 z-20 pointer-events-none flex flex-col justify-between p-3 sm:p-5"
      aria-label="演奏状态栏"
    >
      {/* Top Perimeter HUD Bar */}
      <div className="w-full max-w-6xl mx-auto flex items-start justify-between gap-1.5 sm:gap-4">
        {/* Top-Left Cluster: Vitality + Module + Song Progress + FEVER 2x Meter */}
        <div
          className="px-2 py-1.5 sm:px-3 sm:py-2 min-w-0 max-w-[138px] sm:max-w-[260px] overflow-hidden border-solid"
          style={surfaceStyle}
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
                  accentHex={skin.ui.accentHex}
                />
              );
            })}
            <span
              className="hidden sm:inline ml-1 text-[11px] font-mono-num whitespace-nowrap"
              style={{ color: skin.ui.textMuted }}
            >
              {isEndless
                ? `无尽 · ${stage.bpm} BPM`
                : isArcade
                  ? `街机 · ${snapshot.arcadeBpm ?? 124} BPM`
                  : isRogue
                    ? `Rogue #${snapshot.rogueDepth ?? 1} · ${stage.bpm} BPM`
                    : `${stage.bpm} BPM`}
            </span>
          </div>

          <div
            className="mt-1 text-[10.5px] sm:text-[11px] font-medium truncate leading-tight"
            style={{ color: skin.ui.textPrimary }}
          >
            <span
              ref={(el) => {
                hudBridgeRef.current.moduleTextEl = el;
              }}
            >
              {activeModuleName}
            </span>
          </div>

          {/* Song progress bar */}
          <div
            className="mt-1 h-1.5 w-full overflow-hidden"
            style={{
              backgroundColor: 'rgba(148, 163, 184, 0.25)',
              borderRadius: isPixel ? '0px' : '9999px',
            }}
          >
            <div
              ref={(el) => {
                hudBridgeRef.current.progressBarEl = el;
              }}
              className="h-full w-full origin-left"
              style={{
                backgroundColor: skin.ui.accentHex,
                transform: `scaleX(${snapshot.progressRatio})`,
              }}
            />
          </div>

          {/* FEVER 2x Surge Gauge */}
          <div className="mt-1 flex items-center gap-1">
            <Flame
              className="w-3 h-3 shrink-0"
              style={{ color: snapshot.feverActive ? '#facc15' : skin.ui.accentHex }}
            />
            <div
              className="flex-1 h-1.5 overflow-hidden"
              style={{
                backgroundColor: 'rgba(148, 163, 184, 0.22)',
                borderRadius: isPixel ? '0px' : '9999px',
              }}
            >
              <div
                ref={(el) => {
                  hudBridgeRef.current.feverBarEl = el;
                }}
                className="h-full w-full origin-left transition-colors"
                style={{
                  backgroundColor: snapshot.feverActive ? '#facc15' : skin.ui.accentHex,
                  transform: `scaleX(${snapshot.feverCharge / 100})`,
                }}
              />
            </div>
            <span
              ref={(el) => {
                hudBridgeRef.current.feverLabelEl = el;
              }}
              className="text-[9px] sm:text-[9.5px] font-mono-num font-bold whitespace-nowrap leading-none"
              style={{ color: snapshot.feverActive ? '#facc15' : skin.ui.textMuted }}
            >
              {snapshot.feverActive
                ? `FEVER 2× (${snapshot.feverRemainingSec.toFixed(1)}s)`
                : `FEVER ${snapshot.feverCharge}%`}
            </span>
          </div>
        </div>

        {/* Top-Center Hero Score & Combo Readout */}
        <div
          className="px-3 py-1 sm:px-5 sm:py-1.5 border-solid text-center shrink-0"
          style={surfaceStyle}
        >
          <div
            ref={(el) => {
              hudBridgeRef.current.kickerTextEl = el;
            }}
            data-testid="hud-kicker"
            className="text-[9.5px] sm:text-[10px] font-mono-num font-medium tracking-wider whitespace-nowrap leading-tight"
            style={{ color: isEndless || isArcade || isRogue ? skin.ui.accentHex : skin.ui.textMuted }}
          >
            {isEndless
              ? `无尽第 ${snapshot.endlessLap} 轮 · ${snapshot.speedMultiplier.toFixed(2)}×`
              : isArcade
                ? `街机 ${snapshot.arcadeBpm ?? 124} BPM · ${snapshot.speedMultiplier.toFixed(2)}×${
                    typeof snapshot.arcadeTimeRemainingSec === 'number'
                      ? ` · 剩 ${Math.ceil(snapshot.arcadeTimeRemainingSec)}s`
                      : ''
                  }`
                : isRogue
                  ? `Rogue 第 ${snapshot.rogueDepth ?? 1} 关 · ${stage.bpm} BPM`
                  : `${stage.bpm} BPM · ${stage.ratioScale}x`}
          </div>
          <div
            className="font-display text-xl sm:text-3xl font-extrabold leading-tight tabular-nums mt-0.5"
            style={{
              color: snapshot.feverActive ? '#facc15' : skin.ui.textPrimary,
              textShadow: skin.isLight ? 'none' : '0 2px 10px rgba(0,0,0,0.45)',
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
            className="h-3.5 text-[10.5px] sm:text-xs font-bold tabular-nums leading-tight transition-opacity duration-150"
            style={{
              color: snapshot.feverActive ? '#facc15' : skin.ui.accentHex,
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

        {/* Top-Right Compact Utility Controls */}
        <div className="flex items-center gap-1 sm:gap-2 pointer-events-auto shrink-0">
          {lyricLines.length > 0 && (
            <button
              type="button"
              tabIndex={-1}
              aria-label={showLyrics ? '隐藏歌词' : '显示歌词'}
              title={showLyrics ? '隐藏歌词' : '显示歌词'}
              onClick={(e) => {
                e.currentTarget.blur();
                setShowLyrics((v) => !v);
              }}
              className="w-10 h-10 sm:w-11 sm:h-11 border-solid flex items-center justify-center transition-transform active:scale-95 cursor-pointer"
              style={{
                ...surfaceStyle,
                color: showLyrics ? skin.ui.accentHex : skin.ui.textMuted,
              }}
            >
              <MessageSquareText className="w-4 h-4 sm:w-5 sm:h-5" />
            </button>
          )}

          {isArcade && onFinishArcade && (
            <button
              type="button"
              tabIndex={-1}
              aria-label="结束并保存街机录音"
              title="结束并保存"
              onClick={(e) => {
                e.currentTarget.blur();
                onFinishArcade();
              }}
              className="h-10 sm:h-11 px-2.5 border-solid flex items-center gap-1 text-[11px] font-bold transition-transform active:scale-95 cursor-pointer"
              style={{ ...surfaceStyle, color: skin.ui.accentHex }}
            >
              <Save className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">结束保存</span>
            </button>
          )}

          <button
            type="button"
            tabIndex={-1}
            aria-label={muted ? '取消静音 (M)' : '静音 (M)'}
            title="静音 [M]"
            onClick={(e) => {
              e.currentTarget.blur();
              onToggleMute();
            }}
            className="w-10 h-10 sm:w-11 sm:h-11 border-solid flex items-center justify-center transition-transform active:scale-95 cursor-pointer"
            style={{ ...surfaceStyle, color: skin.ui.textPrimary }}
          >
            {muted ? <VolumeX className="w-4 h-4 sm:w-5 sm:h-5" /> : <Volume2 className="w-4 h-4 sm:w-5 sm:h-5" />}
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
            className="w-10 h-10 sm:w-11 sm:h-11 border-solid flex items-center justify-center transition-transform active:scale-95 cursor-pointer"
            style={{ ...surfaceStyle, color: skin.ui.textPrimary }}
          >
            <RotateCcw className="w-4 h-4 sm:w-5 sm:h-5" />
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
            className="w-10 h-10 sm:w-11 sm:h-11 border-solid flex items-center justify-center transition-transform active:scale-95 cursor-pointer"
            style={{ ...surfaceStyle, color: skin.ui.textPrimary }}
          >
            <Pause className="w-4 h-4 sm:w-5 sm:h-5" />
          </button>
        </div>
      </div>

      {/* Lightweight Non-Blocking Scrolling Lyrics Overlay */}
      {showLyrics && lyricLines.length > 0 && (
        <div className="w-full max-w-md mx-auto mt-2 px-3 pointer-events-none flex justify-center">
          <div
            className="px-3.5 py-1.5 border-solid text-center max-w-full"
            style={{
              ...surfaceStyle,
              opacity: 0.86,
            }}
          >
            <div
              className="text-xs sm:text-sm font-bold truncate"
              style={{ color: skin.ui.textPrimary }}
            >
              {lyricLines[activeLyricIdx]}
            </div>
            {lyricLines[activeLyricIdx + 1] && (
              <div
                className="text-[10.5px] truncate mt-0.5"
                style={{ color: skin.ui.textMuted }}
              >
                {lyricLines[activeLyricIdx + 1]}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Bottom area stays 100% unobstructed for Android thumb play */}
      <div />
    </div>
  );
}
