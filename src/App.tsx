/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { GameCanvas } from './components/GameCanvas';
import type { HudBridgeRef } from './components/GameCanvas';
import { GameHud } from './components/GameHud';
import { MusicStudioModal } from './components/MusicStudioModal';
import { StatusModal } from './components/StatusModal';
import { TitleOverlay } from './components/TitleOverlay';
import { MAX_LIVES, RhythmGameEngine } from './game/engine';
import { generateProportionalChart } from './game/rhythmGenerator';
import { pickDefaultThreeStages } from './game/synthLibrary';
import { VISUAL_THEMES } from './game/themes';
import type {
  GamePhase,
  RatioScalePreset,
  RunStatsSnapshot,
  StageConfig,
  ThemeId,
} from './game/types';
import { audioPlayer } from './utils/audioPlayer';

const BEST_SCORES_KEY = 'rhythm_tiles_best_scores_v1';

function loadBestScores(): Record<string, number> {
  try {
    const raw = window.localStorage.getItem(BEST_SCORES_KEY);
    if (!raw) return {};
    return JSON.parse(raw) as Record<string, number>;
  } catch {
    return {};
  }
}

function saveBestScore(stageId: string, score: number): Record<string, number> {
  const prev = loadBestScores();
  const next = { ...prev, [stageId]: Math.max(prev[stageId] ?? 0, score) };
  try {
    window.localStorage.setItem(BEST_SCORES_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota errors
  }
  return next;
}

function createInitialSnapshot(bestScore = 0, totalTiles = 0): RunStatsSnapshot {
  return {
    score: 0,
    bestScore,
    combo: 0,
    maxCombo: 0,
    lives: MAX_LIVES,
    maxLives: MAX_LIVES,
    perfectCount: 0,
    greatCount: 0,
    goodCount: 0,
    missCount: 0,
    whiteTileCount: 0,
    totalTiles,
    resolvedTiles: 0,
    accuracy: 100,
    stars: 0,
    progressRatio: 0,
    outcome: 'playing',
  };
}

export default function App() {
  const [lineupSeed, setLineupSeed] = useState<number>(20261129);
  const [ratioScale, setRatioScale] = useState<RatioScalePreset>(1.0);
  const [stages, setStages] = useState<StageConfig[]>(() =>
    pickDefaultThreeStages(20261129, 1.0),
  );
  const [selectedStageId, setSelectedStageId] = useState<string>(
    () => stages[0]?.id ?? '',
  );
  const [phase, setPhase] = useState<GamePhase>('title');
  const [muted, setMuted] = useState<boolean>(false);
  const [bestScores, setBestScores] = useState<Record<string, number>>(() =>
    loadBestScores(),
  );
  const [runSessionId, setRunSessionId] = useState<number>(0);

  // Music Studio modal state
  const [studioOpen, setStudioOpen] = useState<boolean>(false);
  const [studioTab, setStudioTab] = useState<'upload' | 'lyria'>('upload');

  // Discrete HUD snapshot (updated only on lives / combo / module / run-end transitions)
  const [hudSnapshot, setHudSnapshot] = useState<RunStatsSnapshot>(() =>
    createInitialSnapshot(0, stages[0]?.chart?.tiles.length ?? 0),
  );
  const [activeModuleName, setActiveModuleName] = useState<string>(
    stages[0]?.chart?.modules[0]?.name ?? '模块 1 · 节奏准备',
  );

  // Refs shared with 60fps Canvas loop
  const engineRef = useRef<RhythmGameEngine | null>(null);
  const customAudioBuffersRef = useRef<Map<string, AudioBuffer>>(new Map());
  const hudBridgeRef = useRef<HudBridgeRef>({
    progressBarEl: null,
    scoreTextEl: null,
    comboTextEl: null,
    comboWrapEl: null,
    moduleTextEl: null,
  });

  const selectedStage = useMemo(
    () => stages.find((s) => s.id === selectedStageId) ?? stages[0],
    [stages, selectedStageId],
  );

  const activeTheme = VISUAL_THEMES[selectedStage.themeId];

  // Sync document.body.dataset.state cleanly per game state machine contract
  useEffect(() => {
    const bodyState = phase === 'victory' ? 'gameover' : phase;
    document.body.dataset.state = bodyState;
  }, [phase]);

  // Launch a given stage immediately
  const launchStage = useCallback(
    (targetStage: StageConfig, predecodedBuffer?: AudioBuffer) => {
      if (!targetStage.chart) return;

      // Blur any focused DOM control so Enter/Space never double-triggers buttons
      if (document.activeElement instanceof HTMLElement) {
        document.activeElement.blur();
      }

      const prevBest = bestScores[targetStage.id] ?? 0;
      const engine = new RhythmGameEngine(
        targetStage.chart,
        targetStage.starThresholds,
        prevBest,
      );
      engineRef.current = engine;

      const initSnap = engine.getSnapshot(0);
      setHudSnapshot(initSnap);
      setActiveModuleName(
        targetStage.chart.modules[0]?.name ?? '模块 1 · 节奏启程',
      );
      setRunSessionId((id) => id + 1);

      // Immediately sync body dataset state at t = 0ms
      document.body.dataset.state = 'playing';
      setStudioOpen(false);
      setPhase('playing');

      // Start synchronized Web Audio playback
      try {
        const buffer =
          predecodedBuffer ??
          customAudioBuffersRef.current.get(targetStage.id) ??
          (targetStage.synthTrackId
            ? audioPlayer.getOrBuildBuiltinBuffer(targetStage.synthTrackId)
            : null);

        if (buffer) {
          audioPlayer.startTrack(buffer, 0);
        }
      } catch {
        // Canvas simulation still runs smoothly even if browser audio context awaits gesture
      }
    },
    [bestScores],
  );

  // Support ?autostart=1 query param to skip title screen cleanly
  const autostartDoneRef = useRef(false);
  useEffect(() => {
    if (autostartDoneRef.current) return;
    const params = new URLSearchParams(window.location.search);
    if (params.get('autostart') === '1' && selectedStage) {
      autostartDoneRef.current = true;
      launchStage(selectedStage);
    }
  }, [launchStage, selectedStage]);

  // Bind Enter / Space on Title screen to start gameplay
  useEffect(() => {
    if (phase !== 'title' || studioOpen) return;
    const onTitleKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.code === 'Enter' || e.code === 'Space') {
        e.preventDefault();
        launchStage(selectedStage);
      }
    };
    window.addEventListener('keydown', onTitleKey);
    return () => window.removeEventListener('keydown', onTitleKey);
  }, [phase, studioOpen, launchStage, selectedStage]);

  const handleShuffleStages = useCallback(() => {
    const nextSeed = lineupSeed + 7919;
    setLineupSeed(nextSeed);
    const nextBuiltin = pickDefaultThreeStages(nextSeed, ratioScale);
    setStages((prev) => {
      const customOnes = prev.filter((s) => s.source !== 'builtin');
      return [...nextBuiltin, ...customOnes];
    });
    setSelectedStageId(nextBuiltin[0].id);
  }, [lineupSeed, ratioScale]);

  const handleChangeRatioScale = useCallback((nextScale: RatioScalePreset) => {
    setRatioScale(nextScale);
    setStages((prev) =>
      prev.map((st) => {
        if (!st.analysis) return { ...st, ratioScale: nextScale };
        const nextChart = generateProportionalChart(st.analysis, {
          ratioScale: nextScale,
          seed: st.stageNumber * 101 + Math.round(st.bpm * 17),
        });
        const maxPossibleScore = Math.max(2400, nextChart.tiles.length * 360);
        return {
          ...st,
          ratioScale: nextScale,
          targetScore: Math.round(maxPossibleScore * 0.62),
          starThresholds: [
            Math.round(maxPossibleScore * 0.35),
            Math.round(maxPossibleScore * 0.62),
            Math.round(maxPossibleScore * 0.85),
          ],
          chart: nextChart,
        };
      }),
    );
  }, []);

  const handleChangeThemeOverride = useCallback(
    (themeId: ThemeId) => {
      setStages((prev) =>
        prev.map((st) =>
          st.id === selectedStage.id ? { ...st, themeId } : st,
        ),
      );
    },
    [selectedStage.id],
  );

  const handleDiscreteHudSync = useCallback(
    (snap: RunStatsSnapshot, moduleName: string) => {
      setHudSnapshot(snap);
      setActiveModuleName(moduleName);
    },
    [],
  );

  const handleRunEnded = useCallback(
    (finalSnap: RunStatsSnapshot) => {
      setHudSnapshot(finalSnap);
      const updated = saveBestScore(selectedStage.id, finalSnap.score);
      setBestScores(updated);
      setPhase(finalSnap.outcome === 'victory' ? 'victory' : 'gameover');
    },
    [selectedStage.id],
  );

  const handleTogglePause = useCallback(() => {
    setPhase((prev) => {
      if (prev === 'playing') {
        audioPlayer.pauseTrack();
        const engine = engineRef.current;
        if (engine) {
          setHudSnapshot(engine.getSnapshot(audioPlayer.getCurrentTimeSec()));
        }
        return 'paused';
      }
      if (prev === 'paused') {
        audioPlayer.resumeTrack();
        return 'playing';
      }
      return prev;
    });
  }, []);

  const handleToggleMute = useCallback(() => {
    setMuted((prev) => {
      const next = !prev;
      audioPlayer.setMuted(next);
      return next;
    });
  }, []);

  const handleQuickRestart = useCallback(() => {
    audioPlayer.stopTrack();
    launchStage(selectedStage);
  }, [launchStage, selectedStage]);

  const handleReturnTitle = useCallback(() => {
    audioPlayer.stopTrack();
    engineRef.current = null;
    setPhase('title');
  }, []);

  const currentStageIndex = stages.findIndex((s) => s.id === selectedStage.id);
  const hasNextStage =
    currentStageIndex >= 0 && currentStageIndex < stages.length - 1;

  const handleNextStage = useCallback(() => {
    if (!hasNextStage) return;
    const next = stages[currentStageIndex + 1];
    setSelectedStageId(next.id);
    launchStage(next);
  }, [hasNextStage, stages, currentStageIndex, launchStage]);

  const handleAdoptCustomTrack = useCallback(
    (customStage: StageConfig, audioBuffer: AudioBuffer) => {
      customAudioBuffersRef.current.set(customStage.id, audioBuffer);
      setStages((prev) => {
        const nextNum = prev.length + 1;
        const numbered: StageConfig = { ...customStage, stageNumber: nextNum };
        return [...prev, numbered];
      });
      setSelectedStageId(customStage.id);
      launchStage(customStage, audioBuffer);
    },
    [launchStage],
  );

  return (
    <div className="relative w-full h-full overflow-hidden">
      {/* Isolated 60fps Canvas Renderer */}
      <GameCanvas
        phase={phase}
        stage={selectedStage}
        theme={activeTheme}
        engineRef={engineRef}
        hudBridgeRef={hudBridgeRef}
        runSessionId={runSessionId}
        onDiscreteHudSync={handleDiscreteHudSync}
        onRunEnded={handleRunEnded}
        onTogglePause={handleTogglePause}
        onToggleMute={handleToggleMute}
        onQuickRestart={handleQuickRestart}
      />

      {/* Title Screen Shell */}
      {phase === 'title' && (
        <TitleOverlay
          stages={stages}
          selectedStageId={selectedStage.id}
          activeTheme={activeTheme}
          ratioScale={ratioScale}
          bestScores={bestScores}
          onSelectStage={setSelectedStageId}
          onShuffleStages={handleShuffleStages}
          onChangeRatioScale={handleChangeRatioScale}
          onChangeThemeOverride={handleChangeThemeOverride}
          onStartGame={() => launchStage(selectedStage)}
          onOpenMusicStudio={(tab = 'upload') => {
            setStudioTab(tab);
            setStudioOpen(true);
          }}
        />
      )}

      {/* Active Gameplay HUD */}
      {phase !== 'title' && (
        <GameHud
          stage={selectedStage}
          theme={activeTheme}
          snapshot={hudSnapshot}
          activeModuleName={activeModuleName}
          muted={muted}
          hudBridgeRef={hudBridgeRef}
          onPause={handleTogglePause}
          onRestart={handleQuickRestart}
          onToggleMute={handleToggleMute}
        />
      )}

      {/* Pause / Victory / Game Over Modal */}
      <StatusModal
        phase={phase}
        stage={selectedStage}
        theme={activeTheme}
        snapshot={hudSnapshot}
        hasNextStage={hasNextStage}
        onResume={handleTogglePause}
        onRestart={handleQuickRestart}
        onNextStage={handleNextStage}
        onReturnTitle={handleReturnTitle}
      />

      {/* Music Studio: Local Upload Analysis + Google Lyria API Composer */}
      <MusicStudioModal
        open={studioOpen}
        initialTab={studioTab}
        activeTheme={activeTheme}
        defaultRatioScale={ratioScale}
        onClose={() => setStudioOpen(false)}
        onAdoptAndPlay={handleAdoptCustomTrack}
      />
    </div>
  );
}
