import { createDefaultPlayerProgress } from '../game/engagement';
import { sanitizeGameSkinPack, type GameSkinPack } from '../game/skinEngine';
import type {
  AiStyleProviderPrefs,
  MusicCategoryId,
  MusicFolder,
  PlayMode,
  PlayerProgress,
  ScoreRecord,
  StageConfig,
} from '../game/types';

const STAGE_BEST_KEY = 'rhythm_tiles_best_scores_v1';
const ENDLESS_BEST_KEY = 'rhythm_tiles_endless_best_scores_v1';
const SCORE_RECORDS_KEY = 'rhythm_tiles_score_records_v1';
const FOLDERS_KEY = 'rhythm_tiles_music_folders_v1';
const TRACK_META_OVERRIDES_KEY = 'rhythm_tiles_track_meta_overrides_v1';
const CUSTOM_SKINS_KEY = 'rhythm_tiles_custom_skins_v1';
const ACTIVE_SKIN_ID_KEY = 'rhythm_tiles_active_skin_id_v1';
const AI_PROVIDER_PREFS_KEY = 'rhythm_tiles_ai_provider_prefs_v1';
const PLAYER_PROGRESS_KEY = 'rhythm_tiles_player_progress_v1';
const ROGUE_BEST_DEPTH_KEY = 'rhythm_tiles_rogue_best_depth_v1';
const MAX_SCORE_RECORDS = 120;

const DB_NAME = 'rhythm_tiles_offline_db';
const DB_VERSION = 1;
const TRACKS_STORE = 'custom_tracks';

export interface PersistedCustomTrack {
  id: string;
  stage: StageConfig;
  audioBytes: ArrayBuffer;
  mimeType: string;
  createdAt: number;
}

export interface TrackMetaOverride {
  title?: string;
  favorite?: boolean;
  folderIds?: string[];
  defaultSkinId?: string | null;
  category?: MusicCategoryId;
  categoryConfidence?: number;
  categoryMethod?: 'gemini-decision-1' | 'acoustic-lite' | 'manual';
}

function safeLocalStorage(): Storage | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }
  } catch {
    // Ignore storage unavailability
  }
  return null;
}

export function loadBestScores(mode: PlayMode = 'stage'): Record<string, number> {
  const storage = safeLocalStorage();
  if (!storage) return {};
  try {
    const key = mode === 'endless' ? ENDLESS_BEST_KEY : STAGE_BEST_KEY;
    const raw = storage.getItem(key);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, number>) : {};
  } catch {
    return {};
  }
}

export function saveBestScore(
  stageId: string,
  score: number,
  mode: PlayMode = 'stage',
): { map: Record<string, number>; isNewBest: boolean } {
  const prev = loadBestScores(mode);
  const prevScore = prev[stageId] ?? 0;
  const isNewBest = score > prevScore && score > 0;
  const next = { ...prev, [stageId]: Math.max(prevScore, score) };
  const storage = safeLocalStorage();
  if (storage) {
    try {
      const key = mode === 'endless' ? ENDLESS_BEST_KEY : STAGE_BEST_KEY;
      storage.setItem(key, JSON.stringify(next));
    } catch {
      // Ignore quota errors
    }
  }
  return { map: next, isNewBest };
}

