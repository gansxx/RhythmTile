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

test('Test 4: Endless Mode streams progressive laps, escalates speed, reports signed timingDeltaMs, and never triggers premature victory', () => {
  const stages = pickDefaultThreeStages(20261129, 1.0);
  const stage = stages[0];
  assert.ok(stage.chart && stage.analysis);

  const engine = new RhythmGameEngine(stage.chart, stage.starThresholds, 0, {
    mode: 'endless',
    analysis: stage.analysis,
    ratioScale: 1.0,
  });

  const initialTileCount = engine.tileStates.length;
  const firstTile = engine.tileStates[0].tile;
  const secondTile = engine.tileStates[1].tile;

  // Early hit should yield negative timingDeltaMs
  const earlyRes = engine.handleLanePress(firstTile.lane, firstTile.timeSec - 0.045);
  assert.equal(earlyRes.hit, true);
  assert.ok(
    typeof earlyRes.timingDeltaMs === 'number' && earlyRes.timingDeltaMs < -30,
    `Expected negative timingDeltaMs for early hit, got ${earlyRes.timingDeltaMs}`,
  );

  // Late hit should yield positive timingDeltaMs
  const lateRes = engine.handleLanePress(secondTile.lane, secondTile.timeSec + 0.05);
  assert.equal(lateRes.hit, true);
  assert.ok(
    typeof lateRes.timingDeltaMs === 'number' && lateRes.timingDeltaMs > 30,
    `Expected positive timingDeltaMs for late hit, got ${lateRes.timingDeltaMs}`,
  );

  // Hit all remaining tiles through Lap 1 and advance past the track duration
  let simTime = 0;
  const lap1End = stage.chart.durationSec;
  while (simTime < lap1End + 2.5) {
    for (let i = engine.getScanStartIndex(); i < engine.tileStates.length; i++) {
      const ts = engine.tileStates[i];
      if (!ts.hit && !ts.missed && Math.abs(ts.tile.timeSec - simTime) <= 0.03) {
        engine.handleLanePress(ts.tile.lane, ts.tile.timeSec);
      }
    }
    engine.tick(simTime, 0.02);
    simTime += 0.02;
  }

  // Must still be playing (no premature victory), have streamed additional tiles, entered lap >= 2, and accelerated speed
  assert.equal(engine.outcome, 'playing');
  assert.ok(
    engine.tileStates.length > initialTileCount,
    `Expected endless mode to stream more tiles (${engine.tileStates.length} > ${initialTileCount})`,
  );
  assert.ok(engine.endlessLap >= 2, `Expected endlessLap >= 2, got ${engine.endlessLap}`);
  assert.ok(
    engine.currentSpeedFactor > 1.0,
    `Expected speed multiplier > 1.0 on lap ${engine.endlessLap}, got ${engine.currentSpeedFactor}`,
  );
  assert.ok(
    engine.getCurrentScrollSeconds() < stage.chart.scrollSeconds,
    'Scroll duration should shorten as endless speed escalates',
  );
});

test('Test 5: Expanded 8 visual themes are all defined with valid palettes and acoustic classification covers distinct moods', async () => {
  const { THEME_LIST, selectThemeFromAudioFeatures } = await import('./themes');
  assert.equal(THEME_LIST.length, 8, `Expected 8 visual themes, got ${THEME_LIST.length}`);

  const ids = new Set<string>();
  for (const t of THEME_LIST) {
    assert.ok(!ids.has(t.id), `Duplicate theme id: ${t.id}`);
    ids.add(t.id);
    assert.ok(t.backdropUrl.startsWith('/src/assets/images/'), `Invalid backdropUrl for ${t.id}`);
    assert.ok(t.name.length >= 2);
  }

  const makeFeatures = (
    bpm: number,
    brightness: number,
    bassRatio: number,
    averageEnergy: number,
    dynamicRange: number,
  ) => ({
    bpm,
    beatDurationSec: 60 / bpm,
    durationSec: 30,
    brightness,
    bassRatio,
    averageEnergy,
    dynamicRange,
    onsetDensity: 2.2,
  });

  const samples = [
    selectThemeFromAudioFeatures(makeFeatures(92, 0.62, 0.28, 0.32, 0.4)), // sakura-mist
    selectThemeFromAudioFeatures(makeFeatures(120, 0.62, 0.30, 0.48, 0.42)), // cerulean-glass
    selectThemeFromAudioFeatures(makeFeatures(102, 0.36, 0.30, 0.35, 0.38)), // bamboo-rain
    selectThemeFromAudioFeatures(makeFeatures(84, 0.24, 0.38, 0.28, 0.35)), // ink-nocturne
    selectThemeFromAudioFeatures(makeFeatures(124, 0.40, 0.48, 0.55, 0.45)), // aurora-fjord
    selectThemeFromAudioFeatures(makeFeatures(122, 0.30, 0.48, 0.50, 0.42)), // amber-dusk
    selectThemeFromAudioFeatures(makeFeatures(126, 0.34, 0.50, 0.62, 0.65)), // crimson-opera
    selectThemeFromAudioFeatures(makeFeatures(148, 0.60, 0.65, 0.78, 0.50)), // obsidian-pulse
  ];
  const uniqueClassified = new Set(samples);
  assert.equal(
    uniqueClassified.size,
    8,
    `Expected acoustic classifier to reach all 8 themes, got ${uniqueClassified.size}`,
  );
});

