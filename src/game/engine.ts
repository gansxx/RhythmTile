import { generateEndlessLapChunk } from './rhythmGenerator';
import type {
  AudioAnalysisResult,
  GeneratedRhythmChart,
  JudgmentGrade,
  PlayMode,
  RatioScalePreset,
  RhythmModule,
  RunStatsSnapshot,
  TileRuntimeState,
} from './types';

export const JUDGMENT_WINDOWS_SEC = {
  PERFECT: 0.075,
  GREAT: 0.145,
  GOOD: 0.23,
  MISS_AFTER: 0.26,
} as const;

export const MAX_LIVES = 3;
export const FEVER_DURATION_SEC = 8.0;

export interface TapOutcome {
  hit: boolean;
  grade: JudgmentGrade;
  tileId?: string;
  lane: number;
  scoreDelta: number;
  combo: number;
  livesRemaining: number;
  triggeredGameOver: boolean;
  timingDeltaMs?: number; // negative = early (偏早), positive = late (偏晚)
  feverActivatedNow?: boolean;
}

export interface EngineTickResult {
  newlyMissed: TileRuntimeState[];
  completedHolds: TileRuntimeState[];
  scoreDelta: number;
  activeModuleIndex: number;
  outcome: 'playing' | 'victory' | 'gameover';
  lapAdvancedTo?: number;
}

export interface RhythmEngineOptions {
  mode?: PlayMode;
  analysis?: AudioAnalysisResult;
  ratioScale?: RatioScalePreset;
}

export class RhythmGameEngine {
  public readonly chart: GeneratedRhythmChart;
  public readonly starThresholds: [number, number, number];
  public readonly tileStates: TileRuntimeState[];
  public readonly modules: RhythmModule[];
  public readonly mode: PlayMode;

  public score = 0;
  public bestScore = 0;
  public combo = 0;
  public maxCombo = 0;
  public lives = MAX_LIVES;
  public readonly maxLives = MAX_LIVES;

  public perfectCount = 0;
  public greatCount = 0;
  public goodCount = 0;
  public missCount = 0;
  public whiteTileCount = 0;

  public endlessLap = 1;
  public currentSpeedFactor = 1.0;
  public survivalSec = 0;

  public feverCharge = 0; // 0..100
  public feverActive = false;
  public feverRemainingSec = 0;
  public feverTriggeredCount = 0;

  public outcome: 'playing' | 'victory' | 'gameover' = 'playing';

  private heldLaneTile: Array<TileRuntimeState | null> = [null, null, null, null];
  private scanStartIdx = 0;

  // Endless mode dynamic lap generation state
  private readonly analysis?: AudioAnalysisResult;
  private readonly baseRatioScale: RatioScalePreset;
  private endlessGeneratedLaps = 1;
  private endlessGeneratedUntilSec = 0;
  private endlessLapEndTimes: number[] = [];
  private endlessLastLane = 0;
  private endlessTileCounter = 0;
  private lastLapDamaged = false;

  constructor(
    chart: GeneratedRhythmChart,
    starThresholds: [number, number, number],
    previousBest = 0,
    options: RhythmEngineOptions = {},
  ) {
    this.chart = chart;
    this.starThresholds = starThresholds;
    this.bestScore = previousBest;
    this.mode = options.mode ?? 'stage';
    this.analysis = options.analysis;
    this.baseRatioScale = options.ratioScale ?? chart.metrics.ratioScale ?? 1.0;
    this.modules = chart.modules.map((m) => ({ ...m }));
    this.tileStates = chart.tiles.map((tile) => ({
      tile,
      hit: false,
      holding: false,
      holdCompleted: false,
      holdProgress: 0,
      missed: false,
    }));

    const lastTile = chart.tiles[chart.tiles.length - 1];
    this.endlessGeneratedUntilSec = lastTile
      ? lastTile.timeSec + Math.max(chart.beatDurationSec, lastTile.durationSec)
      : chart.durationSec;
    this.endlessLapEndTimes = [this.endlessGeneratedUntilSec];
    this.endlessLastLane = lastTile ? lastTile.lane : 0;
    this.endlessTileCounter = chart.tiles.length;

    if (this.mode === 'endless' && this.modules.length > 0) {
      this.modules[0] = {
        ...this.modules[0],
        name: `无尽第 1 轮 · ${this.modules[0].name.replace(/^模块 \d+ · /, '')}`,
      };
    }
  }

