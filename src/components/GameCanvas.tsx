import { useEffect, useRef } from 'react';
import { RhythmGameEngine } from '../game/engine';
import {
  drawProceduralBackdrop,
  drawSkinAmbientAndSpectrum,
  drawSkinHitRing,
  drawSkinJudgmentLine,
  drawSkinParticle,
  drawSkinRhythmTile,
  resolveDynamicSkinFrame,
} from '../game/skinCanvasRenderer';
import type { GameSkinPack } from '../game/skinEngine';
import type {
  GamePhase,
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

interface HitRing {
  active: boolean;
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  life: number;
  maxLife: number;
  color: string;
}

interface FloatingFeedback {
  active: boolean;
  lane: number;
  text: string;
  subtext: string;
  color: string;
  life: number;
  maxLife: number;
}

interface TimingSample {
  deltaMs: number;
  life: number;
  maxLife: number;
  color: string;
}

interface CenterBanner {
  active: boolean;
  text: string;
  subtext: string;
  life: number;
  maxLife: number;
  color: string;
}

export interface HudBridgeRef {
  progressBarEl: HTMLDivElement | null;
  feverBarEl: HTMLDivElement | null;
  feverLabelEl: HTMLSpanElement | null;
  scoreTextEl: HTMLSpanElement | null;
  comboTextEl: HTMLSpanElement | null;
  comboWrapEl: HTMLDivElement | null;
  moduleTextEl: HTMLSpanElement | null;
  kickerTextEl: HTMLDivElement | null;
}

interface GameCanvasProps {
  phase: GamePhase;
  stage: StageConfig;
  skin: GameSkinPack;
  engineRef: React.MutableRefObject<RhythmGameEngine | null>;
  hudBridgeRef: React.MutableRefObject<HudBridgeRef>;
  runSessionId: number;
  onDiscreteHudSync: (snapshot: RunStatsSnapshot, activeModuleName: string) => void;
  onRunEnded: (snapshot: RunStatsSnapshot) => void;
  onRequestNextPlaylistTrack?: (lapNumber: number) => void;
  onTogglePause: () => void;
  onToggleMute: () => void;
  onQuickRestart: () => void;
}

const LANE_KEYS = ['KeyD', 'KeyF', 'KeyJ', 'KeyK'] as const;
const LANE_LABELS = ['D', 'F', 'J', 'K'] as const;
const PARTICLE_POOL_SIZE = 84;
const RING_POOL_SIZE = 16;
const FEEDBACK_POOL_SIZE = 12;
const MAX_TIMING_SAMPLES = 10;

function triggerHaptic(pattern: number | number[]): void {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(pattern);
    }
  } catch {
    // Ignore haptic unavailability
  }
}

