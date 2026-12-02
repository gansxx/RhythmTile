/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AiWorkshopView } from './components/AiWorkshopView';
import { BottomNavBar } from './components/BottomNavBar';
import { GameCanvas } from './components/GameCanvas';
import type { HudBridgeRef } from './components/GameCanvas';
import { GameHud } from './components/GameHud';
import { MusicLibraryView } from './components/MusicLibraryView';
import { ScoreHistoryModal } from './components/ScoreHistoryModal';
import { SettingsView } from './components/SettingsView';
import { StatusModal } from './components/StatusModal';
import { TitleOverlay } from './components/TitleOverlay';
import {
  evaluateRunProgress,
  getDailyChallenge,
  getTodayDateKey,
} from './game/engagement';
import { MAX_LIVES, RhythmGameEngine } from './game/engine';
import { classifyMusicLightweight } from './game/musicTaxonomy';
import { generateProportionalChart } from './game/rhythmGenerator';
import {
  applySkinCssVariables,
  buildSkinFromVisualTheme,
  SAMPLE_SKIN_PACKS,
  type GameSkinPack,
} from './game/skinEngine';
import {
  encodeWavBuffer,
  getBlueprintById,
  pickDefaultThreeStages,
  synthesizeTrackPcm,
} from './game/synthLibrary';
import { VISUAL_THEMES } from './game/themes';
import type {
  AchievementId,
  AiStyleProviderPrefs,
  AppTabId,
  GamePhase,
  MusicCategoryId,
  MusicFolder,
  PlayMode,
  PlayerProgress,
  RatioScalePreset,
  RunStatsSnapshot,
  ScoreRecord,
  StageConfig,
  ThemeId,
} from './game/types';
import {
  fetchBackendHealth,
  getAndroidKeyStatus,
  getAndroidOpenAiKeyStatus,
  type AndroidKeyStatus,
} from './utils/androidBridge';
import { audioPlayer } from './utils/audioPlayer';
import {
  appendScoreRecord,
  clearScoreRecords,
  deletePersistedCustomTrack,
  getPersistedCustomTrack,
  loadActiveSkinId,
  loadAiProviderPrefs,
  loadBestScores,
  loadCustomSkins,
  loadMusicFolders,
  loadPersistedCustomTracks,
  loadPlayerProgress,
  loadScoreRecords,
  loadTrackMetaOverrides,
  saveActiveSkinId,
  saveAiProviderPrefs,
  saveBestScore,
  saveCustomSkins,
  saveMusicFolders,
  savePersistedCustomTrack,
  savePlayerProgress,
  saveTrackMetaOverrides,
  triggerFileDownload,
  updatePersistedCustomTrackMeta,
  type TrackMetaOverride,
} from './utils/storage';
import type { UpdateCheckResult } from './utils/updateChecker';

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
    feverCharge: 0,
    feverActive: false,
    feverRemainingSec: 0,
    feverTriggeredCount: 0,
    outcome: 'playing',
  };
}

function enrichBuiltinStage(
  stage: StageConfig,
  overrides: Record<string, TrackMetaOverride>,
): StageConfig {
  const ov = overrides[stage.id];
  const autoCat = classifyMusicLightweight({
    title: stage.title,
    prompt: stage.subtitle,
    bpm: stage.bpm,
    features: stage.analysis?.features,
  });
  return {
    ...stage,
    title: ov?.title || stage.title,
    favorite: ov?.favorite ?? stage.favorite ?? false,
    folderIds: ov?.folderIds ?? stage.folderIds ?? [],
    category: ov?.category ?? stage.category ?? autoCat.category,
    categoryConfidence: ov?.categoryConfidence ?? stage.categoryConfidence ?? autoCat.confidence,
    categoryMethod: ov?.categoryMethod ?? stage.categoryMethod ?? autoCat.method,
  };
}