  public getCurrentScrollSeconds(): number {
    if (this.mode !== 'endless') return this.chart.scrollSeconds;
    // Gradually tighten tile fall duration as endless laps climb (bounded for readability)
    return Number(
      Math.max(0.68, this.chart.scrollSeconds / this.currentSpeedFactor).toFixed(3),
    );
  }

  public getScanStartIndex(): number {
    return this.scanStartIdx;
  }

  public getComboMultiplier(): number {
    if (this.combo >= 40) return 2.0;
    if (this.combo >= 25) return 1.6;
    if (this.combo >= 12) return 1.3;
    if (this.combo >= 5) return 1.15;
    return 1.0;
  }

  /**
   * Handles a tap on lane 0..3 at song time `songTimeSec`.
   * Follows Piano Tiles semantics: hitting the lowest active dark tile in that
   * lane awards PERFECT/GREAT/GOOD; tapping an empty white lane triggers the
   * WHITE_TILE penalty ("别踩白块!").
   */
  public handleLanePress(lane: number, songTimeSec: number): TapOutcome {
    if (this.outcome !== 'playing' || lane < 0 || lane > 3) {
      return {
        hit: false,
        grade: 'WHITE_TILE',
        lane,
        scoreDelta: 0,
        combo: this.combo,
        livesRemaining: this.lives,
        triggeredGameOver: this.outcome === 'gameover',
      };
    }

    // Search for the earliest unhit, unmissed tile in this lane within playable window
    let bestCandidate: TileRuntimeState | null = null;
    let bestAbsDelta = Infinity;

    for (let i = this.scanStartIdx; i < this.tileStates.length; i++) {
      const ts = this.tileStates[i];
      if (ts.hit || ts.missed || ts.tile.lane !== lane) continue;
      const delta = ts.tile.timeSec - songTimeSec;

      // Ignore tiles still way off at the top (more than 0.42s early)
      if (delta > 0.42) break;
      // Ignore tiles already far past judgment line
      if (delta < -JUDGMENT_WINDOWS_SEC.MISS_AFTER) continue;

      const absDelta = Math.abs(delta);
      if (absDelta < bestAbsDelta) {
        bestAbsDelta = absDelta;
        bestCandidate = ts;
      }
    }

    if (!bestCandidate) {
      // Stepped on a white tile!
      this.combo = 0;
      this.whiteTileCount++;
      this.lastLapDamaged = true;
      if (!this.feverActive) {
        this.feverCharge = Math.max(0, this.feverCharge - 25);
      }
      this.lives = Math.max(0, this.lives - 1);
      const triggeredGameOver = this.lives <= 0;
      if (triggeredGameOver) {
        this.outcome = 'gameover';
        this.bestScore = Math.max(this.bestScore, this.score);
      }

      return {
        hit: false,
        grade: 'WHITE_TILE',
        lane,
        scoreDelta: 0,
        combo: 0,
        livesRemaining: this.lives,
        triggeredGameOver,
      };
    }

    let grade: JudgmentGrade;
    let basePoints: number;
    let feverGain: number;
    if (bestAbsDelta <= JUDGMENT_WINDOWS_SEC.PERFECT) {
      grade = 'PERFECT';
      basePoints = 300;
      feverGain = 8;
      this.perfectCount++;
    } else if (bestAbsDelta <= JUDGMENT_WINDOWS_SEC.GREAT) {
      grade = 'GREAT';
      basePoints = 200;
      feverGain = 5;
      this.greatCount++;
    } else {
      grade = 'GOOD';
      basePoints = 120;
      feverGain = 2;
      this.goodCount++;
    }

    this.combo++;
    if (this.combo > this.maxCombo) this.maxCombo = this.combo;

    let feverActivatedNow = false;
    if (!this.feverActive) {
      this.feverCharge = Math.min(100, this.feverCharge + feverGain);
      if (this.feverCharge >= 100) {
        this.feverActive = true;
        this.feverRemainingSec = FEVER_DURATION_SEC;
        this.feverTriggeredCount++;
        feverActivatedNow = true;
      }
    }

    const endlessBonusMult = this.mode === 'endless' ? this.currentSpeedFactor : 1.0;
    const feverMult = this.feverActive ? 2.0 : 1.0;
    const scoreDelta = Math.round(
      basePoints * this.getComboMultiplier() * endlessBonusMult * feverMult,
    );
    this.score += scoreDelta;
    if (this.score > this.bestScore) this.bestScore = this.score;

    bestCandidate.hit = true;
    bestCandidate.grade = grade;

    if (bestCandidate.tile.kind === 'hold' && bestCandidate.tile.durationSec > 0) {
      bestCandidate.holding = true;
      this.heldLaneTile[lane] = bestCandidate;
    }

    const timingDeltaMs = Math.round(
      (songTimeSec - bestCandidate.tile.timeSec) * 1000,
    );

    return {
      hit: true,
      grade,
      tileId: bestCandidate.tile.id,
      lane,
      scoreDelta,
      combo: this.combo,
      livesRemaining: this.lives,
      triggeredGameOver: false,
      timingDeltaMs,
      feverActivatedNow,
    };
  }

