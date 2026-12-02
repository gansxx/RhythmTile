import { selectThemeFromAudioFeatures } from './themes';
import type {
  AudioAnalysisResult,
  AudioFeatures,
  AudioOnset,
  EnergySection,
} from './types';

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

/**
 * Convenience wrapper for Web Audio API AudioBuffer objects: mixes down to
 * mono PCM and runs the pure signal analyzer.
 */
export function analyzeAudioBuffer(audioBuffer: AudioBuffer): AudioAnalysisResult {
  const length = audioBuffer.length;
  const channels = Math.max(1, audioBuffer.numberOfChannels);
  const mono = new Float32Array(length);
  if (channels === 1) {
    mono.set(audioBuffer.getChannelData(0));
  } else {
    const scale = 1 / channels;
    for (let c = 0; c < channels; c++) {
      const data = audioBuffer.getChannelData(c);
      for (let i = 0; i < length; i++) {
        mono[i] += data[i] * scale;
      }
    }
  }
  return analyzePcmSamples(mono, audioBuffer.sampleRate);
}

/**
 * Pure PCM audio signal analyzer.
 * Computes onset flux, estimates BPM via autocorrelation on the onset envelope,
 * measures low-band bass vs high-frequency brightness, and segments the track
 * into phrase energy sections for proportional rhythm module generation.
 */
