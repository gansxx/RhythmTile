import { analyzePcmSamples } from './audioAnalyzer';
import { generateProportionalChart } from './rhythmGenerator';
import type { RatioScalePreset, StageConfig, ThemeId } from './types';

export interface BuiltinTrackBlueprint {
  id: string;
  title: string;
  subtitle: string;
  composerTag: string;
  bpm: number;
  durationSec: number;
  difficultyRank: 1 | 2 | 3 | 4 | 5;
  preferredTheme: ThemeId;
  style: 'piano-nocturne' | 'kyoto-jazz' | 'obsidian-synth' | 'cerulean-waltz' | 'starlight-electro';
  scaleHz: number[]; // musical scale frequencies
  melodyIndices: number[];
  bassIndices: number[];
  subdivisionPattern: number[]; // rhythmic step multipliers in beats
}

export const BUILTIN_TRACK_POOL: BuiltinTrackBlueprint[] = [
  {
    id: 'moonlight-prelude',
    title: '月光赋 · 午夜钢琴',
    subtitle: '柔和夜曲与 3:2 抒情切分',
    composerTag: '古典钢琴 · 104 BPM',
    bpm: 104,
    durationSec: 26,
    difficultyRank: 1,
    preferredTheme: 'ink-nocturne',
    style: 'piano-nocturne',
    // A minor pentatonic + harmonic extension
    scaleHz: [220.0, 246.94, 261.63, 293.66, 329.63, 392.0, 440.0, 523.25],
    melodyIndices: [0, 2, 4, 6, 5, 4, 2, 3, 4, 6, 7, 6, 5, 4, 2, 0],
    bassIndices: [0, 0, 3, 3, 4, 4, 2, 1],
    subdivisionPattern: [1.5, 0.5, 1.0, 1.0, 0.5, 0.5, 1.0, 2.0],
  },
  {
    id: 'cerulean-waltz',
    title: '晴空琉璃 · 晨光晶铃',
    subtitle: '清澈钢片琴与轻盈三拍律动',
    composerTag: '琉璃晶铃 · 116 BPM',
    bpm: 116,
    durationSec: 26,
    difficultyRank: 2,
    preferredTheme: 'cerulean-glass',
    style: 'cerulean-waltz',
    // C major Lydian bright shimmer
    scaleHz: [261.63, 293.66, 329.63, 369.99, 392.0, 440.0, 493.88, 523.25],
    melodyIndices: [0, 2, 4, 7, 6, 4, 5, 3, 4, 6, 7, 5, 4, 2, 1, 0],
    bassIndices: [0, 4, 2, 5, 3, 4, 0, 4],
    subdivisionPattern: [1.0, 0.5, 0.5, 2 / 3, 1 / 3, 1.0, 1.5, 0.5],
  },
  {
    id: 'kyoto-dusk-jazz',
    title: '京都暮色 · 爵士漫步',
    subtitle: '暖调电钢和弦与摇摆切分',
    composerTag: '午后爵士 · 124 BPM',
    bpm: 124,
    durationSec: 27,
    difficultyRank: 3,
    preferredTheme: 'amber-dusk',
    style: 'kyoto-jazz',
    // D Dorian warm jazz scale
    scaleHz: [293.66, 329.63, 349.23, 392.0, 440.0, 493.88, 523.25, 587.33],
    melodyIndices: [0, 2, 4, 6, 5, 4, 3, 2, 4, 5, 7, 6, 4, 3, 1, 0],
    bassIndices: [0, 3, 4, 1, 2, 4, 0, 5],
    subdivisionPattern: [2 / 3, 1 / 3, 0.5, 0.5, 1.0, 0.5, 0.5, 1.0],
  },
  {
    id: 'starlight-velocity',
    title: '星轨协奏 · 疾驰脉冲',
    subtitle: '高密度双拍连击与低音推进',
    composerTag: '合成电子 · 138 BPM',
    bpm: 138,
    durationSec: 27,
    difficultyRank: 4,
    preferredTheme: 'obsidian-pulse',
    style: 'starlight-electro',
    // E minor driving synth scale
    scaleHz: [329.63, 369.99, 392.0, 440.0, 493.88, 523.25, 587.33, 659.25],
    melodyIndices: [0, 2, 4, 4, 6, 5, 4, 2, 0, 3, 5, 7, 6, 4, 2, 1],
    bassIndices: [0, 0, 5, 5, 3, 3, 4, 4],
    subdivisionPattern: [0.5, 0.5, 0.25, 0.25, 0.5, 0.5, 0.5, 1.0],
  },
  {
    id: 'obsidian-pulse-synth',
    title: '黑曜脉冲 · 极速终章',
    subtitle: '重低音鼓点与 1:4 疾速连弹',
    composerTag: '硬核电音 · 146 BPM',
    bpm: 146,
    durationSec: 28,
    difficultyRank: 5,
    preferredTheme: 'obsidian-pulse',
    style: 'obsidian-synth',
    // F# minor energetic synth
    scaleHz: [369.99, 415.3, 440.0, 493.88, 554.37, 587.33, 659.25, 739.99],
    melodyIndices: [0, 4, 2, 6, 5, 4, 7, 6, 4, 2, 3, 5, 4, 2, 1, 0],
    bassIndices: [0, 0, 2, 2, 3, 3, 4, 0],
    subdivisionPattern: [0.5, 0.25, 0.25, 0.5, 0.5, 1 / 3, 1 / 3, 1 / 3, 1.0],
  },
];