export function loadScoreRecords(): ScoreRecord[] {
  const storage = safeLocalStorage();
  if (!storage) return [];
  try {
    const raw = storage.getItem(SCORE_RECORDS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? (parsed as ScoreRecord[]) : [];
  } catch {
    return [];
  }
}

export function appendScoreRecord(record: ScoreRecord): ScoreRecord[] {
  const prev = loadScoreRecords();
  const next = [record, ...prev].slice(0, MAX_SCORE_RECORDS);
  const storage = safeLocalStorage();
  if (storage) {
    try {
      storage.setItem(SCORE_RECORDS_KEY, JSON.stringify(next));
    } catch {
      // Ignore quota errors
    }
  }
  return next;
}

export function clearScoreRecords(): void {
  const storage = safeLocalStorage();
  if (!storage) return;
  try {
    storage.removeItem(SCORE_RECORDS_KEY);
    storage.removeItem(STAGE_BEST_KEY);
    storage.removeItem(ENDLESS_BEST_KEY);
  } catch {
    // Ignore errors
  }
}

// --- Custom Music Folders ---

export function loadMusicFolders(): MusicFolder[] {
  const storage = safeLocalStorage();
  if (!storage) return [];
  try {
    const raw = storage.getItem(FOLDERS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? (parsed as MusicFolder[]) : [];
  } catch {
    return [];
  }
}

export function saveMusicFolders(folders: MusicFolder[]): void {
  const storage = safeLocalStorage();
  if (!storage) return;
  try {
    storage.setItem(FOLDERS_KEY, JSON.stringify(folders.slice(0, 40)));
  } catch {
    // Ignore quota errors
  }
}

// --- Track Metadata Overrides (applies to builtin tracks too) ---

export function loadTrackMetaOverrides(): Record<string, TrackMetaOverride> {
  const storage = safeLocalStorage();
  if (!storage) return {};
  try {
    const raw = storage.getItem(TRACK_META_OVERRIDES_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    return parsed && typeof parsed === 'object'
      ? (parsed as Record<string, TrackMetaOverride>)
      : {};
  } catch {
    return {};
  }
}

export function saveTrackMetaOverrides(map: Record<string, TrackMetaOverride>): void {
  const storage = safeLocalStorage();
  if (!storage) return;
  try {
    storage.setItem(TRACK_META_OVERRIDES_KEY, JSON.stringify(map));
  } catch {
    // Ignore quota errors
  }
}

// --- Dynamic AI Skins ---

export function loadCustomSkins(): GameSkinPack[] {
  const storage = safeLocalStorage();
  if (!storage) return [];
  try {
    const raw = storage.getItem(CUSTOM_SKINS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map((item) => sanitizeGameSkinPack(item))
      .slice(0, 24);
  } catch {
    return [];
  }
}

export function saveCustomSkins(skins: GameSkinPack[]): void {
  const storage = safeLocalStorage();
  if (!storage) return;
  try {
    storage.setItem(CUSTOM_SKINS_KEY, JSON.stringify(skins.slice(0, 24)));
  } catch {
    // Ignore quota errors
  }
}

export function loadActiveSkinId(): string | null {
  const storage = safeLocalStorage();
  if (!storage) return null;
  try {
    return storage.getItem(ACTIVE_SKIN_ID_KEY) || null;
  } catch {
    return null;
  }
}

export function saveActiveSkinId(skinId: string | null): void {
  const storage = safeLocalStorage();
  if (!storage) return;
  try {
    if (!skinId) storage.removeItem(ACTIVE_SKIN_ID_KEY);
    else storage.setItem(ACTIVE_SKIN_ID_KEY, skinId);
  } catch {
    // Ignore errors
  }
}

// --- Non-Secret AI Style Provider Preferences (NEVER stores API keys!) ---

export const DEFAULT_AI_PROVIDER_PREFS: AiStyleProviderPrefs = {
  provider: 'gemini',
  geminiModel: 'gemini-4-hydrogen',
  openaiBaseUrl: 'https://api.openai.com/v1',
  openaiModel: 'gpt-4o-mini',
};

const VALID_GEMINI_SKIN_MODELS = new Set([
  'gemini-4-hydrogen',
  'gemini-3.1-flash-lite',
  'gemini-3.5-flash-lite',
  'gemini-4-neon',
]);

export function loadAiProviderPrefs(): AiStyleProviderPrefs {
  const storage = safeLocalStorage();
  if (!storage) return { ...DEFAULT_AI_PROVIDER_PREFS };
  try {
    const raw = storage.getItem(AI_PROVIDER_PREFS_KEY);
    if (!raw) return { ...DEFAULT_AI_PROVIDER_PREFS };
    const parsed = JSON.parse(raw) as Partial<AiStyleProviderPrefs>;
    const savedModel = typeof parsed.geminiModel === 'string' ? parsed.geminiModel.trim() : '';
    return {
      provider: parsed.provider === 'openai' ? 'openai' : 'gemini',
      geminiModel: VALID_GEMINI_SKIN_MODELS.has(savedModel)
        ? savedModel
        : DEFAULT_AI_PROVIDER_PREFS.geminiModel,
      openaiBaseUrl:
        typeof parsed.openaiBaseUrl === 'string' && parsed.openaiBaseUrl.trim()
          ? parsed.openaiBaseUrl.trim()
          : DEFAULT_AI_PROVIDER_PREFS.openaiBaseUrl,
      openaiModel:
        typeof parsed.openaiModel === 'string' && parsed.openaiModel.trim()
          ? parsed.openaiModel.trim()
          : DEFAULT_AI_PROVIDER_PREFS.openaiModel,
    };
  } catch {
    return { ...DEFAULT_AI_PROVIDER_PREFS };
  }
}

export function saveAiProviderPrefs(prefs: AiStyleProviderPrefs): void {
  const storage = safeLocalStorage();
  if (!storage) return;
  try {
    // Persist ONLY non-secret endpoint/model choices — NEVER API keys
    storage.setItem(
      AI_PROVIDER_PREFS_KEY,
      JSON.stringify({
        provider: prefs.provider,
        geminiModel: prefs.geminiModel,
        openaiBaseUrl: prefs.openaiBaseUrl,
        openaiModel: prefs.openaiModel,
      }),
    );
  } catch {
    // Ignore quota errors
  }
}

// --- Player Engagement Progress ---

export function loadPlayerProgress(): PlayerProgress {
  const storage = safeLocalStorage();
  if (!storage) return createDefaultPlayerProgress();
  try {
    const raw = storage.getItem(PLAYER_PROGRESS_KEY);
    if (!raw) return createDefaultPlayerProgress();
    const parsed = JSON.parse(raw) as Partial<PlayerProgress>;
    const defaults = createDefaultPlayerProgress();
    return {
      totalPlays: typeof parsed.totalPlays === 'number' ? parsed.totalPlays : defaults.totalPlays,
      dailyStreak: typeof parsed.dailyStreak === 'number' ? parsed.dailyStreak : defaults.dailyStreak,
      lastPlayedDate: typeof parsed.lastPlayedDate === 'string' ? parsed.lastPlayedDate : null,
      completedDailyDates: Array.isArray(parsed.completedDailyDates)
        ? parsed.completedDailyDates.filter((d): d is string => typeof d === 'string')
        : [],
      unlockedAchievements: Array.isArray(parsed.unlockedAchievements)
        ? parsed.unlockedAchievements
        : [],
      totalFeversTriggered:
        typeof parsed.totalFeversTriggered === 'number' ? parsed.totalFeversTriggered : 0,
    };
  } catch {
    return createDefaultPlayerProgress();
  }
}

export function savePlayerProgress(progress: PlayerProgress): void {
  const storage = safeLocalStorage();
  if (!storage) return;
  try {
    storage.setItem(PLAYER_PROGRESS_KEY, JSON.stringify(progress));
  } catch {
    // Ignore quota errors
  }
}

export function loadRogueBestDepth(): number {
  const storage = safeLocalStorage();
  if (!storage) return 0;
  try {
    const raw = storage.getItem(ROGUE_BEST_DEPTH_KEY);
    const num = raw ? Number(raw) : 0;
    return Number.isFinite(num) && num > 0 ? Math.floor(num) : 0;
  } catch {
    return 0;
  }
}

export function saveRogueBestDepth(depth: number): number {
  const prev = loadRogueBestDepth();
  const next = Math.max(prev, Math.max(0, Math.floor(depth)));
  const storage = safeLocalStorage();
  if (storage) {
    try {
      storage.setItem(ROGUE_BEST_DEPTH_KEY, String(next));
    } catch {
      // Ignore quota errors
    }
  }
  return next;
}

// --- IndexedDB Offline Custom & Remix Track Store ---

function openTracksDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(TRACKS_STORE)) {
          db.createObjectStore(TRACKS_STORE, { keyPath: 'id' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function savePersistedCustomTrack(
  stage: StageConfig,
  audioBytes: ArrayBuffer,
  mimeType: string,
): Promise<boolean> {
  const db = await openTracksDb();
  if (!db) return false;
  const clonedBytes = audioBytes.slice(0);
  const record: PersistedCustomTrack = {
    id: stage.id,
    stage: {
      ...stage,
      audioDataUrl: undefined,
      persistedOffline: true,
    },
    audioBytes: clonedBytes,
    mimeType: mimeType || 'audio/mpeg',
    createdAt: stage.createdAt ?? Date.now(),
  };

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(TRACKS_STORE, 'readwrite');
      tx.objectStore(TRACKS_STORE).put(record);
      tx.oncomplete = () => {
        db.close();
        resolve(true);
      };
      tx.onerror = () => {
        db.close();
        resolve(false);
      };
    } catch {
      db.close();
      resolve(false);
    }
  });
}

export async function getPersistedCustomTrack(
  stageId: string,
): Promise<PersistedCustomTrack | null> {
  const db = await openTracksDb();
  if (!db) return null;

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(TRACKS_STORE, 'readonly');
      const req = tx.objectStore(TRACKS_STORE).get(stageId);
      req.onsuccess = () => {
        db.close();
        resolve((req.result as PersistedCustomTrack | undefined) ?? null);
      };
      req.onerror = () => {
        db.close();
        resolve(null);
      };
    } catch {
      db.close();
      resolve(null);
    }
  });
}

