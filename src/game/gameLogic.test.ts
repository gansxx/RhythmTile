import test from 'node:test';
import assert from 'node:assert/strict';
import { analyzePcmSamples } from './audioAnalyzer';
import { generateProportionalChart } from './rhythmGenerator';
import {
  BUILTIN_TRACK_POOL,
  encodeWavBuffer,
  pickDefaultThreeStages,
  synthesizeTrackPcm,
} from './synthLibrary';
import { RhythmGameEngine, MAX_LIVES } from './engine';

/**
 * Generates a custom synthetic music PCM track with a slow, sparse Intro
 * followed by a high-energy, fast-onset Drop section at an exact known BPM.
 */
function buildDynamicSectionTestPcm(bpm: number, durationSec: number, sampleRate = 22050): Float32Array {
  const totalSamples = Math.floor(durationSec * sampleRate);
  const pcm = new Float32Array(totalSamples);
  const beatDur = 60 / bpm;
  const totalBeats = Math.floor(durationSec / beatDur);

  const addPulse = (t0: number, freq: number, dur: number, gain: number) => {
    const start = Math.floor(t0 * sampleRate);
    const len = Math.floor(dur * sampleRate);
    for (let i = 0; i < len; i++) {
      const idx = start + i;
      if (idx >= totalSamples) break;
      const t = i / sampleRate;
      const env = Math.min(1, t / 0.005) * Math.exp(-t * 14) * gain;
      pcm[idx] +=
        (Math.sin(2 * Math.PI * freq * t) * 0.7 +
          Math.sin(2 * Math.PI * freq * 2 * t) * 0.3) *
        env;
    }
  };

  for (let b = 0; b < totalBeats; b++) {
    const t = b * beatDur;
    const progress = t / durationSec;
    if (progress < 0.4) {
      // Calm intro: gentle half-note pulse (every 2 beats)
      if (b % 2 === 0) {
        addPulse(t, 220, 0.25, 0.35);
      }
    } else if (progress < 0.7) {
      // Mid groove: quarter + eighth syncopation
      addPulse(t, 110, 0.14, 0.65);
      addPulse(t + beatDur * 0.5, 440, 0.1, 0.45);
    } else {
      // High-energy dense drop: quarter kick + rapid 16th-note percussive bursts
      addPulse(t, 95, 0.14, 0.92);
      addPulse(t + beatDur * 0.25, 660, 0.08, 0.7);
      addPulse(t + beatDur * 0.5, 520, 0.1, 0.85);
      addPulse(t + beatDur * 0.75, 880, 0.08, 0.72);
    }
  }

  return pcm;
}

test('Test 1: Basic gameplay engine supports hit scoring, hold notes, white-tile penalty, and victory/gameover', () => {
  const stages = pickDefaultThreeStages(20261129, 1.0);
  const stage = stages[0];
  assert.ok(stage.chart, 'Stage 1 should have a generated chart');
  const chart = stage.chart;

  const engine = new RhythmGameEngine(chart, stage.starThresholds, 0);

  // Must survive opening 2.4 seconds without any input (leadInSec >= 2.6s)
  const earlyTick = engine.tick(2.4, 0.016);
  assert.equal(earlyTick.outcome, 'playing');
  assert.equal(engine.lives, MAX_LIVES);
  assert.equal(earlyTick.newlyMissed.length, 0);

  // Hit the first tile accurately -> PERFECT + score + combo
  const firstTile = chart.tiles[0];
  const hitResult = engine.handleLanePress(firstTile.lane, firstTile.timeSec + 0.02);
  assert.equal(hitResult.hit, true);
  assert.equal(hitResult.grade, 'PERFECT');
  assert.ok(hitResult.scoreDelta >= 300);
  assert.equal(engine.combo, 1);

  // If it's a hold tile, advancing while holding accrues score and completes hold
  if (firstTile.kind === 'hold') {
    const holdTick = engine.tick(firstTile.timeSec + firstTile.durationSec, 0.05);
    assert.ok(holdTick.scoreDelta > 0);
    assert.equal(holdTick.completedHolds.length, 1);
  }

  // Step on an empty white lane -> WHITE_TILE penalty resets combo & loses 1 life
  const emptyLane = (firstTile.lane + 1) % 4;
  const whiteTap = engine.handleLanePress(emptyLane, firstTile.timeSec + 0.03);
  assert.equal(whiteTap.hit, false);
  assert.equal(whiteTap.grade, 'WHITE_TILE');
  assert.equal(engine.combo, 0);
  assert.equal(engine.lives, MAX_LIVES - 1);

  // Two more white-tile errors exhaust all 3 lives -> gameover
  engine.handleLanePress(emptyLane, firstTile.timeSec + 0.04);
  const finalTap = engine.handleLanePress(emptyLane, firstTile.timeSec + 0.05);
  assert.equal(finalTap.triggeredGameOver, true);
  assert.equal(engine.outcome, 'gameover');
  const snap = engine.getSnapshot(firstTile.timeSec + 0.05);
  assert.equal(snap.outcome, 'gameover');
  assert.equal(snap.lives, 0);
});