/**
 * Synthesizes a genuine multi-layered musical PCM track (melody + chords +
 * bassline + percussion groove with dynamic Intro -> Verse -> Chorus -> Outro
 * envelope) so both playback and real-time audio signal analysis work natively.
 */
export function synthesizeTrackPcm(
  blueprint: BuiltinTrackBlueprint,
  sampleRate = 22050,
): Float32Array {
  const totalSamples = Math.floor(blueprint.durationSec * sampleRate);
  const buffer = new Float32Array(totalSamples);
  const beatDur = 60 / blueprint.bpm;

  // Deterministic pseudo-noise for crisp hi-hat / snare percussion
  let noiseSeed = blueprint.bpm * 1337 + blueprint.difficultyRank * 97;
  const nextNoise = () => {
    noiseSeed = (1664525 * noiseSeed + 1013904223) >>> 0;
    return (noiseSeed / 0xffffffff) * 2 - 1;
  };

  // Helper to mix a percussive kick drum at time t0
  const addKick = (t0: number, gain: number) => {
    const start = Math.floor(t0 * sampleRate);
    const len = Math.floor(0.14 * sampleRate);
    for (let i = 0; i < len; i++) {
      const idx = start + i;
      if (idx < 0 || idx >= totalSamples) break;
      const t = i / sampleRate;
      const freq = 48 + 95 * Math.exp(-t * 28);
      const env = Math.exp(-t * 16) * gain;
      buffer[idx] += Math.sin(2 * Math.PI * freq * t) * env;
    }
  };

  // Helper to mix a snare / rimshot transient
  const addSnare = (t0: number, gain: number) => {
    const start = Math.floor(t0 * sampleRate);
    const len = Math.floor(0.09 * sampleRate);
    for (let i = 0; i < len; i++) {
      const idx = start + i;
      if (idx < 0 || idx >= totalSamples) break;
      const t = i / sampleRate;
      const env = Math.exp(-t * 32) * gain;
      const body = Math.sin(2 * Math.PI * 190 * t) * 0.45;
      const snap = nextNoise() * 0.55;
      buffer[idx] += (body + snap) * env;
    }
  };

  // Helper to mix a crisp hi-hat tick
  const addHat = (t0: number, gain: number) => {
    const start = Math.floor(t0 * sampleRate);
    const len = Math.floor(0.032 * sampleRate);
    let prev = 0;
    for (let i = 0; i < len; i++) {
      const idx = start + i;
      if (idx < 0 || idx >= totalSamples) break;
      const t = i / sampleRate;
      const n = nextNoise();
      const hp = n - prev;
      prev = n;
      buffer[idx] += hp * Math.exp(-t * 85) * gain;
    }
  };

  // Helper to mix a musical instrument note (piano / Rhodes / synth / celesta)
  const addNote = (
    t0: number,
    freq: number,
    durSec: number,
    gain: number,
    style: BuiltinTrackBlueprint['style'],
  ) => {
    const start = Math.floor(t0 * sampleRate);
    const len = Math.floor(Math.min(durSec + 0.18, 1.4) * sampleRate);
    const twoPiF = 2 * Math.PI * freq;

    for (let i = 0; i < len; i++) {
      const idx = start + i;
      if (idx < 0 || idx >= totalSamples) break;
      const t = i / sampleRate;
      const attack = Math.min(1, t / 0.008);
      const decayRate =
        style === 'cerulean-waltz'
          ? 4.2
          : style === 'obsidian-synth' || style === 'starlight-electro'
            ? 6.5
            : 3.6;
      const env = attack * Math.exp(-t * decayRate) * gain;

      let sample = 0;
      if (style === 'piano-nocturne') {
        sample =
          Math.sin(twoPiF * t) * 0.68 +
          Math.sin(twoPiF * 2 * t) * 0.22 * Math.exp(-t * 3) +
          Math.sin(twoPiF * 3 * t) * 0.1 * Math.exp(-t * 6);
      } else if (style === 'cerulean-waltz') {
        // Shimmering bright celesta/bell overtones
        sample =
          Math.sin(twoPiF * t) * 0.5 +
          Math.sin(twoPiF * 2 * t) * 0.28 +
          Math.sin(twoPiF * 4 * t) * 0.22 * Math.exp(-t * 2.5);
      } else if (style === 'kyoto-jazz') {
        // Warm Rhodes electric piano with gentle tremolo
        const trem = 0.88 + 0.12 * Math.sin(2 * Math.PI * 5.2 * t);
        sample =
          (Math.sin(twoPiF * t) * 0.72 +
            Math.sin(twoPiF * 2 * t) * 0.2 * Math.exp(-t * 4.5) +
            Math.sin(twoPiF * 3 * t) * 0.08 * Math.exp(-t * 8)) *
          trem;
      } else {
        // Punchy synth lead with rich harmonics
        const sawApprox =
          Math.sin(twoPiF * t) * 0.55 +
          Math.sin(twoPiF * 2 * t) * 0.25 +
          Math.sin(twoPiF * 3 * t) * 0.14 +
          Math.sin(twoPiF * 4 * t) * 0.08;
        sample = sawApprox;
      }

      buffer[idx] += sample * env;
    }
  };

  // Section energy arc: Intro (calm) -> Groove -> Chorus/Drop -> Outro
  const getSectionEnergy = (t: number): number => {
    const p = t / blueprint.durationSec;
    if (p < 0.22) return 0.52; // Calm intro
    if (p < 0.52) return 0.78; // Verse / Groove
    if (p < 0.84) return 1.0; // Peak chorus / drop
    return 0.62; // Outro
  };

  // Layer 1: Beat-locked drums & bassline
  const totalBeats = Math.floor(blueprint.durationSec / beatDur);
  for (let b = 0; b < totalBeats; b++) {
    const tBeat = b * beatDur;
    const energy = getSectionEnergy(tBeat);
    const bassFreq =
      blueprint.scaleHz[blueprint.bassIndices[b % blueprint.bassIndices.length]] * 0.5;

    // Bass anchor on every beat (stronger on beat 1 & 3)
    const bassGain = (b % 4 === 0 ? 0.34 : 0.22) * energy;
    addNote(tBeat, bassFreq, beatDur * 0.9, bassGain, blueprint.style);

    if (blueprint.style === 'obsidian-synth' || blueprint.style === 'starlight-electro') {
      addKick(tBeat, 0.52 * energy);
      if (b % 2 === 1) addSnare(tBeat, 0.32 * energy);
      if (energy >= 0.75) {
        addHat(tBeat + beatDur * 0.5, 0.22 * energy);
      }
      if (energy >= 0.95) {
        addHat(tBeat + beatDur * 0.25, 0.15);
        addHat(tBeat + beatDur * 0.75, 0.15);
      }
    } else if (blueprint.style === 'kyoto-jazz') {
      if (b % 4 === 0 || b % 4 === 2) addKick(tBeat, 0.32 * energy);
      if (b % 4 === 1 || b % 4 === 3) addSnare(tBeat, 0.22 * energy);
      addHat(tBeat, 0.14 * energy);
      addHat(tBeat + beatDur * (2 / 3), 0.12 * energy); // Swing ride!
    } else if (blueprint.style === 'cerulean-waltz') {
      if (b % 3 === 0) addKick(tBeat, 0.22 * energy);
      addHat(tBeat + beatDur * 0.5, 0.1 * energy);
    } else {
      // Piano nocturne subtle pulse
      if (b % 4 === 0) addKick(tBeat, 0.18 * energy);
    }
  }

  // Layer 2: Expressive melody following the track's proportional subdivision pattern
  let cursorSec = 0;
  let stepIdx = 0;
  while (cursorSec < blueprint.durationSec - 0.35) {
    const energy = getSectionEnergy(cursorSec);
    const stepBeats =
      blueprint.subdivisionPattern[stepIdx % blueprint.subdivisionPattern.length];
    const stepSec = stepBeats * beatDur;
    const noteFreq =
      blueprint.scaleHz[blueprint.melodyIndices[stepIdx % blueprint.melodyIndices.length]];

    const melodyGain = (stepIdx % 4 === 0 ? 0.34 : 0.25) * energy;
    addNote(cursorSec, noteFreq, stepSec * 0.95, melodyGain, blueprint.style);

    // Add harmonic 3rd/5th chord voicing during high-energy Chorus / Drop
    if (energy >= 0.76 && stepIdx % 2 === 0) {
      const harmonyIdx =
        (blueprint.melodyIndices[stepIdx % blueprint.melodyIndices.length] + 2) %
        blueprint.scaleHz.length;
      addNote(
        cursorSec,
        blueprint.scaleHz[harmonyIdx],
        stepSec * 0.85,
        melodyGain * 0.55,
        blueprint.style,
      );
    }

    cursorSec += stepSec;
    stepIdx++;
  }

  // Soft-clip & normalize peak amplitude to 0.88 for clean headroom
  let peak = 0;
  for (let i = 0; i < totalSamples; i++) {
    const a = Math.abs(buffer[i]);
    if (a > peak) peak = a;
  }
  const norm = peak > 0.001 ? 0.88 / peak : 1;
  for (let i = 0; i < totalSamples; i++) {
    // Gentle fade-out on final 0.5s
    const remSec = (totalSamples - i) / sampleRate;
    const fade = remSec < 0.5 ? remSec / 0.5 : 1;
    buffer[i] = Math.tanh(buffer[i] * norm * 1.05) * fade;
  }

  return buffer;
}