test('Test 6: AI prompt library provides >= 10 categorized templates, duration-to-model mapping, and diverse random music ideas', async () => {
  const {
    AI_DURATION_OPTIONS,
    AI_PROMPT_TEMPLATES,
    generateRandomAiMusicIdea,
    resolveLyriaModelForDuration,
  } = await import('./aiPromptLibrary');

  assert.ok(
    AI_PROMPT_TEMPLATES.length >= 16,
    `Expected >= 16 prompt templates, got ${AI_PROMPT_TEMPLATES.length}`,
  );
  const categories = new Set(AI_PROMPT_TEMPLATES.map((t) => t.category));
  assert.equal(categories.size, 7, 'Templates should span all 7 musical categories');

  assert.deepEqual(
    AI_DURATION_OPTIONS.map((o) => o.seconds),
    [30, 60, 90, 120, 180, 210, 240],
  );
  assert.equal(resolveLyriaModelForDuration(30), 'lyria-3-clip-preview');
  assert.equal(resolveLyriaModelForDuration(60), 'lyria-3.5');
  assert.equal(resolveLyriaModelForDuration(90), 'lyria-3.5');
  assert.equal(resolveLyriaModelForDuration(240), 'lyria-3.5');

  const first = generateRandomAiMusicIdea();
  assert.ok(first.title.length >= 3);
  assert.ok(first.prompt.includes('BPM'));
  assert.ok(first.bpmHint >= 90 && first.bpmHint <= 165);

  const second = generateRandomAiMusicIdea(first.title);
  assert.notEqual(second.title, first.title, 'Consecutive random ideas should vary');
});

test('Test 7: Android native bridge routes Lyria + Keystore cleanly and Web JSON parser guards empty 404 bodies', async () => {
  const {
    clearAndroidApiKey,
    getAndroidKeyStatus,
    parseJsonResponseSafely,
    requestLyriaMusic,
    saveAndroidApiKey,
  } = await import('../utils/androidBridge');

  // 1. Safe JSON parser must never throw on empty 404 (Android WebViewAssetLoader bug) or HTML fallback
  const emptyResult = await parseJsonResponseSafely({ text: async () => '' });
  assert.equal(emptyResult.ok, false);
  if (!emptyResult.ok) assert.equal(emptyResult.reason, 'empty');

  const htmlResult = await parseJsonResponseSafely({
    text: async () => '<!doctype html><html></html>',
  });
  assert.equal(htmlResult.ok, false);
  if (!htmlResult.ok) assert.equal(htmlResult.reason, 'html');

  const validResult = await parseJsonResponseSafely<{ ok: boolean }>({
    text: async () => '{"ok":true}',
  });
  assert.equal(validResult.ok, true);
  if (validResult.ok) assert.equal(validResult.data.ok, true);

  // 2. Simulated Android Native Bridge (Android Keystore + /__native_audio/ binary fetch)
  const globalAny = globalThis as unknown as {
    window?: Record<string, unknown>;
    fetch?: typeof fetch;
  };
  const prevWindow = globalAny.window;
  const prevFetch = globalAny.fetch;

  let storedNativeKey = '';
  const fakeWindow: Record<string, unknown> = {};
  fakeWindow.RhythmAndroidBridge = {
    isNativeAndroid: () => true,
    getKeyStatus: () =>
      JSON.stringify({
        available: true,
        hasSavedKey: storedNativeKey.length > 0,
        maskedKey: storedNativeKey ? 'AIza••••••9999' : '',
        backend: 'Android Keystore (AES-256-GCM)',
      }),
    saveApiKey: (raw: string) => {
      storedNativeKey = raw.trim();
      return JSON.stringify({
        ok: true,
        hasSavedKey: storedNativeKey.length > 0,
        maskedKey: storedNativeKey ? 'AIza••••••9999' : '',
        backend: 'Android Keystore (AES-256-GCM)',
      });
    },
    clearApiKey: () => {
      storedNativeKey = '';
      return JSON.stringify({
        ok: true,
        hasSavedKey: false,
        maskedKey: '',
        backend: 'Android Keystore (AES-256-GCM)',
      });
    },
    generateLyriaMusic: (requestId: string, requestJson: string) => {
      const parsedReq = JSON.parse(requestJson) as { model?: string; durationSec?: number };
      const cb = fakeWindow.__rhythmAndroidLyriaCallback as (
        id: string,
        payload: string,
      ) => void;
      queueMicrotask(() => {
        cb(
          requestId,
          JSON.stringify({
            ok: true,
            audioUrl: 'https://appassets.androidplatform.net/__native_audio/test-token',
            mimeType: 'audio/wav',
            lyrics: 'Android native track',
            model: parsedReq.model ?? 'lyria-3-clip-preview',
            durationSec: parsedReq.durationSec ?? 15,
            keySaved: true,
            maskedKey: 'AIza••••••9999',
          }),
        );
      });
    },
  };

  try {
    globalAny.window = fakeWindow;
    globalAny.fetch = (async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith('/__native_audio/test-token')) {
        const bytes = new Uint8Array([0x52, 0x49, 0x46, 0x46]).buffer;
        return {
          ok: true,
          status: 200,
          arrayBuffer: async () => bytes,
        } as Response;
      }
      return {
        ok: false,
        status: 404,
        text: async () => '',
      } as Response;
    }) as typeof fetch;

    assert.equal(getAndroidKeyStatus().available, true);
    assert.equal(getAndroidKeyStatus().hasSavedKey, false);

    const saved = saveAndroidApiKey('AIzaTestSecretKey9999');
    assert.equal(saved.ok, true);
    assert.equal(saved.status.hasSavedKey, true);
    assert.equal(saved.status.maskedKey, 'AIza••••••9999');

    const nativeResp = await requestLyriaMusic({
      prompt: 'Instrumental piano test',
      model: 'lyria-3-clip-preview',
      bpmHint: 120,
      durationSec: 30,
    });
    assert.equal(nativeResp.kind, 'bytes');
    if (nativeResp.kind === 'bytes') {
      assert.equal(nativeResp.audioBytes.byteLength, 4);
      assert.equal(nativeResp.mimeType, 'audio/wav');
      assert.equal(nativeResp.lyrics, 'Android native track');
    }

    const cleared = clearAndroidApiKey();
    assert.equal(cleared.ok, true);
    assert.equal(cleared.status.hasSavedKey, false);

    // 3. Without native bridge, an empty 404 from /api/lyria/generate produces a clear actionable error (never Unexpected end of JSON input)
    delete fakeWindow.RhythmAndroidBridge;
    await assert.rejects(
      () =>
        requestLyriaMusic({
          prompt: 'Instrumental test',
          model: 'lyria-3-clip-preview',
          bpmHint: 120,
          durationSec: 30,
        }),
      (err: unknown) => {
        assert.ok(err instanceof Error);
        assert.ok(err.message.includes('HTTP 404'));
        assert.ok(!err.message.includes('Unexpected end of JSON'));
        return true;
      },
    );
  } finally {
    globalAny.window = prevWindow;
    globalAny.fetch = prevFetch;
  }
});