export function analyzePcmSamples(
  samples: Float32Array,
  sampleRate: number,
): AudioAnalysisResult {
  const safeRate = Math.max(8000, sampleRate || 44100);
  const totalSamples = samples.length;
  const durationSec = totalSamples / safeRate;

  if (totalSamples < 2048 || durationSec < 1) {
    const fallbackBpm = 120;
    const beatDur = 60 / fallbackBpm;
    const features: AudioFeatures = {
      bpm: fallbackBpm,
      beatDurationSec: beatDur,
      durationSec: Math.max(durationSec, 1),
      brightness: 0.35,
      bassRatio: 0.35,
      dynamicRange: 0.4,
      averageEnergy: 0.3,
      onsetDensity: 1.2,
    };
    return {
      durationSec: Math.max(durationSec, 1),
      detectedBpm: fallbackBpm,
      beatDurationSec: beatDur,
      firstBeatOffsetSec: 0,
      onsets: [],
      sections: [
        {
          index: 0,
          startSec: 0,
          endSec: Math.max(durationSec, 1),
          meanEnergy: 0.5,
          onsetDensity: 1.2,
          intensity: 'groove',
        },
      ],
      features,
      suggestedThemeId: selectThemeFromAudioFeatures(features),
    };
  }

  // Downsample / stride gently if sampleRate > 48k, otherwise process directly
  const frameSize = 1024;
  const hopSize = 512;
  const hopSec = hopSize / safeRate;
  const frameCount = Math.max(1, Math.floor((totalSamples - frameSize) / hopSize));

  const rmsArr = new Float32Array(frameCount);
  const lowArr = new Float32Array(frameCount);
  const highArr = new Float32Array(frameCount);
  const zcrArr = new Float32Array(frameCount);
  const fluxArr = new Float32Array(frameCount);

  // 1-pole low-pass cutoff ~260Hz for bass energy separation
  const rcLow = 1 / (2 * Math.PI * 260);
  const dt = 1 / safeRate;
  const alphaLow = dt / (rcLow + dt);

  // 1-pole high-pass cutoff ~1800Hz for brightness/percussion transients
  const rcHigh = 1 / (2 * Math.PI * 1800);
  const alphaHigh = rcHigh / (rcHigh + dt);

  let lpState = 0;
  let hpState = 0;
  let prevSample = 0;

  let prevLowE = 0;
  let prevMidE = 0;
  let prevHighE = 0;
  let maxRms = 1e-6;
  let maxFlux = 1e-6;

  for (let f = 0; f < frameCount; f++) {
    const offset = f * hopSize;
    let sumSq = 0;
    let sumLowSq = 0;
    let sumHighSq = 0;
    let zc = 0;

    for (let i = 0; i < frameSize; i++) {
      const s = samples[offset + i];
      sumSq += s * s;

      lpState = lpState + alphaLow * (s - lpState);
      sumLowSq += lpState * lpState;

      hpState = alphaHigh * (hpState + s - prevSample);
      sumHighSq += hpState * hpState;

      if ((s >= 0 && prevSample < 0) || (s < 0 && prevSample >= 0)) {
        zc++;
      }
      prevSample = s;
    }

    const rms = Math.sqrt(sumSq / frameSize);
    const lowE = Math.sqrt(sumLowSq / frameSize);
    const highE = Math.sqrt(sumHighSq / frameSize);
    const midE = Math.max(0, rms - 0.5 * (lowE + highE));

    rmsArr[f] = rms;
    lowArr[f] = lowE;
    highArr[f] = highE;
    zcrArr[f] = zc / frameSize;

    // Multi-band half-wave rectified onset flux
    const dLow = Math.max(0, lowE - prevLowE);
    const dMid = Math.max(0, midE - prevMidE);
    const dHigh = Math.max(0, highE - prevHighE);
    const flux = dLow * 1.45 + dMid * 1.0 + dHigh * 1.25;
    fluxArr[f] = flux;

    if (rms > maxRms) maxRms = rms;
    if (flux > maxFlux) maxFlux = flux;

    prevLowE = lowE;
    prevMidE = midE;
    prevHighE = highE;
  }

  // Normalize RMS and Flux
  const normRms = new Float32Array(frameCount);
  const normFlux = new Float32Array(frameCount);
  let sumNormRms = 0;
  let sumLowRatio = 0;
  let sumHighZcr = 0;
  let activeFrames = 0;

  for (let f = 0; f < frameCount; f++) {
    normRms[f] = rmsArr[f] / maxRms;
    normFlux[f] = fluxArr[f] / maxFlux;
    sumNormRms += normRms[f];

    if (rmsArr[f] > maxRms * 0.08) {
      activeFrames++;
      sumLowRatio += clamp(lowArr[f] / (rmsArr[f] + 1e-6), 0, 1);
      // Combine normalized high-band proportion & ZCR for brightness
      const highProp = clamp(highArr[f] / (rmsArr[f] + 1e-6), 0, 1);
      const zcrNorm = clamp(zcrArr[f] * 6.5, 0, 1);
      sumHighZcr += highProp * 0.55 + zcrNorm * 0.45;
    }
  }

  // Peak-pick musical onsets using adaptive local moving average threshold
  const onsets: AudioOnset[] = [];
  const winHalf = Math.max(4, Math.round(0.22 / hopSec));
  const minPeakGapFrames = Math.max(3, Math.round(0.085 / hopSec));
  let lastPeakFrame = -minPeakGapFrames;

  for (let f = 2; f < frameCount - 2; f++) {
    const val = normFlux[f];
    if (val < 0.06) continue;
    if (
      val < normFlux[f - 1] ||
      val < normFlux[f + 1] ||
      val < normFlux[f - 2] ||
      val < normFlux[f + 2]
    ) {
      continue;
    }

    const start = Math.max(0, f - winHalf);
    const end = Math.min(frameCount - 1, f + winHalf);
    let localSum = 0;
    for (let k = start; k <= end; k++) {
      localSum += normFlux[k];
    }
    const localMean = localSum / (end - start + 1);

    if (val > localMean * 1.48 + 0.035 && f - lastPeakFrame >= minPeakGapFrames) {
      onsets.push({
        timeSec: Number((f * hopSec).toFixed(4)),
        strength: clamp(val, 0, 1),
      });
      lastPeakFrame = f;
    }
  }

  // Estimate BPM via autocorrelation on onset flux envelope (72..176 BPM)
  const detectedBpm = estimateBpmFromFlux(normFlux, hopSec);
  const beatDurationSec = 60 / detectedBpm;

  // Estimate phase offset (first strong downbeat alignment)
  const firstBeatOffsetSec = estimateBeatPhase(onsets, beatDurationSec);

  // Segment track into phrase sections (8 beats each, minimum 3 sections for tracks >= 12s)
  const rawPhraseBeats = durationSec >= 24 ? 8 : 4;
  const phraseSec = Math.max(3.2, beatDurationSec * rawPhraseBeats);
  const sectionCount = Math.max(1, Math.round(durationSec / phraseSec));
  const actualSecLen = durationSec / sectionCount;

  const rawSectionEnergies: number[] = [];
  const rawSectionDensities: number[] = [];

  for (let s = 0; s < sectionCount; s++) {
    const t0 = s * actualSecLen;
    const t1 = s === sectionCount - 1 ? durationSec : (s + 1) * actualSecLen;
    const f0 = clamp(Math.floor(t0 / hopSec), 0, frameCount - 1);
    const f1 = clamp(Math.ceil(t1 / hopSec), f0 + 1, frameCount);

    let eSum = 0;
    for (let f = f0; f < f1; f++) {
      eSum += normRms[f];
    }
    const meanE = eSum / Math.max(1, f1 - f0);
    rawSectionEnergies.push(meanE);

    const sectionOnsets = onsets.filter((o) => o.timeSec >= t0 && o.timeSec < t1).length;
    const beatsInSection = Math.max(1, (t1 - t0) / beatDurationSec);
    rawSectionDensities.push(sectionOnsets / beatsInSection);
  }

  const maxSecE = Math.max(...rawSectionEnergies, 0.01);
  const minSecE = Math.min(...rawSectionEnergies, maxSecE);
  const secSpan = Math.max(0.08, maxSecE - minSecE);

  const sections: EnergySection[] = rawSectionEnergies.map((meanE, idx) => {
    const t0 = idx * actualSecLen;
    const t1 = idx === sectionCount - 1 ? durationSec : (idx + 1) * actualSecLen;
    const relE = (meanE - minSecE) / secSpan;
    const density = rawSectionDensities[idx];

    let intensity: EnergySection['intensity'];
    if (sectionCount >= 3 && idx === 0 && relE < 0.65) {
      intensity = 'calm';
    } else if (relE >= 0.72 || density >= 1.85) {
      intensity = 'drop';
    } else if (relE >= 0.42 || density >= 1.35) {
      intensity = 'chorus';
    } else if (relE >= 0.2) {
      intensity = 'groove';
    } else {
      intensity = 'calm';
    }

    return {
      index: idx,
      startSec: Number(t0.toFixed(3)),
      endSec: Number(t1.toFixed(3)),
      meanEnergy: clamp(meanE, 0, 1),
      onsetDensity: Number(density.toFixed(2)),
      intensity,
    };
  });

  // Compute aggregate acoustic features for visual theme classification
  const averageEnergy = sumNormRms / frameCount;
  const bassRatio = activeFrames > 0 ? sumLowRatio / activeFrames : 0.35;
  const brightness = activeFrames > 0 ? sumHighZcr / activeFrames : 0.38;

  // Dynamic range via 90th vs 20th percentile RMS
  const sortedRms = Array.from(normRms).sort((a, b) => a - b);
  const p20 = sortedRms[Math.floor(sortedRms.length * 0.2)] ?? 0;
  const p90 = sortedRms[Math.floor(sortedRms.length * 0.9)] ?? 1;
  const dynamicRange = clamp(p90 - p20, 0, 1);

  const totalBeats = Math.max(1, durationSec / beatDurationSec);
  const onsetDensity = Number((onsets.length / totalBeats).toFixed(2));

  const features: AudioFeatures = {
    bpm: detectedBpm,
    beatDurationSec,
    durationSec,
    brightness: Number(brightness.toFixed(3)),
    bassRatio: Number(bassRatio.toFixed(3)),
    dynamicRange: Number(dynamicRange.toFixed(3)),
    averageEnergy: Number(averageEnergy.toFixed(3)),
    onsetDensity,
  };

  return {
    durationSec,
    detectedBpm,
    beatDurationSec,
    firstBeatOffsetSec,
    onsets,
    sections,
    features,
    suggestedThemeId: selectThemeFromAudioFeatures(features),
  };
}

