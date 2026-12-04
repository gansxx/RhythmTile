import { encodeWavBuffer, getBlueprintById, synthesizeTrackPcm } from '../game/synthLibrary';

export interface StartTrackOptions {
  loop?: boolean;
}

export class RhythmAudioPlayer {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private analyser: AnalyserNode | null = null;

  private activeSource: AudioBufferSourceNode | null = null;
  private activeBuffer: AudioBuffer | null = null;
  private activeLoop = false;
  private frequencyBins: Uint8Array<ArrayBuffer> = new Uint8Array(new ArrayBuffer(64));

  private startedAtCtxTime = 0;
  private offsetSec = 0;
  private isPlaying = false;
  private muted = false;

  private synthCache = new Map<string, AudioBuffer>();

  public ensureContext(): AudioContext {
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext;
      this.ctx = new AudioCtx();

      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : 0.9;

      this.musicGain = this.ctx.createGain();
      this.musicGain.gain.value = 0.78;

      this.sfxGain = this.ctx.createGain();
      this.sfxGain.gain.value = 0.55;

      this.analyser = this.ctx.createAnalyser();
      this.analyser.fftSize = 128;
      this.analyser.smoothingTimeConstant = 0.78;
      this.frequencyBins = new Uint8Array(
        new ArrayBuffer(this.analyser.frequencyBinCount),
      );

      this.musicGain.connect(this.analyser);
      this.analyser.connect(this.masterGain);
      this.sfxGain.connect(this.masterGain);
      this.masterGain.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  public setMuted(mute: boolean): void {
    this.muted = mute;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(mute ? 0 : 0.9, this.ctx.currentTime, 0.02);
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public getOrBuildBuiltinBuffer(synthTrackId: string): AudioBuffer {
    const cached = this.synthCache.get(synthTrackId);
    if (cached) return cached;

    const ctx = this.ensureContext();
    const bp = getBlueprintById(synthTrackId);
    const sampleRate = 22050;
    const pcm = bp ? synthesizeTrackPcm(bp, sampleRate) : new Float32Array(sampleRate * 10);
    const buf = ctx.createBuffer(1, pcm.length, sampleRate);
    buf.getChannelData(0).set(pcm);
    this.synthCache.set(synthTrackId, buf);
    return buf;
  }

  public async decodeArrayBuffer(arrayBuffer: ArrayBuffer): Promise<{
    audioBuffer: AudioBuffer;
    monoPcm: Float32Array;
    sampleRate: number;
  }> {
    const ctx = this.ensureContext();
    // Clone buffer because decodeAudioData detaches its input
    const copy = arrayBuffer.slice(0);
    const audioBuffer = await ctx.decodeAudioData(copy);

    const length = audioBuffer.length;
    const channels = audioBuffer.numberOfChannels;
    const monoPcm = new Float32Array(length);
    if (channels === 1) {
      monoPcm.set(audioBuffer.getChannelData(0));
    } else {
      const ch0 = audioBuffer.getChannelData(0);
      const ch1 = audioBuffer.getChannelData(1);
      for (let i = 0; i < length; i++) {
        monoPcm[i] = (ch0[i] + ch1[i]) * 0.5;
      }
    }

    return {
      audioBuffer,
      monoPcm,
      sampleRate: audioBuffer.sampleRate,
    };
  }

  public async decodeAudioBytes(
    arrayBuffer: ArrayBuffer,
    mimeType = 'audio/mpeg',
    maxDurationSec?: number,
  ): Promise<{
    audioBuffer: AudioBuffer;
    monoPcm: Float32Array;
    sampleRate: number;
    rawBytes: ArrayBuffer;
    mimeType: string;
  }> {
    const safeBytes = arrayBuffer.slice(0);
    const decoded = await this.decodeArrayBuffer(safeBytes);

    if (
      typeof maxDurationSec === 'number' &&
      maxDurationSec >= 10 &&
      maxDurationSec <= 40 &&
      decoded.audioBuffer.duration > maxDurationSec + 25
    ) {
      return this.trimDecodedAudio(decoded.audioBuffer, maxDurationSec);
    }

    return {
      ...decoded,
      rawBytes: safeBytes,
      mimeType,
    };
  }

  public async decodeDataUrl(
    dataUrl: string,
    maxDurationSec?: number,
  ): Promise<{
    audioBuffer: AudioBuffer;
    monoPcm: Float32Array;
    sampleRate: number;
    rawBytes: ArrayBuffer;
    mimeType: string;
  }> {
    const res = await fetch(dataUrl);
    const ab = await res.arrayBuffer();
    const mimeMatch = /^data:([^;]+);/i.exec(dataUrl);
    const mimeType = mimeMatch?.[1] ?? 'audio/mpeg';
    return this.decodeAudioBytes(ab, mimeType, maxDurationSec);
  }

  /**
   * Trims an AudioBuffer to targetDurationSec with a smooth 0.65s cosine fade-out
   * and encodes compact mono WAV bytes so offline storage and beat analysis match.
   */
  public trimDecodedAudio(
    sourceBuffer: AudioBuffer,
    targetDurationSec: number,
  ): {
    audioBuffer: AudioBuffer;
    monoPcm: Float32Array;
    sampleRate: number;
    rawBytes: ArrayBuffer;
    mimeType: string;
  } {
    const ctx = this.ensureContext();
    const sr = sourceBuffer.sampleRate;
    const targetFrames = Math.max(
      1,
      Math.min(sourceBuffer.length, Math.floor(targetDurationSec * sr)),
    );
    const fadeFrames = Math.min(Math.floor(sr * 0.65), Math.floor(targetFrames * 0.25));
    const fadeStart = targetFrames - fadeFrames;

    const channels = sourceBuffer.numberOfChannels;
    const trimmed = ctx.createBuffer(channels, targetFrames, sr);
    const monoPcm = new Float32Array(targetFrames);

    for (let ch = 0; ch < channels; ch++) {
      const src = sourceBuffer.getChannelData(ch);
      const dst = trimmed.getChannelData(ch);
      for (let i = 0; i < targetFrames; i++) {
        let sample = src[i];
        if (i >= fadeStart && fadeFrames > 0) {
          const progress = (i - fadeStart) / fadeFrames;
          sample *= 0.5 * (1 + Math.cos(Math.PI * progress));
        }
        dst[i] = sample;
        monoPcm[i] += sample / channels;
      }
    }

    // Downsample to 22050Hz mono WAV for compact IndexedDB offline persistence
    const persistRate = Math.min(22050, sr);
    const ratio = sr / persistRate;
    const persistLen = Math.max(1, Math.floor(targetFrames / ratio));
    const persistPcm = new Float32Array(persistLen);
    for (let i = 0; i < persistLen; i++) {
      persistPcm[i] = monoPcm[Math.min(targetFrames - 1, Math.floor(i * ratio))];
    }
    const wavBytes = encodeWavBuffer(persistPcm, persistRate);
    const rawBytes = new Uint8Array(wavBytes).buffer;

    return {
      audioBuffer: trimmed,
      monoPcm,
      sampleRate: sr,
      rawBytes,
      mimeType: 'audio/wav',
    };
  }

  public startTrack(
    buffer: AudioBuffer,
    fromOffsetSec = 0,
    options: StartTrackOptions = {},
  ): void {
    const ctx = this.ensureContext();
    this.stopSourceOnly();

    this.activeBuffer = buffer;
    this.activeLoop = Boolean(options.loop);
    const dur = Math.max(0.1, buffer.duration);
    const normalizedOffset = this.activeLoop
      ? ((fromOffsetSec % dur) + dur) % dur
      : Math.max(0, fromOffsetSec);
    this.offsetSec = Math.max(0, fromOffsetSec);

    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = this.activeLoop;
    src.connect(this.musicGain!);
    src.start(0, normalizedOffset);

    this.activeSource = src;
    this.startedAtCtxTime = ctx.currentTime;
    this.isPlaying = true;
  }

  /**
   * Downsamples up to `maxDurationSec` of an AudioBuffer into a compact 16kHz mono WAV
   * base64 string for fast Gemini multimodal audio analysis (hybrid skin / AI remix).
   */
  public encodeAudioBufferToCompactBase64Wav(
    sourceBuffer: AudioBuffer,
    maxDurationSec = 45,
  ): { base64: string; mimeType: string } {
    const srcRate = sourceBuffer.sampleRate;
    const targetRate = 16000;
    const maxFrames = Math.min(sourceBuffer.length, Math.floor(maxDurationSec * srcRate));
    const channels = sourceBuffer.numberOfChannels;
    const step = srcRate / targetRate;
    const outLen = Math.max(1, Math.floor(maxFrames / step));
    const mono = new Float32Array(outLen);

    const chData: Float32Array[] = [];
    for (let c = 0; c < channels; c++) chData.push(sourceBuffer.getChannelData(c));

    for (let i = 0; i < outLen; i++) {
      const idx = Math.min(maxFrames - 1, Math.floor(i * step));
      let sum = 0;
      for (let c = 0; c < channels; c++) sum += chData[c][idx];
      mono[i] = sum / channels;
    }

    const wavBytes = encodeWavBuffer(mono, targetRate);
    let bin = '';
    const chunk = 0x8000;
    for (let i = 0; i < wavBytes.length; i += chunk) {
      bin += String.fromCharCode(...wavBytes.subarray(i, i + chunk));
    }
    return {
      base64: btoa(bin),
      mimeType: 'audio/wav',
    };
  }

  // --- Live PCM Streaming Queue for Lyria RealTime Arcade Mode ---
  private liveStreamActive = false;
  private liveStreamStartCtxTime = 0;
  private liveNextPlayCtxTime = 0;
  private liveStreamSongCursorSec = 0;
  private liveScheduledSources = new Set<AudioBufferSourceNode>();
  private liveRecordedChunks: Float32Array[] = [];
  private liveRecordedSampleRate = 22050;

  public startLiveStream(lookaheadSec = 1.8): void {
    const ctx = this.ensureContext();
    this.stopSourceOnly();
    this.clearLiveSources();
    this.liveStreamActive = true;
    this.liveStreamStartCtxTime = ctx.currentTime;
    this.liveNextPlayCtxTime = ctx.currentTime + lookaheadSec;
    this.liveStreamSongCursorSec = lookaheadSec;
    this.liveRecordedChunks = [];
    this.liveRecordedSampleRate = 22050;
    this.isPlaying = true;
    this.startedAtCtxTime = ctx.currentTime;
    this.offsetSec = 0;
  }

  public enqueueLivePcmChunk(
    left: Float32Array,
    right: Float32Array,
    mono: Float32Array,
    sampleRate: number,
  ): { chunkStartSongTimeSec: number; durationSec: number } {
    const ctx = this.ensureContext();
    if (!this.liveStreamActive || left.length === 0) {
      return { chunkStartSongTimeSec: this.liveStreamSongCursorSec, durationSec: 0 };
    }

    const buf = ctx.createBuffer(2, left.length, sampleRate);
    buf.getChannelData(0).set(left);
    buf.getChannelData(1).set(right);

    const chunkDur = buf.duration;
    const minPlayAt = ctx.currentTime + 0.08;
    if (this.liveNextPlayCtxTime < minPlayAt) {
      this.liveNextPlayCtxTime = minPlayAt;
    }

    const chunkStartSongTimeSec = this.liveNextPlayCtxTime - this.liveStreamStartCtxTime;

    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.connect(this.musicGain!);
    this.liveScheduledSources.add(src);
    src.onended = () => {
      this.liveScheduledSources.delete(src);
    };
    src.start(this.liveNextPlayCtxTime);

    this.liveNextPlayCtxTime += chunkDur;
    this.liveStreamSongCursorSec = chunkStartSongTimeSec + chunkDur;

    // Record downsampled 22050Hz mono copy for compact offline WAV saving
    const ratio = sampleRate / this.liveRecordedSampleRate;
    const dsLen = Math.max(1, Math.floor(mono.length / ratio));
    const ds = new Float32Array(dsLen);
    for (let i = 0; i < dsLen; i++) {
      ds[i] = mono[Math.min(mono.length - 1, Math.floor(i * ratio))];
    }
    this.liveRecordedChunks.push(ds);

    return { chunkStartSongTimeSec, durationSec: chunkDur };
  }

  public stopLiveStreamAndBuildRecording(): {
    audioBuffer: AudioBuffer;
    wavBytes: ArrayBuffer;
    durationSec: number;
  } | null {
    this.liveStreamActive = false;
    this.isPlaying = false;
    this.clearLiveSources();

    const totalLen = this.liveRecordedChunks.reduce((acc, c) => acc + c.length, 0);
    if (totalLen < this.liveRecordedSampleRate * 1.0) {
      this.liveRecordedChunks = [];
      return null;
    }

    const merged = new Float32Array(totalLen);
    let offset = 0;
    for (const chunk of this.liveRecordedChunks) {
      merged.set(chunk, offset);
      offset += chunk.length;
    }
    this.liveRecordedChunks = [];

    const ctx = this.ensureContext();
    const audioBuffer = ctx.createBuffer(1, merged.length, this.liveRecordedSampleRate);
    audioBuffer.getChannelData(0).set(merged);

    const wavUint8 = encodeWavBuffer(merged, this.liveRecordedSampleRate);
    return {
      audioBuffer,
      wavBytes: new Uint8Array(wavUint8).buffer,
      durationSec: audioBuffer.duration,
    };
  }

  private clearLiveSources(): void {
    for (const src of this.liveScheduledSources) {
      try {
        src.stop();
        src.disconnect();
      } catch {
        // Ignore already-stopped source errors
      }
    }
    this.liveScheduledSources.clear();
  }

  public pauseTrack(): number {
    if (!this.isPlaying || !this.ctx) return this.offsetSec;
    const elapsed = this.ctx.currentTime - this.startedAtCtxTime;
    this.offsetSec += Math.max(0, elapsed);
    this.stopSourceOnly();
    this.isPlaying = false;
    return this.offsetSec;
  }

  public resumeTrack(): void {
    if (this.isPlaying || !this.activeBuffer) return;
    this.startTrack(this.activeBuffer, this.offsetSec, { loop: this.activeLoop });
  }

  public stopTrack(): void {
    this.stopSourceOnly();
    this.clearLiveSources();
    this.liveStreamActive = false;
    this.isPlaying = false;
    this.activeBuffer = null;
    this.startedAtCtxTime = 0;
    this.offsetSec = 0;
    this.activeLoop = false;
  }

  private stopSourceOnly(): void {
    if (this.activeSource) {
      try {
        this.activeSource.stop();
        this.activeSource.disconnect();
      } catch {
        // Ignore already-stopped source errors
      }
      this.activeSource = null;
    }
  }

  public getCurrentTimeSec(): number {
    if (!this.isPlaying || !this.ctx) return this.offsetSec;
    return this.offsetSec + Math.max(0, this.ctx.currentTime - this.startedAtCtxTime);
  }

  public getFrequencyData(): Uint8Array {
    if (this.analyser && this.isPlaying) {
      this.analyser.getByteFrequencyData(this.frequencyBins);
    } else {
      // Decay gently when paused/idle
      for (let i = 0; i < this.frequencyBins.length; i++) {
        this.frequencyBins[i] = Math.floor(this.frequencyBins[i] * 0.85);
      }
    }
    return this.frequencyBins;
  }

  /**
   * Plays a crisp harmonized piano/chime hit feedback scaled by lane and grade.
   */
  public playTileHitSfx(
    lane: number,
    grade: 'PERFECT' | 'GREAT' | 'GOOD',
    combo = 1,
  ): void {
    if (this.muted) return;
    const ctx = this.ensureContext();
    if (!this.sfxGain) return;

    const lanePitches = [523.25, 587.33, 659.25, 783.99]; // C5, D5, E5, G5
    const jitter = 1 + (Math.random() - 0.5) * 0.03;
    const freq = (lanePitches[lane % 4] ?? 523.25) * jitter;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = grade === 'PERFECT' ? 'triangle' : 'sine';
    osc.frequency.setValueAtTime(freq, now);
    osc.frequency.exponentialRampToValueAtTime(freq * 1.008, now + 0.08);

    const peak = grade === 'PERFECT' ? 0.34 : grade === 'GREAT' ? 0.26 : 0.2;
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(peak, now + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);

    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.18);

    // Subtle octave shimmer on PERFECT hits at 10+ combo for tactile rhythm feedback
    if (grade === 'PERFECT' && combo >= 10) {
      const overtone = ctx.createOscillator();
      const overGain = ctx.createGain();
      overtone.type = 'sine';
      overtone.frequency.setValueAtTime(freq * 2, now);
      overGain.gain.setValueAtTime(0.001, now);
      overGain.gain.linearRampToValueAtTime(0.09, now + 0.006);
      overGain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
      overtone.connect(overGain);
      overGain.connect(this.sfxGain);
      overtone.start(now);
      overtone.stop(now + 0.13);
    }
  }

  public playMilestoneChime(): void {
    if (this.muted) return;
    const ctx = this.ensureContext();
    if (!this.sfxGain) return;

    const now = ctx.currentTime;
    [659.25, 880.0, 1046.5].forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      const t = now + idx * 0.055;
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.18, t + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.24);
      osc.connect(gain);
      gain.connect(this.sfxGain!);
      osc.start(t);
      osc.stop(t + 0.26);
    });
  }

  public playWhiteTileErrorSfx(): void {
    if (this.muted) return;
    const ctx = this.ensureContext();
    if (!this.sfxGain) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(158, now);
    osc.frequency.exponentialRampToValueAtTime(84, now + 0.22);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.32, now + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);

    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.26);
  }

  public playVictoryFanfare(): void {
    if (this.muted) return;
    const ctx = this.ensureContext();
    if (!this.sfxGain) return;

    const notes = [523.25, 659.25, 783.99, 1046.5];
    const now = ctx.currentTime;
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      const t = now + idx * 0.09;
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.28, t + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.45);
      osc.connect(gain);
      gain.connect(this.sfxGain!);
      osc.start(t);
      osc.stop(t + 0.48);
    });
  }

  public playDefeatSting(): void {
    if (this.muted) return;
    const ctx = this.ensureContext();
    if (!this.sfxGain) return;

    const notes = [293.66, 261.63, 220.0];
    const now = ctx.currentTime;
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      const t = now + idx * 0.14;
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.24, t + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.32);
      osc.connect(gain);
      gain.connect(this.sfxGain!);
      osc.start(t);
      osc.stop(t + 0.36);
    });
  }
}

export const audioPlayer = new RhythmAudioPlayer();