test('Test 8: Dynamic AI Skin Engine provides structural Pixel Arcade sample and sanitizes untrusted AI JSON', async () => {
  const { PIXEL_ARCADE_SKIN, SAMPLE_SKIN_PACKS, sanitizeGameSkinPack } = await import(
    './skinEngine'
  );

  assert.ok(SAMPLE_SKIN_PACKS.length >= 3);
  assert.equal(PIXEL_ARCADE_SKIN.ui.fontStyle, 'pixel');
  assert.equal(PIXEL_ARCADE_SKIN.ui.borderRadiusPx, 0);
  assert.equal(PIXEL_ARCADE_SKIN.ui.shadowStyle, 'hard-pixel');
  assert.equal(PIXEL_ARCADE_SKIN.canvas.tileShape, 'pixel-bevel');
  assert.equal(PIXEL_ARCADE_SKIN.canvas.tileTexture, 'pixel-dither');
  assert.equal(PIXEL_ARCADE_SKIN.canvas.particleShape, 'pixel-square');
  assert.equal(PIXEL_ARCADE_SKIN.canvas.pixelateCanvas, true);
  assert.ok(PIXEL_ARCADE_SKIN.canvas.scanlineOpacity > 0);

  // Untrusted AI payload attempting XSS / CSS injection / bad URL / out-of-range values
  const malicious = {
    name: '<script>alert(1)</script>赛博霓虹',
    ui: {
      fontStyle: 'expression(alert(1))',
      borderRadiusPx: 9999,
      backdropUrl: 'javascript:alert(1)',
      accentHex: 'red; background:url(https://evil.test)',
    },
    canvas: {
      tileShape: 'evil-shape',
      scanlineOpacity: 50,
    },
  };
  const safe = sanitizeGameSkinPack(malicious, { author: 'openai' });
  assert.equal(safe.author, 'openai');
  assert.ok(!safe.name.includes('<script>'));
  assert.equal(safe.ui.backdropUrl, undefined);
  assert.ok(safe.ui.borderRadiusPx <= 24);
  assert.ok(safe.canvas.scanlineOpacity <= 0.25);
  assert.ok(!safe.ui.accentHex.includes('url('));
});

test('Test 9: Music taxonomy lightweight classifier and Remix generator (mirror & syncopated)', async () => {
  const { classifyMusicLightweight, createRemixStage } = await import('./musicTaxonomy');

  assert.equal(
    classifyMusicLightweight({ title: '8-Bit Retro Boss Chiptune', bpm: 152 }).category,
    'pixel-arcade',
  );
  assert.equal(
    classifyMusicLightweight({ title: '青岚竹笛古筝夜雨', bpm: 102 }).category,
    'oriental',
  );
  assert.equal(
    classifyMusicLightweight({ title: 'Neon Cyber Trance Drop', bpm: 142 }).category,
    'electronic',
  );

  const stages = pickDefaultThreeStages(20261129, 1.0);
  const src = stages[0];
  const mirrorRemix = createRemixStage(src, {
    remixTitle: '镜像测试',
    remixStyle: 'mirror',
    ratioScale: 1.0,
    seed: 12345,
  });
  assert.equal(mirrorRemix.remixOfId, src.id);
  assert.equal(mirrorRemix.remixStyle, 'mirror');
  assert.ok((mirrorRemix.chart?.tiles.length ?? 0) > 10);

  const syncRemix = createRemixStage(src, {
    remixTitle: '切分双押测试',
    remixStyle: 'syncopated',
    ratioScale: 1.25,
    seed: 12345,
  });
  assert.ok(
    (syncRemix.chart?.metrics.chordPairCount ?? 0) > 0,
    'Syncopated remix should include chord pairs',
  );
});

