import { useEffect, useRef } from 'react';
import { RhythmGameEngine } from '../game/engine';
import type { VisualTheme } from '../game/themes';
import type {
  GamePhase,
  JudgmentGrade,
  RunStatsSnapshot,
  StageConfig,
} from '../game/types';
import { audioPlayer } from '../utils/audioPlayer';

interface Particle {
  active: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
  color: string;
}

interface FloatingFeedback {
  active: boolean;
  lane: number;
  text: string;
  color: string;
  life: number;
  maxLife: number;
}

export interface HudBridgeRef {
  progressBarEl: HTMLDivElement | null;
  scoreTextEl: HTMLSpanElement | null;
  comboTextEl: HTMLSpanElement | null;
  comboWrapEl: HTMLDivElement | null;
  moduleTextEl: HTMLSpanElement | null;
}

interface GameCanvasProps {
  phase: GamePhase;
  stage: StageConfig;
  theme: VisualTheme;
  engineRef: React.MutableRefObject<RhythmGameEngine | null>;
  hudBridgeRef: React.MutableRefObject<HudBridgeRef>;
  runSessionId: number;
  onDiscreteHudSync: (snapshot: RunStatsSnapshot, activeModuleName: string) => void;
  onRunEnded: (snapshot: RunStatsSnapshot) => void;
  onTogglePause: () => void;
  onToggleMute: () => void;
  onQuickRestart: () => void;
}

const LANE_KEYS = ['KeyD', 'KeyF', 'KeyJ', 'KeyK'] as const;
const LANE_LABELS = ['D', 'F', 'J', 'K'] as const;
const PARTICLE_POOL_SIZE = 72;
const FEEDBACK_POOL_SIZE = 12;