  public handleLaneRelease(lane: number): void {
    if (lane < 0 || lane > 3) return;
    const active = this.heldLaneTile[lane];
    if (active) {
      active.holding = false;
      this.heldLaneTile[lane] = null;
    }
  }

  private ensureEndlessBuffer(songTimeSec: number): void {
    if (this.mode !== 'endless') return;
    const lookaheadSec = this.getCurrentScrollSeconds() + 6.5;

    while (this.endlessGeneratedUntilSec < songTimeSec + lookaheadSec) {
      const nextLap = this.endlessGeneratedLaps + 1;
      const fallbackAnalysis: AudioAnalysisResult = this.analysis ?? {
        durationSec: this.chart.durationSec,
        detectedBpm: this.chart.bpm,
        beatDurationSec: this.chart.beatDurationSec,
        firstBeatOffsetSec: 0,
        onsets: [],
        sections: [
          {
            index: 0,
            startSec: 0,
            endSec: Math.max(8, this.chart.durationSec * 0.5),
            meanEnergy: 0.65,
            onsetDensity: 1.5,
            intensity: 'chorus',
          },
          {
            index: 1,
            startSec: Math.max(8, this.chart.durationSec * 0.5),
            endSec: Math.max(16, this.chart.durationSec),
            meanEnergy: 0.85,
            onsetDensity: 2.0,
            intensity: 'drop',
          },
        ],
        features: {
          bpm: this.chart.bpm,
          beatDurationSec: this.chart.beatDurationSec,
          durationSec: this.chart.durationSec,
          brightness: 0.45,
          bassRatio: 0.45,
          dynamicRange: 0.5,
          averageEnergy: 0.6,
          onsetDensity: 1.5,
        },
        suggestedThemeId: this.chart.suggestedThemeId,
      };

      const chunk = generateEndlessLapChunk(fallbackAnalysis, {
        lapNumber: nextLap,
        startTimeSec: this.endlessGeneratedUntilSec + this.chart.beatDurationSec,
        baseRatioScale: this.baseRatioScale,
        initialTileIdOffset: this.endlessTileCounter,
        initialModuleIndexOffset: this.modules.length,
        initialLastLane: this.endlessLastLane,
      });

      for (const tile of chunk.tiles) {
        this.tileStates.push({
          tile,
          hit: false,
          holding: false,
          holdCompleted: false,
          holdProgress: 0,
          missed: false,
        });
      }
      for (const mod of chunk.modules) {
        this.modules.push(mod);
      }

      this.endlessGeneratedLaps = nextLap;
      this.endlessGeneratedUntilSec = chunk.endTimeSec;
      this.endlessLapEndTimes.push(chunk.endTimeSec);
      this.endlessLastLane = chunk.lastLane;
      this.endlessTileCounter = chunk.nextTileIdOffset;
    }
  }