export async function updatePersistedCustomTrackMeta(stage: StageConfig): Promise<void> {
  if (stage.source === 'builtin' && !stage.remixOfId) return;
  const db = await openTracksDb();
  if (!db) return;

  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(TRACKS_STORE, 'readwrite');
      const store = tx.objectStore(TRACKS_STORE);
      const getReq = store.get(stage.id);
      getReq.onsuccess = () => {
        const existing = getReq.result as PersistedCustomTrack | undefined;
        if (existing) {
          store.put({
            ...existing,
            stage: {
              ...stage,
              audioDataUrl: undefined,
              persistedOffline: true,
            },
          });
        }
      };
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    } catch {
      db.close();
      resolve();
    }
  });
}

export async function loadPersistedCustomTracks(): Promise<PersistedCustomTrack[]> {
  const db = await openTracksDb();
  if (!db) return [];

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(TRACKS_STORE, 'readonly');
      const req = tx.objectStore(TRACKS_STORE).getAll();
      req.onsuccess = () => {
        const list = (req.result as PersistedCustomTrack[]) || [];
        list.sort((a, b) => a.createdAt - b.createdAt);
        db.close();
        resolve(list);
      };
      req.onerror = () => {
        db.close();
        resolve([]);
      };
    } catch {
      db.close();
      resolve([]);
    }
  });
}

export async function deletePersistedCustomTrack(stageId: string): Promise<void> {
  const db = await openTracksDb();
  if (!db) return;

  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(TRACKS_STORE, 'readwrite');
      tx.objectStore(TRACKS_STORE).delete(stageId);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    } catch {
      db.close();
      resolve();
    }
  });
}

export function triggerFileDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}
