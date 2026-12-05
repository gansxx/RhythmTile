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
  UserMusicPreference,
} from '../game/types';

const STAGE_BEST_KEY = 'rhythm_tiles_best_scores_v1';
const ENDLESS_BEST_KEY = 'rhythm_tiles_endless_best_scores_v1';
const SCORE_RECORDS_KEY = 'rhythm_tiles_score_records_v1';
const FOLDERS_KEY = 'rhythm_tiles_music_folders_v1';
const TRACK_META_OVERRIDES_KEY = 'rhythm_tiles_track_meta_overrides_v1';
const CUSTOM_SKINS_KEY = 'rhythm_tiles_custom_skins_v1';
const ACTIVE_SKIN_ID_KEY = 'rhythm_tiles_active_skin_id_v1';
const AI_PROVIDER_PREFS_KEY = 'rhythm_tiles_ai_provider_prefs_v1';
const USER_MUSIC_PREF_KEY = 'rhythm_tiles_user_music_pref_v1';
const PLAYER_PROGRESS_KEY = 'rhythm_tiles_player_progress_v1';
const ROGUE_BEST_DEPTH_KEY = 'rhythm_tiles_rogue_best_depth_v1';
const MAX_SCORE_RECORDS = 120;

const DB_NAME = 'rhythm_tiles_offline_db';
const DB_VERSION = 2;
const TRACKS_STORE = 'custom_tracks';
const SKIN_BACKDROPS_STORE = 'skin_backdrops';

export interface PersistedSkinBackdrop {
  id: string;
  dataUrl: string;
  mimeType: string;
  createdAt: number;
}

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
  feedback?: 'like' | 'dislike' | null;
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
    // Strip large inline data-URI backdrops when an IndexedDB backdropImageAssetId exists
    // so localStorage never overflows the ~5MB quota.
    const compactSkins = skins.slice(0, 24).map((skin) => {
      if (
        skin.ui.backdropImageAssetId &&
        typeof skin.ui.backdropUrl === 'string' &&
        skin.ui.backdropUrl.startsWith('data:image/')
      ) {
        return {
          ...skin,
          ui: {
            ...skin.ui,
            backdropUrl: undefined,
          },
        };
      }
      return skin;
    });
    storage.setItem(CUSTOM_SKINS_KEY, JSON.stringify(compactSkins));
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
  enableImageGenForSkins: false,
  geminiImageModel: 'gemini-nano-banana-2.1',
};

const VALID_GEMINI_SKIN_MODELS = new Set([
  'gemini-4-hydrogen',
  'gemini-3.1-flash-lite',
  'gemini-3.5-flash-lite',
  'gemini-4-neon',
]);

const VALID_GEMINI_IMAGE_MODELS = new Set([
  'gemini-nano-banana-2.1',
  'gemini-3.1-flash-image',
]);

export function loadAiProviderPrefs(): AiStyleProviderPrefs {
  const storage = safeLocalStorage();
  if (!storage) return { ...DEFAULT_AI_PROVIDER_PREFS };
  try {
    const raw = storage.getItem(AI_PROVIDER_PREFS_KEY);
    if (!raw) return { ...DEFAULT_AI_PROVIDER_PREFS };
    const parsed = JSON.parse(raw) as Partial<AiStyleProviderPrefs>;
    const savedModel = typeof parsed.geminiModel === 'string' ? parsed.geminiModel.trim() : '';
    const savedImgModel =
      typeof parsed.geminiImageModel === 'string' ? parsed.geminiImageModel.trim() : '';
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
      enableImageGenForSkins: Boolean(parsed.enableImageGenForSkins ?? false),
      geminiImageModel: VALID_GEMINI_IMAGE_MODELS.has(savedImgModel)
        ? (savedImgModel as AiStyleProviderPrefs['geminiImageModel'])
        : DEFAULT_AI_PROVIDER_PREFS.geminiImageModel,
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
        enableImageGenForSkins: Boolean(prefs.enableImageGenForSkins),
        geminiImageModel: VALID_GEMINI_IMAGE_MODELS.has(prefs.geminiImageModel)
          ? prefs.geminiImageModel
          : DEFAULT_AI_PROVIDER_PREFS.geminiImageModel,
      }),
    );
  } catch {
    // Ignore quota errors
  }
}