test('Test 10: RhythmGameEngine charges and triggers FEVER 2x surge on consecutive hits', () => {
  const stages = pickDefaultThreeStages(20261129, 1.0);
  const stage = stages[0];
  assert.ok(stage.chart);

  const engine = new RhythmGameEngine(stage.chart, stage.starThresholds, 0, {
    mode: 'stage',
    analysis: stage.analysis,
    ratioScale: 1.0,
  });

  // Hit 13 consecutive tiles PERFECT (13 * 8% = 104% -> activates FEVER 2x on hit 13!)
  let activated = false;
  let scoreDuringFever = 0;
  for (let i = 0; i < Math.min(15, stage.chart.tiles.length); i++) {
    const tile = stage.chart.tiles[i];
    const outcome = engine.handleLanePress(tile.lane, tile.timeSec);
    assert.equal(outcome.hit, true);
    if (outcome.feverActivatedNow) activated = true;
    if (i === 13) scoreDuringFever = outcome.scoreDelta;
    engine.handleLaneRelease(tile.lane);
  }

  assert.equal(activated, true, '13 PERFECT hits should activate FEVER 2x');
  assert.equal(engine.feverActive, true);
  assert.equal(engine.feverTriggeredCount, 1);
  assert.ok(scoreDuringFever >= 600, `Expected 2x fever score delta >= 600, got ${scoreDuringFever}`);

  // Tick past FEVER_DURATION_SEC (8.0s) and ensure FEVER expires cleanly
  engine.tick(stage.chart.tiles[14].timeSec + 0.1, 8.5);
  assert.equal(engine.feverActive, false);
  assert.equal(engine.feverCharge, 0);
});

test('Test 11: Engagement loop computes deterministic Daily Challenge, Mastery Rank, Streak, and Achievements', async () => {
  const {
    computeMasteryRank,
    computeNextStreak,
    createDefaultPlayerProgress,
    evaluateRunProgress,
    getDailyChallenge,
  } = await import('./engagement');

  const stages = pickDefaultThreeStages(20261129, 1.0);
  const d1 = getDailyChallenge(stages, '2026-12-02');
  const d2 = getDailyChallenge(stages, '2026-12-02');
  assert.equal(d1.stageId, d2.stageId);
  assert.equal(d1.ratioScale, d2.ratioScale);

  assert.equal(computeMasteryRank(98, 0, 0), 'S+');
  assert.equal(computeMasteryRank(94, 1, 0), 'S');
  assert.equal(computeMasteryRank(86, 2, 0), 'A');
  assert.equal(computeMasteryRank(60, 5, 1), 'C');

  assert.equal(computeNextStreak(null, 0, '2026-12-02'), 1);
  assert.equal(computeNextStreak('2026-12-01', 3, '2026-12-02'), 4);
  assert.equal(computeNextStreak('2026-11-28', 3, '2026-12-02'), 1);

  const init = createDefaultPlayerProgress();
  const evalRes = evaluateRunProgress(
    init,
    {
      mode: 'stage',
      score: 18500,
      bestScore: 18500,
      combo: 55,
      maxCombo: 55,
      lives: 3,
      maxLives: 3,
      perfectCount: 52,
      greatCount: 3,
      goodCount: 0,
      missCount: 0,
      whiteTileCount: 0,
      totalTiles: 55,
      resolvedTiles: 55,
      accuracy: 99,
      stars: 3,
      progressRatio: 1,
      endlessLap: 1,
      speedMultiplier: 1,
      survivalSec: 26,
      feverCharge: 50,
      feverActive: false,
      feverRemainingSec: 0,
      feverTriggeredCount: 2,
      outcome: 'victory',
    },
    {
      stageId: d1.stageId,
      dailyChallenge: d1,
      todayKey: '2026-12-02',
      feverTriggeredInRun: true,
    },
  );

  assert.equal(evalRes.dailyCompletedNow, true);
  assert.equal(evalRes.next.dailyStreak, 1);
  assert.ok(evalRes.newlyUnlocked.includes('first-clear'));
  assert.ok(evalRes.newlyUnlocked.includes('full-combo'));
  assert.ok(evalRes.newlyUnlocked.includes('combo-50'));
  assert.ok(evalRes.newlyUnlocked.includes('fever-surge'));
  assert.ok(evalRes.newlyUnlocked.includes('daily-champion'));
});

test('Test 12: GitHub Releases update checker compares semver and enforces trusted repo URLs', async () => {
  const {
    buildUpdateResultFromGithubRelease,
    compareVersions,
    isTrustedGithubReleaseUrl,
  } = await import('../utils/updateChecker');

  assert.ok(compareVersions('1.2.0', '1.0.0') > 0);
  assert.ok(compareVersions('v1.0.10', '1.0.2') > 0);
  assert.equal(compareVersions('v1.0.0', '1.0.0'), 0);
  assert.ok(compareVersions('0.9.9', '1.0.0') < 0);

  assert.equal(
    isTrustedGithubReleaseUrl('https://github.com/gansxx/RhythmTile/releases/tag/v1.1.0'),
    true,
  );
  assert.equal(isTrustedGithubReleaseUrl('https://evil.example/RhythmTile.apk'), false);
  assert.equal(isTrustedGithubReleaseUrl('javascript:alert(1)'), false);

  const parsed = buildUpdateResultFromGithubRelease(
    {
      tag_name: 'v1.2.0',
      name: 'v1.2.0 像素风格更新',
      body: '新增像素皮肤与曲库管理',
      html_url: 'https://github.com/gansxx/RhythmTile/releases/tag/v1.2.0',
      assets: [
        {
          name: 'RhythmTile-v1.2.0.apk',
          size: 8_500_000,
          browser_download_url:
            'https://github.com/gansxx/RhythmTile/releases/download/v1.2.0/RhythmTile-v1.2.0.apk',
        },
      ],
    },
    '1.0.0',
  );
  assert.equal(parsed.hasUpdate, true);
  assert.equal(parsed.latestVersion, '1.2.0');
  assert.equal(parsed.apkAssets.length, 1);
});

