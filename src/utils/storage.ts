import type { PlayMode, ScoreRecord, StageConfig } from '../game/types';

const STAGE_BEST_KEY = 'rhythm_tiles_best_scores_v1';
const ENDLESS_BEST_KEY = 'rhythm_tiles_endless_best_scores_v1';
const SCORE_RECORDS_KEY = 'rhythm_tiles_score_records_v1';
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
  // Clone bytes to avoid detached buffer errors
  const clonedBytes = audioBytes.slice(0);
  const record: PersistedCustomTrack = {
    id: stage.id,
    stage: {
      ...stage,
      audioDataUrl: undefined, // Keep binary in audioBytes instead of duplicating base64
      persistedOffline: true,
    },
    audioBytes: clonedBytes,
    mimeType: mimeType || 'audio/mpeg',
    createdAt: Date.now(),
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

export async function updatePersistedCustomTrackMeta(stage: StageConfig): Promise<void> {
  if (stage.source === 'builtin') return;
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