export function GameCanvas({
  phase,
  stage,
  skin,
  engineRef,
  hudBridgeRef,
  runSessionId,
  onDiscreteHudSync,
  onRunEnded,
  onRequestNextPlaylistTrack,
  onTogglePause,
  onToggleMute,
  onQuickRestart,
}: GameCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const backdropImgRef = useRef<HTMLImageElement | null>(null);

  const phaseRef = useRef(phase);
  const stageRef = useRef(stage);
  const skinRef = useRef(skin);
  const callbacksRef = useRef({
    onDiscreteHudSync,
    onRunEnded,
    onRequestNextPlaylistTrack,
    onTogglePause,
    onToggleMute,
    onQuickRestart,
  });

  phaseRef.current = phase;
  stageRef.current = stage;
  skinRef.current = skin;
  callbacksRef.current = {
    onDiscreteHudSync,
    onRunEnded,
    onRequestNextPlaylistTrack,
    onTogglePause,
    onToggleMute,
    onQuickRestart,
  };

  const simRef = useRef({
    boundEngine: null as RhythmGameEngine | null,
    songTimeSec: 0,
    lastFrameMs: 0,
    hitstopSec: 0,
    trauma: 0,
    beatPulse: 0,
    judgePulse: 0,
    needsStaticRedraw: true,
    laneFlash: [0, 0, 0, 0],
    laneBeam: [0, 0, 0, 0],
    laneErrorFlash: [0, 0, 0, 0],
    laneHeld: [false, false, false, false],
    pointerToLane: new Map<number, number>(),
    heldKeys: new Set<string>(),
    lastSyncedLives: 3,
    lastSyncedCombo: 0,
    lastSyncedModuleIdx: -1,
    lastSyncedScore: -1,
    lastSyncedLap: 1,
    lastSyncedFever: false,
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
    rings: Array.from({ length: RING_POOL_SIZE }, (): HitRing => ({
      active: false,
      x: 0,
      y: 0,
      radius: 10,
      maxRadius: 60,
      life: 0,
      maxLife: 0.34,
      color: '#ffffff',
    })),
    ringCursor: 0,
    feedbacks: Array.from({ length: FEEDBACK_POOL_SIZE }, (): FloatingFeedback => ({
      active: false,
      lane: 0,
      text: '',
      subtext: '',
      color: '#ffffff',
      life: 0,
      maxLife: 0.58,
    })),
    feedbackCursor: 0,
    timingSamples: [] as TimingSample[],
    lastTimingLabel: '',
    lastTimingLabelLife: 0,
    centerBanner: {
      active: false,
      text: '',
      subtext: '',
      life: 0,
      maxLife: 1.15,
      color: '#ffffff',
    } as CenterBanner,
    ambientMotes: Array.from({ length: 24 }, (_, i) => ({
      x: ((i * 73) % 100) / 100,
      y: ((i * 41) % 100) / 100,
      r: 1.5 + (i % 4) * 1.1,
      speed: 0.012 + (i % 5) * 0.006,
      phase: i * 0.9,
    })),
  });

  useEffect(() => {
    simRef.current.needsStaticRedraw = true;
  }, [phase, skin.id, stage.id]);

  useEffect(() => {
    const sim = simRef.current;
    const engine = engineRef.current;
    sim.boundEngine = engine;
    sim.songTimeSec = 0;
    sim.hitstopSec = 0;
    sim.trauma = 0;
    sim.judgePulse = 0;
    sim.needsStaticRedraw = true;
    sim.laneFlash = [0, 0, 0, 0];
    sim.laneBeam = [0, 0, 0, 0];
    sim.laneErrorFlash = [0, 0, 0, 0];
    sim.laneHeld = [false, false, false, false];
    sim.pointerToLane.clear();
    sim.heldKeys.clear();
    sim.lastSyncedLives = engine ? engine.lives : 3;
    sim.lastSyncedCombo = 0;
    sim.lastSyncedModuleIdx = -1;
    sim.lastSyncedScore = -1;
    sim.lastSyncedLap = 1;
    sim.lastSyncedFever = false;
    sim.endDelaySec = 0;
    sim.pendingEndSnapshot = null;
    sim.timingSamples = [];
    sim.lastTimingLabel = '';
    sim.lastTimingLabelLife = 0;
    sim.centerBanner.active = false;
    for (const p of sim.particles) p.active = false;
    for (const r of sim.rings) r.active = false;
    for (const f of sim.feedbacks) f.active = false;
  }, [runSessionId, engineRef]);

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
        p.vy = Math.sin(angle) * speed - 65;
        p.maxLife = 0.28 + Math.random() * 0.28;
        p.life = p.maxLife;
        p.size = 2.5 + Math.random() * 3.8;
        p.color = colors[i % colors.length];
      }
    };

    const spawnRing = (x: number, y: number, color: string, maxRadius = 64) => {
      const sim = simRef.current;
      const r = sim.rings[sim.ringCursor];
      sim.ringCursor = (sim.ringCursor + 1) % RING_POOL_SIZE;
      r.active = true;
      r.x = x;
      r.y = y;
      r.radius = 12;
      r.maxRadius = maxRadius;
      r.maxLife = 0.34;
      r.life = r.maxLife;
      r.color = color;
    };

    const spawnFeedback = (
      lane: number,
      text: string,
      color: string,
      subtext = '',
    ) => {
      const sim = simRef.current;
      const fb = sim.feedbacks[sim.feedbackCursor];
      sim.feedbackCursor = (sim.feedbackCursor + 1) % FEEDBACK_POOL_SIZE;
      fb.active = true;
      fb.lane = lane;
      fb.text = text;
      fb.subtext = subtext;
      fb.color = color;
      fb.maxLife = 0.58;
      fb.life = fb.maxLife;
    };

    const showCenterBanner = (text: string, subtext: string, color: string) => {
      const b = simRef.current.centerBanner;
      b.active = true;
      b.text = text;
      b.subtext = subtext;
      b.color = color;
      b.maxLife = 1.25;
      b.life = b.maxLife;
    };

    const syncHudDom = (snap: RunStatsSnapshot, moduleName: string) => {
      const bridge = hudBridgeRef.current;
      if (bridge.progressBarEl) {
        bridge.progressBarEl.style.transform = `scaleX(${snap.progressRatio.toFixed(4)})`;
      }
      if (bridge.feverBarEl) {
        bridge.feverBarEl.style.transform = `scaleX(${(snap.feverCharge / 100).toFixed(4)})`;
        bridge.feverBarEl.style.backgroundColor = snap.feverActive
          ? '#facc15'
          : skinRef.current.ui.accentHex;
      }
      if (bridge.feverLabelEl) {
        bridge.feverLabelEl.textContent = snap.feverActive
          ? `FEVER 2× (${snap.feverRemainingSec.toFixed(1)}s)`
          : `FEVER ${snap.feverCharge}%`;
      }
      if (bridge.scoreTextEl && snap.score !== simRef.current.lastSyncedScore) {
        simRef.current.lastSyncedScore = snap.score;
        bridge.scoreTextEl.textContent = snap.score.toLocaleString('zh-CN');
      }
      if (bridge.comboTextEl && bridge.comboWrapEl) {
        if (snap.combo >= 2) {
          bridge.comboWrapEl.style.opacity = '1';
          bridge.comboTextEl.textContent = snap.feverActive
            ? `${snap.combo} 连击 · 2×`
            : `${snap.combo} 连击`;
        } else {
          bridge.comboWrapEl.style.opacity = '0';
        }
      }
      if (bridge.moduleTextEl) {
        bridge.moduleTextEl.textContent = moduleName;
      }
      if (bridge.kickerTextEl) {
        if (snap.mode === 'endless') {
          bridge.kickerTextEl.textContent = snap.playlistTrackTitle
            ? `无尽第 ${snap.endlessLap} 轮 · ${snap.speedMultiplier.toFixed(2)}×`
            : `无尽第 ${snap.endlessLap} 轮 · ${snap.speedMultiplier.toFixed(2)}×`;
        } else if (snap.mode === 'arcade') {
          const timerStr =
            typeof snap.arcadeTimeRemainingSec === 'number'
              ? ` · 剩 ${Math.ceil(snap.arcadeTimeRemainingSec)}s`
              : '';
          bridge.kickerTextEl.textContent = `街机 ${snap.arcadeBpm ?? 124} BPM · ${snap.speedMultiplier.toFixed(2)}×${timerStr}`;
        } else if (snap.mode === 'rogue') {
          bridge.kickerTextEl.textContent = `Rogue 第 ${snap.rogueDepth ?? 1} 关 · ${stageRef.current.bpm} BPM`;
        }
      }
    };

    const triggerLaneDown = (lane: number) => {
      if (phaseRef.current !== 'playing') return;
      const engine = engineRef.current;
      if (!engine) return;

      const sim = simRef.current;
      const curSkin = skinRef.current;
      sim.laneHeld[lane] = true;

      const outcome = engine.handleLanePress(lane, sim.songTimeSec);
      const laneW = sim.trackRect.w / 4;
      const hitX = sim.trackRect.x + laneW * (lane + 0.5);
      const hitY = sim.trackRect.judgeY;

      if (outcome.hit) {
        sim.laneFlash[lane] = 1.0;
        sim.laneBeam[lane] = 1.0;
        sim.judgePulse = 1.0;
        const grade = outcome.grade as 'PERFECT' | 'GREAT' | 'GOOD';
        audioPlayer.playTileHitSfx(lane, grade, outcome.combo);
        triggerHaptic(grade === 'PERFECT' ? 14 : 9);

        const burstCount = grade === 'PERFECT' ? 16 : 9;
        spawnParticles(
          hitX,
          hitY,
          outcome.feverActivatedNow ? 26 : burstCount,
          outcome.feverActivatedNow
            ? ['#facc15', '#ffffff', curSkin.ui.accentHex]
            : [...curSkin.canvas.particleColors],
        );
        spawnRing(
          hitX,
          hitY,
          outcome.feverActivatedNow
            ? '#facc15'
            : grade === 'PERFECT'
              ? curSkin.ui.accentHex
              : '#ffffff',
          outcome.feverActivatedNow ? 92 : grade === 'PERFECT' ? 68 : 48,
        );

        const deltaMs = outcome.timingDeltaMs ?? 0;
        let timingSub = '';
        let timingColor = curSkin.ui.accentHex;
        if (Math.abs(deltaMs) <= 28) {
          timingSub = '精准 SYNC';
          timingColor = curSkin.ui.accentHex;
        } else if (deltaMs < 0) {
          timingSub = `偏早 ${deltaMs}ms`;
          timingColor = '#38bdf8';
        } else {
          timingSub = `偏晚 +${deltaMs}ms`;
          timingColor = '#f59e0b';
        }

        sim.timingSamples.push({
          deltaMs: Math.max(-220, Math.min(220, deltaMs)),
          life: 1.5,
          maxLife: 1.5,
          color: timingColor,
        });
        if (sim.timingSamples.length > MAX_TIMING_SAMPLES) {
          sim.timingSamples.shift();
        }
        sim.lastTimingLabel = timingSub;
        sim.lastTimingLabelLife = 1.1;

        spawnFeedback(
          lane,
          grade === 'PERFECT' ? 'PERFECT' : grade === 'GREAT' ? 'GREAT' : 'GOOD',
          grade === 'PERFECT' ? curSkin.ui.accentHex : '#ffffff',
          timingSub,
        );

        if (grade === 'PERFECT') {
          sim.trauma = Math.min(0.32, sim.trauma + 0.14);
        }

        if (outcome.feverActivatedNow) {
          audioPlayer.playMilestoneChime();
          showCenterBanner('FEVER 2×!', '狂热节拍激活 · 8 秒双倍得分', '#facc15');
        } else if (
          outcome.combo === 15 ||
          outcome.combo === 30 ||
          outcome.combo === 50 ||
          (outcome.combo > 50 && outcome.combo % 50 === 0)
        ) {
          audioPlayer.playMilestoneChime();
          showCenterBanner(
            `${outcome.combo} 连击!`,
            `倍率 ${engine.getComboMultiplier().toFixed(2)}× · 节奏稳定`,
            curSkin.ui.accentHex,
          );
        }
      } else {
        sim.laneErrorFlash[lane] = 1.0;
        sim.trauma = Math.min(0.85, sim.trauma + 0.52);
        sim.hitstopSec = 0.045;
        audioPlayer.playWhiteTileErrorSfx();
        triggerHaptic([22, 32, 22]);
        spawnParticles(hitX, hitY, 16, ['#ef4444', '#fca5a5', '#ffffff'], 1.15);
        spawnRing(hitX, hitY, '#ef4444', 56);
        spawnFeedback(lane, '踩白块!', '#ef4444');
      }

      const snap = engine.getSnapshot(sim.songTimeSec);
      const modIdx = engine.findActiveModuleIndex(sim.songTimeSec);
      const modName = engine.modules[modIdx]?.name ?? `节奏模块 ${modIdx + 1}`;
      syncHudDom(snap, modName);

      if (
        snap.lives !== sim.lastSyncedLives ||
        snap.combo !== sim.lastSyncedCombo ||
        snap.feverActive !== sim.lastSyncedFever
      ) {
        sim.lastSyncedLives = snap.lives;
        sim.lastSyncedCombo = snap.combo;
        sim.lastSyncedFever = snap.feverActive;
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
        // Ignore capture issues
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

    let rafId = 0;

    const renderFrame = (nowMs: number) => {
      const sim = simRef.current;
      const rawDt = sim.lastFrameMs > 0 ? (nowMs - sim.lastFrameMs) / 1000 : 1 / 60;
      sim.lastFrameMs = nowMs;
      let dt = Math.min(Math.max(rawDt, 0.001), 0.05);

      const curPhase = phaseRef.current;
      const curSkin = skinRef.current;
      const curStage = stageRef.current;
      const engine = engineRef.current;
      const tr = sim.trackRect;
      const hasDynamicFx = Boolean(curSkin.dynamicEffects?.enabled);
      const hasImageMotion =
        curSkin.ui.backdropMode === 'image' &&
        (curSkin.ui.backdropImageMotion ?? (hasDynamicFx ? 'ken-burns' : 'none')) !== 'none';
      const isProcedural = curSkin.ui.backdropMode !== 'image' || hasDynamicFx || hasImageMotion;

      // Synchronous engine-switch guard: prevents stale songTimeSec from a previous stage
      // (e.g., Rogue stage 3 -> AI-generated Rogue stage 4) from leaking into engine.tick()
      // before React commits the runSessionId useEffect reset.
      if (curPhase === 'playing' && engine && sim.boundEngine !== engine) {
        sim.boundEngine = engine;
        sim.songTimeSec = 0;
        sim.hitstopSec = 0;
        sim.trauma = 0;
        sim.judgePulse = 0;
        sim.needsStaticRedraw = true;
        sim.laneFlash = [0, 0, 0, 0];
        sim.laneBeam = [0, 0, 0, 0];
        sim.laneErrorFlash = [0, 0, 0, 0];
        sim.laneHeld = [false, false, false, false];
        sim.pointerToLane.clear();
        sim.heldKeys.clear();
        sim.lastSyncedLives = engine.lives;
        sim.lastSyncedCombo = 0;
        sim.lastSyncedModuleIdx = -1;
        sim.lastSyncedScore = -1;
        sim.lastSyncedLap = 1;
        sim.lastSyncedFever = false;
        sim.endDelaySec = 0;
        sim.pendingEndSnapshot = null;
        sim.timingSamples = [];
        sim.lastTimingLabel = '';
        sim.lastTimingLabelLife = 0;
        sim.centerBanner.active = false;
        for (const p of sim.particles) p.active = false;
        for (const r of sim.rings) r.active = false;
        for (const f of sim.feedbacks) f.active = false;
        dt = 0;
      }

      if (curPhase !== 'playing' && !sim.needsStaticRedraw && !isProcedural) {
        rafId = window.requestAnimationFrame(renderFrame);
        return;
      }
      sim.needsStaticRedraw = false;

      sim.trauma = Math.max(0, sim.trauma - dt * 1.9);
      sim.judgePulse = Math.max(0, sim.judgePulse - dt * 5.2);
      sim.lastTimingLabelLife = Math.max(0, sim.lastTimingLabelLife - dt);
      for (let i = 0; i < 4; i++) {
        sim.laneFlash[i] = Math.max(0, sim.laneFlash[i] - dt * 4.5);
        sim.laneBeam[i] = Math.max(0, sim.laneBeam[i] - dt * 3.6);
        sim.laneErrorFlash[i] = Math.max(0, sim.laneErrorFlash[i] - dt * 2.8);
      }
      for (let i = sim.timingSamples.length - 1; i >= 0; i--) {
        sim.timingSamples[i].life -= dt;
        if (sim.timingSamples[i].life <= 0) sim.timingSamples.splice(i, 1);
      }
      if (sim.centerBanner.active) {
        sim.centerBanner.life -= dt;
        if (sim.centerBanner.life <= 0) sim.centerBanner.active = false;
      }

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
            if (engine.mode === 'endless' || engine.mode === 'arcade') {
              sim.songTimeSec += dt;
            } else {
              const audioT = audioPlayer.getCurrentTimeSec();
              const validAudioSync =
                audioT > 0.001 &&
                Math.abs(audioT - sim.songTimeSec) < 0.35 &&
                !(sim.songTimeSec < 0.25 && audioT > 1.5);
              if (validAudioSync) {
                sim.songTimeSec = Math.max(sim.songTimeSec, audioT);
              } else {
                sim.songTimeSec += dt;
              }
            }

            const tickRes = engine.tick(sim.songTimeSec, dt);

            if (tickRes.needPlaylistNextTrack) {
              callbacksRef.current.onRequestNextPlaylistTrack?.(tickRes.needPlaylistNextTrack);
            }

            if (tickRes.lapAdvancedTo) {
              audioPlayer.playMilestoneChime();
              showCenterBanner(
                `无尽第 ${tickRes.lapAdvancedTo} 轮`,
                `节奏加速 ${engine.currentSpeedFactor.toFixed(2)}× · 全无伤回血`,
                curSkin.ui.accentHex,
              );
            }

            if (tickRes.newlyMissed.length > 0) {
              sim.trauma = Math.min(0.65, sim.trauma + 0.32);
              for (const missedTile of tickRes.newlyMissed) {
                sim.laneErrorFlash[missedTile.tile.lane] = 0.75;
                spawnFeedback(missedTile.tile.lane, 'MISS', '#f87171', '漏击');
              }
            }

            for (const doneHold of tickRes.completedHolds) {
              const laneW = tr.w / 4;
              const hx = tr.x + laneW * (doneHold.tile.lane + 0.5);
              spawnParticles(hx, tr.judgeY, 12, [...curSkin.canvas.particleColors]);
              spawnRing(hx, tr.judgeY, curSkin.ui.accentHex, 64);
              spawnFeedback(doneHold.tile.lane, 'PERFECT', curSkin.ui.accentHex, '长按完成');
            }

            const snap = engine.getSnapshot(sim.songTimeSec);
            const modIdx = tickRes.activeModuleIndex;
            const modName = engine.modules[modIdx]?.name ?? `节奏模块 ${modIdx + 1}`;
            syncHudDom(snap, modName);

            if (
              snap.lives !== sim.lastSyncedLives ||
              modIdx !== sim.lastSyncedModuleIdx ||
              snap.combo !== sim.lastSyncedCombo ||
              snap.endlessLap !== sim.lastSyncedLap ||
              snap.feverActive !== sim.lastSyncedFever
            ) {
              sim.lastSyncedLives = snap.lives;
              sim.lastSyncedModuleIdx = modIdx;
              sim.lastSyncedCombo = snap.combo;
              sim.lastSyncedLap = snap.endlessLap;
              sim.lastSyncedFever = snap.feverActive;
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

      const beatSec = 60 / Math.max(70, curStage.bpm || 120);
      const clockSec = curPhase === 'playing' ? sim.songTimeSec : nowMs / 1000;
      const beatFrac = (clockSec % beatSec) / beatSec;
      sim.beatPulse = Math.pow(Math.max(0, 1 - beatFrac * 2.5), 2);
      const feverActive = Boolean(engine?.feverActive && curPhase === 'playing');
      const activeModIdx = engine ? engine.findActiveModuleIndex(sim.songTimeSec) : 0;
      const activeIntensity =
        engine?.modules[activeModIdx]?.intensity ??
        (['calm', 'groove', 'chorus', 'drop'][Math.floor((nowMs / 3500) % 4)] as
          | 'calm'
          | 'groove'
          | 'chorus'
          | 'drop');
      const dynFrame = resolveDynamicSkinFrame(
        curSkin,
        clockSec,
        curStage.durationSec || 90,
        activeIntensity,
        sim.beatPulse,
      );

      const shakeMag = sim.trauma * sim.trauma * 10;
      const shakeX = shakeMag > 0.1 ? (Math.random() - 0.5) * 2 * shakeMag : 0;
      const shakeY = shakeMag > 0.1 ? (Math.random() - 0.5) * 2 * shakeMag : 0;

      ctx.imageSmoothingEnabled = !curSkin.canvas.pixelateCanvas;
      ctx.clearRect(0, 0, viewW, viewH);

      const imgEl = backdropImgRef.current;
      if (imgEl && curSkin.ui.backdropMode === 'image' && curSkin.ui.backdropUrl) {
        const imgMotion =
          curSkin.ui.backdropImageMotion ??
          (dynFrame.enabled ? 'ken-burns' : 'none');
        const t = nowMs / 1000;
        let tx = 0;
        let ty = 0;
        let sc = 1.08;
        let rot = 0;
        let brightness = 1.0;
        let saturate = 1.0;

        if (imgMotion === 'ken-burns') {
          sc = 1.11 + Math.sin(t * 0.22) * 0.05 + sim.beatPulse * 0.015;
          tx = Math.sin(t * 0.17) * 2.2;
          ty = Math.cos(t * 0.13) * 1.6;
        } else if (imgMotion === 'parallax-drift') {
          sc = 1.12 + sim.beatPulse * 0.02;
          tx = Math.sin(t * 0.45) * 3.0;
          ty = Math.cos(t * 0.34) * 2.1;
          rot = Math.sin(t * 0.28) * 1.1;
        } else if (imgMotion === 'beat-zoom') {
          const pulseBoost = sim.beatPulse * (0.045 + dynFrame.pulseIntensity * 0.03);
          sc = 1.08 + pulseBoost;
          tx = Math.sin(t * 0.35) * 1.1;
          ty = Math.cos(t * 0.27) * 1.1;
          brightness = 1.0 + sim.beatPulse * 0.14;
          saturate = 1.0 + sim.beatPulse * 0.22;
        } else if (imgMotion === 'breathing-pan') {
          sc = 1.09 + Math.sin(t * 0.65) * 0.035 + sim.beatPulse * 0.012;
          tx = 0;
          ty = Math.sin(t * 0.4) * 2.2;
          brightness = 0.98 + (Math.sin(t * 0.65) + 1) * 0.04;
        }

        imgEl.style.transform = `translate3d(${tx.toFixed(2)}%, ${ty.toFixed(2)}%, 0) scale(${sc.toFixed(4)}) rotate(${rot.toFixed(2)}deg)`;
        imgEl.style.filter =
          brightness !== 1.0 || saturate !== 1.0
            ? `brightness(${brightness.toFixed(2)}) saturate(${saturate.toFixed(2)})`
            : 'none';
      }

      // 1. Procedural or Dynamic Segmented Backdrop
      if (curSkin.ui.backdropMode !== 'image' || dynFrame.enabled) {
        if (curSkin.ui.backdropMode === 'image' && dynFrame.enabled) {
          ctx.save();
          ctx.globalAlpha = 0.32;
          drawProceduralBackdrop(ctx, viewW, viewH, curSkin, nowMs / 1000, sim.beatPulse, dynFrame);
          ctx.restore();
        } else {
          drawProceduralBackdrop(ctx, viewW, viewH, curSkin, nowMs / 1000, sim.beatPulse, dynFrame);
        }
      }

      ctx.save();
      ctx.translate(shakeX, shakeY);

      // 2. Ambient theme motes & Desktop flanking audio spectrum visualizer
      drawSkinAmbientAndSpectrum(
        ctx,
        viewW,
        viewH,
        tr,
        curSkin,
        sim.ambientMotes,
        audioPlayer.getFrequencyData(),
        nowMs / 1000,
        curPhase === 'playing',
        sim.beatPulse,
        dynFrame.enabled ? dynFrame.ambientEffect : undefined,
      );

      // 3. Center 4-Lane Piano Track (supports dynamic opacity breathing)
      const baseTrackAlpha = curPhase === 'title' ? 0.2 : 1.0;
      const trackAlpha = dynFrame.enabled
        ? baseTrackAlpha * dynFrame.trackOpacity
        : baseTrackAlpha;
      ctx.save();
      ctx.globalAlpha = trackAlpha;

      const laneW = tr.w / 4;
      const sc = curSkin.canvas;
      for (let i = 0; i < 4; i++) {
        const lx = tr.x + i * laneW;
        ctx.fillStyle = i % 2 === 0 ? sc.trackBg : sc.trackLaneAltBg;
        ctx.fillRect(lx, 0, laneW, viewH);

        // Hit vertical beam
        if (sim.laneBeam[i] > 0.01) {
          const beamH = tr.judgeY * 0.62;
          if (sc.laneHighlightStyle === 'checker-pulse') {
            ctx.fillStyle = feverActive ? 'rgba(250, 204, 21, 0.35)' : sc.judgmentGlowColor;
            ctx.globalAlpha = trackAlpha * sim.laneBeam[i] * 0.9;
            for (let by = tr.judgeY - beamH; by < tr.judgeY; by += 14) {
              ctx.fillRect(lx + 3, by, laneW - 6, 8);
            }
          } else if (sc.laneHighlightStyle === 'pixel-flash') {
            ctx.fillStyle = sc.judgmentGlowColor;
            ctx.globalAlpha = trackAlpha * sim.laneBeam[i] * 0.85;
            ctx.fillRect(Math.round(lx), Math.round(tr.judgeY - beamH * 0.7), Math.round(laneW), Math.round(beamH * 0.7));
          } else {
            const beamGrad = ctx.createLinearGradient(0, tr.judgeY, 0, tr.judgeY - beamH);
            beamGrad.addColorStop(0, feverActive ? 'rgba(250, 204, 21, 0.4)' : sc.judgmentGlowColor);
            beamGrad.addColorStop(1, 'rgba(255,255,255,0)');
            ctx.fillStyle = beamGrad;
            ctx.globalAlpha = trackAlpha * sim.laneBeam[i] * 0.9;
            ctx.fillRect(lx, tr.judgeY - beamH, laneW, beamH);
          }
          ctx.globalAlpha = trackAlpha;
        }

        if (sim.laneHeld[i] || sim.laneFlash[i] > 0.01) {
          const glowStrength = Math.max(sim.laneHeld[i] ? 0.18 : 0, sim.laneFlash[i] * 0.3);
          ctx.fillStyle = sc.judgmentGlowColor;
          ctx.globalAlpha = trackAlpha * Math.min(0.65, glowStrength * 2.2);
          ctx.fillRect(lx, 0, laneW, viewH);
          ctx.globalAlpha = trackAlpha;
        }

        if (sim.laneErrorFlash[i] > 0.01) {
          ctx.fillStyle = sc.whiteTileErrorFill;
          ctx.globalAlpha = trackAlpha * sim.laneErrorFlash[i] * 0.85;
          ctx.fillRect(lx, tr.judgeY - 140, laneW, viewH - (tr.judgeY - 140));
          ctx.globalAlpha = trackAlpha;
        }
      }

      // Lane dividers
      ctx.strokeStyle = sc.laneDivider;
      ctx.lineWidth = sc.pixelateCanvas ? 2 : 1;
      for (let i = 1; i < 4; i++) {
        const lx = Math.round(tr.x + i * laneW) + 0.5;
        ctx.beginPath();
        ctx.moveTo(lx, 0);
        ctx.lineTo(lx, viewH);
        ctx.stroke();
      }

      // Outer track rails (golden pulse during FEVER 2×!)
      ctx.strokeStyle = feverActive ? '#facc15' : sc.trackBorder;
      ctx.lineWidth =
        (sc.pixelateCanvas ? 3 : 2) +
        (curPhase === 'playing' ? sim.beatPulse * 2.2 : 0) +
        (feverActive ? 2 : 0);
      ctx.beginPath();
      ctx.moveTo(tr.x, 0);
      ctx.lineTo(tr.x, viewH);
      ctx.moveTo(tr.x + tr.w, 0);
      ctx.lineTo(tr.x + tr.w, viewH);
      ctx.stroke();

      // Bottom touch hit pads
      for (let i = 0; i < 4; i++) {
        const lx = tr.x + i * laneW;
        ctx.fillStyle = sim.laneHeld[i] ? sc.hitPadActiveBg : sc.hitPadBg;
        ctx.fillRect(lx + 1, tr.judgeY, laneW - 2, viewH - tr.judgeY);

        if (curPhase === 'playing') {
          const padPulse = Math.max(sim.beatPulse * 0.25, sim.laneFlash[i] * 0.85);
          if (padPulse > 0.02) {
            ctx.fillStyle = feverActive ? '#facc15' : sc.judgmentLineColor;
            ctx.globalAlpha = trackAlpha * padPulse * 0.6;
            ctx.fillRect(lx + 4, tr.judgeY + 2, laneW - 8, 4);
            ctx.globalAlpha = trackAlpha;
          }
        }

        ctx.fillStyle = curSkin.isLight
          ? 'rgba(15, 23, 42, 0.45)'
          : 'rgba(226, 232, 240, 0.52)';
        ctx.font =
          curSkin.ui.fontStyle === 'pixel'
            ? '700 12px "Press Start 2P", monospace'
            : '700 13px "JetBrains Mono", monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(
          LANE_LABELS[i],
          lx + laneW * 0.5,
          Math.min(viewH - 28, tr.judgeY + (viewH - tr.judgeY) * 0.5),
        );
      }

      // Skin-styled Judgment Line
      drawSkinJudgmentLine(ctx, tr, curSkin, sim.beatPulse, sim.judgePulse, feverActive);

      // 4. Falling Rhythm Tiles
      if (engine && curPhase !== 'title') {
        const scrollSec = engine.getCurrentScrollSeconds();
        const pxPerSec = tr.judgeY / scrollSec;
        const baseTileHeight = Math.max(82, Math.min(124, Math.round(viewH * 0.145)));
        const startIdx = engine.getScanStartIndex();

        for (let i = startIdx; i < engine.tileStates.length; i++) {
          const ts = engine.tileStates[i];
          const tile = ts.tile;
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

          if (dynFrame.enabled && dynFrame.tileOpacity < 0.995) {
            ctx.save();
            ctx.globalAlpha = trackAlpha * dynFrame.tileOpacity;
            drawSkinRhythmTile(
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
              curSkin,
            );
            ctx.restore();
          } else {
            drawSkinRhythmTile(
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
              curSkin,
            );
          }
        }
      }

      // 4.5 Timing Offset Meter
      if (curPhase === 'playing' && (sim.timingSamples.length > 0 || sim.lastTimingLabelLife > 0)) {
        drawTimingOffsetMeter(
          ctx,
          tr,
          curSkin,
          sim.timingSamples,
          sim.lastTimingLabel,
          sim.lastTimingLabelLife,
        );
      }

      ctx.restore(); // end trackAlpha

      // 5. Skin-styled Hit Shockwave Rings
      for (const r of sim.rings) {
        if (!r.active) continue;
        r.life -= dt;
        if (r.life <= 0) {
          r.active = false;
          continue;
        }
        const t = 1 - r.life / r.maxLife;
        const eased = 1 - Math.pow(1 - t, 3);
        const curRadius = r.radius + (r.maxRadius - r.radius) * eased;
        drawSkinHitRing(
          ctx,
          r.x,
          r.y,
          curRadius,
          r.color,
          Math.max(1.4, 3.5 * (1 - t)),
          Math.max(0, (1 - t) * 0.85),
          curSkin.canvas.hitRingStyle,
        );
      }

      // 6. Skin-styled Pooled Particles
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
        drawSkinParticle(
          ctx,
          p.x,
          p.y,
          p.size * (0.5 + 0.5 * alpha),
          p.color,
          alpha,
          curSkin.canvas.particleShape,
        );
      }

      // 7. Floating Judgment Feedback
      for (const fb of sim.feedbacks) {
        if (!fb.active) continue;
        fb.life -= dt;
        if (fb.life <= 0) {
          fb.active = false;
          continue;
        }
        const t = 1 - fb.life / fb.maxLife;
        const fx = tr.x + (fb.lane + 0.5) * (tr.w / 4);
        const fy = tr.judgeY - 46 - t * 44;
        ctx.save();
        ctx.globalAlpha = Math.max(0, 1 - t * t);
        ctx.font =
          curSkin.ui.fontStyle === 'pixel'
            ? '700 13px "Press Start 2P", "Noto Sans SC", monospace'
            : '800 16px "Outfit", "Noto Sans SC", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.lineWidth = 4;
        ctx.strokeStyle = 'rgba(10, 15, 28, 0.9)';
        ctx.strokeText(fb.text, fx, fy);
        ctx.fillStyle = fb.color;
        ctx.fillText(fb.text, fx, fy);

        if (fb.subtext) {
          ctx.font = '600 11px "JetBrains Mono", "Noto Sans SC", sans-serif';
          ctx.lineWidth = 3;
          ctx.strokeText(fb.subtext, fx, fy + 17);
          ctx.fillStyle = '#e2e8f0';
          ctx.fillText(fb.subtext, fx, fy + 17);
        }
        ctx.restore();
      }

      // 8. Center Milestone / FEVER / Endless Lap-Up Banner
      if (sim.centerBanner.active && curPhase === 'playing') {
        const b = sim.centerBanner;
        const progress = 1 - b.life / b.maxLife;
        const alpha =
          progress < 0.15
            ? progress / 0.15
            : progress > 0.72
              ? Math.max(0, (1 - progress) / 0.28)
              : 1;
        const cx = tr.x + tr.w * 0.5;
        const cy = tr.judgeY * 0.42 - progress * 14;
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font =
          curSkin.ui.fontStyle === 'pixel'
            ? '700 20px "Press Start 2P", "Noto Sans SC", monospace'
            : '800 24px "Outfit", "Noto Sans SC", sans-serif';
        ctx.lineWidth = 5;
        ctx.strokeStyle = 'rgba(10, 15, 28, 0.92)';
        ctx.strokeText(b.text, cx, cy);
        ctx.fillStyle = b.color;
        ctx.fillText(b.text, cx, cy);

        ctx.font = '600 12px "Noto Sans SC", sans-serif';
        ctx.lineWidth = 3.5;
        ctx.strokeText(b.subtext, cx, cy + 26);
        ctx.fillStyle = '#f8fafc';
        ctx.fillText(b.subtext, cx, cy + 26);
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
      style={{ backgroundColor: skin.ui.canvasBaseColor }}
      data-testid="game-stage-container"
    >
      {skin.ui.backdropMode === 'image' && skin.ui.backdropUrl ? (
        <img
          ref={backdropImgRef}
          src={skin.ui.backdropUrl}
          alt={`${skin.name} 背景`}
          referrerPolicy="no-referrer"
          className="skin-backdrop-img absolute inset-0 w-full h-full object-cover scale-[1.08] pointer-events-none select-none will-change-transform"
        />
      ) : null}
      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          background: `linear-gradient(180deg, ${skin.ui.scrimTop} 0%, ${skin.ui.scrimBottom} 100%)`,
        }}
      />
      <canvas
        ref={canvasRef}
        data-testid="rhythm-canvas"
        className="relative z-10 block w-full h-full game-canvas-touch"
      />
      {skin.canvas.scanlineOpacity > 0.005 && (
        <div
          className="skin-scanlines fixed inset-0 z-15 pointer-events-none"
          style={{ opacity: skin.canvas.scanlineOpacity }}
        />
      )}
    </div>
  );
}