// --- Visible & Editable AI User Music Preference Profile ---

export const DEFAULT_USER_MUSIC_PREFERENCE: UserMusicPreference = {
  summary: '',
  likedKeywords: [],
  dislikedKeywords: [],
  autoInjectToPrompts: true,
  updatedAt: 0,
  lastUpdatedBy: 'manual',
};

export function loadUserMusicPreference(): UserMusicPreference {
  const storage = safeLocalStorage();
  if (!storage) return { ...DEFAULT_USER_MUSIC_PREFERENCE };
  try {
    const raw = storage.getItem(USER_MUSIC_PREF_KEY);
    if (!raw) return { ...DEFAULT_USER_MUSIC_PREFERENCE };
    const parsed = JSON.parse(raw) as Partial<UserMusicPreference>;
    return {
      summary: typeof parsed.summary === 'string' ? parsed.summary.slice(0, 600) : '',
      likedKeywords: Array.isArray(parsed.likedKeywords)
        ? parsed.likedKeywords
            .filter((k): k is string => typeof k === 'string' && k.trim().length > 0)
            .slice(0, 16)
        : [],
      dislikedKeywords: Array.isArray(parsed.dislikedKeywords)
        ? parsed.dislikedKeywords
            .filter((k): k is string => typeof k === 'string' && k.trim().length > 0)
            .slice(0, 16)
        : [],
      autoInjectToPrompts:
        typeof parsed.autoInjectToPrompts === 'boolean' ? parsed.autoInjectToPrompts : true,
      updatedAt: typeof parsed.updatedAt === 'number' ? parsed.updatedAt : 0,
      lastUpdatedBy: parsed.lastUpdatedBy === 'ai' ? 'ai' : 'manual',
    };
  } catch {
    return { ...DEFAULT_USER_MUSIC_PREFERENCE };
  }
}

export function saveUserMusicPreference(pref: UserMusicPreference): UserMusicPreference {
  const normalized: UserMusicPreference = {
    summary: pref.summary.trim().slice(0, 600),
    likedKeywords: pref.likedKeywords.map((k) => k.trim()).filter(Boolean).slice(0, 16),
    dislikedKeywords: pref.dislikedKeywords.map((k) => k.trim()).filter(Boolean).slice(0, 16),
    autoInjectToPrompts: Boolean(pref.autoInjectToPrompts),
    updatedAt: pref.updatedAt || Date.now(),
    lastUpdatedBy: pref.lastUpdatedBy === 'ai' ? 'ai' : 'manual',
  };
  const storage = safeLocalStorage();
  if (storage) {
    try {
      storage.setItem(USER_MUSIC_PREF_KEY, JSON.stringify(normalized));
    } catch {
      // Ignore quota errors
    }
  }
  return normalized;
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
        if (!db.objectStoreNames.contains(SKIN_BACKDROPS_STORE)) {
          db.createObjectStore(SKIN_BACKDROPS_STORE, { keyPath: 'id' });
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

export async function saveSkinBackdropImage(
  id: string,
  dataUrl: string,
  mimeType: string,
): Promise<boolean> {
  const db = await openTracksDb();
  if (!db) return false;
  const record: PersistedSkinBackdrop = {
    id,
    dataUrl,
    mimeType,
    createdAt: Date.now(),
  };
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(SKIN_BACKDROPS_STORE, 'readwrite');
      tx.objectStore(SKIN_BACKDROPS_STORE).put(record);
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

export async function loadAllSkinBackdropImages(): Promise<Record<string, PersistedSkinBackdrop>> {
  const db = await openTracksDb();
  if (!db) return {};
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(SKIN_BACKDROPS_STORE, 'readonly');
      const req = tx.objectStore(SKIN_BACKDROPS_STORE).getAll();
      req.onsuccess = () => {
        const rows = (req.result as PersistedSkinBackdrop[]) || [];
        const map: Record<string, PersistedSkinBackdrop> = {};
        for (const r of rows) {
          if (r?.id && r?.dataUrl) map[r.id] = r;
        }
        db.close();
        resolve(map);
      };
      req.onerror = () => {
        db.close();
        resolve({});
      };
    } catch {
      db.close();
      resolve({});
    }
  });
}

