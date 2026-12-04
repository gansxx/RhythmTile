export type ThemeId =
  | 'ink-nocturne'
  | 'amber-dusk'
  | 'obsidian-pulse'
  | 'cerulean-glass'
  | 'sakura-mist'
  | 'bamboo-rain'
  | 'crimson-opera'
  | 'aurora-fjord';

export type PlayMode = 'stage' | 'endless' | 'rogue' | 'arcade';

export type EndlessRotationSource =
  | { type: 'single' }
  | { type: 'all' }
  | { type: 'favorites' }
  | { type: 'folder'; folderId: string };

export type EndlessRotationOrder = 'sequential' | 'shuffle';

export type ArcadeSubMode = 'survival' | 'timed';

export type ArcadeTimedDurationSec = 120 | 180 | 300;

export type GamePhase = 'title' | 'playing' | 'paused' | 'victory' | 'gameover';

export type TileKind = 'tap' | 'hold' | 'chord';

export type BeatRatioKey = '1/4' | '1/3' | '1/2' | '2/3' | '1' | '3/2' | '2';

export type RatioScalePreset = 0.75 | 1.0 | 1.25 | 1.5;

export interface AudioOnset {
  timeSec: number;
  strength: number; // 0..1 normalized onset flux
}

export interface EnergySection {
  index: number;
  startSec: number;
  endSec: number;
  meanEnergy: number; // 0..1 normalized RMS energy
  onsetDensity: number; // onsets per beat
  intensity: 'calm' | 'groove' | 'chorus' | 'drop';
}

export interface AudioFeatures {
  bpm: number;
  beatDurationSec: number;
  durationSec: number;
  brightness: number; // 0..1 normalized spectral brightness / ZCR
  bassRatio: number; // 0..1 low-frequency energy proportion
  dynamicRange: number; // 0..1 contrast between quiet and loud frames
  averageEnergy: number; // 0..1 overall RMS
  onsetDensity: number; // average onsets per beat
}

export interface AudioAnalysisResult {
  durationSec: number;
  detectedBpm: number;
  beatDurationSec: number;
  firstBeatOffsetSec: number;
  onsets: AudioOnset[];
  sections: EnergySection[];
  features: AudioFeatures;
  suggestedThemeId: ThemeId;
}

export interface RhythmTile {
  id: string;
  lane: number; // 0..3
  timeSec: number; // when tile bottom reaches judgment line
  durationSec: number; // 0 for tap/chord, > 0 for hold tiles
  kind: TileKind;
  ratioKey: BeatRatioKey;
  ratioToBeat: number; // rational multiple of base beat duration B
  moduleIndex: number;
  chordGroupId?: string;
}

export interface RhythmModule {
  index: number;
  name: string;
  intensity: 'calm' | 'groove' | 'chorus' | 'drop';
  startSec: number;
  endSec: number;
  dominantRatios: BeatRatioKey[];
  ratioSignatureLabel: string; // e.g. "2:1 / 3:2 长音" or "1:2 / 1:4 疾走"
  tileCount: number;
  meanEnergy: number;
  speedMultiplier: number; // proportional section density/speed multiplier relative to base tempo
  onsetFrequencyHz: number; // detected musical onset frequency in this section
  tilesPerSecond: number; // resulting tile spawn density (tiles/sec)
}

export interface RhythmRatioMetrics {
  baseBpm: number;
  beatDurationSec: number;
  beatFrequencyHz: number;
  onsetFrequencyHz: number;
  ratioScale: RatioScalePreset;
  totalTiles: number;
  holdTileCount: number;
  chordPairCount: number;
  ratioHistogram: Record<BeatRatioKey, number>;
  uniqueRatiosUsed: number;
  averageTilesPerBeat: number;
  maxTilesPerSecond: number;
  nonUniformityScore: number; // 0 = uniform 1-beat-1-tile, >0.3 = rich proportional rhythm
  beatLockRatio: number; // 0..1 fraction of inter-onset intervals locked to rational beat ratios
}

export interface GeneratedRhythmChart {
  bpm: number;
  beatDurationSec: number;
  durationSec: number;
  leadInSec: number;
  scrollSeconds: number; // time for a tile to travel from top of track to judgment line
  tiles: RhythmTile[];
  modules: RhythmModule[];
  metrics: RhythmRatioMetrics;
  suggestedThemeId: ThemeId;
}

export type AppTabId = 'play' | 'music' | 'ai' | 'settings';

export type MusicCategoryId =
  | 'piano'
  | 'oriental'
  | 'electronic'
  | 'orchestral'
  | 'pixel-arcade'
  | 'groove';

export type RemixStyleId =
  | 'standard'
  | 'hyper'
  | 'chill'
  | 'mirror'
  | 'syncopated';

export interface MusicFolder {
  id: string;
  name: string;
  createdAt: number;
}

