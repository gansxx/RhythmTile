import { analyzePcmSamples } from './audioAnalyzer';
import { classifyMusicLightweight } from './musicTaxonomy';
import { generateProportionalChart } from './rhythmGenerator';
import {
  BUILTIN_TRACK_POOL,
  synthesizeTrackPcm,
  type BuiltinTrackBlueprint,
} from './synthLibrary';
import type {
  EndlessRotationOrder,
  EndlessRotationSource,
  RatioScalePreset,
  StageConfig,
} from './types';

/**
 * Ensures every built-in track blueprint (all 5) plus all custom/AI/uploaded/arcade
 * tracks are available in the full track pool when randomly picking music.
 */
export function buildFullTrackPool(
  existingStages: StageConfig[],
  ratioScale: RatioScalePreset = 1.0,
  blueprints: BuiltinTrackBlueprint[] = BUILTIN_TRACK_POOL,
): StageConfig[] {
  const seenSynthIds = new Set(
    existingStages
      .filter((s) => s.source === 'builtin' && s.synthTrackId)
      .map((s) => s.synthTrackId as string),
  );

  const missingBuiltins: StageConfig[] = [];
  let nextStageNum = existingStages.length + 1;

  for (const bp of blueprints) {
    if (seenSynthIds.has(bp.id)) continue;
    const pcm = synthesizeTrackPcm(bp, 22050);
    const analysis = analyzePcmSamples(pcm, 22050);
    const chart = generateProportionalChart(analysis, {
      ratioScale,
      seed: bp.bpm * 31 + bp.difficultyRank * 101,
    });
    const maxPossibleScore = Math.max(2400, chart.tiles.length * 360);
    const autoCat = classifyMusicLightweight({
      title: bp.title,
      prompt: bp.subtitle,
      bpm: bp.bpm,
      features: analysis.features,
    });
    missingBuiltins.push({
      id: `stage-pool-${bp.id}`,
      stageNumber: nextStageNum++,
      title: bp.title,
      subtitle: bp.subtitle,
      composerTag: bp.composerTag,
      source: 'builtin',
      difficultyLabel: `内置曲库 · ${ratioScale}x`,
      targetScore: Math.round(maxPossibleScore * 0.62),
      starThresholds: [
        Math.round(maxPossibleScore * 0.35),
        Math.round(maxPossibleScore * 0.62),
        Math.round(maxPossibleScore * 0.85),
      ],
      themeId: bp.preferredTheme,
      ratioScale,
      bpm: analysis.detectedBpm,
      durationSec: bp.durationSec,
      synthTrackId: bp.id,
      chart,
      analysis,
      category: autoCat.category,
      categoryConfidence: autoCat.confidence,
      categoryMethod: autoCat.method,
    });
  }

  return [...existingStages, ...missingBuiltins];
}

/**
 * Unbiased Fisher-Yates selection across the entire pool of stages (builtin + custom + AI + remix).
 */
export function pickRandomStagesFromAll(
  allTracks: StageConfig[],
  count: number,
  excludeIds: string[] = [],
  rng: () => number = Math.random,
): StageConfig[] {
  const excluded = new Set(excludeIds);
  const candidates = allTracks.filter((t) => !excluded.has(t.id) && Boolean(t.chart));
  const pool =
    candidates.length >= count
      ? [...candidates]
      : [...allTracks.filter((t) => Boolean(t.chart))];

  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = pool[i];
    pool[i] = pool[j];
    pool[j] = tmp;
  }

  return pool.slice(0, Math.min(count, pool.length));
}

export function resolveEndlessPlaylist(
  allTracks: StageConfig[],
  source: EndlessRotationSource,
  fallbackStage?: StageConfig,
): StageConfig[] {
  let list: StageConfig[] = [];
  if (source.type === 'single') {
    list = fallbackStage ? [fallbackStage] : allTracks.slice(0, 1);
  } else if (source.type === 'all') {
    list = allTracks.filter((s) => Boolean(s.chart));
  } else if (source.type === 'favorites') {
    list = allTracks.filter((s) => Boolean(s.favorite) && Boolean(s.chart));
  } else if (source.type === 'folder') {
    list = allTracks.filter(
      (s) => Boolean(s.folderIds?.includes(source.folderId)) && Boolean(s.chart),
    );
  }

  if (list.length === 0 && fallbackStage) {
    return [fallbackStage];
  }
  return list;
}

export function pickNextEndlessTrack(
  playlist: StageConfig[],
  currentStageId: string,
  order: EndlessRotationOrder,
  rng: () => number = Math.random,
): StageConfig | null {
  if (playlist.length === 0) return null;
  if (playlist.length === 1) return playlist[0];

  const curIdx = playlist.findIndex((s) => s.id === currentStageId);

  if (order === 'sequential') {
    const nextIdx = curIdx >= 0 ? (curIdx + 1) % playlist.length : 0;
    return playlist[nextIdx];
  }

  // Shuffle: pick any track other than current
  const others = playlist.filter((s) => s.id !== currentStageId);
  const pickIdx = Math.floor(rng() * others.length);
  return others[pickIdx] ?? playlist[0];
}