function drawTimingOffsetMeter(
  ctx: CanvasRenderingContext2D,
  tr: { x: number; y: number; w: number; h: number; judgeY: number },
  skin: GameSkinPack,
  samples: TimingSample[],
  lastLabel: string,
  lastLabelLife: number,
) {
  const barW = Math.min(184, tr.w * 0.54);
  const cx = tr.x + tr.w * 0.5;
  const barX = cx - barW * 0.5;
  const barY = tr.judgeY + 14;
  const isPixel = skin.canvas.tileShape === 'pixel-bevel';

  ctx.save();
  ctx.fillStyle = 'rgba(15, 23, 42, 0.78)';
  ctx.beginPath();
  ctx.roundRect(barX - 6, barY - 5, barW + 12, 10, isPixel ? 0 : 5);
  ctx.fill();

  const perfectW = barW * (75 / 220);
  ctx.fillStyle = skin.canvas.judgmentGlowColor;
  ctx.fillRect(cx - perfectW * 0.5, barY - 3, perfectW, 6);

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(cx - 1, barY - 5, 2, 10);

  for (const s of samples) {
    const norm = Math.max(-1, Math.min(1, s.deltaMs / 220));
    const sx = cx + norm * (barW * 0.5);
    const alpha = Math.max(0.15, s.life / s.maxLife);
    ctx.globalAlpha = alpha;
    ctx.fillStyle = s.color;
    ctx.fillRect(sx - 1.5, barY - 4, 3, 8);
  }

  ctx.globalAlpha = 1;
  ctx.font = '600 9.5px "JetBrains Mono", "Noto Sans SC", sans-serif';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = skin.isLight ? 'rgba(15, 23, 42, 0.7)' : 'rgba(226, 232, 240, 0.72)';
  ctx.textAlign = 'right';
  ctx.fillText('早', barX - 10, barY);
  ctx.textAlign = 'left';
  ctx.fillText('晚', barX + barW + 10, barY);

  if (lastLabel && lastLabelLife > 0) {
    ctx.globalAlpha = Math.min(1, lastLabelLife * 1.4);
    ctx.textAlign = 'center';
    ctx.font = '700 10px "JetBrains Mono", "Noto Sans SC", sans-serif';
    ctx.fillStyle = skin.isLight ? '#0f172a' : '#f8fafc';
    ctx.fillText(lastLabel, cx, barY + 13);
  }

  ctx.restore();
}
