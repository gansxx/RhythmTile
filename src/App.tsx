/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { GameCanvas } from './components/GameCanvas';
import type { HudBridgeRef } from './components/GameCanvas';
import { GameHud } from './components/GameHud';
import { MusicStudioModal } from './components/MusicStudioModal';
import { ScoreHistoryModal } from './components/ScoreHistoryModal';
import { StatusModal } from './components/StatusModal';
import { TitleOverlay } from './components/TitleOverlay';
import { MAX_LIVES, RhythmGameEngine } from './game/engine';
import { generateProportionalChart } from './game/rhythmGenerator';
import { pickDefaultThreeStages } from './game/synthLibrary';
import { VISUAL_THEMES } from './game/themes';
import type {
  GamePhase,
  PlayMode,
  RatioScalePreset,
  RunStatsSnapshot,
  ScoreRecord,
  StageConfig,
  ThemeId,
} from './game/types';
import { audioPlayer } from './utils/audioPlayer';
import { getAndroidKeyStatus } from './utils/androidBridge';
import type { AndroidKeyStatus } from './utils/androidBridge';
import {
  appendScoreRecord,
  clearScoreRecords,
  deletePersistedCustomTrack,
  loadBestScores,
  loadPersistedCustomTracks,
  loadScoreRecords,
  saveBestScore,
  savePersistedCustomTrack,
  updatePersistedCustomTrackMeta,
} from './utils/storage';

function createInitialSnapshot(
  bestScore = 0,
  totalTiles = 0,
  mode: PlayMode = 'stage',
): RunStatsSnapshot {
  return {
    mode,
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
    endlessLap: 1,
    speedMultiplier: 1.0,
    survivalSec: 0,
    outcome: 'playing',
  };
}