test('Test 13: Dynamic skin presets & resolveDynamicSkinFrame compute segmented opacity & background transitions cleanly', async () => {
  const {
    PRISM_PULSE_DYNAMIC_SKIN,
    INK_CLOUD_DYNAMIC_SKIN,
    SAMPLE_SKIN_PACKS,
    sanitizeGameSkinPack,
  } = await import('./skinEngine');
  const { resolveDynamicSkinFrame } = await import('./skinCanvasRenderer');

  assert.ok(SAMPLE_SKIN_PACKS.some((s) => s.id === PRISM_PULSE_DYNAMIC_SKIN.id));
  assert.ok(SAMPLE_SKIN_PACKS.some((s) => s.id === INK_CLOUD_DYNAMIC_SKIN.id));
  assert.equal(PRISM_PULSE_DYNAMIC_SKIN.dynamicEffects?.enabled, true);

  const calmFrame = resolveDynamicSkinFrame(PRISM_PULSE_DYNAMIC_SKIN, 5, 120, 'calm', 0.1);
  const dropFrame = resolveDynamicSkinFrame(PRISM_PULSE_DYNAMIC_SKIN, 90, 120, 'drop', 0.9);
  assert.equal(calmFrame.enabled, true);
  assert.notEqual(calmFrame.bgColorB, dropFrame.bgColorB);
  assert.ok(dropFrame.pulseIntensity > calmFrame.pulseIntensity);
  assert.ok(calmFrame.trackOpacity >= 0.35 && calmFrame.trackOpacity <= 1.0);
  assert.ok(dropFrame.tileOpacity >= 0.55 && dropFrame.tileOpacity <= 1.0);

  // Sanitizer clamps invalid dynamicEffects values and preserves safe colors
  const sanitized = sanitizeGameSkinPack({
    name: 'Test Dynamic',
    dynamicEffects: {
      enabled: true,
      opacityPulse: { trackMin: 0.01, trackMax: 2.0, tileMin: 0.1, tileMax: 5.0, speedHz: 99 },
      backgroundMotion: { mode: 'aurora-shift', palette: ['invalid', '#112233', '#445566'], speed: 10 },
      sections: [
        { intensity: 'drop', trackOpacity: 0.05, tileOpacity: 2.0, bgColorA: '#000000', bgColorB: 'bad()' },
      ],
    },
  });
  assert.ok(sanitized.dynamicEffects?.enabled);
  assert.ok(sanitized.dynamicEffects!.opacityPulse.trackMin >= 0.35);
  assert.ok(sanitized.dynamicEffects!.opacityPulse.trackMax <= 1.0);
  assert.equal(sanitized.dynamicEffects!.sections[0].trackOpacity, 0.35);
  assert.equal(sanitized.dynamicEffects!.sections[0].tileOpacity, 1.0);
});

test('Test 14: AI prompt library supports 90s default, 240s max, lyria-3.5 routing, and full lyrics templates', async () => {
  const {
    AI_DURATION_OPTIONS,
    AI_PROMPT_TEMPLATES,
    DEFAULT_AI_DURATION_SEC,
    buildStructuredDurationPrompt,
    clampAiDurationSec,
    resolveLyriaModelForDuration,
  } = await import('./aiPromptLibrary');

  assert.equal(DEFAULT_AI_DURATION_SEC, 90);
  assert.ok(AI_DURATION_OPTIONS.some((o) => o.seconds >= 180));
  assert.ok(AI_DURATION_OPTIONS.some((o) => o.seconds === 240));
  assert.equal(clampAiDurationSec(undefined), 90);
  assert.equal(clampAiDurationSec(180), 180);
  assert.equal(clampAiDurationSec(300), 240);

  assert.equal(resolveLyriaModelForDuration(30, false), 'lyria-3-clip-preview');
  assert.equal(resolveLyriaModelForDuration(30, true), 'lyria-3.5');
  assert.equal(resolveLyriaModelForDuration(90, false), 'lyria-3.5');
  assert.equal(resolveLyriaModelForDuration(180, false), 'lyria-3.5');

  const lyricsTemplates = AI_PROMPT_TEMPLATES.filter((t) => t.hasLyrics);
  assert.ok(lyricsTemplates.length >= 6, `Expected >= 6 lyrics templates, got ${lyricsTemplates.length}`);
  assert.ok(lyricsTemplates.every((t) => t.prompt.includes('[Chorus]')));

  const structured = buildStructuredDurationPrompt('Epic piano rock', 180, 140);
  assert.ok(structured.includes('180-second'));
  assert.ok(structured.includes('[0:00 -'));
  assert.ok(structured.includes('3:00'));
});