export function GameCanvas({
  phase,
  stage,
  theme,
  engineRef,
  hudBridgeRef,
  runSessionId,
  onDiscreteHudSync,
  onRunEnded,
  onTogglePause,
  onToggleMute,
  onQuickRestart,
}: GameCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  // Store reactive props in refs so the 60fps loop mounts once and never tears down
  const phaseRef = useRef(phase);
  const stageRef = useRef(stage);
  const themeRef = useRef(theme);
  const callbacksRef = useRef({
    onDiscreteHudSync,
    onRunEnded,
    onTogglePause,
    onToggleMute,
    onQuickRestart,
  });

  phaseRef.current = phase;
  stageRef.current = stage;
  themeRef.current = theme;
  callbacksRef.current = {
    onDiscreteHudSync,
    onRunEnded,
    onTogglePause,
    onToggleMute,
    onQuickRestart,
  };

  // Track visual simulation state without React re-renders
  const simRef = useRef({
    songTimeSec: 0,
    lastFrameMs: 0,
    hitstopSec: 0,
    trauma: 0,
    beatPulse: 0,
    needsStaticRedraw: true,
    laneFlash: [0, 0, 0, 0],
    laneErrorFlash: [0, 0, 0, 0],
    laneHeld: [false, false, false, false],
    pointerToLane: new Map<number, number>(),
    heldKeys: new Set<string>(),
    lastSyncedLives: 3,
    lastSyncedCombo: 0,
    lastSyncedModuleIdx: -1,
    lastSyncedScore: -1,
    endDelaySec: 0,
    pendingEndSnapshot: null as RunStatsSnapshot | null,
    trackRect: { x: 0, y: 0, w: 360, h: 800, judgeY: 620 },
    particles: Array.from({ length: PARTICLE_POOL_SIZE }, (): Particle => ({
      active: false,
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      life: 0,
      maxLife: 0.4,
      size: 4,
      color: '#ffffff',
    })),
    particleCursor: 0,
    feedbacks: Array.from({ length: FEEDBACK_POOL_SIZE }, (): FloatingFeedback => ({
      active: false,
      lane: 0,
      text: '',
      color: '#ffffff',
      life: 0,
      maxLife: 0.55,
    })),
    feedbackCursor: 0,
    ambientMotes: Array.from({ length: 24 }, (_, i) => ({
      x: ((i * 73) % 100) / 100,
      y: ((i * 41) % 100) / 100,
      r: 1.5 + (i % 4) * 1.1,
      speed: 0.012 + (i % 5) * 0.006,
      phase: i * 0.9,
    })),
  });

  // Trigger a clean static canvas redraw whenever phase or theme changes
  useEffect(() => {
    simRef.current.needsStaticRedraw = true;
  }, [phase, theme.id, stage.id]);

  // Reset per-run visual state whenever a new run starts
  useEffect(() => {
    const sim = simRef.current;
    sim.songTimeSec = 0;
    sim.hitstopSec = 0;
    sim.trauma = 0;
    sim.needsStaticRedraw = true;
    sim.laneFlash = [0, 0, 0, 0];
    sim.laneErrorFlash = [0, 0, 0, 0];
    sim.laneHeld = [false, false, false, false];
    sim.pointerToLane.clear();
    sim.heldKeys.clear();
    sim.lastSyncedLives = 3;
    sim.lastSyncedCombo = 0;
    sim.lastSyncedModuleIdx = -1;
    sim.lastSyncedScore = -1;
    sim.endDelaySec = 0;
    sim.pendingEndSnapshot = null;
    for (const p of sim.particles) p.active = false;
    for (const f of sim.feedbacks) f.active = false;
  }, [runSessionId]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    const ctx = canvas.getContext('2d', { alpha: true });
    if (!ctx) return;

    const spawnParticles = (
      x: number,
      y: number,
      count: number,
      colors: string[],
      speedScale = 1,
    ) => {
      const sim = simRef.current;
      for (let i = 0; i < count; i++) {
        const p = sim.particles[sim.particleCursor];
        sim.particleCursor = (sim.particleCursor + 1) % PARTICLE_POOL_SIZE;
        const angle = -Math.PI + Math.random() * Math.PI * 2;
        const speed = (95 + Math.random() * 210) * speedScale;
        p.active = true;
        p.x = x + (Math.random() - 0.5) * 28;
        p.y = y + (Math.random() - 0.5) * 14;
        p.vx = Math.cos(angle) * speed;
        p.vy = Math.sin(angle) * speed - 60;
        p.maxLife = 0.28 + Math.random() * 0.28;
        p.life = p.maxLife;
        p.size = 2.5 + Math.random() * 3.8;
        p.color = colors[i % colors.length];
      }
    };

    const spawnFeedback = (lane: number, text: string, color: string) => {
      const sim = simRef.current;
      const fb = sim.feedbacks[sim.feedbackCursor];
      sim.feedbackCursor = (sim.feedbackCursor + 1) % FEEDBACK_POOL_SIZE;
      fb.active = true;
      fb.lane = lane;
      fb.text = text;
      fb.color = color;
      fb.maxLife = 0.55;
      fb.life = fb.maxLife;
    };

    const triggerLaneDown = (lane: number) => {
      if (phaseRef.current !== 'playing') return;
      const engine = engineRef.current;
      if (!engine) return;

      const sim = simRef.current;
      const curTheme = themeRef.current;
      sim.laneHeld[lane] = true;

      const outcome = engine.handleLanePress(lane, sim.songTimeSec);
      const laneW = sim.trackRect.w / 4;
      const hitX = sim.trackRect.x + laneW * (lane + 0.5);
      const hitY = sim.trackRect.judgeY;

      if (outcome.hit) {
        sim.laneFlash[lane] = 1.0;
        const grade = outcome.grade as 'PERFECT' | 'GREAT' | 'GOOD';
        audioPlayer.playTileHitSfx(lane, grade);

        const burstCount = grade === 'PERFECT' ? 14 : 8;
        spawnParticles(hitX, hitY, burstCount, [...curTheme.particleColors]);
        spawnFeedback(
          lane,
          grade === 'PERFECT' ? 'PERFECT' : grade === 'GREAT' ? 'GREAT' : 'GOOD',
          grade === 'PERFECT' ? curTheme.accentHex : '#ffffff',
        );
        if (grade === 'PERFECT') {
          sim.trauma = Math.min(0.32, sim.trauma + 0.14);
        }
      } else {
        // Stepped on a white tile!
        sim.laneErrorFlash[lane] = 1.0;
        sim.trauma = Math.min(0.85, sim.trauma + 0.52);
        sim.hitstopSec = 0.045;
        audioPlayer.playWhiteTileErrorSfx();
        spawnParticles(hitX, hitY, 16, ['#ef4444', '#fca5a5', '#ffffff'], 1.15);
        spawnFeedback(lane, '踩白块!', '#ef4444');
      }

      // Immediately reflect discrete state updates (lives / combo / score)
      const snap = engine.getSnapshot(sim.songTimeSec);
      const modIdx = engine.findActiveModuleIndex(sim.songTimeSec);
      const modName =
        engine.chart.modules[modIdx]?.name ?? `节奏模块 ${modIdx + 1}`;
      syncHudDom(snap, modName);

      if (
        snap.lives !== sim.lastSyncedLives ||
        snap.combo !== sim.lastSyncedCombo
      ) {
        sim.lastSyncedLives = snap.lives;
        sim.lastSyncedCombo = snap.combo;
        callbacksRef.current.onDiscreteHudSync(snap, modName);
      }

      if (outcome.triggeredGameOver && !sim.pendingEndSnapshot) {
        sim.pendingEndSnapshot = snap;
        sim.endDelaySec = 0.42;
        audioPlayer.pauseTrack();
        audioPlayer.playDefeatSting();
      }
    };

    const triggerLaneUp = (lane: number) => {
      const sim = simRef.current;
      sim.laneHeld[lane] = false;
      engineRef.current?.handleLaneRelease(lane);
    };

    const syncHudDom = (snap: RunStatsSnapshot, moduleName: string) => {
      const bridge = hudBridgeRef.current;
      if (bridge.progressBarEl) {
        bridge.progressBarEl.style.transform = `scaleX(${snap.progressRatio.toFixed(4)})`;
      }
      if (bridge.scoreTextEl && snap.score !== simRef.current.lastSyncedScore) {
        simRef.current.lastSyncedScore = snap.score;
        bridge.scoreTextEl.textContent = snap.score.toLocaleString('zh-CN');
      }
      if (bridge.comboTextEl && bridge.comboWrapEl) {
        if (snap.combo >= 2) {
          bridge.comboWrapEl.style.opacity = '1';
          bridge.comboTextEl.textContent = `${snap.combo} 连击`;
        } else {
          bridge.comboWrapEl.style.opacity = '0';
        }
      }
      if (bridge.moduleTextEl) {
        bridge.moduleTextEl.textContent = moduleName;
      }
    };

    // ResizeObserver for crisp HiDPI & live responsive Android / Desktop bounds
    let viewW = container.clientWidth || window.innerWidth;
    let viewH = container.clientHeight || window.innerHeight;

    const updateCanvasSize = () => {
      viewW = Math.max(320, container.clientWidth || window.innerWidth);
      viewH = Math.max(480, container.clientHeight || window.innerHeight);
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(viewW * dpr);
      canvas.height = Math.round(viewH * dpr);
      canvas.style.width = `${viewW}px`;
      canvas.style.height = `${viewH}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      // Compute responsive 4-lane Android piano track rect
      const isMobile = viewW < 640;
      const trackW = isMobile
        ? viewW
        : Math.min(500, Math.max(380, Math.round(viewW * 0.36)));
      const trackX = Math.round((viewW - trackW) * 0.5);
      const judgeY = Math.round(viewH * (isMobile ? 0.8 : 0.82));
      simRef.current.trackRect = {
        x: trackX,
        y: 0,
        w: trackW,
        h: viewH,
        judgeY,
      };
      simRef.current.needsStaticRedraw = true;
    };

    updateCanvasSize();
    const ro = new ResizeObserver(updateCanvasSize);
    ro.observe(container);

    // Multi-touch pointer handlers directly on canvas
    const getLaneFromClientX = (clientX: number): number | null => {
      const rect = canvas.getBoundingClientRect();
      const localX = clientX - rect.left;
      const tr = simRef.current.trackRect;
      if (localX < tr.x || localX > tr.x + tr.w) return null;
      const lane = Math.floor(((localX - tr.x) / tr.w) * 4);
      return Math.max(0, Math.min(3, lane));
    };

    const handlePointerDown = (e: PointerEvent) => {
      if (phaseRef.current !== 'playing') return;
      const lane = getLaneFromClientX(e.clientX);
      if (lane === null) return;
      e.preventDefault();
      try {
        canvas.setPointerCapture(e.pointerId);
      } catch {
        // Ignore capture issues in synthetic pointer environments
      }
      simRef.current.pointerToLane.set(e.pointerId, lane);
      triggerLaneDown(lane);
    };

    const handlePointerUp = (e: PointerEvent) => {
      const lane = simRef.current.pointerToLane.get(e.pointerId);
      if (lane !== undefined) {
        simRef.current.pointerToLane.delete(e.pointerId);
        triggerLaneUp(lane);
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      // Ignore keyboard shortcuts while typing inside an input/textarea
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

      if (e.code === 'KeyM') {
        callbacksRef.current.onToggleMute();
        return;
      }

      if (phaseRef.current === 'playing' || phaseRef.current === 'paused') {
        if (e.code === 'Escape' || e.code === 'KeyP') {
          e.preventDefault();
          callbacksRef.current.onTogglePause();
          return;
        }
        if (e.code === 'KeyR' && phaseRef.current === 'playing') {
          e.preventDefault();
          callbacksRef.current.onQuickRestart();
          return;
        }
      }

      if (phaseRef.current !== 'playing') return;

      const laneIdx = LANE_KEYS.indexOf(e.code as (typeof LANE_KEYS)[number]);
      if (laneIdx !== -1 && !simRef.current.heldKeys.has(e.code)) {
        e.preventDefault();
        simRef.current.heldKeys.add(e.code);
        triggerLaneDown(laneIdx);
      }
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      const laneIdx = LANE_KEYS.indexOf(e.code as (typeof LANE_KEYS)[number]);
      if (laneIdx !== -1 && simRef.current.heldKeys.has(e.code)) {
        simRef.current.heldKeys.delete(e.code);
        triggerLaneUp(laneIdx);
      }
    };

    const handleBlurOrHide = () => {
      const sim = simRef.current;
      sim.heldKeys.clear();
      sim.pointerToLane.clear();
      for (let i = 0; i < 4; i++) {
        if (sim.laneHeld[i]) {
          sim.laneHeld[i] = false;
          engineRef.current?.handleLaneRelease(i);
        }
      }
    };

    canvas.addEventListener('pointerdown', handlePointerDown);
    canvas.addEventListener('pointerup', handlePointerUp);
    canvas.addEventListener('pointercancel', handlePointerUp);
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    window.addEventListener('blur', handleBlurOrHide);
    document.addEventListener('visibilitychange', handleBlurOrHide);

    // 60fps requestAnimationFrame render & simulation loop
    let rafId = 0;

    const renderFrame = (nowMs: number) => {
      const sim = simRef.current;
      const rawDt =
        sim.lastFrameMs > 0 ? (nowMs - sim.lastFrameMs) / 1000 : 1 / 60;
      sim.lastFrameMs = nowMs;
      const dt = Math.min(Math.max(rawDt, 0.001), 0.05);

      const curPhase = phaseRef.current;
      const curTheme = themeRef.current;
      const curStage = stageRef.current;
      const engine = engineRef.current;
      const tr = sim.trackRect;

      // Avoid burning CPU/compositor frames when idling on Title / Paused / End screens
      if (curPhase !== 'playing' && !sim.needsStaticRedraw) {
        rafId = window.requestAnimationFrame(renderFrame);
        return;
      }
      sim.needsStaticRedraw = false;

      // Update visual decay timers in real dt (continues even during hitstop)
      sim.trauma = Math.max(0, sim.trauma - dt * 1.9);
      for (let i = 0; i < 4; i++) {
        sim.laneFlash[i] = Math.max(0, sim.laneFlash[i] - dt * 4.5);
        sim.laneErrorFlash[i] = Math.max(0, sim.laneErrorFlash[i] - dt * 2.8);
      }

      // Advance simulation clock when playing
      if (curPhase === 'playing' && engine) {
        if (sim.pendingEndSnapshot) {
          sim.endDelaySec -= dt;
          if (sim.endDelaySec <= 0) {
            const finalSnap = sim.pendingEndSnapshot;
            sim.pendingEndSnapshot = null;
            callbacksRef.current.onRunEnded(finalSnap);
          }
        } else {
          if (sim.hitstopSec > 0) {
            sim.hitstopSec = Math.max(0, sim.hitstopSec - dt);
          } else {
            // Sync smoothly with Web Audio clock if active, otherwise monotonic dt
            const audioT = audioPlayer.getCurrentTimeSec();
            if (audioT > 0.001 && Math.abs(audioT - sim.songTimeSec) < 0.35) {
              sim.songTimeSec = Math.max(sim.songTimeSec, audioT);
            } else {
              sim.songTimeSec += dt;
            }

            const tickRes = engine.tick(sim.songTimeSec, dt);

            if (tickRes.newlyMissed.length > 0) {
              sim.trauma = Math.min(0.65, sim.trauma + 0.32);
              for (const missedTile of tickRes.newlyMissed) {
                sim.laneErrorFlash[missedTile.tile.lane] = 0.75;
                spawnFeedback(missedTile.tile.lane, 'MISS', '#f87171');
              }
            }

            for (const doneHold of tickRes.completedHolds) {
              const laneW = tr.w / 4;
              const hx = tr.x + laneW * (doneHold.tile.lane + 0.5);
              spawnParticles(hx, tr.judgeY, 12, [...curTheme.particleColors]);
              spawnFeedback(doneHold.tile.lane, 'PERFECT', curTheme.accentHex);
            }

            const snap = engine.getSnapshot(sim.songTimeSec);
            const modIdx = tickRes.activeModuleIndex;
            const modName =
              engine.chart.modules[modIdx]?.name ?? `节奏模块 ${modIdx + 1}`;
            syncHudDom(snap, modName);

            if (
              snap.lives !== sim.lastSyncedLives ||
              modIdx !== sim.lastSyncedModuleIdx ||
              snap.combo !== sim.lastSyncedCombo
            ) {
              sim.lastSyncedLives = snap.lives;
              sim.lastSyncedModuleIdx = modIdx;
              sim.lastSyncedCombo = snap.combo;
              callbacksRef.current.onDiscreteHudSync(snap, modName);
            }

            if (tickRes.outcome === 'victory' || tickRes.outcome === 'gameover') {
              sim.pendingEndSnapshot = snap;
              sim.endDelaySec = tickRes.outcome === 'victory' ? 0.35 : 0.45;
              audioPlayer.pauseTrack();
              if (tickRes.outcome === 'victory') {
                audioPlayer.playVictoryFanfare();
              } else {
                audioPlayer.playDefeatSting();
              }
            }
          }
        }
      }

      // Compute beat-synced pulse
      const beatSec = 60 / Math.max(70, curStage.bpm || 120);
      const clockSec = curPhase === 'playing' ? sim.songTimeSec : nowMs / 1000;
      const beatFrac = (clockSec % beatSec) / beatSec;
      sim.beatPulse = Math.pow(Math.max(0, 1 - beatFrac * 2.6), 2);

      // Camera shake offset from decaying trauma^2
      const shakeMag = sim.trauma * sim.trauma * 10;
      const shakeX = shakeMag > 0.1 ? (Math.random() - 0.5) * 2 * shakeMag : 0;
      const shakeY = shakeMag > 0.1 ? (Math.random() - 0.5) * 2 * shakeMag : 0;

      ctx.clearRect(0, 0, viewW, viewH);
      ctx.save();
      ctx.translate(shakeX, shakeY);

      // 2. Ambient theme motes & Desktop flanking audio spectrum visualizer
      drawAmbientAndSpectrum(
        ctx,
        viewW,
        viewH,
        tr,
        curTheme,
        sim.ambientMotes,
        nowMs / 1000,
        curPhase === 'playing',
      );

      // 3. Center 4-Lane Piano Track (visible prominently during playing/paused/gameover, subtly previewed on title)
      const trackAlpha = curPhase === 'title' ? 0.18 : 1.0;
      ctx.save();
      ctx.globalAlpha = trackAlpha;

      const laneW = tr.w / 4;
      for (let i = 0; i < 4; i++) {
        const lx = tr.x + i * laneW;
        ctx.fillStyle = i % 2 === 0 ? curTheme.trackBg : curTheme.trackLaneAltBg;
        ctx.fillRect(lx, 0, laneW, viewH);

        // Active touch/press glow along lane
        if (sim.laneHeld[i] || sim.laneFlash[i] > 0.01) {
          const glowStrength = Math.max(sim.laneHeld[i] ? 0.18 : 0, sim.laneFlash[i] * 0.3);
          ctx.fillStyle = curTheme.judgmentGlowColor;
          ctx.globalAlpha = trackAlpha * Math.min(0.65, glowStrength * 2.2);
          ctx.fillRect(lx, 0, laneW, viewH);
          ctx.globalAlpha = trackAlpha;
        }

        // White-tile mis-tap crimson flash ("别踩白块!")
        if (sim.laneErrorFlash[i] > 0.01) {
          ctx.fillStyle = curTheme.whiteTileErrorFill;
          ctx.globalAlpha = trackAlpha * sim.laneErrorFlash[i] * 0.85;
          ctx.fillRect(lx, tr.judgeY - 140, laneW, viewH - (tr.judgeY - 140));
          ctx.globalAlpha = trackAlpha;
        }
      }

      // Crisp vertical lane dividers
      ctx.strokeStyle = curTheme.laneDivider;
      ctx.lineWidth = 1;
      for (let i = 1; i < 4; i++) {
        const lx = Math.round(tr.x + i * laneW) + 0.5;
        ctx.beginPath();
        ctx.moveTo(lx, 0);
        ctx.lineTo(lx, viewH);
        ctx.stroke();
      }

      // Track outer borders
      ctx.strokeStyle = curTheme.trackBorder;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(tr.x, 0);
      ctx.lineTo(tr.x, viewH);
      ctx.moveTo(tr.x + tr.w, 0);
      ctx.lineTo(tr.x + tr.w, viewH);
      ctx.stroke();

      // Bottom Android thumb hit pads
      for (let i = 0; i < 4; i++) {
        const lx = tr.x + i * laneW;
        ctx.fillStyle = sim.laneHeld[i]
          ? curTheme.hitPadActiveBg
          : curTheme.hitPadBg;
        ctx.fillRect(lx + 1, tr.judgeY, laneW - 2, viewH - tr.judgeY);

        // Subtle key cap hint inside lower pad
        ctx.fillStyle = curTheme.isLight
          ? 'rgba(15, 23, 42, 0.34)'
          : 'rgba(15, 23, 42, 0.42)';
        ctx.font = '700 13px "JetBrains Mono", monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(
          LANE_LABELS[i],
          lx + laneW * 0.5,
          Math.min(viewH - 28, tr.judgeY + (viewH - tr.judgeY) * 0.5),
        );
      }

      // Precision Judgment Line
      ctx.fillStyle = curTheme.judgmentGlowColor;
      ctx.fillRect(tr.x, tr.judgeY - 6, tr.w, 12);
      ctx.fillStyle = curTheme.judgmentLineColor;
      ctx.fillRect(tr.x, tr.judgeY - 1.5, tr.w, 3);

      // 4. Render Falling Rhythm Tiles
      if (engine && curPhase !== 'title') {
        const scrollSec = engine.chart.scrollSeconds;
        const pxPerSec = tr.judgeY / scrollSec;
        const baseTileHeight = Math.max(82, Math.min(124, Math.round(viewH * 0.145)));

        for (const ts of engine.tileStates) {
          const tile = ts.tile;
          // Skip tiles far in the future or already finished
          const timeToJudge = tile.timeSec - sim.songTimeSec;
          if (timeToJudge > scrollSec + 0.35) break;

          const tailTimeToJudge = tile.timeSec + tile.durationSec - sim.songTimeSec;
          if (ts.hit && tile.kind !== 'hold') continue;
          if (ts.holdCompleted) continue;
          if (tailTimeToJudge < -0.45) continue;

          const bottomY = tr.judgeY - timeToJudge * pxPerSec;
          const tileHeight =
            tile.kind === 'hold'
              ? Math.max(baseTileHeight, tile.durationSec * pxPerSec)
              : baseTileHeight;
          const topY = bottomY - tileHeight;

          const lx = tr.x + tile.lane * laneW + 4;
          const tw = laneW - 8;

          drawRhythmTile(
            ctx,
            lx,
            topY,
            tw,
            tileHeight,
            tile.kind,
            tile.ratioKey,
            ts.holding,
            ts.holdProgress,
            ts.missed,
            curTheme,
          );
        }
      }

      ctx.restore(); // end trackAlpha

      // 5. Pooled zero-GC Particles
      for (const p of sim.particles) {
        if (!p.active) continue;
        p.life -= dt;
        if (p.life <= 0) {
          p.active = false;
          continue;
        }
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.vy += 420 * dt;
        const alpha = Math.max(0, p.life / p.maxLife);
        ctx.globalAlpha = alpha;
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * (0.5 + 0.5 * alpha), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      // 6. Floating Judgment Feedback
      for (const fb of sim.feedbacks) {
        if (!fb.active) continue;
        fb.life -= dt;
        if (fb.life <= 0) {
          fb.active = false;
          continue;
        }
        const t = 1 - fb.life / fb.maxLife;
        const fx = tr.x + (fb.lane + 0.5) * (tr.w / 4);
        const fy = tr.judgeY - 38 - t * 44;
        ctx.save();
        ctx.globalAlpha = Math.max(0, 1 - t * t);
        ctx.font = '800 16px "Outfit", "Noto Sans SC", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.lineWidth = 4;
        ctx.strokeStyle = 'rgba(10, 15, 28, 0.85)';
        ctx.strokeText(fb.text, fx, fy);
        ctx.fillStyle = fb.color;
        ctx.fillText(fb.text, fx, fy);
        ctx.restore();
      }

      ctx.restore(); // end camera shake

      rafId = window.requestAnimationFrame(renderFrame);
    };

    rafId = window.requestAnimationFrame(renderFrame);

    return () => {
      window.cancelAnimationFrame(rafId);
      ro.disconnect();
      canvas.removeEventListener('pointerdown', handlePointerDown);
      canvas.removeEventListener('pointerup', handlePointerUp);
      canvas.removeEventListener('pointercancel', handlePointerUp);
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
      window.removeEventListener('blur', handleBlurOrHide);
      document.removeEventListener('visibilitychange', handleBlurOrHide);
    };
  }, [engineRef, hudBridgeRef]);

  return (
    <div
      ref={containerRef}
      className="fixed inset-0 w-full h-full overflow-hidden"
      style={{ backgroundColor: theme.canvasBaseColor }}
      data-testid="game-stage-container"
    >
      {/* Compositor-native full-bleed illustrated theme backdrop */}
      <img
        src={theme.backdropUrl}
        alt={`${theme.name} 背景`}
        referrerPolicy="no-referrer"
        className="absolute inset-0 w-full h-full object-cover scale-[1.07] pointer-events-none select-none transition-opacity duration-300"
      />
      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          background: `linear-gradient(180deg, ${theme.scrimTop} 0%, ${theme.scrimBottom} 100%)`,
        }}
      />
      <canvas
        ref={canvasRef}
        data-testid="rhythm-canvas"
        className="relative z-10 block w-full h-full game-canvas-touch"
      />
    </div>
  );
}

function drawRhythmTile(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  kind: 'tap' | 'hold' | 'chord',
  ratioKey: string,
  holding: boolean,
  holdProgress: number,
  missed: boolean,
  theme: VisualTheme,
) {
  const radius = 10;
  ctx.save();

  // Tile drop shadow
  ctx.shadowColor = 'rgba(0, 0, 0, 0.32)';
  ctx.shadowBlur = 10;
  ctx.shadowOffsetY = 4;

  // Rounded rect path
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, radius);

  if (missed) {
    ctx.fillStyle = 'rgba(185, 28, 28, 0.72)';
  } else {
    const grad = ctx.createLinearGradient(x, y, x, y + h);
    grad.addColorStop(0, theme.tileFillTop);
    grad.addColorStop(1, theme.tileFillBottom);
    ctx.fillStyle = grad;
  }
  ctx.fill();

  ctx.shadowColor = 'transparent';

  // Crisp top specular highlight edge
  ctx.strokeStyle =
    kind === 'chord'
      ? theme.tileChordAccent
      : kind === 'hold'
        ? theme.tileHoldRibbon
        : theme.tileHighlight;
  ctx.lineWidth = kind === 'chord' ? 2.2 : 1.4;
  ctx.stroke();

  // Hold tile luminous inner progress ribbon
  if (kind === 'hold') {
    const ribbonW = Math.max(8, w * 0.2);
    const rx = x + (w - ribbonW) * 0.5;
    const padY = 14;
    const barH = Math.max(16, h - padY * 2);

    ctx.fillStyle = 'rgba(255,255,255,0.14)';
    ctx.beginPath();
    ctx.roundRect(rx, y + padY, ribbonW, barH, ribbonW * 0.5);
    ctx.fill();

    const fillH = holding ? Math.max(10, barH * Math.max(0.15, holdProgress)) : barH * 0.22;
    ctx.fillStyle = theme.tileHoldRibbon;
    ctx.beginPath();
    ctx.roundRect(rx, y + padY + (barH - fillH), ribbonW, fillH, ribbonW * 0.5);
    ctx.fill();

    // Small bottom anchor circle
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(x + w * 0.5, y + h - 18, 5, 0, Math.PI * 2);
    ctx.fill();
  } else if (kind === 'chord') {
    // Double-tap chord twin chevron bar
    ctx.fillStyle = theme.tileChordAccent;
    ctx.fillRect(x + 12, y + h - 16, w - 24, 3.5);
    ctx.fillRect(x + 18, y + h - 24, w - 36, 2.5);
  } else {
    // Standard black tile crisp inner bottom bar
    ctx.fillStyle = 'rgba(255, 255, 255, 0.22)';
    ctx.fillRect(x + 14, y + h - 14, w - 28, 2.5);
  }

  // Subtle proportional beat ratio glyph near top of tile (e.g., 1/2, 2/3, 3/2)
  if (!missed && h >= 72) {
    ctx.fillStyle = 'rgba(255, 255, 255, 0.45)';
    ctx.font = '600 10px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillText(kind === 'hold' ? `长按 ${ratioKey}` : ratioKey, x + w * 0.5, y + 9);
  }

  ctx.restore();
}

function drawAmbientAndSpectrum(
  ctx: CanvasRenderingContext2D,
  viewW: number,
  viewH: number,
  tr: { x: number; y: number; w: number; h: number },
  theme: VisualTheme,
  motes: Array<{ x: number; y: number; r: number; speed: number; phase: number }>,
  timeSec: number,
  isPlaying: boolean,
) {
  // Subtle floating ambient motes in flanking wings
  ctx.save();
  for (const m of motes) {
    const mx = ((m.x + Math.sin(timeSec * 0.35 + m.phase) * 0.03 + 1) % 1) * viewW;
    const my = ((m.y - timeSec * m.speed + 10) % 1) * viewH;
    // Keep track interior uncluttered during play
    if (isPlaying && mx > tr.x - 10 && mx < tr.x + tr.w + 10) continue;
    ctx.fillStyle = theme.particleColors[0];
    ctx.globalAlpha = 0.22 + 0.16 * Math.sin(timeSec * 1.8 + m.phase);
    ctx.beginPath();
    ctx.arc(mx, my, m.r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // Desktop flanking symmetrical audio spectrum visualizer (when wings >= 120px wide)
  const wingW = tr.x;
  if (wingW >= 110) {
    const freq = audioPlayer.getFrequencyData();
    const bars = 20;
    const barGap = 8;
    const maxBarLen = Math.min(130, wingW - 44);
    const totalH = bars * barGap;
    const startY = (viewH - totalH) * 0.5;

    ctx.save();
    ctx.fillStyle = theme.spectrumColor;
    for (let i = 0; i < bars; i++) {
      const bin = freq[Math.min(freq.length - 1, i + 2)] ?? 0;
      const idleWave = isPlaying
        ? 0.08
        : 0.1 + 0.08 * Math.sin(timeSec * 2 + i * 0.45);
      const ratio = Math.max(idleWave, bin / 255);
      const len = Math.max(6, ratio * maxBarLen);
      const y = startY + i * barGap;

      // Left wing bars growing outward from track edge
      ctx.beginPath();
      ctx.roundRect(tr.x - 16 - len, y, len, 3.5, 2);
      ctx.fill();

      // Right wing bars growing outward from track edge
      ctx.beginPath();
      ctx.roundRect(tr.x + tr.w + 16, y, len, 3.5, 2);
      ctx.fill();
    }
    ctx.restore();
  }
}