export async function deleteSkinBackdropImage(id: string): Promise<void> {
  const db = await openTracksDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(SKIN_BACKDROPS_STORE, 'readwrite');
      tx.objectStore(SKIN_BACKDROPS_STORE).delete(id);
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

export function exportTextFileCrossPlatform(
  filename: string,
  content: string,
  mimeType = 'text/plain;charset=utf-8',
): 'native-share' | 'download' {
  const win = typeof window !== 'undefined'
    ? (window as unknown as {
        RhythmAndroidBridge?: {
          isNativeAndroid?: () => boolean;
          shareTextExport?: (fn: string, body: string) => boolean;
        };
      })
    : undefined;
  const bridge = win?.RhythmAndroidBridge;
  if (bridge?.isNativeAndroid?.() && typeof bridge.shareTextExport === 'function') {
    const ok = bridge.shareTextExport(filename, content);
    if (ok) return 'native-share';
  }
  triggerFileDownload(new Blob([content], { type: mimeType }), filename);
  return 'download';
}

// --- Song Embedding Vector Local Store ---

const SONG_EMBEDDINGS_KEY = 'rhythm_tiles_song_embeddings_v1';

export interface SongEmbeddingRecord {
  stageId: string;
  vector: number[];
  model: string;
  textPreview: string;
  updatedAt: number;
}

export function buildSongEmbeddingText(stage: StageConfig): string {
  const parts = [
    `曲名: ${stage.title}`,
    stage.subtitle ? `简介: ${stage.subtitle}` : '',
    stage.category ? `分类: ${stage.category}` : '',
    `BPM: ${stage.bpm}`,
    stage.composerTag ? `来源: ${stage.composerTag}` : '',
    stage.aiPrompt ? `创作提示词: ${stage.aiPrompt.slice(0, 600)}` : '',
    stage.lyrics ? `歌词: ${stage.lyrics.slice(0, 600)}` : '',
  ].filter(Boolean);
  return parts.join('\n').slice(0, 2000);
}

export function loadSongEmbeddings(): Record<string, SongEmbeddingRecord> {
  const storage = safeLocalStorage();
  if (!storage) return {};
  try {
    const raw = storage.getItem(SONG_EMBEDDINGS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, SongEmbeddingRecord>) : {};
  } catch {
    return {};
  }
}

export function saveSongEmbedding(record: SongEmbeddingRecord): Record<string, SongEmbeddingRecord> {
  const prev = loadSongEmbeddings();
  const next = { ...prev, [record.stageId]: record };
  const storage = safeLocalStorage();
  if (storage) {
    try {
      storage.setItem(SONG_EMBEDDINGS_KEY, JSON.stringify(next));
    } catch {
      // Ignore quota errors
    }
  }
  return next;
}

export function deleteSongEmbedding(stageId: string): void {
  const prev = loadSongEmbeddings();
  if (!(stageId in prev)) return;
  const next = { ...prev };
  delete next[stageId];
  const storage = safeLocalStorage();
  if (storage) {
    try {
      storage.setItem(SONG_EMBEDDINGS_KEY, JSON.stringify(next));
    } catch {
      // Ignore quota errors
    }
  }
}

export function cosineSimilarity(a: number[], b: number[]): number {
  const len = Math.min(a.length, b.length);
  if (len === 0) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < len; i += 1) {
    const va = a[i];
    const vb = b[i];
    dot += va * vb;
    normA += va * va;
    normB += vb * vb;
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  return denom > 0 ? dot / denom : 0;
}
