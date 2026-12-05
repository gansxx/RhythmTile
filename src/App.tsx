/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, Loader2, Music2, Play, X } from 'lucide-react';
import { AiWorkshopView, type StartBgMusicRequest } from './components/AiWorkshopView';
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
  ArcadeDynamicDirector,
  decodePcm16Chunk,
  LiveChunkOnsetDetector,
  parsePcmSampleRateFromMime,
} from './game/arcadeRealtimeEngine';
import {
  generateRandomAiMusicIdea,
  resolveLyriaModelForDuration,
} from './game/aiPromptLibrary';
import { analyzeAudioBuffer } from './game/audioAnalyzer';
import {
  evaluateRunProgress,
  getDailyChallenge,
  getTodayDateKey,
} from './game/engagement';
import { MAX_LIVES, RhythmGameEngine } from './game/engine';
import { classifyMusicLightweight, MUSIC_CATEGORY_MAP } from './game/musicTaxonomy';
import {
  buildFullTrackPool,
  pickNextEndlessTrack,
  pickRandomStagesFromAll,
  resolveEndlessPlaylist,
} from './game/playlistUtils';
import { applyUserPreferenceToPrompt } from './game/preferenceUtils';
import { generateProportionalChart } from './game/rhythmGenerator';
import {
  advanceAfterRogueStageClear,
  applyGeneratedRogueBranchStage,
  buildContinueHarderPrompt,
  createInitialRogueRun,
  finalizeRogueGameOver,
  type RogueBranchChoice,
  type RogueRunState,
} from './game/rogueMode';
import {
  applySkinCssVariables,
  buildSkinFromVisualTheme,
  SAMPLE_SKIN_PACKS,
  sanitizeGameSkinPack,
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
  ArcadeSubMode,
  ArcadeTimedDurationSec,
  BackgroundMusicJob,
  EndlessRotationOrder,
  EndlessRotationSource,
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
  UserMusicPreference,
} from './game/types';
import {
  classifyMusicWithDecisionModel,
  createRealtimeMusicBridge,
  embedTextWithGemini,
  fetchBackendHealth,
  generateAiSkinPack,
  generateRogueStyleIdea,
  generateSkinBackdropImage,
  getAndroidKeyStatus,
  getAndroidOpenAiKeyStatus,
  isAbortError,
  requestLyriaMusic,
  updateUserMusicPreference,
  type AndroidKeyStatus,
  type RealtimeMusicSessionHandle,
} from './utils/androidBridge';
import { audioPlayer } from './utils/audioPlayer';
import { logAppDebug, logAppError } from './utils/errorLogger';
import {
  appendScoreRecord,
  buildSongEmbeddingText,
  clearScoreRecords,
  deletePersistedCustomTrack,
  deleteSongEmbedding,
  getPersistedCustomTrack,
  loadActiveSkinId,
  loadAiProviderPrefs,
  loadAllSkinBackdropImages,
  loadBestScores,
  loadCustomSkins,
  loadMusicFolders,
  loadPersistedCustomTracks,
  loadPlayerProgress,
  loadRogueBestDepth,
  loadScoreRecords,
  loadTrackMetaOverrides,
  loadUserMusicPreference,
  saveActiveSkinId,
  saveAiProviderPrefs,
  saveBestScore,
  saveCustomSkins,
  saveMusicFolders,
  savePersistedCustomTrack,
  savePlayerProgress,
  saveRogueBestDepth,
  saveSkinBackdropImage,
  saveSongEmbedding,
  saveTrackMetaOverrides,
  saveUserMusicPreference,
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
    feedback: ov?.feedback ?? stage.feedback ?? null,
    folderIds: ov?.folderIds ?? stage.folderIds ?? [],
    defaultSkinId: ov?.defaultSkinId !== undefined ? ov.defaultSkinId : stage.defaultSkinId,
    category: ov?.category ?? stage.category ?? autoCat.category,
    categoryConfidence: ov?.categoryConfidence ?? stage.categoryConfidence ?? autoCat.confidence,
    categoryMethod: ov?.categoryMethod ?? stage.categoryMethod ?? autoCat.method,
  };
}

function resolveSkinPackById(
  skinId: string | null | undefined,
  customSkins: GameSkinPack[],
  fallbackTheme: typeof VISUAL_THEMES['ink-nocturne'],
): GameSkinPack {
  if (skinId) {
    const sampleHit = SAMPLE_SKIN_PACKS.find((s) => s.id === skinId);
    if (sampleHit) return sampleHit;
    const customHit = customSkins.find((s) => s.id === skinId);
    if (customHit) return customHit;
    if (skinId.startsWith('theme-')) {
      const tId = skinId.slice('theme-'.length) as ThemeId;
      if (VISUAL_THEMES[tId]) return buildSkinFromVisualTheme(VISUAL_THEMES[tId]);
    }
  }
  return buildSkinFromVisualTheme(fallbackTheme);
}

