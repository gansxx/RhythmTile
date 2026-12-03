import type { RhythmTile } from './types';

export interface ArcadeWeightedPrompt {
  text: string;
  weight: number;
}

export interface ArcadeDirectorState {
  waveIndex: number;
  bpm: number;
  speedMultiplier: number;
  density: number;
  brightness: number;
  styleLabel: string;
  prompts: ArcadeWeightedPrompt[];
  nextSwitchInSec: number;
}

export interface ArcadeStylePreset {
  id: string;
  label: string;
  prompt: string;
  bpmRange: [number, number];
}

export const ARCADE_STYLE_PRESETS: ArcadeStylePreset[] = [
  {
    id: 'electronic',
    label: '赛博电音',
    prompt: 'Driving cyberpunk synthwave, punchy four-on-the-floor kick, bright arpeggios',
    bpmRange: [126, 152],
  },
  {
    id: 'piano',
    label: '疾走钢琴',
    prompt: 'Virtuosic rhythmic grand piano runs, crisp upright bass, tight snare',
    bpmRange: [112, 138],
  },
  {
    id: 'oriental',
    label: '国风融合',
    prompt: 'Chinese guzheng plucks, bamboo flute melodies, energetic modern trap drums',
    bpmRange: [118, 146],
  },
  {
    id: 'arcade',
    label: '像素街机',
    prompt: 'Retro 8-bit chiptune arcade boss lead, rapid square wave arpeggios, snappy percussion',
    bpmRange: [134, 162],
  },
  {
    id: 'rock',
    label: '摇滚脉冲',
    prompt: 'High-energy alternative rock electric guitar riffs, driving bass, crash cymbals',
    bpmRange: [124, 156],
  },
  {
    id: 'jazz',
    label: '霓虹爵士',
    prompt: 'Upbeat Tokyo fusion jazz, slap bass, Rhodes chords, crisp ride cymbal swing',
    bpmRange: [108, 134],
  },
];

export function parsePcmSampleRateFromMime(mimeType: string): number {
  const m = /rate=(\d+)/i.exec(mimeType || '');
  const parsed = m ? Number(m[1]) : 48000;
  return Number.isFinite(parsed) && parsed >= 16000 && parsed <= 96000 ? parsed : 48000;
}

/**
 * Decodes base64 16-bit signed little-endian stereo (or mono) PCM bytes into mono Float32 samples
 * plus stereo Float32 channels for Web Audio playback.
 */
export function decodePcm16Chunk(
  base64Str: string,
  channels = 2,
): { left: Float32Array; right: Float32Array; mono: Float32Array } {
  const binStr = atob(base64Str);
  const byteLen = binStr.length;
  const bytes = new Uint8Array(byteLen);
  for (let i = 0; i < byteLen; i++) {
    bytes[i] = binStr.charCodeAt(i);
  }
  const view = new DataView(bytes.buffer);
  const frameBytes = 2 * channels;
  const frameCount = Math.floor(byteLen / frameBytes);

  const left = new Float32Array(frameCount);
  const right = new Float32Array(frameCount);
  const mono = new Float32Array(frameCount);

  for (let i = 0; i < frameCount; i++) {
    const off = i * frameBytes;
    const l = view.getInt16(off, true) / 32768;
    const r = channels >= 2 ? view.getInt16(off + 2, true) / 32768 : l;
    left[i] = l;
    right[i] = r;
    mono[i] = (l + r) * 0.5;
  }

  return { left, right, mono };
}

export class ArcadeDynamicDirector {
  public state: ArcadeDirectorState;

