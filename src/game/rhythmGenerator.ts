import type {
  AudioAnalysisResult,
  BeatRatioKey,
  EnergySection,
  GeneratedRhythmChart,
  RatioScalePreset,
  RhythmModule,
  RhythmRatioMetrics,
  RhythmTile,
  TileKind,
} from './types';

export interface ChartGeneratorOptions {
  ratioScale?: RatioScalePreset;
  leadInSec?: number;
  seed?: number;
}

const RATIONAL_BEAT_RATIOS: Array<{ key: BeatRatioKey; value: number }> = [
  { key: '1/4', value: 0.25 },
  { key: '1/3', value: 1 / 3 },
  { key: '1/2', value: 0.5 },
  { key: '2/3', value: 2 / 3 },
  { key: '1', value: 1.0 },
  { key: '3/2', value: 1.5 },
  { key: '2', value: 2.0 },
];

/**
 * Modular rhythmic vocabularies expressed as strict rational ratios of the
 * track's original beat period B = 60 / BPM.
 * None of these are a flat 1-beat-1-tile sequence; every module composes
 * expressive proportional subdivisions (e.g., 3:2 + 1:2, 2:3 + 1:3 triplets,
 * 1:2 + 1:4 double/quad bursts) scaled to the music's real onset structure.
 */
interface ModulePatternSpec {
  title: string;
  ratioSignatureLabel: string;
  allowedRatios: BeatRatioKey[];
  // Pattern steps expressed in beats (each sums to an integer number of beats = bar-aligned!)
  barMotifs: Array<Array<{ ratioKey: BeatRatioKey; beats: number; hold?: boolean; chord?: boolean }>>;
}

const MODULE_SPECS: Record<EnergySection['intensity'], ModulePatternSpec> = {
  calm: {
    title: '抒情长音模块',
    ratioSignatureLabel: '2:1 长音 · 3:2 切分 · 1:2 过渡',
    allowedRatios: ['2', '3/2', '1', '1/2'],
    barMotifs: [
      [
        { ratioKey: '3/2', beats: 1.5, hold: true },
        { ratioKey: '1/2', beats: 0.5 },
        { ratioKey: '2', beats: 2.0, hold: true },
      ],
      [
        { ratioKey: '1', beats: 1.0 },
        { ratioKey: '1/2', beats: 0.5 },
        { ratioKey: '1/2', beats: 0.5 },
        { ratioKey: '2', beats: 2.0, hold: true },
      ],
    ],
  },
  groove: {
    title: '律动切分模块',
    ratioSignatureLabel: '2:3 摇摆 · 1:3 三连 · 1:2 双拍',
    allowedRatios: ['3/2', '1', '2/3', '1/2', '1/3'],
    barMotifs: [
      [
        { ratioKey: '2/3', beats: 2 / 3 },
        { ratioKey: '1/3', beats: 1 / 3 },
        { ratioKey: '1/2', beats: 0.5 },
        { ratioKey: '1/2', beats: 0.5 },
        { ratioKey: '3/2', beats: 1.5, hold: true },
        { ratioKey: '1/2', beats: 0.5 },
      ],
      [
        { ratioKey: '1', beats: 1.0, chord: true },
        { ratioKey: '1/2', beats: 0.5 },
        { ratioKey: '1/2', beats: 0.5 },
        { ratioKey: '2/3', beats: 2 / 3 },
        { ratioKey: '1/3', beats: 1 / 3 },
        { ratioKey: '1', beats: 1.0 },
      ],
    ],
  },
  chorus: {
    title: '副歌倍速模块',
    ratioSignatureLabel: '1:2 倍速 · 2:3 切分 · 双押重音',
    allowedRatios: ['1', '2/3', '1/2', '1/3', '1/4'],
    barMotifs: [
      [
        { ratioKey: '1/2', beats: 0.5, chord: true },
        { ratioKey: '1/2', beats: 0.5 },
        { ratioKey: '1/2', beats: 0.5 },
        { ratioKey: '1/2', beats: 0.5 },
        { ratioKey: '2/3', beats: 2 / 3 },
        { ratioKey: '1/3', beats: 1 / 3 },
        { ratioKey: '1', beats: 1.0, hold: true },
      ],
      [
        { ratioKey: '1/2', beats: 0.5 },
        { ratioKey: '1/4', beats: 0.25 },
        { ratioKey: '1/4', beats: 0.25 },
        { ratioKey: '1/2', beats: 0.5, chord: true },
        { ratioKey: '1/2', beats: 0.5 },
        { ratioKey: '1/2', beats: 0.5 },
        { ratioKey: '1/2', beats: 0.5 },
        { ratioKey: '1', beats: 1.0 },
      ],
    ],
  },
  drop: {
    title: '高潮疾走模块',
    ratioSignatureLabel: '1:4 疾走 · 1:2 连击 · 和弦爆点',
    allowedRatios: ['1/4', '1/3', '1/2', '1'],
    barMotifs: [
      [
        { ratioKey: '1/2', beats: 0.5, chord: true },
        { ratioKey: '1/4', beats: 0.25 },
        { ratioKey: '1/4', beats: 0.25 },
        { ratioKey: '1/2', beats: 0.5 },
        { ratioKey: '1/2', beats: 0.5 },
        { ratioKey: '1/3', beats: 1 / 3 },
        { ratioKey: '1/3', beats: 1 / 3 },
        { ratioKey: '1/3', beats: 1 / 3 },
        { ratioKey: '1', beats: 1.0, chord: true },
      ],
      [
        { ratioKey: '1/4', beats: 0.25 },
        { ratioKey: '1/4', beats: 0.25 },
        { ratioKey: '1/2', beats: 0.5, chord: true },
        { ratioKey: '1/2', beats: 0.5 },
        { ratioKey: '1/4', beats: 0.25 },
        { ratioKey: '1/4', beats: 0.25 },
        { ratioKey: '1/2', beats: 0.5 },
        { ratioKey: '1/2', beats: 0.5 },
        { ratioKey: '1', beats: 1.0, hold: true },
      ],
    ],
  },
};

