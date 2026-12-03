import { MAX_LIVES } from './engine';
import { pickRandomStagesFromAll } from './playlistUtils';
import type { RatioScalePreset, RunStatsSnapshot, StageConfig } from './types';

export type RoguePhaseStatus = 'playing' | 'branch-select' | 'gameover';

export type RogueBranchChoice = 'continue-harder' | 'new-style';

export interface RogueRunState {
  active: boolean;
  depth: number; // 1-based current stage index in this run
  initialQueue: StageConfig[]; // 3 local tracks (depths 1..3)
  currentStage: StageConfig | null;
  currentRatioScale: RatioScalePreset;
  currentLives: number;
  totalScore: number;
  clearedCount: number;
  generatedTracksCount: number;
  recentStyleTags: string[];
  status: RoguePhaseStatus;
  bestDepth: number;
}

export interface RogueAdvanceOutcome {
  nextState: RogueRunState;
  nextAction: 'play-next-local' | 'choose-branch';
  nextStage?: StageConfig;
  healedToLives: number;
}

export function createInitialRogueRun(
  allTracks: StageConfig[],
  bestDepth = 0,
  rng: () => number = Math.random,
): RogueRunState {
  const initialThree = pickRandomStagesFromAll(allTracks, 3, [], rng);
  const first = initialThree[0] ?? null;
  return {
    active: true,
    depth: 1,
    initialQueue: initialThree,
    currentStage: first,
    currentRatioScale: first?.ratioScale ?? 1.0,
    currentLives: MAX_LIVES,
    totalScore: 0,
    clearedCount: 0,
    generatedTracksCount: 0,
    recentStyleTags: first?.category ? [first.category] : [],
    status: 'playing',
    bestDepth: Math.max(bestDepth, 1),
  };
}

export function escalateRatioScale(current: RatioScalePreset): RatioScalePreset {
  if (current < 1.0) return 1.0;
  if (current < 1.25) return 1.25;
  return 1.5;
}

export function advanceAfterRogueStageClear(
  state: RogueRunState,
  stageSnapshot: RunStatsSnapshot,
): RogueAdvanceOutcome {
  const healedToLives = Math.min(MAX_LIVES, Math.max(1, stageSnapshot.lives) + 1);
  const updatedScore = state.totalScore + stageSnapshot.score;
  const clearedCount = state.clearedCount + 1;
  const updatedBest = Math.max(state.bestDepth, state.depth);

  // Depths 1 & 2 auto-advance through the 3 initial local random tracks without branching
  if (state.depth < state.initialQueue.length) {
    const nextDepth = state.depth + 1;
    const nextStage = state.initialQueue[nextDepth - 1];
    const tags = nextStage?.category
      ? [...state.recentStyleTags, nextStage.category].slice(-6)
      : state.recentStyleTags;
    return {
      nextAction: 'play-next-local',
      nextStage,
      healedToLives,
      nextState: {
        ...state,
        depth: nextDepth,
        currentStage: nextStage,
        currentRatioScale: nextStage.ratioScale,
        currentLives: healedToLives,
        totalScore: updatedScore,
        clearedCount,
        recentStyleTags: tags,
        status: 'playing',
        bestDepth: Math.max(updatedBest, nextDepth),
      },
    };
  }

  // Depth >= 3: present 2-branch AI generation choice
  return {
    nextAction: 'choose-branch',
    healedToLives,
    nextState: {
      ...state,
      currentLives: healedToLives,
      totalScore: updatedScore,
      clearedCount,
      status: 'branch-select',
      bestDepth: updatedBest,
    },
  };
}

export function buildContinueHarderPrompt(
  currentStage: StageConfig,
  nextDepth: number,
): {
  title: string;
  prompt: string;
  bpmHint: number;
  nextRatioScale: RatioScalePreset;
} {
  const bpmBoost = Math.min(172, Math.max(96, Math.round((currentStage.bpm || 120) + 10)));
  const nextRatioScale = escalateRatioScale(currentStage.ratioScale);
  const baseDesc =
    currentStage.aiPrompt ||
    currentStage.subtitle ||
    `${currentStage.category || 'electronic'} rhythm track`;

  const prompt =
    `Escalated intense sequel to "${currentStage.title}": preserve the signature musical style and instrumentation (${baseDesc}), ` +
    `raise energy and rhythmic complexity with crisp syncopated drops, rapid arpeggios, and driving percussion at ${bpmBoost} BPM for Rogue Stage ${nextDepth}.`;

  return {
    title: `${currentStage.title.slice(0, 14)} · 狂澜${nextDepth}`,
    prompt,
    bpmHint: bpmBoost,
    nextRatioScale,
  };
}

export function applyGeneratedRogueBranchStage(
  state: RogueRunState,
  stage: StageConfig,
  newStyleTag?: string,
): RogueRunState {
  const nextDepth = state.depth + 1;
  const tags = newStyleTag
    ? [...state.recentStyleTags, newStyleTag].slice(-6)
    : stage.category
      ? [...state.recentStyleTags, stage.category].slice(-6)
      : state.recentStyleTags;

  return {
    ...state,
    depth: nextDepth,
    currentStage: stage,
    currentRatioScale: stage.ratioScale,
    generatedTracksCount: state.generatedTracksCount + 1,
    recentStyleTags: tags,
    status: 'playing',
    bestDepth: Math.max(state.bestDepth, nextDepth),
  };
}

export function finalizeRogueGameOver(
  state: RogueRunState,
  lastSnapshot: RunStatsSnapshot,
): RogueRunState {
  return {
    ...state,
    currentLives: 0,
    totalScore: state.totalScore + lastSnapshot.score,
    status: 'gameover',
    bestDepth: Math.max(state.bestDepth, state.depth),
  };
}