export default function App() {
  const [ratioScale, setRatioScale] = useState<RatioScalePreset>(1.0);
  const [playMode, setPlayMode] = useState<PlayMode>('stage');
  const [activeTab, setActiveTab] = useState<AppTabId>('play');
  const [aiSubTab, setAiSubTab] = useState<'skin' | 'music'>('skin');

  const [trackMetaOverrides, setTrackMetaOverrides] = useState<
    Record<string, TrackMetaOverride>
  >(() => loadTrackMetaOverrides());

  const [stages, setStages] = useState<StageConfig[]>(() => {
    const ov = loadTrackMetaOverrides();
    const initialThree = pickDefaultThreeStages(20261129, 1.0);
    const full = buildFullTrackPool(initialThree, 1.0);
    return full.map((st) => enrichBuiltinStage(st, ov));
  });
  const [selectedStageId, setSelectedStageId] = useState<string>(
    () => stages[0]?.id ?? '',
  );
  const [phase, setPhase] = useState<GamePhase>('title');
  const [muted, setMuted] = useState<boolean>(false);

  // Endless Playlist Rotation state
  const [endlessSource, setEndlessSource] = useState<EndlessRotationSource>({ type: 'single' });
  const [endlessOrder, setEndlessOrder] = useState<EndlessRotationOrder>('sequential');

  // Rogue Mode state
  const [rogueBestDepth, setRogueBestDepth] = useState<number>(() => loadRogueBestDepth());
  const [rogueState, setRogueState] = useState<RogueRunState | null>(null);
  const [rogueGeneratingBranch, setRogueGeneratingBranch] = useState<boolean>(false);
  const [rogueBranchNote, setRogueBranchNote] = useState<string | null>(null);
  const [rogueBranchError, setRogueBranchError] = useState<string | null>(null);
  const [rogueBranchSlow, setRogueBranchSlow] = useState<boolean>(false);
  const rogueAbortRef = useRef<AbortController | null>(null);

  // User Music Preference & Background Async Music Jobs (#2, #3, #10, #12)
  const [userMusicPreference, setUserMusicPreference] = useState<UserMusicPreference>(() =>
    loadUserMusicPreference(),
  );
  const [preferenceSyncing, setPreferenceSyncing] = useState<boolean>(false);
  const [backgroundMusicJobs, setBackgroundMusicJobs] = useState<BackgroundMusicJob[]>([]);
  const bgJobAbortMapRef = useRef<Map<string, AbortController>>(new Map());

  // Arcade RealTime Mode state
  const [arcadeSubMode, setArcadeSubMode] = useState<ArcadeSubMode>('survival');
  const [arcadeTimedSec, setArcadeTimedSec] = useState<ArcadeTimedDurationSec>(180);
  const [arcadeStyleId, setArcadeStyleId] = useState<string>('random');
  const [arcadeConnecting, setArcadeConnecting] = useState<boolean>(false);
  const [arcadeError, setArcadeError] = useState<string | null>(null);
  const [arcadeSavedTrackTitle, setArcadeSavedTrackTitle] = useState<string | null>(null);
  const [arcadeLiveStage, setArcadeLiveStage] = useState<StageConfig | null>(null);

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

  // Dynamic AI Skins (global preference + live display override from track defaultSkinId)
  const [customSkins, setCustomSkins] = useState<GameSkinPack[]>(() => loadCustomSkins());
  const [globalSkinId, setGlobalSkinId] = useState<string | null>(() => loadActiveSkinId());
  const [displaySkinId, setDisplaySkinId] = useState<string | null>(() => loadActiveSkinId());

  // AI Provider Prefs & Ephemeral Web Keys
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

  // Endless Playlist runtime refs
  const endlessPlaylistRef = useRef<StageConfig[]>([]);
  const endlessActiveTrackIdRef = useRef<string>('');
  const endlessPendingQueueRef = useRef<
    Array<{ lapNumber: number; stage: StageConfig; audioBuffer: AudioBuffer | null }>
  >([]);
  const endlessSwitchedLapRef = useRef<number>(1);

  // Arcade RealTime runtime refs
  const realtimeSessionRef = useRef<RealtimeMusicSessionHandle | null>(null);
  const arcadeDirectorRef = useRef<ArcadeDynamicDirector | null>(null);
  const arcadeOnsetRef = useRef<LiveChunkOnsetDetector | null>(null);
  const arcadeSteerTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const arcadeStyleLabelRef = useRef<string>('实时街机流');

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

  useEffect(() => {
    void fetchBackendHealth().then((info) => {
      setEnvGeminiConfigured(info.envKeyConfigured);
      setEnvGeminiName(info.envKeyName);
    });
  }, []);

  // Hydrate IndexedDB backdrop images for custom skins on startup (#5)
  useEffect(() => {
    let cancelled = false;
    void loadAllSkinBackdropImages().then((bgMap) => {
      if (cancelled || Object.keys(bgMap).length === 0) return;
      setCustomSkins((prev) =>
        prev.map((skin) => {
          const assetId = skin.ui.backdropImageAssetId;
          if (assetId && bgMap[assetId]?.dataUrl && !skin.ui.backdropUrl) {
            return {
              ...skin,
              ui: {
                ...skin.ui,
                backdropMode: 'image',
                backdropUrl: bgMap[assetId].dataUrl,
              },
            };
          }
          return skin;
        }),
      );
    });
    return () => {
      cancelled = true;
    };
  }, []);

  // Tick elapsed seconds on active background AI music jobs
  useEffect(() => {
    const hasRunning = backgroundMusicJobs.some(
      (j) => j.status === 'generating' || j.status === 'decoding' || j.status === 'skinning',
    );
    if (!hasRunning) return;
    const timer = setInterval(() => {
      const now = Date.now();
      setBackgroundMusicJobs((prev) =>
        prev.map((job) => {
          if (job.status !== 'generating' && job.status !== 'decoding' && job.status !== 'skinning') {
            return job;
          }
          const elapsed = Math.max(0, Math.floor((now - job.startedAt) / 1000));
          return {
            ...job,
            elapsedSec: elapsed,
            isSlow: job.isSlow || elapsed >= 12,
          };
        }),
      );
    }, 1000);
    return () => clearInterval(timer);
  }, [backgroundMusicJobs]);

  // Restore offline-persisted custom, Lyria, Arcade, and Remix tracks from IndexedDB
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

  const selectedStage = useMemo(() => {
    if (playMode === 'arcade' && arcadeLiveStage && phase !== 'title') {
      return arcadeLiveStage;
    }
    return stages.find((s) => s.id === selectedStageId) ?? stages[0];
  }, [playMode, arcadeLiveStage, phase, stages, selectedStageId]);

  const activeTheme =
    VISUAL_THEMES[selectedStage.themeId] ?? VISUAL_THEMES['ink-nocturne'];

  // Sync displaySkinId automatically whenever the selected track or its defaultSkinId changes
  useEffect(() => {
    if (playMode === 'arcade' && phase !== 'title') return;
    const trackSkin = selectedStage?.defaultSkinId;
    setDisplaySkinId(trackSkin ?? globalSkinId);
  }, [selectedStage?.id, selectedStage?.defaultSkinId, globalSkinId, playMode, phase]);

  // Resolve Active Dynamic Skin Pack
  const activeSkin: GameSkinPack = useMemo(
    () => resolveSkinPackById(displaySkinId, customSkins, activeTheme),
    [displaySkinId, customSkins, activeTheme],
  );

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

  const resolveStageAudioBuffer = useCallback(async (stage: StageConfig): Promise<AudioBuffer | null> => {
    const audioKey = stage.id;
    const fallbackSourceKey = stage.remixOfId;
    const cached =
      customAudioBuffersRef.current.get(audioKey) ??
      (fallbackSourceKey ? customAudioBuffersRef.current.get(fallbackSourceKey) : undefined) ??
      (stage.synthTrackId ? audioPlayer.getOrBuildBuiltinBuffer(stage.synthTrackId) : null);
    if (cached) return cached;

    let rawBytes =
      customAudioBytesRef.current.get(audioKey) ??
      (fallbackSourceKey ? customAudioBytesRef.current.get(fallbackSourceKey) : undefined);

    if ((!rawBytes || rawBytes.byteLength === 0)) {
      const persisted = await getPersistedCustomTrack(audioKey);
      if (persisted?.audioBytes && persisted.audioBytes.byteLength > 0) {
        rawBytes = persisted.audioBytes;
        customAudioBytesRef.current.set(audioKey, rawBytes);
      }
    }

    if (rawBytes && rawBytes.byteLength > 0) {
      const decoded = await audioPlayer.decodeArrayBuffer(rawBytes.slice(0));
      customAudioBuffersRef.current.set(audioKey, decoded.audioBuffer);
      return decoded.audioBuffer;
    }
    return null;
  }, []);

  // Cleanup helper for Arcade RealTime session
  const cleanupArcadeRealtime = useCallback(() => {
    if (arcadeSteerTimerRef.current) {
      clearInterval(arcadeSteerTimerRef.current);
      arcadeSteerTimerRef.current = null;
    }
    if (realtimeSessionRef.current) {
      realtimeSessionRef.current.stop();
      realtimeSessionRef.current = null;
    }
    arcadeDirectorRef.current = null;
    arcadeOnsetRef.current = null;
  }, []);

  // Launch a given stage immediately (Stage, Endless, or Rogue)
  const launchStage = useCallback(
    (
      targetStage: StageConfig,
      predecodedBuffer?: AudioBuffer,
      modeOverride?: PlayMode,
      extraOpts?: { initialLives?: number; rogueDepth?: number },
    ) => {
      if (!targetStage.chart) return;
      cleanupArcadeRealtime();
      audioPlayer.stopTrack();

      if (document.activeElement instanceof HTMLElement) {
        document.activeElement.blur();
      }

      const mode = modeOverride ?? playMode;
      const bestMap = mode === 'endless' ? endlessBestScores : stageBestScores;
      const prevBest = bestMap[targetStage.id] ?? 0;

      // Setup Endless playlist rotation if active and source !== 'single'
      const playlist =
        mode === 'endless' && endlessSource.type !== 'single'
          ? resolveEndlessPlaylist(stages, endlessSource, targetStage)
          : [];
      const playlistEnabled = mode === 'endless' && playlist.length > 1;
      endlessPlaylistRef.current = playlist;
      endlessActiveTrackIdRef.current = targetStage.id;
      endlessPendingQueueRef.current = [];
      endlessSwitchedLapRef.current = 1;

      // Ensure track-specific default skin applies on launch
      setDisplaySkinId(targetStage.defaultSkinId ?? globalSkinId);

      const engine = new RhythmGameEngine(
        targetStage.chart,
        targetStage.starThresholds,
        prevBest,
        {
          mode,
          analysis: targetStage.analysis,
          ratioScale: targetStage.ratioScale,
          initialLives: extraOpts?.initialLives,
          rogueDepth: extraOpts?.rogueDepth,
          endlessPlaylistEnabled: playlistEnabled,
          initialTrackTitle: targetStage.title,
        },
      );
      engineRef.current = engine;

      const launchToken = ++activeLaunchTokenRef.current;
      const initSnap = engine.getSnapshot(0);
      setLastRunWasNewBest(false);
      setNewlyUnlockedAchievements([]);
      setDailyCompletedNow(false);
      setArcadeSavedTrackTitle(null);
      setHudSnapshot(initSnap);
      setActiveModuleName(
        engine.modules[0]?.name ?? '模块 1 · 节奏启程',
      );
      setRunSessionId((id) => id + 1);

      document.body.dataset.state = 'playing';
      setHistoryOpen(false);
      setPhase('playing');

      const loopAudio = mode === 'endless' && !playlistEnabled;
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
                // Canvas continues smoothly if decoding fails
              });
          }
        }
      } catch {
        // Canvas continues smoothly
      }
    },
    [
      cleanupArcadeRealtime,
      playMode,
      endlessBestScores,
      stageBestScores,
      endlessSource,
      stages,
      globalSkinId,
    ],
  );

  // Endless Playlist Seamless Next Track Request from Canvas Tick
  const handleRequestNextPlaylistTrack = useCallback(
    (lapNumber: number) => {
      const engine = engineRef.current;
      if (!engine || engine.mode !== 'endless') return;
      const playlist = endlessPlaylistRef.current;
      if (playlist.length <= 1) return;

      const nextStage = pickNextEndlessTrack(
        playlist,
        endlessActiveTrackIdRef.current,
        endlessOrder,
      );
      if (!nextStage || !nextStage.chart) return;

      endlessActiveTrackIdRef.current = nextStage.id;
      engine.appendPlaylistTrackChart(nextStage.chart, nextStage.title, nextStage.bpm);

      void resolveStageAudioBuffer(nextStage).then((buf) => {
        endlessPendingQueueRef.current.push({
          lapNumber,
          stage: nextStage,
          audioBuffer: buf,
        });
      });
    },
    [endlessOrder, resolveStageAudioBuffer],
  );

  // Start Rogue Mode (3 initial local random tracks -> infinite AI branches)
  const startRogueRun = useCallback(() => {
    const initialRun = createInitialRogueRun(stages, rogueBestDepth);
    if (!initialRun.currentStage) return;
    setRogueState(initialRun);
    setRogueBranchError(null);
    setRogueBranchNote(null);
    setRogueGeneratingBranch(false);
    setSelectedStageId(initialRun.currentStage.id);
    launchStage(initialRun.currentStage, undefined, 'rogue', {
      initialLives: MAX_LIVES,
      rogueDepth: 1,
    });
  }, [stages, rogueBestDepth, launchStage]);

  // Start Arcade RealTime Mode (Lyria RealTime WebSocket streaming)
  const startArcadeRealtimeRun = useCallback(() => {
    cleanupArcadeRealtime();
    setArcadeError(null);
    setArcadeSavedTrackTitle(null);
    setArcadeConnecting(true);

    const director = new ArcadeDynamicDirector(arcadeStyleId);
    const onsetDetector = new LiveChunkOnsetDetector();
    arcadeDirectorRef.current = director;
    arcadeOnsetRef.current = onsetDetector;
    arcadeStyleLabelRef.current = director.state.styleLabel;

    const liveStage: StageConfig = {
      id: `arcade-live-${Date.now()}`,
      stageNumber: stages.length + 1,
      title: `街机实时 · ${director.state.styleLabel}`,
      subtitle: 'Lyria RealTime 实时生成',
      composerTag: 'Lyria RealTime',
      source: 'arcade',
      difficultyLabel: arcadeSubMode === 'timed' ? `限时 ${arcadeTimedSec / 60} 分钟` : '生存街机',
      targetScore: 10000,
      starThresholds: [3000, 8000, 15000],
      themeId: 'obsidian-pulse',
      ratioScale: 1.0,
      bpm: director.state.bpm,
      durationSec: arcadeSubMode === 'timed' ? arcadeTimedSec : 3600,
      chart: {
        bpm: director.state.bpm,
        beatDurationSec: 60 / director.state.bpm,
        durationSec: arcadeSubMode === 'timed' ? arcadeTimedSec : 3600,
        leadInSec: 1.8,
        scrollSeconds: 1.45,
        tiles: [],
        modules: [
          {
            index: 0,
            name: `${director.state.styleLabel} · ${director.state.bpm} BPM`,
            intensity: 'groove',
            startSec: 0,
            endSec: 9999,
            dominantRatios: ['1/2', '1'],
            ratioSignatureLabel: '实时流式节拍',
            tileCount: 0,
            meanEnergy: 0.7,
            speedMultiplier: 1.0,
            onsetFrequencyHz: 2.0,
            tilesPerSecond: 2.0,
          },
        ],
        metrics: {
          baseBpm: director.state.bpm,
          beatDurationSec: 60 / director.state.bpm,
          beatFrequencyHz: director.state.bpm / 60,
          onsetFrequencyHz: 2.0,
          ratioScale: 1.0,
          totalTiles: 0,
          holdTileCount: 0,
          chordPairCount: 0,
          ratioHistogram: { '1/4': 0, '1/3': 0, '1/2': 0, '2/3': 0, '1': 0, '3/2': 0, '2': 0 },
          uniqueRatiosUsed: 1,
          averageTilesPerBeat: 1,
          maxTilesPerSecond: 3,
          nonUniformityScore: 0.5,
          beatLockRatio: 1,
        },
        suggestedThemeId: 'obsidian-pulse',
      },
    };

    setArcadeLiveStage(liveStage);

    const handle = createRealtimeMusicBridge({
      weightedPrompts: director.state.prompts,
      config: {
        bpm: director.state.bpm,
        density: director.state.density,
        brightness: director.state.brightness,
        temperature: 1.0,
      },
      userApiKey: sessionGeminiKey,
      onReady: () => {
        setArcadeConnecting(false);
        audioPlayer.startLiveStream(1.8);

        const engine = new RhythmGameEngine(
          liveStage.chart!,
          liveStage.starThresholds,
          0,
          {
            mode: 'arcade',
            arcadeTimedLimitSec: arcadeSubMode === 'timed' ? arcadeTimedSec : undefined,
            arcadeInitialBpm: director.state.bpm,
            arcadeInitialStyleLabel: director.state.styleLabel,
          },
        );
        engine.setLiveSpeedFactor(director.state.speedMultiplier);
        engineRef.current = engine;

        setLastRunWasNewBest(false);
        setNewlyUnlockedAchievements([]);
        setDailyCompletedNow(false);
        setHudSnapshot(engine.getSnapshot(0));
        setActiveModuleName(`${director.state.styleLabel} · ${director.state.bpm} BPM`);
        setRunSessionId((id) => id + 1);
        document.body.dataset.state = 'playing';
        setPhase('playing');

        let elapsedWaveSec = 0;
        arcadeSteerTimerRef.current = setInterval(() => {
          const eng = engineRef.current;
          const dir = arcadeDirectorRef.current;
          const sess = realtimeSessionRef.current;
          if (!eng || !dir || !sess || eng.outcome !== 'playing') return;

          elapsedWaveSec += 1;
          if (elapsedWaveSec >= dir.state.nextSwitchInSec) {
            elapsedWaveSec = 0;
            const { state: nextDirState, needsResetContext } = dir.stepNextWave();
            arcadeStyleLabelRef.current = nextDirState.styleLabel;
            eng.setLiveSpeedFactor(nextDirState.speedMultiplier);
            sess.updatePrompts(nextDirState.prompts);
            sess.updateConfig(
              {
                bpm: nextDirState.bpm,
                density: nextDirState.density,
                brightness: nextDirState.brightness,
                temperature: 1.0,
              },
              needsResetContext,
            );
          }
        }, 1000);
      },
      onAudioChunk: (base64Pcm, mimeType) => {
        const eng = engineRef.current;
        const dir = arcadeDirectorRef.current;
        const detector = arcadeOnsetRef.current;
        if (!eng || !dir || !detector || eng.outcome !== 'playing') return;

        const sampleRate = parsePcmSampleRateFromMime(mimeType);
        const channels = /channels=1\b/i.test(mimeType) ? 1 : 2;
        const { left, right, mono } = decodePcm16Chunk(base64Pcm, channels);
        const { chunkStartSongTimeSec } = audioPlayer.enqueueLivePcmChunk(
          left,
          right,
          mono,
          sampleRate,
        );
        const newTiles = detector.extractTilesFromChunk(
          mono,
          sampleRate,
          chunkStartSongTimeSec,
          dir.state.bpm,
        );
        eng.appendLiveTiles(newTiles, dir.state.styleLabel, dir.state.bpm);
      },
      onError: (msg) => {
        setArcadeConnecting(false);
        setArcadeError(msg);
      },
      onClose: () => {
        setArcadeConnecting(false);
      },
    });

    realtimeSessionRef.current = handle;
  }, [
    cleanupArcadeRealtime,
    arcadeStyleId,
    stages.length,
    arcadeSubMode,
    arcadeTimedSec,
    sessionGeminiKey,
  ]);

  // Unified Adopt Track handler (persists offline to IndexedDB + updates stages)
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
        createdAt: customStage.createdAt ?? Date.now(),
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

  // Save Arcade RealTime recorded WAV to local library when run ends or user clicks "结束并保存"
  const finalizeAndSaveArcadeRecording = useCallback(() => {
    const styleLabel = arcadeStyleLabelRef.current || '实时街机流';
    cleanupArcadeRealtime();
    const rec = audioPlayer.stopLiveStreamAndBuildRecording();
    if (!rec) return null;

    const analysis = analyzeAudioBuffer(rec.audioBuffer);
    const chart = generateProportionalChart(analysis, {
      ratioScale: 1.0,
      seed: Math.floor(Date.now() % 100000),
    });
    const maxPossibleScore = Math.max(2400, chart.tiles.length * 360);
    const title = `街机实录 · ${styleLabel.slice(0, 14)}`;

    const savedStage: StageConfig = {
      id: `arcade-${Date.now()}-${Math.floor(Math.random() * 999)}`,
      stageNumber: stages.length + 1,
      title,
      subtitle: `Lyria RealTime · ${analysis.detectedBpm} BPM · ${Math.round(rec.durationSec)}s`,
      composerTag: 'Lyria RealTime 实录',
      source: 'arcade',
      difficultyLabel: '街机实录 · 1.0x',
      targetScore: Math.round(maxPossibleScore * 0.62),
      starThresholds: [
        Math.round(maxPossibleScore * 0.35),
        Math.round(maxPossibleScore * 0.62),
        Math.round(maxPossibleScore * 0.85),
      ],
      themeId: analysis.suggestedThemeId,
      ratioScale: 1.0,
      bpm: analysis.detectedBpm,
      durationSec: rec.durationSec,
      chart,
      analysis,
      persistedOffline: true,
      category: 'electronic',
      categoryConfidence: 0.85,
      categoryMethod: 'acoustic-lite',
      createdAt: Date.now(),
    };

    handleAdoptTrack(savedStage, rec.audioBuffer, rec.wavBytes, 'audio/wav', false);
    setArcadeSavedTrackTitle(savedStage.title);
    return savedStage;
  }, [cleanupArcadeRealtime, stages.length, handleAdoptTrack]);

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
        if (playMode === 'rogue') startRogueRun();
        else if (playMode === 'arcade') startArcadeRealtimeRun();
        else launchStage(selectedStage);
      }
    };
    window.addEventListener('keydown', onTitleKey);
    return () => window.removeEventListener('keydown', onTitleKey);
  }, [
    phase,
    activeTab,
    historyOpen,
    playMode,
    launchStage,
    selectedStage,
    startRogueRun,
    startArcadeRealtimeRun,
  ]);

  // Requirement 6: Random pick from ALL tracks in the library (builtin + uploaded + AI + arcade + remix)
  const handleShuffleStages = useCallback(() => {
    const picked = pickRandomStagesFromAll(stages, 1, [selectedStageId]);
    if (picked[0]) {
      setSelectedStageId(picked[0].id);
    }
  }, [stages, selectedStageId]);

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
            ...(patch.feedback !== undefined ? { feedback: patch.feedback } : {}),
            ...(patch.folderIds !== undefined ? { folderIds: patch.folderIds } : {}),
            ...(patch.defaultSkinId !== undefined ? { defaultSkinId: patch.defaultSkinId } : {}),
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

  const handleSaveUserMusicPreference = useCallback((nextPref: UserMusicPreference) => {
    const normalized = saveUserMusicPreference(nextPref);
    setUserMusicPreference(normalized);
  }, []);

  const handleSetTrackFeedback = useCallback(
    (stage: StageConfig, feedback: 'like' | 'dislike' | null) => {
      persistMetaPatch(stage.id, { feedback });
      if (!feedback) return;

      const likedSample = stages
        .filter((s) => (s.id === stage.id ? feedback === 'like' : s.feedback === 'like'))
        .map((s) => s.title)
        .slice(0, 6);
      const dislikedSample = stages
        .filter((s) => (s.id === stage.id ? feedback === 'dislike' : s.feedback === 'dislike'))
        .map((s) => s.title)
        .slice(0, 6);

      // Fire asynchronous background update to lightweight Gemini model (#3)
      setPreferenceSyncing(true);
      void updateUserMusicPreference({
        currentPreference: {
          summary: userMusicPreference.summary,
          likedKeywords: userMusicPreference.likedKeywords,
          dislikedKeywords: userMusicPreference.dislikedKeywords,
        },
        trackTitle: stage.title,
        trackPrompt: stage.aiPrompt || stage.subtitle,
        trackCategory: stage.category ? MUSIC_CATEGORY_MAP[stage.category]?.label : undefined,
        trackBpm: stage.bpm,
        feedback,
        likedTracksSample: likedSample,
        dislikedTracksSample: dislikedSample,
        userApiKey: sessionGeminiKey,
      })
        .then((res) => {
          setUserMusicPreference((prev) =>
            saveUserMusicPreference({
              ...prev,
              summary: res.summary || prev.summary,
              likedKeywords: res.likedKeywords,
              dislikedKeywords: res.dislikedKeywords,
              updatedAt: Date.now(),
              lastUpdatedBy: 'ai',
            }),
          );
        })
        .catch(() => {
          // Graceful local fallback: preference still persists locally even without network/API key
          setUserMusicPreference((prev) => {
            if (prev.summary.trim()) return prev;
            const catLabel = stage.category ? MUSIC_CATEGORY_MAP[stage.category]?.label ?? stage.category : '';
            const kw = `${catLabel} ${Math.round(stage.bpm)}BPM`.trim();
            const likedKeywords =
              feedback === 'like'
                ? Array.from(new Set([...prev.likedKeywords, kw])).slice(0, 12)
                : prev.likedKeywords;
            const dislikedKeywords =
              feedback === 'dislike'
                ? Array.from(new Set([...prev.dislikedKeywords, kw])).slice(0, 10)
                : prev.dislikedKeywords;
            return saveUserMusicPreference({
              ...prev,
              summary:
                likedKeywords.length > 0 || dislikedKeywords.length > 0
                  ? `${likedKeywords.length > 0 ? `偏好：${likedKeywords.join('、')}` : ''}${
                      dislikedKeywords.length > 0 ? `；避开：${dislikedKeywords.join('、')}` : ''
                    }`
                  : prev.summary,
              likedKeywords,
              dislikedKeywords,
              updatedAt: Date.now(),
              lastUpdatedBy: 'ai',
            });
          });
        })
        .finally(() => {
          setPreferenceSyncing(false);
        });
    },
    [persistMetaPatch, stages, userMusicPreference, sessionGeminiKey],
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

  const handleUpdateTrackDefaultSkin = useCallback(
    (stageId: string, skinId: string | null) => {
      persistMetaPatch(stageId, { defaultSkinId: skinId });
      if (stageId === selectedStageId) {
        setDisplaySkinId(skinId ?? globalSkinId);
      }
    },
    [persistMetaPatch, selectedStageId, globalSkinId],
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
      deleteSongEmbedding(stageId);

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

  // Skin handlers (updates both globalSkinId and live displaySkinId)
  const handleSelectSkin = useCallback(
    (skin: GameSkinPack) => {
      setGlobalSkinId(skin.id);
      setDisplaySkinId(skin.id);
      saveActiveSkinId(skin.id);
      if (skin.author !== 'builtin') {
        grantAchievement('skin-collector');
      }
    },
    [grantAchievement],
  );

  const handleResetToTheme = useCallback((themeId: ThemeId) => {
    const id = `theme-${themeId}`;
    setGlobalSkinId(id);
    setDisplaySkinId(id);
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
      if (globalSkinId === skinId) {
        setGlobalSkinId(null);
        saveActiveSkinId(null);
      }
      if (displaySkinId === skinId) {
        setDisplaySkinId(null);
      }
    },
    [globalSkinId, displaySkinId],
  );

  const handleChangeAiProviderPrefs = useCallback((next: AiStyleProviderPrefs) => {
    setAiProviderPrefs(next);
    saveAiProviderPrefs(next);
  }, []);

  // Discrete HUD Sync — also handles seamless Endless Playlist audio & defaultSkinId transition!
  const handleDiscreteHudSync = useCallback(
    (snap: RunStatsSnapshot, moduleName: string) => {
      setHudSnapshot(snap);
      setActiveModuleName(moduleName);

      if (snap.mode === 'endless' && snap.endlessLap > endlessSwitchedLapRef.current) {
        const idx = endlessPendingQueueRef.current.findIndex(
          (item) => item.lapNumber === snap.endlessLap,
        );
        if (idx >= 0) {
          const [entry] = endlessPendingQueueRef.current.splice(idx, 1);
          endlessSwitchedLapRef.current = snap.endlessLap;
          if (entry.audioBuffer) {
            audioPlayer.startTrack(entry.audioBuffer, 0, { loop: false });
          }
          setDisplaySkinId(entry.stage.defaultSkinId ?? globalSkinId);
        }
      }
    },
    [globalSkinId],
  );

  const handleRunEnded = useCallback(
    (finalSnap: RunStatsSnapshot) => {
      setHudSnapshot(finalSnap);

      if (finalSnap.mode === 'arcade') {
        finalizeAndSaveArcadeRecording();
      }

      if (finalSnap.mode === 'rogue' && rogueState) {
        if (finalSnap.outcome === 'victory') {
          const adv = advanceAfterRogueStageClear(rogueState, finalSnap);
          setRogueState(adv.nextState);
          setRogueBestDepth(saveRogueBestDepth(adv.nextState.bestDepth));
        } else {
          const over = finalizeRogueGameOver(rogueState, finalSnap);
          setRogueState(over);
          setRogueBestDepth(saveRogueBestDepth(over.bestDepth));
        }
      }

      const bestMode: PlayMode = finalSnap.mode === 'endless' ? 'endless' : 'stage';
      const { map, isNewBest } = saveBestScore(
        selectedStage.id,
        finalSnap.score,
        bestMode,
      );
      if (bestMode === 'endless') setEndlessBestScores(map);
      else setStageBestScores(map);
      setLastRunWasNewBest(isNewBest);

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
    [selectedStage, dailyChallenge, rogueState, finalizeAndSaveArcadeRecording],
  );

  // Rogue: Continue to next local track (depths 2 or 3)
  const handleRogueContinueLocal = useCallback(() => {
    if (!rogueState?.currentStage) return;
    setSelectedStageId(rogueState.currentStage.id);
    launchStage(rogueState.currentStage, undefined, 'rogue', {
      initialLives: rogueState.currentLives,
      rogueDepth: rogueState.depth,
    });
  }, [rogueState, launchStage]);

  // Rogue: Cancel active branch generation (#12)
  const handleCancelRogueBranch = useCallback(() => {
    rogueAbortRef.current?.abort();
  }, []);

  // Rogue: Generate Branch A (continue style harder) or Branch B (new style + dynamic skin) with Lyria 3.5 (~3 min)
  const handleRogueChooseBranch = useCallback(
    async (choice: RogueBranchChoice) => {
      if (!rogueState?.currentStage || rogueGeneratingBranch) return;
      const curStage = rogueState.currentStage;
      const nextDepth = rogueState.depth + 1;

      const controller = new AbortController();
      rogueAbortRef.current = controller;
      setRogueGeneratingBranch(true);
      setRogueBranchSlow(false);
      setRogueBranchError(null);

      const ctrlOpts = {
        signal: controller.signal,
        slowThresholdMs: 10_000,
        onSlowResponse: () => setRogueBranchSlow(true),
      };

      try {
        let title = `${curStage.title} · 续章`;
        let prompt = '';
        let bpmHint = curStage.bpm;
        let targetRatio: RatioScalePreset = curStage.ratioScale;
        let newStyleTag: string | undefined;

        if (choice === 'continue-harder') {
          const plan = buildContinueHarderPrompt(curStage, nextDepth);
          title = plan.title;
          prompt = applyUserPreferenceToPrompt(plan.prompt, userMusicPreference);
          bpmHint = plan.bpmHint;
          targetRatio = plan.nextRatioScale;
          setRogueBranchNote('正在调用 Lyria 3.5 生成延续风格高难长曲（约 3 分钟）...');
        } else {
          setRogueBranchNote('正在构思全新曲风...');
          const avoid = rogueState.recentStyleTags.join(', ');
          try {
            const idea = await generateRogueStyleIdea(
              {
                avoidStyles: avoid,
                depth: nextDepth,
                userApiKey: sessionGeminiKey,
              },
              ctrlOpts,
            );
            title = idea.title;
            prompt = applyUserPreferenceToPrompt(idea.prompt, userMusicPreference);
            bpmHint = idea.bpmHint;
            newStyleTag = idea.styleTag || idea.categoryLabel;
          } catch (ideaErr) {
            if (isAbortError(ideaErr)) throw ideaErr;
            const fallback = generateRandomAiMusicIdea(curStage.title);
            title = fallback.title;
            prompt = applyUserPreferenceToPrompt(fallback.prompt, userMusicPreference);
            bpmHint = fallback.bpmHint;
            newStyleTag = fallback.categoryLabel;
          }
          targetRatio = curStage.ratioScale;
          setRogueBranchNote(`正在调用 Lyria 3.5 创作「${title}」（约 3 分钟）...`);
        }

        const res = await requestLyriaMusic(
          {
            prompt,
            model: 'lyria-3.5',
            bpmHint,
            durationSec: 180,
            titleHint: title,
            userApiKey: sessionGeminiKey,
          },
          ctrlOpts,
        );

        setRogueBranchNote('正在解码音频并编排 Rogue 关卡谱面...');
        const decoded =
          res.kind === 'bytes'
            ? await audioPlayer.decodeAudioBytes(res.audioBytes, res.mimeType, 180)
            : await audioPlayer.decodeDataUrl(res.audioDataUrl, 180);

        const analysis = analyzeAudioBuffer(decoded.audioBuffer);
        const chart = generateProportionalChart(analysis, {
          ratioScale: targetRatio,
          seed: Math.floor(Date.now() % 100000),
        });
        const cat = classifyMusicLightweight({
          title,
          prompt,
          bpm: analysis.detectedBpm,
          features: analysis.features,
        });

        let assignedSkinId = curStage.defaultSkinId ?? globalSkinId;
        if (choice === 'new-style') {
          try {
            setRogueBranchNote('正在分析新曲风与节奏段落，同步生成动态风格皮肤...');
            const compact = audioPlayer.encodeAudioBufferToCompactBase64Wav(
              decoded.audioBuffer,
              45,
            );
            const totalDur = Math.max(1, analysis.durationSec);
            const energySections = analysis.sections.slice(0, 8).map((s) => ({
              intensity: s.intensity,
              startRatio: Number((s.startSec / totalDur).toFixed(3)),
              endRatio: Number((s.endSec / totalDur).toFixed(3)),
              meanEnergy: Number(s.meanEnergy.toFixed(2)),
            }));
            const skinResp = await generateAiSkinPack(
              {
                prompt: `Dynamic skin for Rogue stage "${title}" (${MUSIC_CATEGORY_MAP[cat.category].label}, ${analysis.detectedBpm} BPM): ${prompt.slice(0, 240)}`,
                provider: aiProviderPrefs.provider,
                geminiModel: aiProviderPrefs.geminiModel,
                openaiBaseUrl: aiProviderPrefs.openaiBaseUrl,
                openaiModel: aiProviderPrefs.openaiModel,
                geminiApiKey: sessionGeminiKey,
                openaiApiKey: sessionOpenAiKey,
                audioBase64: compact.base64,
                audioMimeType: compact.mimeType,
                musicMeta: {
                  title,
                  bpm: analysis.detectedBpm,
                  category: MUSIC_CATEGORY_MAP[cat.category].label,
                  prompt: prompt.slice(0, 240),
                },
                energySections,
              },
              ctrlOpts,
            );
            handleAddCustomSkin(skinResp.skin);
            assignedSkinId = skinResp.skin.id;
          } catch (skinErr) {
            if (isAbortError(skinErr)) throw skinErr;
            // Keep existing skin if optional skin generation fails
          }
        }

        const maxPossibleScore = Math.max(2400, chart.tiles.length * 360);
        const nextStage: StageConfig = {
          id: `rogue-${Date.now()}-${Math.floor(Math.random() * 999)}`,
          stageNumber: stages.length + 1,
          title,
          subtitle: `Rogue 第 ${nextDepth} 关 · ${analysis.detectedBpm} BPM · ${Math.round(analysis.durationSec)}s`,
          composerTag: `Rogue Lyria 3.5`,
          source: 'lyria',
          difficultyLabel: `Rogue #${nextDepth} · ${targetRatio}x`,
          targetScore: Math.round(maxPossibleScore * 0.62),
          starThresholds: [
            Math.round(maxPossibleScore * 0.35),
            Math.round(maxPossibleScore * 0.62),
            Math.round(maxPossibleScore * 0.85),
          ],
          themeId: analysis.suggestedThemeId,
          defaultSkinId: assignedSkinId,
          ratioScale: targetRatio,
          bpm: analysis.detectedBpm,
          durationSec: analysis.durationSec,
          lyrics: res.lyrics,
          aiPrompt: prompt,
          chart,
          analysis,
          persistedOffline: true,
          category: cat.category,
          categoryConfidence: cat.confidence,
          categoryMethod: cat.method,
          createdAt: Date.now(),
        };

        handleAdoptTrack(nextStage, decoded.audioBuffer, decoded.rawBytes, res.mimeType, false);
        const updatedRogue = applyGeneratedRogueBranchStage(
          rogueState,
          nextStage,
          newStyleTag || cat.category,
        );
        setRogueState(updatedRogue);
        setRogueBestDepth(saveRogueBestDepth(updatedRogue.bestDepth));
        setSelectedStageId(nextStage.id);
        launchStage(nextStage, decoded.audioBuffer, 'rogue', {
          initialLives: updatedRogue.currentLives,
          rogueDepth: updatedRogue.depth,
        });
      } catch (err) {
        if (isAbortError(err)) {
          setRogueBranchError('已提前取消下一关音乐生成，可重新选择分支或返回主页。');
        } else {
          logAppError('rogue.branch', err);
          setRogueBranchError(
            err instanceof Error ? err.message : '生成 Rogue 分支音乐失败，请检查密钥与网络。',
          );
        }
      } finally {
        rogueAbortRef.current = null;
        setRogueGeneratingBranch(false);
        setRogueBranchSlow(false);
        setRogueBranchNote(null);
      }
    },
    [
      rogueState,
      rogueGeneratingBranch,
      userMusicPreference,
      sessionGeminiKey,
      sessionOpenAiKey,
      globalSkinId,
      aiProviderPrefs,
      handleAddCustomSkin,
      stages.length,
      handleAdoptTrack,
      launchStage,
    ],
  );

  // Asynchronous Non-Blocking Background AI Music Generation Runner (#2, #5, #9, #12)
  const updateBgJob = useCallback((jobId: string, patch: Partial<BackgroundMusicJob>) => {
    setBackgroundMusicJobs((prev) =>
      prev.map((j) => (j.id === jobId ? { ...j, ...patch } : j)),
    );
  }, []);

  const handleCancelBackgroundMusicJob = useCallback((jobId: string) => {
    const controller = bgJobAbortMapRef.current.get(jobId);
    if (controller) {
      controller.abort();
      bgJobAbortMapRef.current.delete(jobId);
    }
    setBackgroundMusicJobs((prev) =>
      prev.map((j) =>
        j.id === jobId
          ? { ...j, status: 'cancelled', isSlow: false, stageNote: '已提前结束该生成任务。' }
          : j,
      ),
    );
  }, []);

  const handleDismissBackgroundMusicJob = useCallback((jobId: string) => {
    setBackgroundMusicJobs((prev) => prev.filter((j) => j.id !== jobId));
  }, []);

  const handleStartBackgroundMusicGeneration = useCallback(
    (req: StartBgMusicRequest) => {
      const jobId = `bgjob-${Date.now()}-${Math.floor(Math.random() * 9999)}`;
      const controller = new AbortController();
      bgJobAbortMapRef.current.set(jobId, controller);

      const hasImages = Boolean(req.images && req.images.length > 0);
      const model = resolveLyriaModelForDuration(req.durationSec, hasImages);
      const safeTitle = req.titleHint.trim().slice(0, 32) || 'AI 原创音律';

      const newJob: BackgroundMusicJob = {
        id: jobId,
        status: 'generating',
        title: safeTitle,
        prompt: req.prompt,
        startedAt: Date.now(),
        elapsedSec: 0,
        isSlow: false,
        stageNote: `正在调用 ${model} 创作约 ${req.durationSec}s 音乐...`,
        syncSkin: req.autoGenerateSkin,
      };
      setBackgroundMusicJobs((prev) => [newJob, ...prev].slice(0, 5));

      const ctrlOpts = {
        signal: controller.signal,
        slowThresholdMs: 10_000,
        onSlowResponse: () => updateBgJob(jobId, { isSlow: true }),
      };

      void (async () => {
        try {
          const res = await requestLyriaMusic(
            {
              prompt: req.prompt,
              model,
              bpmHint: req.bpmHint,
              durationSec: req.durationSec,
              titleHint: safeTitle,
              images: req.images,
              userApiKey: sessionGeminiKey,
            },
            ctrlOpts,
          );
          if (controller.signal.aborted) return;

          updateBgJob(jobId, {
            status: 'decoding',
            isSlow: false,
            stageNote: '正在解码音频、提取节拍并生成谱面...',
          });

          const decoded =
            res.kind === 'bytes'
              ? await audioPlayer.decodeAudioBytes(res.audioBytes, res.mimeType, req.durationSec)
              : await audioPlayer.decodeDataUrl(res.audioDataUrl, req.durationSec);
          if (controller.signal.aborted) return;

          const analysis = analyzeAudioBuffer(decoded.audioBuffer);
          const chart = generateProportionalChart(analysis, {
            ratioScale,
            seed: Math.floor(Date.now() % 100000),
          });

          let categoryRes = classifyMusicLightweight({
            title: safeTitle,
            prompt: req.prompt,
            bpm: analysis.detectedBpm,
            features: analysis.features,
          });
          let finalMethod: 'gemini-decision-1' | 'acoustic-lite' = 'acoustic-lite';
          try {
            const dec = await classifyMusicWithDecisionModel({
              title: safeTitle,
              prompt: req.prompt,
              lyrics: res.lyrics,
              bpm: analysis.detectedBpm,
              brightness: analysis.features.brightness,
              bassRatio: analysis.features.bassRatio,
              dynamicRange: analysis.features.dynamicRange,
              averageEnergy: analysis.features.averageEnergy,
              userApiKey: sessionGeminiKey,
            });
            categoryRes = {
              category: dec.category,
              confidence: dec.confidence,
              method: 'acoustic-lite',
            };
            finalMethod = 'gemini-decision-1';
          } catch {
            // Optional classification
          }
          if (controller.signal.aborted) return;

          let matchedSkinId: string | undefined;
          if (req.autoGenerateSkin) {
            try {
              updateBgJob(jobId, {
                status: 'skinning',
                isSlow: false,
                stageNote: '正在同步生成专属分段动态视觉皮肤...',
              });
              const compactAudio = audioPlayer.encodeAudioBufferToCompactBase64Wav(
                decoded.audioBuffer,
                45,
              );
              const totalDur = Math.max(1, analysis.durationSec);
              const energySections = analysis.sections.slice(0, 8).map((s) => ({
                intensity: s.intensity,
                startRatio: Number((s.startSec / totalDur).toFixed(3)),
                endRatio: Number((s.endSec / totalDur).toFixed(3)),
                meanEnergy: Number(s.meanEnergy.toFixed(2)),
              }));
              const skinResp = await generateAiSkinPack(
                {
                  prompt: `Matching visual skin for song "${safeTitle}" (${MUSIC_CATEGORY_MAP[categoryRes.category].label}, ${analysis.detectedBpm} BPM): ${req.prompt.slice(0, 260)}`,
                  provider: aiProviderPrefs.provider,
                  geminiModel: aiProviderPrefs.geminiModel,
                  openaiBaseUrl: aiProviderPrefs.openaiBaseUrl,
                  openaiModel: aiProviderPrefs.openaiModel,
                  geminiApiKey: sessionGeminiKey,
                  openaiApiKey: sessionOpenAiKey,
                  audioBase64: compactAudio.base64,
                  audioMimeType: compactAudio.mimeType,
                  musicMeta: {
                    title: safeTitle,
                    bpm: analysis.detectedBpm,
                    category: MUSIC_CATEGORY_MAP[categoryRes.category].label,
                    prompt: req.prompt.slice(0, 280),
                    lyrics: res.lyrics?.slice(0, 180),
                  },
                  energySections,
                },
                ctrlOpts,
              );

              let finalSkin = skinResp.skin;
              // Opt-in backdrop image generation (#9)
              if (aiProviderPrefs.enableImageGenForSkins && !controller.signal.aborted) {
                try {
                  const bgResp = await generateSkinBackdropImage(
                    {
                      prompt: `${safeTitle} · ${finalSkin.description}`,
                      skinName: finalSkin.name,
                      styleTag: finalSkin.styleTag,
                      palette: [finalSkin.ui.canvasBaseColor, finalSkin.ui.accentHex],
                      model: aiProviderPrefs.geminiImageModel,
                      userApiKey: sessionGeminiKey,
                    },
                    ctrlOpts,
                  );
                  const assetId = `bg-${Date.now()}-${Math.floor(Math.random() * 999)}`;
                  await saveSkinBackdropImage(assetId, bgResp.dataUrl, bgResp.mimeType);
                  finalSkin = sanitizeGameSkinPack(
                    {
                      ...finalSkin,
                      ui: {
                        ...finalSkin.ui,
                        backdropMode: 'image',
                        backdropUrl: bgResp.dataUrl,
                        backdropImageAssetId: assetId,
                        backdropImageMotion: 'ken-burns',
                      },
                    },
                    { id: finalSkin.id, author: finalSkin.author },
                  );
                } catch {
                  // Procedural skin remains intact
                }
              }

              handleAddCustomSkin(finalSkin);
              handleSelectSkin(finalSkin);
              matchedSkinId = finalSkin.id;
            } catch (skinErr) {
              if (isAbortError(skinErr)) throw skinErr;
            }
          }

          if (controller.signal.aborted) return;

          const maxPossibleScore = Math.max(2400, chart.tiles.length * 360);
          const newStage: StageConfig = {
            id: `lyria-${Date.now()}-${Math.floor(Math.random() * 999)}`,
            stageNumber: 99,
            title: safeTitle,
            subtitle: `AI 作曲 · ${analysis.detectedBpm} BPM · ${Math.round(analysis.durationSec)}s`,
            composerTag: `Lyria (${res.model})`,
            source: 'lyria',
            difficultyLabel: req.remixOfId
              ? `AI Remix · ${ratioScale}x`
              : `AI 原创 · ${ratioScale}x`,
            targetScore: Math.round(maxPossibleScore * 0.62),
            starThresholds: [
              Math.round(maxPossibleScore * 0.35),
              Math.round(maxPossibleScore * 0.62),
              Math.round(maxPossibleScore * 0.85),
            ],
            themeId: analysis.suggestedThemeId,
            defaultSkinId: matchedSkinId,
            ratioScale,
            bpm: analysis.detectedBpm,
            durationSec: analysis.durationSec,
            lyrics: res.lyrics,
            aiPrompt: req.prompt,
            remixOfId: req.remixOfId,
            chart,
            analysis,
            persistedOffline: true,
            category: categoryRes.category,
            categoryConfidence: categoryRes.confidence,
            categoryMethod: finalMethod,
            createdAt: Date.now(),
          };

          handleAdoptTrack(newStage, decoded.audioBuffer, decoded.rawBytes, res.mimeType, false);

          // Automatically compute and store song embedding vector locally
          void (async () => {
            try {
              const textToEmbed = buildSongEmbeddingText(newStage);
              const embRes = await embedTextWithGemini({
                text: textToEmbed,
                userApiKey: sessionGeminiKey,
              });
              saveSongEmbedding({
                stageId: newStage.id,
                vector: embRes.embedding,
                model: embRes.model,
                textPreview: textToEmbed.slice(0, 120),
                updatedAt: Date.now(),
              });
              logAppDebug(
                'embedding.song',
                `调用嵌入模型计算向量存入本地成功：「${newStage.title}」(${embRes.model}, ${embRes.dimensions}维)`,
              );
            } catch (embErr) {
              logAppDebug(
                'embedding.song',
                `自动计算歌曲嵌入向量跳过或失败：「${newStage.title}」- ${embErr instanceof Error ? embErr.message : String(embErr)}`,
              );
            }
          })();

          updateBgJob(jobId, {
            status: 'done',
            isSlow: false,
            resultStageId: newStage.id,
            resultStageTitle: newStage.title,
            stageNote: `已生成并存入曲库（${MUSIC_CATEGORY_MAP[categoryRes.category].label}${
              matchedSkinId ? ' · 已绑定动态皮肤' : ''
            }），点击即可演奏！`,
          });

          // Only auto-start immediately if player explicitly chose autoPlay AND is still idle on title/menus
          if (req.autoPlay && phase === 'title') {
            setSelectedStageId(newStage.id);
            setActiveTab('play');
            launchStage(newStage, decoded.audioBuffer);
          }
        } catch (err) {
          if (isAbortError(err) || controller.signal.aborted) {
            updateBgJob(jobId, {
              status: 'cancelled',
              isSlow: false,
              stageNote: '已提前结束生成任务。',
            });
          } else {
            logAppError('backgroundMusic', err);
            updateBgJob(jobId, {
              status: 'error',
              isSlow: false,
              error: err instanceof Error ? err.message : 'AI 音乐后台生成失败。',
              stageNote: '生成失败',
            });
          }
        } finally {
          bgJobAbortMapRef.current.delete(jobId);
        }
      })();
    },
    [
      sessionGeminiKey,
      sessionOpenAiKey,
      ratioScale,
      aiProviderPrefs,
      handleAddCustomSkin,
      handleSelectSkin,
      handleAdoptTrack,
      updateBgJob,
      phase,
      launchStage,
    ],
  );

  const handlePlayStageById = useCallback(
    (stageId: string) => {
      const target = stages.find((s) => s.id === stageId);
      if (!target) return;
      setSelectedStageId(target.id);
      setActiveTab('play');
      launchStage(target);
    },
    [stages, launchStage],
  );

  const handleFinishArcadeManual = useCallback(() => {
    const engine = engineRef.current;
    if (!engine || engine.mode !== 'arcade') return;
    const snap = engine.getSnapshot(engine.survivalSec);
    snap.outcome = 'victory';
    handleRunEnded(snap);
  }, [handleRunEnded]);

  const handleClearScoreRecords = useCallback(() => {
    clearScoreRecords();
    setScoreRecords([]);
    setStageBestScores({});
    setEndlessBestScores({});
  }, []);

  const handleTogglePause = useCallback(() => {
    setPhase((prev) => {
      if (prev === 'playing') {
        if (engineRef.current?.mode === 'arcade') {
          realtimeSessionRef.current?.pause();
        }
        audioPlayer.pauseTrack();
        const engine = engineRef.current;
        if (engine) {
          const t =
            engine.mode === 'endless' || engine.mode === 'arcade'
              ? engine.survivalSec
              : audioPlayer.getCurrentTimeSec();
          setHudSnapshot(engine.getSnapshot(t));
        }
        return 'paused';
      }
      if (prev === 'paused') {
        if (engineRef.current?.mode === 'arcade') {
          realtimeSessionRef.current?.play();
        }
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
    if (playMode === 'rogue') {
      startRogueRun();
    } else if (playMode === 'arcade') {
      startArcadeRealtimeRun();
    } else {
      launchStage(selectedStage);
    }
  }, [playMode, startRogueRun, startArcadeRealtimeRun, launchStage, selectedStage]);

  const handleReturnTitle = useCallback(() => {
    activeLaunchTokenRef.current += 1;
    cleanupArcadeRealtime();
    audioPlayer.stopTrack();
    engineRef.current = null;
    setArcadeLiveStage(null);
    setPhase('title');
  }, [cleanupArcadeRealtime]);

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
        onRequestNextPlaylistTrack={handleRequestNextPlaylistTrack}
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
              folders={folders}
              endlessSource={endlessSource}
              endlessOrder={endlessOrder}
              rogueBestDepth={rogueBestDepth}
              arcadeSubMode={arcadeSubMode}
              arcadeTimedSec={arcadeTimedSec}
              arcadeStyleId={arcadeStyleId}
              arcadeConnecting={arcadeConnecting}
              arcadeError={arcadeError}
              onChangeEndlessSource={setEndlessSource}
              onChangeEndlessOrder={setEndlessOrder}
              onChangeArcadeSubMode={setArcadeSubMode}
              onChangeArcadeTimedSec={setArcadeTimedSec}
              onChangeArcadeStyleId={setArcadeStyleId}
              onSelectStage={setSelectedStageId}
              onShuffleStages={handleShuffleStages}
              onChangeRatioScale={handleChangeRatioScale}
              onChangePlayMode={setPlayMode}
              onStartGame={() => {
                if (playMode === 'rogue') startRogueRun();
                else if (playMode === 'arcade') startArcadeRealtimeRun();
                else launchStage(selectedStage);
              }}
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
              customSkins={customSkins}
              folders={folders}
              playerProgress={playerProgress}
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
              onSetTrackFeedback={handleSetTrackFeedback}
              onUpdateTrackCategory={handleUpdateTrackCategory}
              onUpdateTrackDefaultSkin={handleUpdateTrackDefaultSkin}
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
              onOpenScoreHistory={() => setHistoryOpen(true)}
            />
          )}

          {activeTab === 'ai' && (
            <AiWorkshopView
              initialSubTab={aiSubTab}
              activeSkin={activeSkin}
              customSkins={customSkins}
              stages={stages}
              defaultRatioScale={ratioScale}
              aiProviderPrefs={aiProviderPrefs}
              userMusicPreference={userMusicPreference}
              onSaveUserMusicPreference={handleSaveUserMusicPreference}
              preferenceSyncing={preferenceSyncing}
              backgroundMusicJobs={backgroundMusicJobs}
              onStartBackgroundMusicGeneration={handleStartBackgroundMusicGeneration}
              onCancelBackgroundMusicJob={handleCancelBackgroundMusicJob}
              onDismissBackgroundMusicJob={handleDismissBackgroundMusicJob}
              onPlayStageById={handlePlayStageById}
              sessionGeminiKey={sessionGeminiKey}
              sessionOpenAiKey={sessionOpenAiKey}
              hasAndroidGeminiKey={androidGeminiStatus.hasSavedKey}
              hasAndroidOpenAiKey={androidOpenAiStatus.hasSavedKey}
              envGeminiConfigured={envGeminiConfigured}
              onSelectSkin={handleSelectSkin}
              onResetToTheme={handleResetToTheme}
              onAddCustomSkin={handleAddCustomSkin}
              onDeleteCustomSkin={handleDeleteCustomSkin}
              onResolveTrackAudioBuffer={resolveStageAudioBuffer}
              onGoToSettings={() => setActiveTab('settings')}
            />
          )}

          {activeTab === 'settings' && (
            <SettingsView
              skin={activeSkin}
              aiProviderPrefs={aiProviderPrefs}
              onChangeAiProviderPrefs={handleChangeAiProviderPrefs}
              userMusicPreference={userMusicPreference}
              onSaveUserMusicPreference={handleSaveUserMusicPreference}
              preferenceSyncing={preferenceSyncing}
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
              updateResult={updateResult}
              onUpdateCheckResult={setUpdateResult}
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

      {/* Non-blocking Floating Background AI Music Notification Banner (#2 & #12) */}
      {backgroundMusicJobs.length > 0 && (
        <div
          className={`fixed left-3 right-3 sm:left-auto sm:right-5 sm:w-96 z-30 pointer-events-none space-y-2 ${
            phase === 'title' ? 'bottom-20' : 'top-20 sm:top-24'
          }`}
          data-testid="floating-bg-music-jobs"
        >
          {backgroundMusicJobs.slice(0, 2).map((job) => {
            const isRunning =
              job.status === 'generating' ||
              job.status === 'decoding' ||
              job.status === 'skinning';
            if (phase === 'playing' && !isRunning && job.status !== 'done') return null;
            return (
              <div
                key={job.id}
                className="skin-panel p-2.5 sm:p-3 pointer-events-auto shadow-xl text-xs space-y-1.5"
                style={{
                  borderColor:
                    job.status === 'done'
                      ? '#22c55e'
                      : job.status === 'error'
                        ? '#ef4444'
                        : job.isSlow
                          ? '#f59e0b'
                          : activeSkin.ui.accentHex,
                }}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    {isRunning ? (
                      <Loader2 className="w-4 h-4 animate-spin shrink-0" style={{ color: activeSkin.ui.accentHex }} />
                    ) : job.status === 'done' ? (
                      <CheckCircle2 className="w-4 h-4 shrink-0" style={{ color: '#22c55e' }} />
                    ) : job.status === 'error' ? (
                      <AlertTriangle className="w-4 h-4 shrink-0" style={{ color: '#f87171' }} />
                    ) : (
                      <Music2 className="w-4 h-4 shrink-0" style={{ color: activeSkin.ui.textMuted }} />
                    )}
                    <span className="font-bold truncate" style={{ color: activeSkin.ui.textPrimary }}>
                      {job.status === 'done' ? `创作完成：${job.title}` : `后台作曲：${job.title}`}
                    </span>
                    {isRunning && (
                      <span className="font-mono-num text-[10px]" style={{ color: activeSkin.ui.textMuted }}>
                        {job.elapsedSec}s
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    {isRunning ? (
                      <button
                        type="button"
                        onClick={() => handleCancelBackgroundMusicJob(job.id)}
                        className="skin-btn h-7 px-2 text-[11px] font-bold cursor-pointer"
                        style={{ borderColor: activeSkin.ui.dangerHex, color: activeSkin.ui.dangerHex }}
                      >
                        提前结束
                      </button>
                    ) : (
                      <>
                        {job.status === 'done' && job.resultStageId && phase === 'title' && (
                          <button
                            type="button"
                            onClick={() => {
                              handlePlayStageById(job.resultStageId!);
                              handleDismissBackgroundMusicJob(job.id);
                            }}
                            className="skin-accent-btn h-7 px-2.5 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Play className="w-3 h-3 fill-current" />
                            <span>演奏</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleDismissBackgroundMusicJob(job.id)}
                          aria-label="关闭通知"
                          className="p-1 cursor-pointer opacity-75 hover:opacity-100"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </>
                    )}
                  </div>
                </div>

                <div className="text-[11px] line-clamp-2" style={{ color: activeSkin.ui.textMuted }}>
                  {job.error || job.stageNote}
                </div>

                {isRunning && job.isSlow && (
                  <div className="text-[10.5px] flex items-center gap-1" style={{ color: '#fbbf24' }}>
                    <AlertTriangle className="w-3 h-3 shrink-0" />
                    <span>模型响应较慢，可继续操作或点击“提前结束”。</span>
                  </div>
                )}
              </div>
            );
          })}
        </div>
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
          onFinishArcade={playMode === 'arcade' ? handleFinishArcadeManual : undefined}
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
        rogueState={rogueState}
        rogueGeneratingBranch={rogueGeneratingBranch}
        rogueBranchNote={rogueBranchNote}
        rogueBranchError={rogueBranchError}
        rogueBranchSlow={rogueBranchSlow}
        arcadeSavedTrackTitle={arcadeSavedTrackTitle}
        onRogueChooseBranch={(ch) => void handleRogueChooseBranch(ch)}
        onCancelRogueBranch={handleCancelRogueBranch}
        onRogueContinueLocal={handleRogueContinueLocal}
        onSetTrackFeedback={handleSetTrackFeedback}
        onFinishArcade={playMode === 'arcade' ? handleFinishArcadeManual : undefined}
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