function createSeededRandom(seed: number): () => number {
  let state = (seed >>> 0) || 0x12345678;
  return () => {
    state = (1664525 * state + 1013904223) >>> 0;
    return state / 0xffffffff;
  };
}

function quantizeRatioKey(beats: number): { key: BeatRatioKey; value: number } {
  let best = RATIONAL_BEAT_RATIOS[4]; // '1'
  let bestErr = Infinity;
  for (const cand of RATIONAL_BEAT_RATIOS) {
    const err = Math.abs(beats - cand.value);
    if (err < bestErr) {
      bestErr = err;
      best = cand;
    }
  }
  return best;
}

const SECTION_SPEED_MULTIPLIER: Record<EnergySection['intensity'], number> = {
  calm: 0.75,
  groove: 1.0,
  chorus: 1.25,
  drop: 1.5,
};

// Guarantees consistent mobile touch playability even at 165+ BPM with high speed multipliers
const MIN_ERGONOMIC_STEP_SEC = 0.125;

/**
 * Scales a motif step beat count by the user-selected rhythm scale preset while
 * snapping cleanly back onto our rational beat grid so strict tempo proportionality
 * is always preserved and minimum ergonomic spacing is respected.
 */
function scaleStepBeats(
  rawBeats: number,
  ratioScale: RatioScalePreset,
  beatDurationSec: number,
): {
  ratioKey: BeatRatioKey;
  beats: number;
} {
  // Higher ratioScale = denser rhythm (shorter beat intervals)
  let scaled = rawBeats / ratioScale;
  // Enforce consistent challenge cap: if step would be faster than ergonomic touch speed,
  // double the rational step so it remains locked to a clean rational ratio of B
  while (scaled * beatDurationSec < MIN_ERGONOMIC_STEP_SEC && scaled < 1.0) {
    scaled *= 2;
  }
  const q = quantizeRatioKey(scaled);
  return { ratioKey: q.key, beats: q.value };
}

/**
 * Generates a full playable chart of proportional Rhythm Modules synced to an
 * analyzed audio track's real BPM, beat phase, onset peaks, and phrase energy.
 */