test('Test 15: Full-pool random selection covers all 5 builtin + custom tracks and Endless playlist rotation switches sequentially & randomly', async () => {
  const {
    buildFullTrackPool,
    pickNextEndlessTrack,
    pickRandomStagesFromAll,
    resolveEndlessPlaylist,
  } = await import('./playlistUtils');

  const initialThree = pickDefaultThreeStages(20261129, 1.0);
  const customStage = {
    ...initialThree[0],
    id: 'custom-fav-1',
    title: '自定义收藏曲',
    source: 'lyria' as const,
    favorite: true,
    folderIds: ['folder-night'],
  };
  const fullPool = buildFullTrackPool([...initialThree, customStage], 1.0);
  assert.equal(fullPool.length, 6, '5 builtin blueprints + 1 custom track = 6 total');

  const randomSample = pickRandomStagesFromAll(fullPool, 5);
  assert.equal(randomSample.length, 5);
  assert.equal(new Set(randomSample.map((s) => s.id)).size, 5);

  const favList = resolveEndlessPlaylist(fullPool, { type: 'favorites' });
  assert.equal(favList.length, 1);
  assert.equal(favList[0].id, 'custom-fav-1');

  const folderList = resolveEndlessPlaylist(fullPool, { type: 'folder', folderId: 'folder-night' });
  assert.equal(folderList.length, 1);

  const allList = resolveEndlessPlaylist(fullPool, { type: 'all' });
  const seqNext = pickNextEndlessTrack(allList, allList[0].id, 'sequential');
  assert.equal(seqNext?.id, allList[1].id);
  const shufNext = pickNextEndlessTrack(allList, allList[0].id, 'shuffle', () => 0.4);
  assert.ok(shufNext && shufNext.id !== allList[0].id);

  // Engine seamless playlist chart append
  const eng = new RhythmGameEngine(allList[0].chart!, allList[0].starThresholds, 0, {
    mode: 'endless',
    endlessPlaylistEnabled: true,
    initialTrackTitle: allList[0].title,
  });
  const countBefore = eng.tileStates.length;
  eng.appendPlaylistTrackChart(allList[1].chart!, allList[1].title, allList[1].bpm);
  assert.ok(eng.tileStates.length > countBefore);
  assert.ok(eng.modules.some((m) => m.name.includes(allList[1].title)));
});

test('Test 16: Rogue mode state machine runs 3 local stages with +1 heal, unlocks dual AI branches at depth 3, and settles cleanly on gameover (0 real API calls)', async () => {
  const {
    advanceAfterRogueStageClear,
    applyGeneratedRogueBranchStage,
    buildContinueHarderPrompt,
    createInitialRogueRun,
    finalizeRogueGameOver,
  } = await import('./rogueMode');
  const { buildFullTrackPool } = await import('./playlistUtils');

  const pool = buildFullTrackPool(pickDefaultThreeStages(20261129, 1.0), 1.0);
  let run = createInitialRogueRun(pool, 0, () => 0.3);
  assert.equal(run.initialQueue.length, 3);
  assert.equal(run.depth, 1);
  assert.equal(run.status, 'playing');

  const fakeClearSnap = (lives: number, score: number) => ({
    mode: 'rogue' as const,
    score,
    bestScore: score,
    combo: 20,
    maxCombo: 20,
    lives,
    maxLives: MAX_LIVES,
    perfectCount: 20,
    greatCount: 0,
    goodCount: 0,
    missCount: 0,
    whiteTileCount: 0,
    totalTiles: 20,
    resolvedTiles: 20,
    accuracy: 100,
    stars: 3,
    progressRatio: 1,
    endlessLap: 1,
    speedMultiplier: 1,
    survivalSec: 26,
    feverCharge: 0,
    feverActive: false,
    feverRemainingSec: 0,
    feverTriggeredCount: 0,
    outcome: 'victory' as const,
  });

  // Clear Depth 1 with 1 life -> heals to 2 lives and advances to local Stage 2
  const adv1 = advanceAfterRogueStageClear(run, fakeClearSnap(1, 5000));
  assert.equal(adv1.nextAction, 'play-next-local');
  assert.equal(adv1.healedToLives, 2);
  assert.equal(adv1.nextState.depth, 2);

  // Clear Depth 2 with 2 lives -> heals to 3 lives and advances to local Stage 3
  const adv2 = advanceAfterRogueStageClear(adv1.nextState, fakeClearSnap(2, 6000));
  assert.equal(adv2.nextAction, 'play-next-local');
  assert.equal(adv2.healedToLives, 3);
  assert.equal(adv2.nextState.depth, 3);

  // Clear Depth 3 -> enters branch-select
  const adv3 = advanceAfterRogueStageClear(adv2.nextState, fakeClearSnap(3, 7000));
  assert.equal(adv3.nextAction, 'choose-branch');
  assert.equal(adv3.nextState.status, 'branch-select');
  assert.equal(adv3.nextState.totalScore, 18000);

  // Branch A prompt escalation
  const hardPrompt = buildContinueHarderPrompt(adv3.nextState.currentStage!, 4);
  assert.ok(hardPrompt.bpmHint > adv3.nextState.currentStage!.bpm);
  const mockAiStage = { ...pool[3], id: 'rogue-ai-4', bpm: hardPrompt.bpmHint };
  run = applyGeneratedRogueBranchStage(adv3.nextState, mockAiStage, 'electronic');
  assert.equal(run.depth, 4);
  assert.equal(run.generatedTracksCount, 1);
  assert.equal(run.status, 'playing');

  // Game Over settles depth & totalScore
  const over = finalizeRogueGameOver(run, { ...fakeClearSnap(0, 3200), outcome: 'gameover' });
  assert.equal(over.status, 'gameover');
  assert.equal(over.bestDepth, 4);
  assert.equal(over.totalScore, 21200);
});