  constructor(initialStyleId = 'random', rng: () => number = Math.random) {
    const picked =
      initialStyleId === 'random'
        ? ARCADE_STYLE_PRESETS[Math.floor(rng() * ARCADE_STYLE_PRESETS.length)]
        : ARCADE_STYLE_PRESETS.find((s) => s.id === initialStyleId) ?? ARCADE_STYLE_PRESETS[0];

    const [minB, maxB] = picked.bpmRange;
    const bpm = Math.round(minB + rng() * (maxB - minB));
    this.state = {
      waveIndex: 1,
      bpm,
      speedMultiplier: Number((bpm / 124).toFixed(2)),
      density: 0.62,
      brightness: 0.6,
      styleLabel: picked.label,
      prompts: [{ text: picked.prompt, weight: 1.0 }],
      nextSwitchInSec: 15 + rng() * 8,
    };
  }

  /**
   * Advances to the next randomized steering wave:
   * - Blends two style prompts with randomized weights for smooth Lyria transitions
   * - Every 2nd wave (or on tempo shift), jumps BPM and triggers `needsResetContext: true`
   *   while dynamically scaling gameplay scroll speed.
   */
  public stepNextWave(rng: () => number = Math.random): {
    state: ArcadeDirectorState;
    needsResetContext: boolean;
  } {
    const nextWave = this.state.waveIndex + 1;
    const primary =
      ARCADE_STYLE_PRESETS[Math.floor(rng() * ARCADE_STYLE_PRESETS.length)] ??
      ARCADE_STYLE_PRESETS[0];
    const secondary =
      ARCADE_STYLE_PRESETS[Math.floor(rng() * ARCADE_STYLE_PRESETS.length)] ??
      ARCADE_STYLE_PRESETS[1];

    const w1 = Number((0.6 + rng() * 0.35).toFixed(2));
    const w2 = Number((1.0 - w1).toFixed(2));

    const prompts: ArcadeWeightedPrompt[] =
      primary.id === secondary.id || w2 <= 0.08
        ? [{ text: primary.prompt, weight: 1.0 }]
        : [
            { text: primary.prompt, weight: w1 },
            { text: secondary.prompt, weight: w2 },
          ];

    const shouldShiftBpm = nextWave % 2 === 0;
    let nextBpm = this.state.bpm;
    if (shouldShiftBpm) {
      const [minB, maxB] = primary.bpmRange;
      nextBpm = Math.round(minB + rng() * (maxB - minB));
      if (Math.abs(nextBpm - this.state.bpm) < 8) {
        nextBpm = Math.max(96, Math.min(164, this.state.bpm + (rng() > 0.5 ? 14 : -12)));
      }
    }

    const density = Number((0.48 + rng() * 0.44).toFixed(2));
    const brightness = Number((0.42 + rng() * 0.5).toFixed(2));
    const speedMultiplier = Number(
      Math.max(0.85, Math.min(1.65, (nextBpm / 120) * (0.92 + density * 0.2))).toFixed(2),
    );

    this.state = {
      waveIndex: nextWave,
      bpm: nextBpm,
      speedMultiplier,
      density,
      brightness,
      styleLabel:
        primary.id === secondary.id ? primary.label : `${primary.label} × ${secondary.label}`,
      prompts,
      nextSwitchInSec: 15 + rng() * 10,
    };

    return {
      state: this.state,
      needsResetContext: shouldShiftBpm,
    };
  }
}

/**
 * Converts incoming mono PCM chunk samples into playable 4-lane RhythmTiles aligned to
 * the scheduled playback time (with ergonomic spacing & lane ergonomics).
 */
export class LiveChunkOnsetDetector {
  private tileCounter = 0;
  private lastLane = 1;
  private lastScheduledTimeSec = 0;