export default function App() {
  const [lineupSeed, setLineupSeed] = useState<number>(20261129);
  const [ratioScale, setRatioScale] = useState<RatioScalePreset>(1.0);
  const [playMode, setPlayMode] = useState<PlayMode>('stage');
  const [stages, setStages] = useState<StageConfig[]>(() =>
    pickDefaultThreeStages(20261129, 1.0),
  );
  const [selectedStageId, setSelectedStageId] = useState<string>(
    () => stages[0]?.id ?? '',
  );
  const [phase, setPhase] = useState<GamePhase>('title');
  const [muted, setMuted] = useState<boolean>(false);
  const [stageBestScores, setStageBestScores] = useState<Record<string, number>>(
    () => loadBestScores('stage'),
  );
  const [endlessBestScores, setEndlessBestScores] = useState<
    Record<string, number>
  >(() => loadBestScores('endless'));
  const [scoreRecords, setScoreRecords] = useState<ScoreRecord[]>(() =>
    loadScoreRecords(),
  );
  const [lastRunWasNewBest, setLastRunWasNewBest] = useState<boolean>(false);
  const [runSessionId, setRunSessionId] = useState<number>(0);

  // Modal states
  const [studioOpen, setStudioOpen] = useState<boolean>(false);
  const [studioTab, setStudioTab] = useState<'upload' | 'lyria'>('upload');
  const [studioOpenKeySettings, setStudioOpenKeySettings] = useState<boolean>(false);
  const [historyOpen, setHistoryOpen] = useState<boolean>(false);

  // Ephemeral in-memory API key on Web (NEVER persisted to localStorage, sessionStorage, or IndexedDB)
  const [sessionApiKey, setSessionApiKey] = useState<string>('');
  // Android hardware Keystore status (populated only inside Android APK WebView)
  const [androidKeyStatus, setAndroidKeyStatus] = useState<AndroidKeyStatus>(() =>
    getAndroidKeyStatus(),
  );

  // Discrete HUD snapshot (updated only on lives / combo / module / run-end transitions)
  const [hudSnapshot, setHudSnapshot] = useState<RunStatsSnapshot>(() =>
    createInitialSnapshot(0, stages[0]?.chart?.tiles.length ?? 0, 'stage'),
  );
  const [activeModuleName, setActiveModuleName] = useState<string>(
    stages[0]?.chart?.modules[0]?.name ?? '模块 1 · 节奏准备',
  );

  // Refs shared with 60fps Canvas loop
  const engineRef = useRef<RhythmGameEngine | null>(null);
  const customAudioBuffersRef = useRef<Map<string, AudioBuffer>>(new Map());
  const customAudioBytesRef = useRef<Map<string, ArrayBuffer>>(new Map());
  const activeLaunchTokenRef = useRef<number>(0);
  const hudBridgeRef = useRef<HudBridgeRef>({
    progressBarEl: null,
    scoreTextEl: null,
    comboTextEl: null,
    comboWrapEl: null,
    moduleTextEl: null,
    kickerTextEl: null,
  });

  // Restore offline-persisted imported/Lyria tracks from IndexedDB on startup
  useEffect(() => {
    let cancelled = false;
    void loadPersistedCustomTracks().then((persisted) => {
      if (cancelled || persisted.length === 0) return;
      for (const item of persisted) {
        if (item.audioBytes && item.audioBytes.byteLength > 0) {
          customAudioBytesRef.current.set(item.id, item.audioBytes);
        }
      }
      setStages((prev) => {
        const existingIds = new Set(prev.map((s) => s.id));
        const restoredStages: StageConfig[] = [];
        let nextNum = prev.length + 1;
        for (const item of persisted) {
          if (existingIds.has(item.id)) continue;
          const safeThemeId: ThemeId = VISUAL_THEMES[item.stage.themeId]
            ? item.stage.themeId
            : 'ink-nocturne';
          restoredStages.push({
            ...item.stage,
            themeId: safeThemeId,
            stageNumber: nextNum++,
            persistedOffline: true,
          });
        }
        return restoredStages.length > 0 ? [...prev, ...restoredStages] : prev;
      });
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const selectedStage = useMemo(
    () => stages.find((s) => s.id === selectedStageId) ?? stages[0],
    [stages, selectedStageId],
  );

  const activeTheme =
    VISUAL_THEMES[selectedStage.themeId] ?? VISUAL_THEMES['ink-nocturne'];

  const activeBestScores =
    playMode === 'endless' ? endlessBestScores : stageBestScores;

  // Sync document.body.dataset.state cleanly per game state machine contract
  useEffect(() => {
    const bodyState = phase === 'victory' ? 'gameover' : phase;
    document.body.dataset.state = bodyState;
  }, [phase]);

  // Launch a given stage immediately
  const launchStage = useCallback(
    (
      targetStage: StageConfig,
      predecodedBuffer?: AudioBuffer,
      modeOverride?: PlayMode,
    ) => {
      if (!targetStage.chart) return;

      // Blur any focused DOM control so Enter/Space never double-triggers buttons
      if (document.activeElement instanceof HTMLElement) {
        document.activeElement.blur();
      }

      const mode = modeOverride ?? playMode;
      const bestMap = mode === 'endless' ? endlessBestScores : stageBestScores;
      const prevBest = bestMap[targetStage.id] ?? 0;

      const engine = new RhythmGameEngine(
        targetStage.chart,
        targetStage.starThresholds,
        prevBest,
        {
          mode,
          analysis: targetStage.analysis,
          ratioScale: targetStage.ratioScale,
        },
      );
      engineRef.current = engine;

      const launchToken = ++activeLaunchTokenRef.current;
      const initSnap = engine.getSnapshot(0);
      setLastRunWasNewBest(false);
      setHudSnapshot(initSnap);
      setActiveModuleName(
        targetStage.chart.modules[0]?.name ?? '模块 1 · 节奏启程',
      );
      setRunSessionId((id) => id + 1);

      // Immediately sync body dataset state at t = 0ms
      document.body.dataset.state = 'playing';
      setStudioOpen(false);
      setHistoryOpen(false);
      setPhase('playing');

      // Start synchronized Web Audio playback (with lazy decode for IndexedDB-restored tracks)
      const loopAudio = mode === 'endless';
      try {
        const readyBuffer =
          predecodedBuffer ??
          customAudioBuffersRef.current.get(targetStage.id) ??
          (targetStage.synthTrackId
            ? audioPlayer.getOrBuildBuiltinBuffer(targetStage.synthTrackId)
            : null);

        if (readyBuffer) {
          audioPlayer.startTrack(readyBuffer, 0, { loop: loopAudio });
        } else {
          const rawBytes = customAudioBytesRef.current.get(targetStage.id);
          if (rawBytes && rawBytes.byteLength > 0) {
            void audioPlayer
              .decodeArrayBuffer(rawBytes.slice(0))
              .then(({ audioBuffer }) => {
                customAudioBuffersRef.current.set(targetStage.id, audioBuffer);
                if (activeLaunchTokenRef.current === launchToken) {
                  audioPlayer.startTrack(audioBuffer, 0, { loop: loopAudio });
                }
              })
              .catch(() => {
                // Canvas still runs smoothly if decoding is blocked
              });
          }
        }
      } catch {
        // Canvas simulation still runs smoothly even if browser audio context awaits gesture
      }
    },
    [playMode, endlessBestScores, stageBestScores],
  );

  // Support ?autostart=1 query param to skip title screen cleanly
  const autostartDoneRef = useRef(false);
  useEffect(() => {
    if (autostartDoneRef.current) return;
    const params = new URLSearchParams(window.location.search);
    if (params.get('autostart') === '1' && selectedStage) {
      autostartDoneRef.current = true;
      const requestedMode: PlayMode =
        params.get('mode') === 'endless' ? 'endless' : 'stage';
      if (requestedMode === 'endless') {
        setPlayMode('endless');
      }
      launchStage(selectedStage, undefined, requestedMode);
    }
  }, [launchStage, selectedStage]);

  // Bind Enter / Space on Title screen to start gameplay
  useEffect(() => {
    if (phase !== 'title' || studioOpen || historyOpen) return;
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
  }, [phase, studioOpen, historyOpen, launchStage, selectedStage]);

  const handleShuffleStages = useCallback(() => {
    const nextSeed = lineupSeed + 7919;
    setLineupSeed(nextSeed);
    const nextBuiltin = pickDefaultThreeStages(nextSeed, ratioScale);
    setStages((prev) => {
      const customOnes = prev
        .filter((s) => s.source !== 'builtin')
        .map((s, idx) => ({ ...s, stageNumber: nextBuiltin.length + idx + 1 }));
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
        const updated: StageConfig = {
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
        if (updated.source !== 'builtin') {
          void updatePersistedCustomTrackMeta(updated);
        }
        return updated;
      }),
    );
  }, []);

  const handleChangeThemeOverride = useCallback(
    (themeId: ThemeId) => {
      setStages((prev) =>
        prev.map((st) => {
          if (st.id !== selectedStage.id) return st;
          const updated = { ...st, themeId };
          if (updated.source !== 'builtin') {
            void updatePersistedCustomTrackMeta(updated);
          }
          return updated;
        }),
      );
    },
    [selectedStage.id],
  );

  const handleDeleteCustomStage = useCallback(
    (stageId: string) => {
      customAudioBuffersRef.current.delete(stageId);
      customAudioBytesRef.current.delete(stageId);
      void deletePersistedCustomTrack(stageId);

      setStages((prev) => {
        const filtered = prev.filter((s) => s.id !== stageId);
        const renumbered = filtered.map((s, idx) => ({
          ...s,
          stageNumber: idx + 1,
        }));
        if (selectedStageId === stageId && renumbered.length > 0) {
          setSelectedStageId(renumbered[0].id);
        }
        return renumbered;
      });
    },
    [selectedStageId],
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
      const { map, isNewBest } = saveBestScore(
        selectedStage.id,
        finalSnap.score,
        finalSnap.mode,
      );
      if (finalSnap.mode === 'endless') {
        setEndlessBestScores(map);
      } else {
        setStageBestScores(map);
      }
      setLastRunWasNewBest(isNewBest);

      const record: ScoreRecord = {
        id: `rec-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
        stageId: selectedStage.id,
        stageTitle: selectedStage.title,
        source: selectedStage.source,
        mode: finalSnap.mode,
        score: finalSnap.score,
        maxCombo: finalSnap.maxCombo,
        accuracy: finalSnap.accuracy,
        stars: finalSnap.stars,
        perfectCount: finalSnap.perfectCount,
        greatCount: finalSnap.greatCount,
        goodCount: finalSnap.goodCount,
        missCount: finalSnap.missCount,
        whiteTileCount: finalSnap.whiteTileCount,
        resolvedTiles: finalSnap.resolvedTiles,
        bpm: selectedStage.bpm,
        ratioScale: selectedStage.ratioScale,
        themeId: selectedStage.themeId,
        outcome: finalSnap.outcome === 'victory' ? 'victory' : 'gameover',
        endlessLap: finalSnap.endlessLap,
        survivalSec: finalSnap.survivalSec,
        isNewBest,
        playedAt: Date.now(),
      };
      const nextRecords = appendScoreRecord(record);
      setScoreRecords(nextRecords);

      setPhase(finalSnap.outcome === 'victory' ? 'victory' : 'gameover');
    },
    [selectedStage],
  );

  const handleClearScoreRecords = useCallback(() => {
    clearScoreRecords();
    setScoreRecords([]);
    setStageBestScores({});
    setEndlessBestScores({});
  }, []);

  const handleTogglePause = useCallback(() => {
    setPhase((prev) => {
      if (prev === 'playing') {
        audioPlayer.pauseTrack();
        const engine = engineRef.current;
        if (engine) {
          const t = engine.mode === 'endless' ? engine.survivalSec : audioPlayer.getCurrentTimeSec();
          setHudSnapshot(engine.getSnapshot(t));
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
    activeLaunchTokenRef.current += 1;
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
    (
      customStage: StageConfig,
      audioBuffer: AudioBuffer,
      audioBytes: ArrayBuffer,
      mimeType: string,
    ) => {
      const safeBytes = audioBytes.slice(0);
      customAudioBuffersRef.current.set(customStage.id, audioBuffer);
      customAudioBytesRef.current.set(customStage.id, safeBytes);

      const nextNumber = stages.length + 1;
      const persistedStage: StageConfig = {
        ...customStage,
        stageNumber: nextNumber,
        persistedOffline: true,
      };

      void savePersistedCustomTrack(persistedStage, safeBytes, mimeType);

      setStages((prev) => [
        ...prev,
        { ...persistedStage, stageNumber: prev.length + 1 },
      ]);
      setSelectedStageId(persistedStage.id);
      launchStage(persistedStage, audioBuffer);
    },
    [launchStage, stages.length],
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
          playMode={playMode}
          bestScores={activeBestScores}
          recordCount={scoreRecords.length}
          onSelectStage={setSelectedStageId}
          onDeleteCustomStage={handleDeleteCustomStage}
          onShuffleStages={handleShuffleStages}
          onChangeRatioScale={handleChangeRatioScale}
          onChangePlayMode={setPlayMode}
          onChangeThemeOverride={handleChangeThemeOverride}
          onStartGame={() => launchStage(selectedStage)}
          onOpenMusicStudio={(tab = 'upload', showKey = false) => {
            setStudioTab(tab);
            setStudioOpenKeySettings(showKey);
            setStudioOpen(true);
          }}
          onOpenScoreHistory={() => setHistoryOpen(true)}
          hasSessionApiKey={
            sessionApiKey.trim().length > 0 || androidKeyStatus.hasSavedKey
          }
          isAndroidNative={androidKeyStatus.available}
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
        isNewBest={lastRunWasNewBest}
        onResume={handleTogglePause}
        onRestart={handleQuickRestart}
        onNextStage={handleNextStage}
        onReturnTitle={handleReturnTitle}
        onOpenScoreHistory={() => setHistoryOpen(true)}
      />

      {/* Music Studio: Local Upload Analysis + Google Lyria API Composer */}
      <MusicStudioModal
        open={studioOpen}
        initialTab={studioTab}
        initialShowKeySettings={studioOpenKeySettings}
        activeTheme={activeTheme}
        defaultRatioScale={ratioScale}
        sessionApiKey={sessionApiKey}
        onChangeSessionApiKey={setSessionApiKey}
        androidKeyStatus={androidKeyStatus}
        onChangeAndroidKeyStatus={setAndroidKeyStatus}
        onClose={() => setStudioOpen(false)}
        onAdoptAndPlay={handleAdoptCustomTrack}
      />

      {/* Score Records & History Modal */}
      <ScoreHistoryModal
        open={historyOpen}
        records={scoreRecords}
        activeTheme={activeTheme}
        onClose={() => setHistoryOpen(false)}
        onClearRecords={handleClearScoreRecords}
      />
    </div>
  );
}