export function generateProportionalChart(
  analysis: AudioAnalysisResult,
  options: ChartGeneratorOptions = {},
): GeneratedRhythmChart {
  const ratioScale: RatioScalePreset = options.ratioScale ?? 1.0;
  // Minimum 2.6s lead-in guarantees player orientation & survives first seconds without input
  const leadInSec = Math.max(2.6, options.leadInSec ?? 2.8);
  const seed =
    options.seed ??
    Math.round(
      analysis.detectedBpm * 97 +
        analysis.durationSec * 31 +
        analysis.onsets.length * 13,
    );
  const rng = createSeededRandom(seed);

  const B = analysis.beatDurationSec;
  // Scroll time adapts cleanly to BPM so tiles have readable spacing across slow & fast songs
  const scrollSeconds = Number(
    Math.max(0.95, Math.min(1.65, (128 / Math.max(75, analysis.detectedBpm)) * 1.28)).toFixed(3),
  );

  // Align chart start to beat grid after lead-in buffer
  const firstBeatGrid =
    analysis.firstBeatOffsetSec +
    Math.ceil((leadInSec - analysis.firstBeatOffsetSec) / B) * B;
  const usableEndSec = Math.max(firstBeatGrid + B * 4, analysis.durationSec - 0.6);

  const tiles: RhythmTile[] = [];
  const modules: RhythmModule[] = [];

  let currentSec = firstBeatGrid;
  let lastLane = Math.floor(rng() * 4);
  let tileCounter = 0;

  // Ensure multi-section progression even for shorter clips (e.g., 10s–15s uploads)
  const sections: EnergySection[] =
    analysis.sections.length >= 2
      ? analysis.sections
      : [
          {
            index: 0,
            startSec: 0,
            endSec: analysis.durationSec * 0.35,
            meanEnergy: 0.35,
            onsetDensity: analysis.features.onsetDensity,
            intensity: 'calm',
          },
          {
            index: 1,
            startSec: analysis.durationSec * 0.35,
            endSec: analysis.durationSec * 0.72,
            meanEnergy: 0.65,
            onsetDensity: analysis.features.onsetDensity * 1.2,
            intensity: 'groove',
          },
          {
            index: 2,
            startSec: analysis.durationSec * 0.72,
            endSec: analysis.durationSec,
            meanEnergy: 0.85,
            onsetDensity: analysis.features.onsetDensity * 1.4,
            intensity: 'chorus',
          },
        ];

  const onsets = analysis.onsets;

  for (let sIdx = 0; sIdx < sections.length; sIdx++) {
    const section = sections[sIdx];
    const spec = MODULE_SPECS[section.intensity];
    const moduleStartSec = Math.max(currentSec, section.startSec);
    const moduleEndSec = Math.min(usableEndSec, section.endSec);

    if (moduleEndSec <= currentSec + B * 0.5) {
      continue;
    }

    const moduleTileStartCount = tiles.length;
    const moduleRatioCounts = new Map<BeatRatioKey, number>();

    let barCounter = 0;
    const loopCutoff = moduleEndSec - Math.max(0.15, B * 0.25);

    while (currentSec < loopCutoff) {
      const barStartSec = currentSec;
      // Pick motif variant based on local onset density inside this 4-beat bar
      const barEnd = currentSec + B * 4;
      const localOnsets = onsets.filter(
        (o) => o.timeSec >= currentSec - 0.05 && o.timeSec < barEnd,
      );
      const localStrongPeak = localOnsets.some((o) => o.strength >= 0.58);
      const motifIdx = (barCounter + (localStrongPeak ? 1 : 0)) % spec.barMotifs.length;
      const motif = spec.barMotifs[motifIdx];

      for (let stepIdx = 0; stepIdx < motif.length; stepIdx++) {
        if (currentSec >= loopCutoff) break;

        const rawStep = motif[stepIdx];
        const scaled = scaleStepBeats(rawStep.beats, ratioScale, B);
        const stepDurSec = Math.max(0.1, scaled.beats * B);

        // Check if there is a strong real audio onset very close to currentSec
        const nearOnset = localOnsets.find(
          (o) => Math.abs(o.timeSec - currentSec) <= B * 0.22,
        );

        // Ergonomic Android 4-lane choreography:
        // Avoid repeating the same lane on rapid subdivisions; favor flowing stair patterns
        const lane = pickNextErgonomicLane(lastLane, scaled.beats, rng);
        lastLane = lane;

        const isHold =
          Boolean(rawStep.hold) &&
          scaled.beats >= 1.0 &&
          currentSec + stepDurSec * 0.72 < usableEndSec;
        const isChord =
          !isHold &&
          (Boolean(rawStep.chord) || (nearOnset && nearOnset.strength >= 0.76)) &&
          section.intensity !== 'calm' &&
          scaled.beats >= 0.5;

        const kind: TileKind = isHold ? 'hold' : isChord ? 'chord' : 'tap';
        const durationSec = isHold ? Number((stepDurSec * 0.72).toFixed(4)) : 0;

        const tileId = `t_${tileCounter++}`;
        const chordGroupId = isChord ? `ch_${tileCounter}` : undefined;

        tiles.push({
          id: tileId,
          lane,
          timeSec: Number(currentSec.toFixed(4)),
          durationSec,
          kind,
          ratioKey: scaled.ratioKey,
          ratioToBeat: Number(scaled.beats.toFixed(4)),
          moduleIndex: modules.length,
          chordGroupId,
        });

        moduleRatioCounts.set(
          scaled.ratioKey,
          (moduleRatioCounts.get(scaled.ratioKey) ?? 0) + 1,
        );

        // Add paired second lane for simultaneous two-thumb chord accent
        if (isChord) {
          const partnerLane = pickChordPartnerLane(lane, rng);
          tiles.push({
            id: `t_${tileCounter++}`,
            lane: partnerLane,
            timeSec: Number(currentSec.toFixed(4)),
            durationSec: 0,
            kind: 'chord',
            ratioKey: scaled.ratioKey,
            ratioToBeat: Number(scaled.beats.toFixed(4)),
            moduleIndex: modules.length,
            chordGroupId,
          });
        }

        currentSec += stepDurSec;
      }

      barCounter++;
    }

    const moduleTileCount = tiles.length - moduleTileStartCount;
    if (moduleTileCount > 0) {
      const sortedRatios = Array.from(moduleRatioCounts.entries())
        .sort((a, b) => b[1] - a[1])
        .map(([k]) => k);
      const actualEndSec = Number(Math.min(currentSec, usableEndSec).toFixed(2));
      const spanSec = Math.max(0.5, actualEndSec - moduleStartSec);
      const sectionOnsetsCount = onsets.filter(
        (o) => o.timeSec >= section.startSec && o.timeSec < section.endSec,
      ).length;
      const onsetFrequencyHz = Number(
        (sectionOnsetsCount / Math.max(0.5, section.endSec - section.startSec)).toFixed(2),
      );
      const speedMultiplier = Number(
        (SECTION_SPEED_MULTIPLIER[section.intensity] * ratioScale).toFixed(2),
      );

      modules.push({
        index: modules.length,
        name: `模块 ${modules.length + 1} · ${spec.title}`,
        intensity: section.intensity,
        startSec: Number(moduleStartSec.toFixed(2)),
        endSec: actualEndSec,
        dominantRatios: sortedRatios.slice(0, 3),
        ratioSignatureLabel: spec.ratioSignatureLabel,
        tileCount: moduleTileCount,
        meanEnergy: section.meanEnergy,
        speedMultiplier,
        onsetFrequencyHz,
        tilesPerSecond: Number((moduleTileCount / spanSec).toFixed(2)),
      });
    }
  }

  const metrics = computeRatioMetrics(
    tiles,
    modules,
    analysis.detectedBpm,
    B,
    ratioScale,
    analysis.onsets.length / Math.max(1, analysis.durationSec),
  );

  return {
    bpm: analysis.detectedBpm,
    beatDurationSec: B,
    durationSec: analysis.durationSec,
    leadInSec,
    scrollSeconds,
    tiles,
    modules,
    metrics,
    suggestedThemeId: analysis.suggestedThemeId,
  };
}