  public extractTilesFromChunk(
    monoSamples: Float32Array,
    sampleRate: number,
    chunkPlaybackStartSec: number,
    bpm: number,
  ): RhythmTile[] {
    if (monoSamples.length < sampleRate * 0.12) return [];

    const hopSamples = Math.max(256, Math.floor(sampleRate * 0.02)); // 20ms frames
    const frameCount = Math.floor(monoSamples.length / hopSamples);
    if (frameCount < 4) return [];

    const energies = new Float32Array(frameCount);
    let meanEnergy = 0;
    for (let f = 0; f < frameCount; f++) {
      let sum = 0;
      const base = f * hopSamples;
      for (let k = 0; k < hopSamples; k++) {
        const s = monoSamples[base + k];
        sum += s * s;
      }
      const rms = Math.sqrt(sum / hopSamples);
      energies[f] = rms;
      meanEnergy += rms;
    }
    meanEnergy /= frameCount;

    const beatDur = 60 / Math.max(80, Math.min(175, bpm));
    const stepQuantSec = beatDur * 0.5; // eighth-note grid quantization
    const minGapSec = Math.max(0.16, beatDur * 0.45);
    const threshold = Math.max(0.025, meanEnergy * 1.18);

    const tiles: RhythmTile[] = [];
    for (let f = 1; f < frameCount - 1; f++) {
      const cur = energies[f];
      const prev = energies[f - 1];
      const next = energies[f + 1];
      const flux = cur - prev;
      if (cur >= threshold && cur >= next && flux > meanEnergy * 0.14) {
        const rawTime = chunkPlaybackStartSec + (f * hopSamples) / sampleRate;
        const quantized = Math.round(rawTime / stepQuantSec) * stepQuantSec;
        if (quantized < 2.2) continue; // Keep comfortable opening lead-in
        if (quantized - this.lastScheduledTimeSec < minGapSec) continue;

        this.lastScheduledTimeSec = quantized;
        const lane = this.pickNextLane(tiles.length);
        const isHold = cur > meanEnergy * 1.85 && this.tileCounter % 6 === 0 && beatDur >= 0.4;
        const isChord = cur > meanEnergy * 2.15 && this.tileCounter % 9 === 0;

        this.tileCounter++;
        tiles.push({
          id: `arcade-t-${this.tileCounter}`,
          lane,
          timeSec: Number(quantized.toFixed(3)),
          durationSec: isHold ? Number((beatDur * 0.85).toFixed(3)) : 0,
          kind: isHold ? 'hold' : isChord ? 'chord' : 'tap',
          ratioKey: isHold ? '1' : '1/2',
          ratioToBeat: isHold ? 1 : 0.5,
          moduleIndex: 0,
        });

        if (isChord) {
          const secondLane = (lane + 2) % 4;
          this.tileCounter++;
          tiles.push({
            id: `arcade-t-${this.tileCounter}`,
            lane: secondLane,
            timeSec: Number(quantized.toFixed(3)),
            durationSec: 0,
            kind: 'chord',
            ratioKey: '1/2',
            ratioToBeat: 0.5,
            moduleIndex: 0,
            chordGroupId: `arc-cg-${this.tileCounter}`,
          });
        }
      }
    }

    // Fallback steady beat pulse if chunk was very quiet ambient so gameplay never stalls
    if (tiles.length === 0) {
      const chunkDur = monoSamples.length / sampleRate;
      const startBeat = Math.max(2.4, Math.ceil(chunkPlaybackStartSec / beatDur) * beatDur);
      for (let t = startBeat; t < chunkPlaybackStartSec + chunkDur - 0.1; t += beatDur) {
        if (t - this.lastScheduledTimeSec < minGapSec) continue;
        this.lastScheduledTimeSec = t;
        const lane = this.pickNextLane(tiles.length);
        this.tileCounter++;
        tiles.push({
          id: `arcade-t-${this.tileCounter}`,
          lane,
          timeSec: Number(t.toFixed(3)),
          durationSec: 0,
          kind: 'tap',
          ratioKey: '1',
          ratioToBeat: 1,
          moduleIndex: 0,
        });
      }
    }

    return tiles;
  }

  private pickNextLane(seedOffset: number): number {
    const candidates = [0, 1, 2, 3].filter((l) => l !== this.lastLane);
    const chosen = candidates[(this.tileCounter + seedOffset) % candidates.length] ?? 0;
    this.lastLane = chosen;
    return chosen;
  }
}