  /**
   * Advances simulation state to `songTimeSec`:
   * - In Endless Mode, streams new escalating laps & tracks lap transitions
   * - Updates active hold tiles and awards completion bonus
   * - Detects missed black tiles that passed the bottom edge
   * - Evaluates Victory (Stage mode) / Game Over transitions
   */
  public tick(songTimeSec: number, dtSec: number): EngineTickResult {
    const newlyMissed: TileRuntimeState[] = [];
    const completedHolds: TileRuntimeState[] = [];
    let scoreDelta = 0;
    let lapAdvancedTo: number | undefined;

    if (this.outcome !== 'playing') {
      return {
        newlyMissed,
        completedHolds,
        scoreDelta: 0,
        activeModuleIndex: this.findActiveModuleIndex(songTimeSec),
        outcome: this.outcome,
      };
    }

    this.survivalSec = Math.max(this.survivalSec, songTimeSec);

    // Update FEVER timer countdown
    if (this.feverActive && dtSec > 0) {
      this.feverRemainingSec = Math.max(0, this.feverRemainingSec - dtSec);
      this.feverCharge = Math.round((this.feverRemainingSec / FEVER_DURATION_SEC) * 100);
      if (this.feverRemainingSec <= 0) {
        this.feverActive = false;
        this.feverCharge = 0;
      }
    }

    if (this.mode === 'endless') {
      this.ensureEndlessBuffer(songTimeSec);

      // Detect lap progression for live speed boost & flawless-lap heart recovery
      let computedLap = 1;
      for (let i = 0; i < this.endlessLapEndTimes.length; i++) {
        if (songTimeSec > this.endlessLapEndTimes[i]) {
          computedLap = i + 2;
        }
      }
      if (computedLap > this.endlessLap) {
        this.endlessLap = computedLap;
        this.currentSpeedFactor = Number(
          Math.min(1.75, 1 + (this.endlessLap - 1) * 0.09).toFixed(2),
        );
        if (!this.lastLapDamaged && this.lives < this.maxLives) {
          this.lives++;
        }
        this.lastLapDamaged = false;
        lapAdvancedTo = this.endlessLap;
      }
    }

    // 1. Update active hold tiles
    const feverMult = this.feverActive ? 2.0 : 1.0;
    for (let lane = 0; lane < 4; lane++) {
      const active = this.heldLaneTile[lane];
      if (!active || !active.holding || active.holdCompleted) continue;

      const dur = Math.max(0.05, active.tile.durationSec);
      const elapsed = Math.max(0, songTimeSec - active.tile.timeSec);
      active.holdProgress = Math.min(1, elapsed / dur);

      const holdTickPts = Math.round(140 * dtSec * this.getComboMultiplier() * feverMult);
      if (holdTickPts > 0) {
        this.score += holdTickPts;
        scoreDelta += holdTickPts;
      }

      if (active.holdProgress >= 0.94) {
        active.holdProgress = 1;
        active.holdCompleted = true;
        active.holding = false;
        this.heldLaneTile[lane] = null;
        const finishBonus = Math.round(150 * this.getComboMultiplier() * feverMult);
        this.score += finishBonus;
        scoreDelta += finishBonus;
        completedHolds.push(active);
      }
    }

    if (this.score > this.bestScore) this.bestScore = this.score;

    // 2. Check for missed black tiles (from scanStartIdx forward)
    for (let i = this.scanStartIdx; i < this.tileStates.length; i++) {
      const ts = this.tileStates[i];
      if (ts.hit || ts.missed) continue;
      if (ts.tile.timeSec - songTimeSec > 0.5) break;

      if (songTimeSec > ts.tile.timeSec + JUDGMENT_WINDOWS_SEC.MISS_AFTER) {
        ts.missed = true;
        ts.grade = 'MISS';
        this.missCount++;
        this.combo = 0;
        this.lastLapDamaged = true;
        if (!this.feverActive) {
          this.feverCharge = Math.max(0, this.feverCharge - 25);
        }
        this.lives = Math.max(0, this.lives - 1);
        newlyMissed.push(ts);

        if (this.lives <= 0) {
          this.outcome = 'gameover';
          break;
        }
      }
    }

    // Advance scanStartIdx past fully resolved/expired tiles for O(visible) performance
    while (this.scanStartIdx < this.tileStates.length) {
      const ts = this.tileStates[this.scanStartIdx];
      const expired =
        ts.tile.timeSec + ts.tile.durationSec < songTimeSec - 0.6;
      const done =
        ts.missed || (ts.hit && (!ts.holding || ts.holdCompleted));
      if (done && expired) {
        this.scanStartIdx++;
      } else {
        break;
      }
    }

    // 3. Check victory condition (Stage Mode ONLY — Endless Mode continues indefinitely)
    if (this.mode === 'stage' && this.outcome === 'playing') {
      const lastTile = this.chart.tiles[this.chart.tiles.length - 1];
      const endTargetSec = lastTile
        ? lastTile.timeSec + lastTile.durationSec + 0.65
        : this.chart.durationSec;

      const allResolved = this.tileStates.every(
        (ts) => ts.missed || (ts.hit && (!ts.holding || ts.holdCompleted)),
      );

      if (
        (allResolved && songTimeSec >= endTargetSec - 0.3) ||
        songTimeSec >= this.chart.durationSec + 0.3
      ) {
        this.outcome = 'victory';
      }
    }

    return {
      newlyMissed,
      completedHolds,
      scoreDelta,
      activeModuleIndex: this.findActiveModuleIndex(songTimeSec),
      outcome: this.outcome,
      lapAdvancedTo,
    };
  }