export interface EndlessLapOptions {
  lapNumber: number; // 1, 2, 3...
  startTimeSec: number;
  baseRatioScale: RatioScalePreset;
  initialTileIdOffset: number;
  initialModuleIndexOffset: number;
  initialLastLane: number;
}

export interface EndlessLapChunk {
  tiles: RhythmTile[];
  modules: RhythmModule[];
  endTimeSec: number;
  lastLane: number;
  nextTileIdOffset: number;
  speedFactor: number;
}

const INTENSITY_ORDER: Array<EnergySection['intensity']> = [
  'calm',
  'groove',
  'chorus',
  'drop',
];

function escalateIntensity(
  base: EnergySection['intensity'],
  lapNumber: number,
): EnergySection['intensity'] {
  if (lapNumber <= 1) return base;
  const idx = INTENSITY_ORDER.indexOf(base);
  const bump = lapNumber >= 4 ? 2 : 1;
  return INTENSITY_ORDER[Math.min(INTENSITY_ORDER.length - 1, idx + bump)];
}

/**
 * Generates one seamless, beat-grid-aligned lap of proportional rhythm modules
 * for Endless Mode. Each subsequent lap gently escalates rhythm density and
 * intensity while preserving the rational beat grid and 125ms ergonomic guard.
 */
export function generateEndlessLapChunk(
  analysis: AudioAnalysisResult,
  options: EndlessLapOptions,
): EndlessLapChunk {
  const {
    lapNumber,
    startTimeSec,
    baseRatioScale,
    initialTileIdOffset,
    initialModuleIndexOffset,
    initialLastLane,
  } = options;

  const B = analysis.beatDurationSec;
  const speedFactor = Number(
    Math.min(1.75, 1 + (lapNumber - 1) * 0.09).toFixed(2),
  );
  // Escalate rational scale gradually per lap while capping at 1.5x preset ceiling
  const effectiveScale = Math.min(
    1.5,
    baseRatioScale + (lapNumber - 1) * 0.1,
  ) as RatioScalePreset;

  const seed = Math.round(
    analysis.detectedBpm * 97 +
      lapNumber * 1301 +
      analysis.onsets.length * 19,
  );
  const rng = createSeededRandom(seed);

  const rawSections: EnergySection[] =
    analysis.sections.length >= 2
      ? analysis.sections
      : [
          {
            index: 0,
            startSec: 0,
            endSec: analysis.durationSec * 0.35,
            meanEnergy: 0.45,
            onsetDensity: analysis.features.onsetDensity,
            intensity: 'groove',
          },
          {
            index: 1,
            startSec: analysis.durationSec * 0.35,
            endSec: analysis.durationSec * 0.72,
            meanEnergy: 0.7,
            onsetDensity: analysis.features.onsetDensity * 1.25,
            intensity: 'chorus',
          },
          {
            index: 2,
            startSec: analysis.durationSec * 0.72,
            endSec: analysis.durationSec,
            meanEnergy: 0.88,
            onsetDensity: analysis.features.onsetDensity * 1.45,
            intensity: 'drop',
          },
        ];

  const tiles: RhythmTile[] = [];
  const modules: RhythmModule[] = [];
  let currentSec = startTimeSec;
  let lastLane = initialLastLane;
  let tileCounter = initialTileIdOffset;

  for (let sIdx = 0; sIdx < rawSections.length; sIdx++) {
    const section = rawSections[sIdx];
    const intensity = escalateIntensity(section.intensity, lapNumber);
    const spec = MODULE_SPECS[intensity];
    const sectionLen = Math.max(B * 4, section.endSec - section.startSec);
    const moduleStartSec = currentSec;
    const moduleEndSec = currentSec + sectionLen;
    const loopCutoff = moduleEndSec - Math.max(0.15, B * 0.25);

    const moduleTileStartCount = tiles.length;
    const moduleRatioCounts = new Map<BeatRatioKey, number>();
    const currentModuleIdx = initialModuleIndexOffset + modules.length;
    let barCounter = 0;

    while (currentSec < loopCutoff) {
      const motifIdx = (barCounter + lapNumber) % spec.barMotifs.length;
      const motif = spec.barMotifs[motifIdx];

      for (let stepIdx = 0; stepIdx < motif.length; stepIdx++) {
        if (currentSec >= loopCutoff) break;
        const rawStep = motif[stepIdx];
        const scaled = scaleStepBeats(rawStep.beats, effectiveScale, B);
        const stepDurSec = Math.max(0.1, scaled.beats * B);

        const lane = pickNextErgonomicLane(lastLane, scaled.beats, rng);
        lastLane = lane;

        const isHold =
          Boolean(rawStep.hold) &&
          scaled.beats >= 1.0 &&
          currentSec + stepDurSec * 0.72 < moduleEndSec;
        const isChord =
          !isHold &&
          Boolean(rawStep.chord) &&
          intensity !== 'calm' &&
          scaled.beats >= 0.5;

        const kind: TileKind = isHold ? 'hold' : isChord ? 'chord' : 'tap';
        const durationSec = isHold ? Number((stepDurSec * 0.72).toFixed(4)) : 0;
        const tileId = `t_e${lapNumber}_${tileCounter++}`;
        const chordGroupId = isChord ? `ch_e${lapNumber}_${tileCounter}` : undefined;

        tiles.push({
          id: tileId,
          lane,
          timeSec: Number(currentSec.toFixed(4)),
          durationSec,
          kind,
          ratioKey: scaled.ratioKey,
          ratioToBeat: Number(scaled.beats.toFixed(4)),
          moduleIndex: currentModuleIdx,
          chordGroupId,
        });

        moduleRatioCounts.set(
          scaled.ratioKey,
          (moduleRatioCounts.get(scaled.ratioKey) ?? 0) + 1,
        );

        if (isChord) {
          const partnerLane = pickChordPartnerLane(lane, rng);
          tiles.push({
            id: `t_e${lapNumber}_${tileCounter++}`,
            lane: partnerLane,
            timeSec: Number(currentSec.toFixed(4)),
            durationSec: 0,
            kind: 'chord',
            ratioKey: scaled.ratioKey,
            ratioToBeat: Number(scaled.beats.toFixed(4)),
            moduleIndex: currentModuleIdx,
            chordGroupId,
          });
        }

        currentSec += stepDurSec;
      }

      barCounter++;
    }

    const moduleTileCount = tiles.length - moduleTileStartCount;
    if (moduleTileCount > 0) {
      const sortedRatios = Array.from(moduleRatioCounts.entries())
        .sort((a, b) => b[1] - a[1])
        .map(([k]) => k);
      const spanSec = Math.max(0.5, currentSec - moduleStartSec);

      modules.push({
        index: currentModuleIdx,
        name: `无尽第 ${lapNumber} 轮 · ${spec.title}`,
        intensity,
        startSec: Number(moduleStartSec.toFixed(2)),
        endSec: Number(currentSec.toFixed(2)),
        dominantRatios: sortedRatios.slice(0, 3),
        ratioSignatureLabel: spec.ratioSignatureLabel,
        tileCount: moduleTileCount,
        meanEnergy: section.meanEnergy,
        speedMultiplier: Number(
          (SECTION_SPEED_MULTIPLIER[intensity] * effectiveScale).toFixed(2),
        ),
        onsetFrequencyHz: Number((section.onsetDensity / Math.max(0.2, B)).toFixed(2)),
        tilesPerSecond: Number((moduleTileCount / spanSec).toFixed(2)),
      });
    }
  }

  return {
    tiles,
    modules,
    endTimeSec: currentSec,
    lastLane,
    nextTileIdOffset: tileCounter,
    speedFactor,
  };
}