function estimateBpmFromFlux(normFlux: Float32Array, hopSec: number): number {
  const n = normFlux.length;
  const minBpm = 72;
  const maxBpm = 176;
  const minLag = Math.max(2, Math.floor(60 / (maxBpm * hopSec)));
  const maxLag = Math.min(Math.floor(n / 2), Math.ceil(60 / (minBpm * hopSec)));

  if (maxLag <= minLag) return 120;

  // Mean-center onset flux so DC doesn't skew autocorrelation
  let mean = 0;
  for (let i = 0; i < n; i++) mean += normFlux[i];
  mean /= n;

  const centered = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    centered[i] = Math.max(0, normFlux[i] - mean * 0.85);
  }

  const rawCorr = new Float32Array(maxLag + 1);
  for (let lag = minLag; lag <= maxLag; lag++) {
    let sum = 0;
    const limit = n - lag;
    for (let i = 0; i < limit; i++) {
      sum += centered[i] * centered[i + lag];
    }
    rawCorr[lag] = sum / Math.max(1, limit);
  }

  let bestScore = -1;
  let bestBpm = 120;

  for (let bpm = minBpm; bpm <= maxBpm; bpm++) {
    const exactLag = 60 / (bpm * hopSec);
    const lag0 = Math.floor(exactLag);
    const frac = exactLag - lag0;
    if (lag0 < minLag || lag0 + 1 > maxLag) continue;

    // Linear interpolation for sub-frame lag precision
    const c1 = rawCorr[lag0] * (1 - frac) + rawCorr[lag0 + 1] * frac;

    // Harmonic support at 2x lag (2-beat bar) and 0.5x lag (eighth-note grid)
    let harmonicBonus = 0;
    const doubleLag = Math.round(exactLag * 2);
    if (doubleLag <= maxLag) {
      harmonicBonus += rawCorr[doubleLag] * 0.45;
    }
    const halfLag = Math.round(exactLag * 0.5);
    if (halfLag >= minLag && halfLag <= maxLag) {
      harmonicBonus += rawCorr[halfLag] * 0.2;
    }

    // Gentle psychoacoustic prior favoring musical dance/piano tempos (96..152 BPM)
    const distFromCenter = (bpm - 122) / 36;
    const tempoPrior = 0.86 + 0.14 * Math.exp(-0.5 * distFromCenter * distFromCenter);

    const score = (c1 + harmonicBonus) * tempoPrior;
    if (score > bestScore) {
      bestScore = score;
      bestBpm = bpm;
    }
  }

  return Math.round(bestBpm);
}

function estimateBeatPhase(onsets: AudioOnset[], beatDurationSec: number): number {
  if (onsets.length === 0 || beatDurationSec <= 0) return 0;

  const bins = 24;
  const hist = new Float32Array(bins);
  for (const onset of onsets) {
    const phase = ((onset.timeSec % beatDurationSec) + beatDurationSec) % beatDurationSec;
    const idx = Math.floor((phase / beatDurationSec) * bins) % bins;
    hist[idx] += onset.strength;
  }

  let bestBin = 0;
  let bestVal = -1;
  for (let i = 0; i < bins; i++) {
    if (hist[i] > bestVal) {
      bestVal = hist[i];
      bestBin = i;
    }
  }

  return Number(((bestBin / bins) * beatDurationSec).toFixed(4));
}