/**
 * Encodes mono Float32 PCM samples into a valid RIFF/WAVE 16-bit PCM Uint8Array.
 * Works identically in Node.js tests and Browser Blobs!
 */
export function encodeWavBuffer(samples: Float32Array, sampleRate = 22050): Uint8Array {
  const numChannels = 1;
  const bitsPerSample = 16;
  const byteRate = (sampleRate * numChannels * bitsPerSample) / 8;
  const blockAlign = (numChannels * bitsPerSample) / 8;
  const dataByteLength = samples.length * 2;
  const buffer = new ArrayBuffer(44 + dataByteLength);
  const view = new DataView(buffer);

  const writeStr = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataByteLength, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, byteRate, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, bitsPerSample, true);
  writeStr(36, 'data');
  view.setUint32(40, dataByteLength, true);

  let offset = 44;
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
    offset += 2;
  }

  return new Uint8Array(buffer);
}

/**
 * Randomly selects 3 distinct tracks from the built-in 5-track pool, sorts them
 * into an ascending 3-stage campaign (Stage 1 入门 -> Stage 2 进阶 -> Stage 3 挑战),
 * analyzes each track's real PCM audio, and pre-configures its proportional rhythm
 * chart & dynamic theme!
 */
export function pickDefaultThreeStages(
  seed?: number,
  ratioScale: RatioScalePreset = 1.0,
): StageConfig[] {
  const actualSeed = seed ?? 20261129;
  let state = (actualSeed >>> 0) || 1234567;
  const nextRand = () => {
    state = (1664525 * state + 1013904223) >>> 0;
    return state / 0xffffffff;
  };

  // Fisher-Yates shuffle a shallow copy of the 5-track pool
  const pool = [...BUILTIN_TRACK_POOL];
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(nextRand() * (i + 1));
    const tmp = pool[i];
    pool[i] = pool[j];
    pool[j] = tmp;
  }

  // Pick 3 distinct tracks and order by difficulty so Stage 1 -> 2 -> 3 ramps cleanly
  const selected = pool.slice(0, 3).sort((a, b) => a.difficultyRank - b.difficultyRank);
  const difficultyLabels = ['第一关 · 律动启程', '第二关 · 复合进阶', '第三关 · 极速大师'];
  const stageRatioOffsets: RatioScalePreset[] = [
    ratioScale,
    ratioScale,
    ratioScale === 0.75 ? 1.0 : ratioScale,
  ];

  return selected.map((track, idx) => {
    const pcm = synthesizeTrackPcm(track, 22050);
    const analysis = analyzePcmSamples(pcm, 22050);
    // Keep the track's authored BPM reference aligned with analysis, and use its matched theme
    const chart = generateProportionalChart(analysis, {
      ratioScale: stageRatioOffsets[idx],
      seed: actualSeed + idx * 101,
    });

    const maxPossibleScore = Math.max(2400, chart.tiles.length * 360);
    const star1 = Math.round(maxPossibleScore * 0.35);
    const star2 = Math.round(maxPossibleScore * 0.62);
    const star3 = Math.round(maxPossibleScore * 0.85);

    return {
      id: `stage-${idx + 1}-${track.id}`,
      stageNumber: idx + 1,
      title: track.title,
      subtitle: track.subtitle,
      composerTag: track.composerTag,
      source: 'builtin',
      difficultyLabel: difficultyLabels[idx],
      targetScore: star2,
      starThresholds: [star1, star2, star3],
      themeId: track.preferredTheme,
      ratioScale: stageRatioOffsets[idx],
      bpm: analysis.detectedBpm,
      durationSec: track.durationSec,
      synthTrackId: track.id,
      chart,
      analysis,
    };
  });
}

export function getBlueprintById(id: string): BuiltinTrackBlueprint | undefined {
  return BUILTIN_TRACK_POOL.find((t) => t.id === id);
}