test('Test 17: Arcade RealTime director mutates prompts/BPM/speed and LiveChunkOnsetDetector generates valid 4-lane tiles', async () => {
  const {
    ArcadeDynamicDirector,
    LiveChunkOnsetDetector,
    parsePcmSampleRateFromMime,
  } = await import('./arcadeRealtimeEngine');

  assert.equal(parsePcmSampleRateFromMime('audio/l16;rate=48000;channels=2'), 48000);
  assert.equal(parsePcmSampleRateFromMime('audio/l16;rate=44100;channels=2'), 44100);

  const dir = new ArcadeDynamicDirector('electronic', () => 0.4);
  const bpm1 = dir.state.bpm;
  assert.ok(dir.state.prompts.length >= 1);

  // Wave 2 triggers BPM jump + resetContext
  const wave2 = dir.stepNextWave(() => 0.85);
  assert.equal(wave2.state.waveIndex, 2);
  assert.equal(wave2.needsResetContext, true);
  assert.ok(wave2.state.prompts.length >= 1);
  assert.ok(wave2.state.speedMultiplier >= 0.85 && wave2.state.speedMultiplier <= 1.65);
  assert.notEqual(wave2.state.bpm, 0);
  void bpm1;

  // Live PCM onset detector on synthetic rhythmic PCM chunk
  const detector = new LiveChunkOnsetDetector();
  const sr = 24000;
  const chunkPcm = buildDynamicSectionTestPcm(130, 3.0, sr);
  const tiles = detector.extractTilesFromChunk(chunkPcm, sr, 2.4, 130);
  assert.ok(tiles.length >= 3, `Expected >= 3 live arcade tiles, got ${tiles.length}`);
  assert.ok(tiles.every((t) => t.lane >= 0 && t.lane <= 3 && t.timeSec >= 2.2));

  // Engine supports live tile appending and timed arcade victory
  const eng = new RhythmGameEngine(
    {
      bpm: 130,
      beatDurationSec: 60 / 130,
      durationSec: 120,
      leadInSec: 1.8,
      scrollSeconds: 1.45,
      tiles: [],
      modules: [],
      metrics: {
        baseBpm: 130,
        beatDurationSec: 60 / 130,
        beatFrequencyHz: 130 / 60,
        onsetFrequencyHz: 2,
        ratioScale: 1,
        totalTiles: 0,
        holdTileCount: 0,
        chordPairCount: 0,
        ratioHistogram: { '1/4': 0, '1/3': 0, '1/2': 0, '2/3': 0, '1': 0, '3/2': 0, '2': 0 },
        uniqueRatiosUsed: 1,
        averageTilesPerBeat: 1,
        maxTilesPerSecond: 3,
        nonUniformityScore: 0.5,
        beatLockRatio: 1,
      },
      suggestedThemeId: 'obsidian-pulse',
    },
    [1000, 3000, 6000],
    0,
    { mode: 'arcade', arcadeTimedLimitSec: 120, arcadeInitialBpm: 130 },
  );
  eng.appendLiveTiles(tiles, '赛博电音', 130);
  assert.equal(eng.tileStates.length, tiles.length);
  // Hit all generated tiles cleanly before timed countdown reaches 120s
  for (const t of tiles) {
    eng.handleLanePress(t.lane, t.timeSec);
    if (t.kind === 'hold') {
      eng.tick(t.timeSec + t.durationSec, 0.05);
    }
  }
  const timedEnd = eng.tick(120.5, 0.016);
  assert.equal(timedEnd.outcome, 'victory');
});

test('Test 18: Track sorting puts newest created tracks first and preference prompt builder injects taste cleanly', async () => {
  const { sortStagesNewestFirst, applyUserPreferenceToPrompt } = await import(
    './preferenceUtils'
  );
  const builtins = pickDefaultThreeStages(20261129, 1.0);
  const olderCustom = {
    ...builtins[0],
    id: 'lyria-old',
    source: 'lyria' as const,
    stageNumber: 4,
    createdAt: 1700000001000,
  };
  const newerCustom = {
    ...builtins[0],
    id: 'lyria-new',
    source: 'lyria' as const,
    stageNumber: 5,
    createdAt: 1700000099000,
  };

  const sorted = sortStagesNewestFirst([builtins[0], olderCustom, builtins[1], newerCustom]);
  assert.equal(sorted[0].id, 'lyria-new');
  assert.equal(sorted[1].id, 'lyria-old');
  assert.equal(sorted[2].id, builtins[0].id);
  assert.equal(sorted[3].id, builtins[1].id);

  const injected = applyUserPreferenceToPrompt('Synthwave night run', {
    summary: '偏爱 135 BPM 日系电音与钢琴主音',
    autoInjectToPrompts: true,
  });
  assert.ok(injected.includes('Synthwave night run'));
  assert.ok(injected.includes('135 BPM'));

  const disabled = applyUserPreferenceToPrompt('Synthwave night run', {
    summary: '偏爱 135 BPM 日系电音与钢琴主音',
    autoInjectToPrompts: false,
  });
  assert.equal(disabled, 'Synthwave night run');
});