function pickNextErgonomicLane(
  prevLane: number,
  stepBeats: number,
  rng: () => number,
): number {
  const candidates = [0, 1, 2, 3].filter((l) => l !== prevLane);
  // For rapid subdivisions (1/4 or 1/3), alternate hands cleanly (left 0/1 <-> right 2/3)
  if (stepBeats <= 0.35) {
    const oppositeSide = prevLane < 2 ? [2, 3] : [0, 1];
    return oppositeSide[Math.floor(rng() * oppositeSide.length)];
  }
  // Prefer adjacent/flowing melodic runs 65% of the time
  const adjacent = candidates.filter((l) => Math.abs(l - prevLane) === 1);
  if (adjacent.length > 0 && rng() < 0.65) {
    return adjacent[Math.floor(rng() * adjacent.length)];
  }
  return candidates[Math.floor(rng() * candidates.length)];
}

function pickChordPartnerLane(primaryLane: number, rng: () => number): number {
  // Always put chord partner on the opposite thumb side (left 0-1 vs right 2-3) for comfortable Android 2-thumb tap!
  const opposite = primaryLane < 2 ? [2, 3] : [0, 1];
  return opposite[Math.floor(rng() * opposite.length)];
}

/**
 * Computes verifiable mathematical rhythm ratio metrics from a generated chart,
 * confirming both strict proportionality to original BPM and rich non-uniformity.
 */