test('Test 2: Audio analysis & proportional rhythm modules strictly follow beat ratios (not naive 1-beat-1-tile) and scale density with musical intensity', () => {
  const sampleRate = 22050;
  const trueBpm = 128;
  const pcm = buildDynamicSectionTestPcm(trueBpm, 24, sampleRate);

  // Also verify WAV encoding header validity
  const wav = encodeWavBuffer(pcm, sampleRate);
  assert.equal(String.fromCharCode(wav[0], wav[1], wav[2], wav[3]), 'RIFF');
  assert.equal(String.fromCharCode(wav[8], wav[9], wav[10], wav[11]), 'WAVE');

  const analysis = analyzePcmSamples(pcm, sampleRate);
  assert.ok(analysis.onsets.length >= 18, `Expected >= 18 onsets, got ${analysis.onsets.length}`);

  // Detected BPM should match ground truth (or exact octave 0.5x/2x within tight margin)
  const bpmRatio = analysis.detectedBpm / trueBpm;
  const closeToTrue = Math.abs(bpmRatio - 1) <= 0.08;
  const closeToDouble = Math.abs(bpmRatio - 2) <= 0.08;
  const closeToHalf = Math.abs(bpmRatio - 0.5) <= 0.08;
  assert.ok(
    closeToTrue || closeToDouble || closeToHalf,
    `Detected BPM ${analysis.detectedBpm} should track ground truth ${trueBpm}`,
  );

  // Generate proportional chart at 1.0x and 1.5x speed/density multipliers
  const chartBase = generateProportionalChart(analysis, { ratioScale: 1.0, seed: 42 });
  const chartFast = generateProportionalChart(analysis, { ratioScale: 1.5, seed: 42 });

  // 1) Must generate multiple rhythm modules
  assert.ok(chartBase.modules.length >= 2, `Expected >= 2 rhythm modules, got ${chartBase.modules.length}`);

  // 2) Must lock strictly onto rational ratios of the detected beat duration (>= 90%)
  assert.ok(
    chartBase.metrics.beatLockRatio >= 0.9,
    `Expected beatLockRatio >= 0.90, got ${chartBase.metrics.beatLockRatio}`,
  );

  // 3) Must NOT be a naive 1-beat-1-tile grid!
  assert.ok(
    chartBase.metrics.uniqueRatiosUsed >= 3,
    `Expected >= 3 distinct beat ratios, got ${chartBase.metrics.uniqueRatiosUsed}`,
  );
  assert.ok(
    chartBase.metrics.nonUniformityScore >= 0.4,
    `Expected nonUniformityScore >= 0.40 (not 1-beat-1-tile), got ${chartBase.metrics.nonUniformityScore}`,
  );

  // 4) Faster / higher-energy sections must produce denser tiles per second than calmer intro section
  const firstModule = chartBase.modules[0];
  const peakModule = chartBase.modules[chartBase.modules.length - 1];
  const firstDensity = firstModule.tileCount / Math.max(0.5, firstModule.endSec - firstModule.startSec);
  const peakDensity = peakModule.tileCount / Math.max(0.5, peakModule.endSec - peakModule.startSec);
  assert.ok(
    peakDensity > firstDensity,
    `Expected peak module density (${peakDensity.toFixed(2)}/s) > intro density (${firstDensity.toFixed(2)}/s)`,
  );

  // 5) Higher speed multiplier (1.5x) produces denser total chart while preserving ergonomic spacing >= 120ms
  assert.ok(
    chartFast.tiles.length > chartBase.tiles.length,
    `Expected 1.5x scale (${chartFast.tiles.length} tiles) > 1.0x scale (${chartBase.tiles.length} tiles)`,
  );

  const uniqueTimesFast = Array.from(new Set(chartFast.tiles.map((t) => t.timeSec))).sort((a, b) => a - b);
  for (let i = 1; i < uniqueTimesFast.length; i++) {
    const gap = uniqueTimesFast[i] - uniqueTimesFast[i - 1];
    assert.ok(
      gap >= 0.12,
      `Ergonomic spacing guard violated: found gap ${gap.toFixed(4)}s < 0.12s`,
    );
  }
});

test('Test 3: Different musical styles auto-select distinct dynamic background themes & random 3-stage lineup configures 3 valid levels', () => {
  const nocturne = BUILTIN_TRACK_POOL.find((t) => t.id === 'moonlight-prelude')!;
  const synth = BUILTIN_TRACK_POOL.find((t) => t.id === 'obsidian-pulse-synth')!;

  const a1 = analyzePcmSamples(synthesizeTrackPcm(nocturne, 22050), 22050);
  const a2 = analyzePcmSamples(synthesizeTrackPcm(synth, 22050), 22050);
  assert.notEqual(
    a1.suggestedThemeId,
    a2.suggestedThemeId,
    `Expected calm nocturne (${a1.suggestedThemeId}) and fast synth (${a2.suggestedThemeId}) to classify into different themes`,
  );

  const lineupA = pickDefaultThreeStages(20261129, 1.0);
  assert.equal(lineupA.length, 3);
  assert.deepEqual(
    lineupA.map((s) => s.stageNumber),
    [1, 2, 3],
  );
  const idsA = new Set(lineupA.map((s) => s.synthTrackId));
  assert.equal(idsA.size, 3, 'All 3 default stages must be distinct tracks');

  for (const st of lineupA) {
    assert.ok(st.chart && st.chart.tiles.length >= 25);
    assert.ok(st.chart.metrics.beatLockRatio >= 0.9);
    assert.ok(st.chart.metrics.uniqueRatiosUsed >= 3);
  }

  // Different seed produces a valid 3-stage lineup too
  const lineupB = pickDefaultThreeStages(9876543, 1.0);
  assert.equal(lineupB.length, 3);
  assert.notEqual(
    lineupA.map((s) => s.synthTrackId).join(','),
    lineupB.map((s) => s.synthTrackId).join(','),
  );
});