test('Test 19: Dynamic image backdrop skin sanitization & default opt-out toggle for image gen model', async () => {
  const { sanitizeGameSkinPack } = await import('./skinEngine');
  const { DEFAULT_AI_PROVIDER_PREFS } = await import('../utils/storage');

  assert.equal(DEFAULT_AI_PROVIDER_PREFS.enableImageGenForSkins, false);
  assert.equal(DEFAULT_AI_PROVIDER_PREFS.geminiImageModel, 'gemini-nano-banana-2.1');

  const safeWithImg = sanitizeGameSkinPack({
    name: '极光壁纸皮肤',
    ui: {
      backdropMode: 'image',
      backdropUrl: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJ',
      backdropImageMotion: 'beat-zoom',
      backdropImageAssetId: 'bg-1700000123-42',
    },
  });
  assert.equal(safeWithImg.ui.backdropMode, 'image');
  assert.equal(safeWithImg.ui.backdropImageMotion, 'beat-zoom');
  assert.equal(safeWithImg.ui.backdropImageAssetId, 'bg-1700000123-42');
  assert.ok(safeWithImg.ui.backdropUrl?.startsWith('data:image/png;base64,'));

  const evilExternal = sanitizeGameSkinPack({
    name: 'Evil Remote',
    ui: {
      backdropMode: 'image',
      backdropUrl: 'https://evil.example/bg.png',
    },
  });
  assert.equal(evilExternal.ui.backdropUrl, undefined);
  assert.notEqual(evilExternal.ui.backdropMode, 'image');
});

test('Test 20: Newly generated Rogue stage resets cleanly at t=0 without premature miss gameover', () => {
  const stages = pickDefaultThreeStages(20261129, 1.0);
  const stage3 = stages[2];
  const stage4 = stages[0];
  assert.ok(stage3.chart && stage4.chart);

  // Stage 3 reaches near-end song time
  const eng3 = new RhythmGameEngine(stage3.chart, stage3.starThresholds, 0, {
    mode: 'rogue',
    rogueDepth: 3,
    initialLives: 3,
  });
  const lateTime = stage3.chart.durationSec - 0.1;
  eng3.tick(lateTime, 0.016);

  // Stage 4 launches freshly at t=0: verify first ticks do not inherit late time or fail
  const eng4 = new RhythmGameEngine(stage4.chart, stage4.starThresholds, 0, {
    mode: 'rogue',
    rogueDepth: 4,
    initialLives: 3,
  });
  const t0 = eng4.tick(0, 0.016);
  assert.equal(t0.outcome, 'playing');
  assert.equal(t0.newlyMissed.length, 0);
  assert.equal(eng4.lives, 3);
});

test('Test 21: Built-in error logger redacts API keys and formats TXT/JSON exports', async () => {
  const {
    clearErrorLogs,
    formatErrorLogsAsJson,
    formatErrorLogsAsText,
    logAppError,
    redactSensitiveText,
  } = await import('../utils/errorLogger');

  clearErrorLogs();
  const sampleSecret = 'AIzaSyD-RealLookingTestKey1234567890abcdef';
  const sampleOpenAi = 'sk-proj-TestSecretKey9876543210abcdef';
  const redacted = redactSensitiveText(`Gemini=${sampleSecret} OpenAI=${sampleOpenAi}`);
  assert.ok(!redacted.includes(sampleSecret));
  assert.ok(!redacted.includes(sampleOpenAi));
  assert.ok(redacted.includes('[REDACTED_GEMINI_KEY]'));
  assert.ok(redacted.includes('[REDACTED_API_KEY]'));

  logAppError('test.suite', new Error(`Request failed with ${sampleSecret}`), { code: 'TEST_ERR' });
  const txt = formatErrorLogsAsText({ platform: 'test' });
  const json = formatErrorLogsAsJson({ platform: 'test' });
  assert.ok(!txt.includes(sampleSecret));
  assert.ok(!json.includes(sampleSecret));
  const parsed = JSON.parse(json) as { logs: Array<{ source: string; code?: string }> };
  assert.equal(parsed.logs.length, 1);
  assert.equal(parsed.logs[0].source, 'test.suite');
  assert.equal(parsed.logs[0].code, 'TEST_ERR');
  clearErrorLogs();
});

test('Test 22: Early cancel aborts Android native request and invokes cancelRequest bridge', async () => {
  const { isAbortError, requestLyriaMusic } = await import('../utils/androidBridge');
  const globalAny = globalThis as unknown as {
    window?: Record<string, unknown>;
  };
  const prevWindow = globalAny.window;
  let cancelledId = '';
  const fakeWindow: Record<string, unknown> = {
    RhythmAndroidBridge: {
      isNativeAndroid: () => true,
      generateLyriaMusic: () => {
        // Deliberately never resolves (simulating hung connection)
      },
      cancelRequest: (reqId: string) => {
        cancelledId = reqId;
      },
    },
  };
  globalAny.window = fakeWindow;
  try {
    const controller = new AbortController();
    const promise = requestLyriaMusic(
      {
        prompt: 'Test cancel',
        model: 'lyria-3.5',
        bpmHint: 120,
        durationSec: 90,
      },
      { signal: controller.signal },
    );
    queueMicrotask(() => controller.abort());
    await assert.rejects(
      () => promise,
      (err: unknown) => {
        assert.ok(isAbortError(err));
        return true;
      },
    );
    assert.ok(cancelledId.startsWith('lyria_'));
  } finally {
    globalAny.window = prevWindow;
  }
});