export type AchievementId =
  | 'first-clear'
  | 'full-combo'
  | 'combo-50'
  | 'fever-surge'
  | 'endless-lap-3'
  | 'ai-composer'
  | 'skin-collector'
  | 'daily-champion';

export interface DailyChallengeConfig {
  dateKey: string;
  stageId: string;
  stageTitle: string;
  ratioScale: RatioScalePreset;
  targetAccuracy: number;
  targetCombo: number;
  label: string;
}

export interface PlayerProgress {
  totalPlays: number;
  dailyStreak: number;
  lastPlayedDate: string | null;
  completedDailyDates: string[];
  unlockedAchievements: AchievementId[];
  totalFeversTriggered: number;
}

export type AiStyleProvider = 'gemini' | 'openai';

export interface AiStyleProviderPrefs {
  provider: AiStyleProvider;
  geminiModel: string;
  openaiBaseUrl: string;
  openaiModel: string;
  enableImageGenForSkins: boolean;
  geminiImageModel: 'gemini-nano-banana-2.1' | 'gemini-3.1-flash-image';
}

export interface UserMusicPreference {
  summary: string;
  likedKeywords: string[];
  dislikedKeywords: string[];
  autoInjectToPrompts: boolean;
  updatedAt: number;
  lastUpdatedBy?: 'ai' | 'manual';
}

export interface BackgroundMusicJob {
  id: string;
  status: 'generating' | 'decoding' | 'skinning' | 'done' | 'error' | 'cancelled';
  title: string;
  prompt: string;
  startedAt: number;
  elapsedSec: number;
  isSlow: boolean;
  stageNote: string;
  error?: string;
  resultStageId?: string;
  resultStageTitle?: string;
  syncSkin?: boolean;
}

export interface StageConfig {
  id: string;
  stageNumber: number; // 1, 2, 3, or 4+ for custom tracks
  title: string;
  subtitle: string;
  composerTag: string;
  source: 'builtin' | 'upload' | 'lyria' | 'arcade';
  difficultyLabel: string;
  targetScore: number;
  starThresholds: [number, number, number];
  themeId: ThemeId;
  defaultSkinId?: string | null;
  ratioScale: RatioScalePreset;
  bpm: number;
  durationSec: number;
  synthTrackId?: string;
  audioDataUrl?: string; // for uploaded or Lyria tracks
  lyrics?: string;
  chart?: GeneratedRhythmChart;
  analysis?: AudioAnalysisResult;
  persistedOffline?: boolean;
  // Library management & classification fields
  favorite?: boolean;
  feedback?: 'like' | 'dislike' | null;
  category?: MusicCategoryId;
  categoryConfidence?: number;
  categoryMethod?: 'gemini-decision-1' | 'acoustic-lite' | 'manual';
  folderIds?: string[];
  remixOfId?: string;
  remixStyle?: RemixStyleId;
  createdAt?: number;
  aiPrompt?: string;
}

export type JudgmentGrade = 'PERFECT' | 'GREAT' | 'GOOD' | 'MISS' | 'WHITE_TILE';

export interface TileRuntimeState {
  tile: RhythmTile;
  hit: boolean;
  holding: boolean;
  holdCompleted: boolean;
  holdProgress: number; // 0..1
  missed: boolean;
  grade?: JudgmentGrade;
}

export interface RunStatsSnapshot {
  mode: PlayMode;
  score: number;
  bestScore: number;
  combo: number;
  maxCombo: number;
  lives: number;
  maxLives: number;
  perfectCount: number;
  greatCount: number;
  goodCount: number;
  missCount: number;
  whiteTileCount: number;
  totalTiles: number;
  resolvedTiles: number;
  accuracy: number; // 0..100 integer
  stars: number; // 0..3
  progressRatio: number; // 0..1
  endlessLap: number;
  speedMultiplier: number;
  survivalSec: number;
  feverCharge: number; // 0..100
  feverActive: boolean;
  feverRemainingSec: number;
  feverTriggeredCount: number;
  outcome: 'victory' | 'gameover' | 'playing';
  rogueDepth?: number;
  arcadeBpm?: number;
  arcadeStyleLabel?: string;
  arcadeTimeRemainingSec?: number;
  playlistTrackTitle?: string;
}

export interface ScoreRecord {
  id: string;
  stageId: string;
  stageTitle: string;
  source: 'builtin' | 'upload' | 'lyria' | 'arcade';
  mode: PlayMode;
  score: number;
  maxCombo: number;
  accuracy: number;
  stars: number;
  perfectCount: number;
  greatCount: number;
  goodCount: number;
  missCount: number;
  whiteTileCount: number;
  resolvedTiles: number;
  bpm: number;
  ratioScale: RatioScalePreset;
  themeId: ThemeId;
  outcome: 'victory' | 'gameover';
  endlessLap: number;
  survivalSec: number;
  isNewBest: boolean;
  playedAt: number;
}