  public findActiveModuleIndex(songTimeSec: number): number {
    for (let i = 0; i < this.modules.length; i++) {
      const m = this.modules[i];
      if (songTimeSec >= m.startSec - 0.25 && songTimeSec <= m.endSec + 0.25) {
        return i;
      }
    }
    if (this.modules.length === 0) return 0;
    return songTimeSec < this.modules[0].startSec ? 0 : this.modules.length - 1;
  }

  public getSnapshot(songTimeSec: number): RunStatsSnapshot {
    const totalTiles = this.tileStates.length;
    const resolvedTiles =
      this.perfectCount + this.greatCount + this.goodCount + this.missCount;
    const attempted = resolvedTiles + this.whiteTileCount;

    const weightedHits =
      this.perfectCount * 1.0 + this.greatCount * 0.8 + this.goodCount * 0.55;
    const accuracy =
      attempted > 0 ? Math.round((weightedHits / attempted) * 100) : 100;

    let stars = 0;
    if (this.score >= this.starThresholds[2]) stars = 3;
    else if (this.score >= this.starThresholds[1]) stars = 2;
    else if (this.score >= this.starThresholds[0]) stars = 1;

    let progressRatio: number;
    if (this.mode === 'endless') {
      const prevEnd =
        this.endlessLap > 1 ? this.endlessLapEndTimes[this.endlessLap - 2] ?? 0 : 0;
      const curEnd =
        this.endlessLapEndTimes[this.endlessLap - 1] ??
        prevEnd + Math.max(10, this.chart.durationSec);
      const lapSpan = Math.max(1, curEnd - prevEnd);
      progressRatio = Math.max(0, Math.min(1, (songTimeSec - prevEnd) / lapSpan));
    } else {
      progressRatio = Math.max(
        0,
        Math.min(1, songTimeSec / Math.max(1, this.chart.durationSec)),
      );
    }

    return {
      mode: this.mode,
      score: Math.round(this.score),
      bestScore: Math.round(Math.max(this.bestScore, this.score)),
      combo: this.combo,
      maxCombo: this.maxCombo,
      lives: this.lives,
      maxLives: this.maxLives,
      perfectCount: this.perfectCount,
      greatCount: this.greatCount,
      goodCount: this.goodCount,
      missCount: this.missCount,
      whiteTileCount: this.whiteTileCount,
      totalTiles,
      resolvedTiles,
      accuracy,
      stars,
      progressRatio,
      endlessLap: this.endlessLap,
      speedMultiplier: this.currentSpeedFactor,
      survivalSec: Number(Math.max(this.survivalSec, songTimeSec).toFixed(1)),
      feverCharge: Math.round(this.feverCharge),
      feverActive: this.feverActive,
      feverRemainingSec: Number(this.feverRemainingSec.toFixed(1)),
      feverTriggeredCount: this.feverTriggeredCount,
      outcome: this.outcome,
    };
  }
}