export default function App() {
  const [lineupSeed, setLineupSeed] = useState<number>(20261129);
  const [ratioScale, setRatioScale] = useState<RatioScalePreset>(1.0);
  const [playMode, setPlayMode] = useState<PlayMode>('stage');
  const [activeTab, setActiveTab] = useState<AppTabId>('play');
  const [aiSubTab, setAiSubTab] = useState<'skin' | 'music'>('skin');

  const [trackMetaOverrides, setTrackMetaOverrides] = useState<
    Record<string, TrackMetaOverride>
  >(() => loadTrackMetaOverrides());

  const [stages, setStages] = useState<StageConfig[]>(() => {
    const ov = loadTrackMetaOverrides();
    return pickDefaultThreeStages(20261129, 1.0).map((st) => enrichBuiltinStage(st, ov));
  });
  const [selectedStageId, setSelectedStageId] = useState<string>(
    () => stages[0]?.id ?? '',
  );
  const [phase, setPhase] = useState<GamePhase>('title');
  const [muted, setMuted] = useState<boolean>(false);

  // Scores, progress & engagement
  const [stageBestScores, setStageBestScores] = useState<Record<string, number>>(() =>
    loadBestScores('stage'),
  );
  const [endlessBestScores, setEndlessBestScores] = useState<Record<string, number>>(() =>
    loadBestScores('endless'),
  );
  const [scoreRecords, setScoreRecords] = useState<ScoreRecord[]>(() => loadScoreRecords());
  const [playerProgress, setPlayerProgress] = useState<PlayerProgress>(() =>
    loadPlayerProgress(),
  );
  const [lastRunWasNewBest, setLastRunWasNewBest] = useState<boolean>(false);
  const [newlyUnlockedAchievements, setNewlyUnlockedAchievements] = useState<
    AchievementId[]
  >([]);
  const [dailyCompletedNow, setDailyCompletedNow] = useState<boolean>(false);
  const [runSessionId, setRunSessionId] = useState<number>(0);

  // Music library folders
  const [folders, setFolders] = useState<MusicFolder[]>(() => loadMusicFolders());

  // Dynamic AI Skins
  const [customSkins, setCustomSkins] = useState<GameSkinPack[]>(() => loadCustomSkins());
  const [activeSkinId, setActiveSkinId] = useState<string | null>(() => loadActiveSkinId());

  // AI Provider Prefs (non-secret) & Ephemeral Web Keys (in-memory only!)
  const [aiProviderPrefs, setAiProviderPrefs] = useState<AiStyleProviderPrefs>(() =>
    loadAiProviderPrefs(),
  );
  const [sessionGeminiKey, setSessionGeminiKey] = useState<string>('');
  const [sessionOpenAiKey, setSessionOpenAiKey] = useState<string>('');
  const [androidGeminiStatus, setAndroidGeminiStatus] = useState<AndroidKeyStatus>(() =>
    getAndroidKeyStatus(),
  );
  const [androidOpenAiStatus, setAndroidOpenAiStatus] = useState<AndroidKeyStatus>(() =>
    getAndroidOpenAiKeyStatus(),
  );
  const [envGeminiConfigured, setEnvGeminiConfigured] = useState<boolean>(false);
  const [envGeminiName, setEnvGeminiName] = useState<string | null>(null);

  // Modals & Updates
  const [historyOpen, setHistoryOpen] = useState<boolean>(false);
  const [updateResult, setUpdateResult] = useState<UpdateCheckResult | null>(null);

  // Discrete HUD snapshot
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
  const customAudioMimeRef = useRef<Map<string, string>>(new Map());
  const activeLaunchTokenRef = useRef<number>(0);
  const hudBridgeRef = useRef<HudBridgeRef>({
    progressBarEl: null,
    feverBarEl: null,
    feverLabelEl: null,
    scoreTextEl: null,
    comboTextEl: null,
    comboWrapEl: null,
    moduleTextEl: null,
    kickerTextEl: null,
  });

  // Check backend health once on mount
  useEffect(() => {
    void fetchBackendHealth().then((info) => {
      setEnvGeminiConfigured(info.envKeyConfigured);
      setEnvGeminiName(info.envKeyName);
    });
  }, []);

  // Restore offline-persisted custom, Lyria, and Remix tracks from IndexedDB
  useEffect(() => {
    let cancelled = false;
    void loadPersistedCustomTracks().then((persisted) => {
      if (cancelled || persisted.length === 0) return;
      for (const item of persisted) {
        if (item.audioBytes && item.audioBytes.byteLength > 0) {
          customAudioBytesRef.current.set(item.id, item.audioBytes);
          customAudioMimeRef.current.set(item.id, item.mimeType || 'audio/mpeg');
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
          const autoCat = item.stage.category
            ? {
                category: item.stage.category,
                confidence: item.stage.categoryConfidence ?? 0.8,
                method: item.stage.categoryMethod ?? ('acoustic-lite' as const),
              }
            : classifyMusicLightweight({
                title: item.stage.title,
                prompt: item.stage.aiPrompt ?? item.stage.subtitle,
                bpm: item.stage.bpm,
                features: item.stage.analysis?.features,
              });
          restoredStages.push({
            ...item.stage,
            themeId: safeThemeId,
            stageNumber: nextNum++,
            persistedOffline: true,
            category: autoCat.category,
            categoryConfidence: autoCat.confidence,
            categoryMethod: autoCat.method,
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

  // Resolve Active Dynamic Skin Pack (sample skin OR custom AI skin OR theme-derived skin)
  const activeSkin: GameSkinPack = useMemo(() => {
    if (activeSkinId) {
      const sampleHit = SAMPLE_SKIN_PACKS.find((s) => s.id === activeSkinId);
      if (sampleHit) return sampleHit;
      const customHit = customSkins.find((s) => s.id === activeSkinId);
      if (customHit) return customHit;
      if (activeSkinId.startsWith('theme-')) {
        const tId = activeSkinId.slice('theme-'.length) as ThemeId;
        if (VISUAL_THEMES[tId]) return buildSkinFromVisualTheme(VISUAL_THEMES[tId]);
      }
    }
    return buildSkinFromVisualTheme(activeTheme);
  }, [activeSkinId, customSkins, activeTheme]);

  // Apply declarative skin CSS custom properties & structural data attributes to :root
  useEffect(() => {
    applySkinCssVariables(activeSkin);
  }, [activeSkin]);

  const todayKey = getTodayDateKey();
  const dailyChallenge = useMemo(
    () => getDailyChallenge(stages, todayKey),
    [stages, todayKey],
  );
  const dailyCompleted = playerProgress.completedDailyDates.includes(todayKey);

  const activeBestScores =
    playMode === 'endless' ? endlessBestScores : stageBestScores;

  useEffect(() => {
    const bodyState = phase === 'victory' ? 'gameover' : phase;
    document.body.dataset.state = bodyState;
  }, [phase]);

  const grantAchievement = useCallback((achievementId: AchievementId) => {
    setPlayerProgress((prev) => {
      if (prev.unlockedAchievements.includes(achievementId)) return prev;
      const next: PlayerProgress = {
        ...prev,
        unlockedAchievements: [...prev.unlockedAchievements, achievementId],
      };
      savePlayerProgress(next);
      return next;
    });
  }, []);

  // Launch a given stage immediately
  const launchStage = useCallback(
    (
      targetStage: StageConfig,
      predecodedBuffer?: AudioBuffer,
      modeOverride?: PlayMode,
    ) => {
      if (!targetStage.chart) return;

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
      setNewlyUnlockedAchievements([]);
      setDailyCompletedNow(false);
      setHudSnapshot(initSnap);
      setActiveModuleName(
        targetStage.chart.modules[0]?.name ?? '模块 1 · 节奏启程',
      );
      setRunSessionId((id) => id + 1);

      document.body.dataset.state = 'playing';
      setHistoryOpen(false);
      setPhase('playing');

      const loopAudio = mode === 'endless';
      try {
        const audioKey = targetStage.id;
        const fallbackSourceKey = targetStage.remixOfId;
        const readyBuffer =
          predecodedBuffer ??
          customAudioBuffersRef.current.get(audioKey) ??
          (fallbackSourceKey ? customAudioBuffersRef.current.get(fallbackSourceKey) : undefined) ??
          (targetStage.synthTrackId
            ? audioPlayer.getOrBuildBuiltinBuffer(targetStage.synthTrackId)
            : null);

        if (readyBuffer) {
          audioPlayer.startTrack(readyBuffer, 0, { loop: loopAudio });
        } else {
          const rawBytes =
            customAudioBytesRef.current.get(audioKey) ??
            (fallbackSourceKey ? customAudioBytesRef.current.get(fallbackSourceKey) : undefined);
          if (rawBytes && rawBytes.byteLength > 0) {
            void audioPlayer
              .decodeArrayBuffer(rawBytes.slice(0))
              .then(({ audioBuffer }) => {
                customAudioBuffersRef.current.set(audioKey, audioBuffer);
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
        // Canvas still runs smoothly even if browser audio context awaits gesture
      }
    },
    [playMode, endlessBestScores, stageBestScores],
  );

  // Support ?autostart=1 query param
  const autostartDoneRef = useRef(false);
  useEffect(() => {
    if (autostartDoneRef.current) return;
    const params = new URLSearchParams(window.location.search);
    if (params.get('autostart') === '1' && selectedStage) {
      autostartDoneRef.current = true;
      const requestedMode: PlayMode =
        params.get('mode') === 'endless' ? 'endless' : 'stage';
      if (requestedMode === 'endless') setPlayMode('endless');
      launchStage(selectedStage, undefined, requestedMode);
    }
  }, [launchStage, selectedStage]);

  // Bind Enter / Space on Home Play tab to start gameplay
  useEffect(() => {
    if (phase !== 'title' || activeTab !== 'play' || historyOpen) return;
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
  }, [phase, activeTab, historyOpen, launchStage, selectedStage]);

  const handleShuffleStages = useCallback(() => {
    const nextSeed = lineupSeed + 7919;
    setLineupSeed(nextSeed);
    const nextBuiltin = pickDefaultThreeStages(nextSeed, ratioScale).map((st) =>
      enrichBuiltinStage(st, trackMetaOverrides),
    );
    setStages((prev) => {
      const customOnes = prev
        .filter((s) => s.source !== 'builtin' || Boolean(s.remixOfId))
        .map((s, idx) => ({ ...s, stageNumber: nextBuiltin.length + idx + 1 }));
      return [...nextBuiltin, ...customOnes];
    });
    setSelectedStageId(nextBuiltin[0].id);
  }, [lineupSeed, ratioScale, trackMetaOverrides]);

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
        if (updated.source !== 'builtin' || updated.remixOfId) {
          void updatePersistedCustomTrackMeta(updated);
        }
        return updated;
      }),
    );
  }, []);

  const persistMetaPatch = useCallback(
    (stageId: string, patch: Partial<StageConfig>) => {
      setStages((prev) =>
        prev.map((st) => {
          if (st.id !== stageId) return st;
          const updated: StageConfig = { ...st, ...patch };
          if (updated.source !== 'builtin' || updated.remixOfId) {
            void updatePersistedCustomTrackMeta(updated);
          }
          return updated;
        }),
      );

      setTrackMetaOverrides((prev) => {
        const next: Record<string, TrackMetaOverride> = {
          ...prev,
          [stageId]: {
            ...prev[stageId],
            ...(patch.title !== undefined ? { title: patch.title } : {}),
            ...(patch.favorite !== undefined ? { favorite: patch.favorite } : {}),
            ...(patch.folderIds !== undefined ? { folderIds: patch.folderIds } : {}),
            ...(patch.category !== undefined ? { category: patch.category } : {}),
            ...(patch.categoryConfidence !== undefined
              ? { categoryConfidence: patch.categoryConfidence }
              : {}),
            ...(patch.categoryMethod !== undefined
              ? { categoryMethod: patch.categoryMethod }
              : {}),
          },
        };
        saveTrackMetaOverrides(next);
        return next;
      });
    },
    [],
  );

  const handleRenameTrack = useCallback(
    (stageId: string, newTitle: string) => {
      persistMetaPatch(stageId, { title: newTitle });
    },
    [persistMetaPatch],
  );

  const handleToggleFavorite = useCallback(
    (stageId: string) => {
      const target = stages.find((s) => s.id === stageId);
      if (!target) return;
      persistMetaPatch(stageId, { favorite: !target.favorite });
    },
    [stages, persistMetaPatch],
  );

  const handleUpdateTrackCategory = useCallback(
    (
      stageId: string,
      category: MusicCategoryId,
      confidence: number,
      method: 'gemini-decision-1' | 'acoustic-lite' | 'manual',
    ) => {
      persistMetaPatch(stageId, {
        category,
        categoryConfidence: confidence,
        categoryMethod: method,
      });
    },
    [persistMetaPatch],
  );

  const handleToggleTrackFolder = useCallback(
    (stageId: string, folderId: string) => {
      const target = stages.find((s) => s.id === stageId);
      if (!target) return;
      const cur = new Set(target.folderIds ?? []);
      if (cur.has(folderId)) cur.delete(folderId);
      else cur.add(folderId);
      persistMetaPatch(stageId, { folderIds: Array.from(cur) });
    },
    [stages, persistMetaPatch],
  );

  const handleCreateFolder = useCallback((name: string) => {
    const newFolder: MusicFolder = {
      id: `folder-${Date.now()}-${Math.floor(Math.random() * 999)}`,
      name: name.trim().slice(0, 20),
      createdAt: Date.now(),
    };
    setFolders((prev) => {
      const next = [...prev, newFolder];
      saveMusicFolders(next);
      return next;
    });
  }, []);

  const handleDeleteFolder = useCallback((folderId: string) => {
    setFolders((prev) => {
      const next = prev.filter((f) => f.id !== folderId);
      saveMusicFolders(next);
      return next;
    });
    setStages((prev) =>
      prev.map((st) =>
        st.folderIds?.includes(folderId)
          ? { ...st, folderIds: st.folderIds.filter((id) => id !== folderId) }
          : st,
      ),
    );
  }, []);

  const handleCreateRemix = useCallback(
    (sourceStage: StageConfig, remixStage: StageConfig) => {
      const nextRemix: StageConfig = {
        ...remixStage,
        stageNumber: stages.length + 1,
        persistedOffline: true,
      };

      // Share audio buffers/bytes for custom tracks so Remix works offline across reloads
      const srcBuf = customAudioBuffersRef.current.get(sourceStage.id);
      if (srcBuf) customAudioBuffersRef.current.set(nextRemix.id, srcBuf);

      const srcBytes = customAudioBytesRef.current.get(sourceStage.id);
      const srcMime = customAudioMimeRef.current.get(sourceStage.id) || 'audio/mpeg';
      if (srcBytes && srcBytes.byteLength > 0) {
        const cloned = srcBytes.slice(0);
        customAudioBytesRef.current.set(nextRemix.id, cloned);
        customAudioMimeRef.current.set(nextRemix.id, srcMime);
        void savePersistedCustomTrack(nextRemix, cloned, srcMime);
      } else {
        // Builtin synth remix stores metadata cleanly in IndexedDB using synthTrackId
        void savePersistedCustomTrack(nextRemix, new ArrayBuffer(0), 'audio/wav');
      }

      setStages((prev) => [...prev, { ...nextRemix, stageNumber: prev.length + 1 }]);
      setSelectedStageId(nextRemix.id);
    },
    [stages.length],
  );

  const handleExportTrackAudio = useCallback(async (stage: StageConfig) => {
    const safeFileBase =
      stage.title.replace(/[\\/:*?"<>|]/g, '_').trim().slice(0, 40) || 'rhythm-track';

    // 1. Check in-memory custom audio bytes or IndexedDB
    let bytes = customAudioBytesRef.current.get(stage.id);
    let mime = customAudioMimeRef.current.get(stage.id) || 'audio/mpeg';

    if ((!bytes || bytes.byteLength === 0) && stage.remixOfId) {
      bytes = customAudioBytesRef.current.get(stage.remixOfId);
      mime = customAudioMimeRef.current.get(stage.remixOfId) || mime;
    }

    if (!bytes || bytes.byteLength === 0) {
      const persisted = await getPersistedCustomTrack(stage.id);
      if (persisted && persisted.audioBytes.byteLength > 0) {
        bytes = persisted.audioBytes;
        mime = persisted.mimeType || mime;
      }
    }

    if (bytes && bytes.byteLength > 0) {
      const ext = mime.includes('wav')
        ? 'wav'
        : mime.includes('ogg')
          ? 'ogg'
          : mime.includes('mp4') || mime.includes('m4a')
            ? 'm4a'
            : 'mp3';
      triggerFileDownload(new Blob([bytes], { type: mime }), `${safeFileBase}.${ext}`);
      return;
    }

    // 2. Synthesize WAV export for built-in synth tracks
    if (stage.synthTrackId) {
      const blueprint = getBlueprintById(stage.synthTrackId);
      if (blueprint) {
        const pcm = synthesizeTrackPcm(blueprint, 22050);
        const wavBytes = encodeWavBuffer(pcm, 22050);
        triggerFileDownload(
          new Blob([wavBytes.buffer as ArrayBuffer], { type: 'audio/wav' }),
          `${safeFileBase}.wav`,
        );
        return;
      }
    }

    throw new Error('未找到可导出的音频数据。');
  }, []);

  const handleDeleteTrack = useCallback(
    (stageId: string) => {
      customAudioBuffersRef.current.delete(stageId);
      customAudioBytesRef.current.delete(stageId);
      customAudioMimeRef.current.delete(stageId);
      void deletePersistedCustomTrack(stageId);

      setStages((prev) => {
        const filtered = prev.filter((s) => s.id !== stageId);
        const renumbered = filtered.map((s, idx) => ({ ...s, stageNumber: idx + 1 }));
        if (selectedStageId === stageId && renumbered.length > 0) {
          setSelectedStageId(renumbered[0].id);
        }
        return renumbered;
      });
    },
    [selectedStageId],
  );

  const handleAdoptTrack = useCallback(
    (
      customStage: StageConfig,
      audioBuffer: AudioBuffer,
      audioBytes: ArrayBuffer,
      mimeType: string,
      autoPlay: boolean,
    ) => {
      const safeBytes = audioBytes.slice(0);
      customAudioBuffersRef.current.set(customStage.id, audioBuffer);
      customAudioBytesRef.current.set(customStage.id, safeBytes);
      customAudioMimeRef.current.set(customStage.id, mimeType || 'audio/mpeg');

      const persistedStage: StageConfig = {
        ...customStage,
        stageNumber: stages.length + 1,
        persistedOffline: true,
      };

      void savePersistedCustomTrack(persistedStage, safeBytes, mimeType);
      setStages((prev) => [...prev, { ...persistedStage, stageNumber: prev.length + 1 }]);
      setSelectedStageId(persistedStage.id);

      if (persistedStage.source === 'lyria') {
        grantAchievement('ai-composer');
      }

      if (autoPlay) {
        setActiveTab('play');
        launchStage(persistedStage, audioBuffer);
      }
    },
    [grantAchievement, launchStage, stages.length],
  );

  // Skin handlers
  const handleSelectSkin = useCallback(
    (skin: GameSkinPack) => {
      setActiveSkinId(skin.id);
      saveActiveSkinId(skin.id);
      if (skin.author !== 'builtin') {
        grantAchievement('skin-collector');
      }
    },
    [grantAchievement],
  );

  const handleResetToTheme = useCallback((themeId: ThemeId) => {
    const id = `theme-${themeId}`;
    setActiveSkinId(id);
    saveActiveSkinId(id);
  }, []);

  const handleAddCustomSkin = useCallback(
    (skin: GameSkinPack) => {
      setCustomSkins((prev) => {
        const next = [skin, ...prev.filter((s) => s.id !== skin.id)].slice(0, 24);
        saveCustomSkins(next);
        return next;
      });
      grantAchievement('skin-collector');
    },
    [grantAchievement],
  );

  const handleDeleteCustomSkin = useCallback(
    (skinId: string) => {
      setCustomSkins((prev) => {
        const next = prev.filter((s) => s.id !== skinId);
        saveCustomSkins(next);
        return next;
      });
      if (activeSkinId === skinId) {
        setActiveSkinId(null);
        saveActiveSkinId(null);
      }
    },
    [activeSkinId],
  );

  const handleChangeAiProviderPrefs = useCallback((next: AiStyleProviderPrefs) => {
    setAiProviderPrefs(next);
    saveAiProviderPrefs(next);
  }, []);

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
      if (finalSnap.mode === 'endless') setEndlessBestScores(map);
      else setStageBestScores(map);
      setLastRunWasNewBest(isNewBest);

      // Update player retention progress (streak, achievements, daily challenge)
      setPlayerProgress((prev) => {
        const evalRes = evaluateRunProgress(prev, finalSnap, {
          stageId: selectedStage.id,
          dailyChallenge,
          todayKey: getTodayDateKey(),
          feverTriggeredInRun: finalSnap.feverTriggeredCount > 0,
        });
        savePlayerProgress(evalRes.next);
        setNewlyUnlockedAchievements(evalRes.newlyUnlocked);
        setDailyCompletedNow(evalRes.dailyCompletedNow);
        return evalRes.next;
      });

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
      setScoreRecords(appendScoreRecord(record));
      setPhase(finalSnap.outcome === 'victory' ? 'victory' : 'gameover');
    },
    [selectedStage, dailyChallenge],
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
          const t =
            engine.mode === 'endless' ? engine.survivalSec : audioPlayer.getCurrentTimeSec();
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

  const handleStartDailyChallenge = useCallback(() => {
    const target = stages.find((s) => s.id === dailyChallenge.stageId) ?? stages[0];
    if (!target) return;
    setPlayMode('stage');
    if (ratioScale !== dailyChallenge.ratioScale) {
      handleChangeRatioScale(dailyChallenge.ratioScale);
    }
    const adjusted: StageConfig =
      target.analysis && target.ratioScale !== dailyChallenge.ratioScale
        ? {
            ...target,
            ratioScale: dailyChallenge.ratioScale,
            chart: generateProportionalChart(target.analysis, {
              ratioScale: dailyChallenge.ratioScale,
              seed: target.stageNumber * 101 + Math.round(target.bpm * 17),
            }),
          }
        : target;
    setSelectedStageId(adjusted.id);
    launchStage(adjusted, undefined, 'stage');
  }, [stages, dailyChallenge, ratioScale, handleChangeRatioScale, launchStage]);

  const currentStageIndex = stages.findIndex((s) => s.id === selectedStage.id);
  const hasNextStage =
    currentStageIndex >= 0 && currentStageIndex < stages.length - 1;

  const handleNextStage = useCallback(() => {
    if (!hasNextStage) return;
    const next = stages[currentStageIndex + 1];
    setSelectedStageId(next.id);
    launchStage(next);
  }, [hasNextStage, stages, currentStageIndex, launchStage]);

  return (
    <div className="relative w-full h-full overflow-hidden">
      {/* Isolated 60fps Dynamic Skin Canvas Renderer */}
      <GameCanvas
        phase={phase}
        stage={selectedStage}
        skin={activeSkin}
        engineRef={engineRef}
        hudBridgeRef={hudBridgeRef}
        runSessionId={runSessionId}
        onDiscreteHudSync={handleDiscreteHudSync}
        onRunEnded={handleRunEnded}
        onTogglePause={handleTogglePause}
        onToggleMute={handleToggleMute}
        onQuickRestart={handleQuickRestart}
      />

      {/* Non-gameplay Multi-Tab App Shell */}
      {phase === 'title' && (
        <>
          {activeTab === 'play' && (
            <TitleOverlay
              stages={stages}
              selectedStage={selectedStage}
              skin={activeSkin}
              ratioScale={ratioScale}
              playMode={playMode}
              bestScore={activeBestScores[selectedStage.id] ?? 0}
              recordCount={scoreRecords.length}
              dailyChallenge={dailyChallenge}
              dailyCompleted={dailyCompleted}
              playerProgress={playerProgress}
              onSelectStage={setSelectedStageId}
              onShuffleStages={handleShuffleStages}
              onChangeRatioScale={handleChangeRatioScale}
              onChangePlayMode={setPlayMode}
              onStartGame={() => launchStage(selectedStage)}
              onStartDailyChallenge={handleStartDailyChallenge}
              onOpenScoreHistory={() => setHistoryOpen(true)}
              onGoToLibrary={() => setActiveTab('music')}
              onGoToSkinLab={() => {
                setAiSubTab('skin');
                setActiveTab('ai');
              }}
            />
          )}

          {activeTab === 'music' && (
            <MusicLibraryView
              stages={stages}
              selectedStageId={selectedStage.id}
              skin={activeSkin}
              folders={folders}
              defaultRatioScale={ratioScale}
              sessionGeminiKey={sessionGeminiKey}
              onSelectAndPlay={(stage) => {
                setSelectedStageId(stage.id);
                setActiveTab('play');
                launchStage(stage);
              }}
              onSelectStage={setSelectedStageId}
              onImportTrack={handleAdoptTrack}
              onRenameTrack={handleRenameTrack}
              onToggleFavorite={handleToggleFavorite}
              onUpdateTrackCategory={handleUpdateTrackCategory}
              onToggleTrackFolder={handleToggleTrackFolder}
              onCreateFolder={handleCreateFolder}
              onDeleteFolder={handleDeleteFolder}
              onCreateRemix={handleCreateRemix}
              onExportTrackAudio={handleExportTrackAudio}
              onDeleteTrack={handleDeleteTrack}
              onGoToAiComposer={() => {
                setAiSubTab('music');
                setActiveTab('ai');
              }}
            />
          )}

          {activeTab === 'ai' && (
            <AiWorkshopView
              initialSubTab={aiSubTab}
              activeSkin={activeSkin}
              customSkins={customSkins}
              defaultRatioScale={ratioScale}
              aiProviderPrefs={aiProviderPrefs}
              sessionGeminiKey={sessionGeminiKey}
              sessionOpenAiKey={sessionOpenAiKey}
              hasAndroidGeminiKey={androidGeminiStatus.hasSavedKey}
              hasAndroidOpenAiKey={androidOpenAiStatus.hasSavedKey}
              envGeminiConfigured={envGeminiConfigured}
              onSelectSkin={handleSelectSkin}
              onResetToTheme={handleResetToTheme}
              onAddCustomSkin={handleAddCustomSkin}
              onDeleteCustomSkin={handleDeleteCustomSkin}
              onAdoptAiTrack={handleAdoptTrack}
              onGoToSettings={() => setActiveTab('settings')}
            />
          )}

          {activeTab === 'settings' && (
            <SettingsView
              skin={activeSkin}
              aiProviderPrefs={aiProviderPrefs}
              onChangeAiProviderPrefs={handleChangeAiProviderPrefs}
              sessionGeminiKey={sessionGeminiKey}
              onChangeSessionGeminiKey={setSessionGeminiKey}
              sessionOpenAiKey={sessionOpenAiKey}
              onChangeSessionOpenAiKey={setSessionOpenAiKey}
              androidGeminiStatus={androidGeminiStatus}
              onChangeAndroidGeminiStatus={setAndroidGeminiStatus}
              androidOpenAiStatus={androidOpenAiStatus}
              onChangeAndroidOpenAiStatus={setAndroidOpenAiStatus}
              envGeminiConfigured={envGeminiConfigured}
              envGeminiName={envGeminiName}
              playerProgress={playerProgress}
              updateResult={updateResult}
              onUpdateCheckResult={setUpdateResult}
              onOpenScoreHistory={() => setHistoryOpen(true)}
            />
          )}

          <BottomNavBar
            activeTab={activeTab}
            skin={activeSkin}
            trackCount={stages.length}
            hasUpdate={Boolean(updateResult?.hasUpdate)}
            onSelectTab={setActiveTab}
          />
        </>
      )}

      {/* Active Gameplay HUD */}
      {phase !== 'title' && (
        <GameHud
          stage={selectedStage}
          skin={activeSkin}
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
        skin={activeSkin}
        snapshot={hudSnapshot}
        hasNextStage={hasNextStage}
        isNewBest={lastRunWasNewBest}
        newlyUnlockedAchievements={newlyUnlockedAchievements}
        dailyCompletedNow={dailyCompletedNow}
        onResume={handleTogglePause}
        onRestart={handleQuickRestart}
        onNextStage={handleNextStage}
        onReturnTitle={handleReturnTitle}
        onOpenScoreHistory={() => setHistoryOpen(true)}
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