export function computeRatioMetrics(
  tiles: RhythmTile[],
  modules: RhythmModule[],
  bpm: number,
  beatDurationSec: number,
  ratioScale: RatioScalePreset,
  onsetFrequencyHz = 0,
): RhythmRatioMetrics {
  const ratioHistogram: Record<BeatRatioKey, number> = {
    '1/4': 0,
    '1/3': 0,
    '1/2': 0,
    '2/3': 0,
    '1': 0,
    '3/2': 0,
    '2': 0,
  };

  // Deduplicate simultaneous chord timestamps for inter-onset interval (IOI) analysis
  const uniqueEvents: RhythmTile[] = [];
  const seenTimes = new Set<string>();
  let holdTileCount = 0;
  const chordGroups = new Set<string>();

  for (const tile of tiles) {
    if (tile.kind === 'hold') holdTileCount++;
    if (tile.chordGroupId) chordGroups.add(tile.chordGroupId);

    const tKey = tile.timeSec.toFixed(3);
    if (!seenTimes.has(tKey)) {
      seenTimes.add(tKey);
      uniqueEvents.push(tile);
      ratioHistogram[tile.ratioKey] = (ratioHistogram[tile.ratioKey] ?? 0) + 1;
    }
  }

  let lockedIntervals = 0;
  let totalIntervals = 0;
  let nonOneBeatIntervals = 0;

  for (let i = 1; i < uniqueEvents.length; i++) {
    const dt = uniqueEvents[i].timeSec - uniqueEvents[i - 1].timeSec;
    if (dt <= 0.01) continue;
    totalIntervals++;

    const ratio = dt / beatDurationSec;
    // Check if ratio locks cleanly onto a rational beat multiple (within 5% tolerance)
    let minErr = Infinity;
    for (const r of RATIONAL_BEAT_RATIOS) {
      const err = Math.abs(ratio - r.value) / r.value;
      if (err < minErr) minErr = err;
    }
    if (minErr <= 0.05) {
      lockedIntervals++;
    }
    if (Math.abs(ratio - 1.0) > 0.08) {
      nonOneBeatIntervals++;
    }
  }

  const uniqueRatiosUsed = Object.values(ratioHistogram).filter((c) => c > 0).length;
  const spanSec =
    uniqueEvents.length >= 2
      ? Math.max(
          beatDurationSec,
          uniqueEvents[uniqueEvents.length - 1].timeSec - uniqueEvents[0].timeSec,
        )
      : beatDurationSec;
  const totalActiveBeats = Math.max(1, spanSec / beatDurationSec);
  const averageTilesPerBeat = Number((tiles.length / totalActiveBeats).toFixed(2));
  const beatLockRatio =
    totalIntervals > 0 ? Number((lockedIntervals / totalIntervals).toFixed(3)) : 1;
  const nonUniformityScore =
    totalIntervals > 0
      ? Number((nonOneBeatIntervals / totalIntervals).toFixed(3))
      : 0;
  const maxTilesPerSecond = modules.reduce(
    (acc, m) => Math.max(acc, m.tilesPerSecond),
    0,
  );

  return {
    baseBpm: bpm,
    beatDurationSec,
    beatFrequencyHz: Number((bpm / 60).toFixed(2)),
    onsetFrequencyHz: Number(onsetFrequencyHz.toFixed(2)),
    ratioScale,
    totalTiles: tiles.length,
    holdTileCount,
    chordPairCount: chordGroups.size,
    ratioHistogram,
    uniqueRatiosUsed,
    averageTilesPerBeat,
    maxTilesPerSecond: Number(maxTilesPerSecond.toFixed(2)),
    nonUniformityScore,
    beatLockRatio,
  };
}
