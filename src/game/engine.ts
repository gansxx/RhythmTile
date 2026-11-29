import type {
  GeneratedRhythmChart,
  JudgmentGrade,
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

export interface TapOutcome {
  hit: boolean;
  grade: JudgmentGrade;
  tileId?: string;
  lane: number;
  scoreDelta: number;
  combo: number;
  livesRemaining: number;
  triggeredGameOver: boolean;
}

export interface EngineTickResult {
  newlyMissed: TileRuntimeState[];
  completedHolds: TileRuntimeState[];
  scoreDelta: number;
  activeModuleIndex: number;
  outcome: 'playing' | 'victory' | 'gameover';
}

export class RhythmGameEngine {
  public readonly chart: GeneratedRhythmChart;
  public readonly starThresholds: [number, number, number];
  public readonly tileStates: TileRuntimeState[];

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

  public outcome: 'playing' | 'victory' | 'gameover' = 'playing';

  private heldLaneTile: Array<TileRuntimeState | null> = [null, null, null, null];

  constructor(
    chart: GeneratedRhythmChart,
    starThresholds: [number, number, number],
    previousBest = 0,
  ) {
    this.chart = chart;
    this.starThresholds = starThresholds;
    this.bestScore = previousBest;
    this.tileStates = chart.tiles.map((tile) => ({
      tile,
      hit: false,
      holding: false,
      holdCompleted: false,
      holdProgress: 0,
      missed: false,
    }));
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

    for (const ts of this.tileStates) {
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
    if (bestAbsDelta <= JUDGMENT_WINDOWS_SEC.PERFECT) {
      grade = 'PERFECT';
      basePoints = 300;
      this.perfectCount++;
    } else if (bestAbsDelta <= JUDGMENT_WINDOWS_SEC.GREAT) {
      grade = 'GREAT';
      basePoints = 200;
      this.greatCount++;
    } else {
      grade = 'GOOD';
      basePoints = 120;
      this.goodCount++;
    }

    this.combo++;
    if (this.combo > this.maxCombo) this.maxCombo = this.combo;

    const scoreDelta = Math.round(basePoints * this.getComboMultiplier());
    this.score += scoreDelta;
    if (this.score > this.bestScore) this.bestScore = this.score;

    bestCandidate.hit = true;
    bestCandidate.grade = grade;

    if (bestCandidate.tile.kind === 'hold' && bestCandidate.tile.durationSec > 0) {
      bestCandidate.holding = true;
      this.heldLaneTile[lane] = bestCandidate;
    }

    return {
      hit: true,
      grade,
      tileId: bestCandidate.tile.id,
      lane,
      scoreDelta,
      combo: this.combo,
      livesRemaining: this.lives,
      triggeredGameOver: false,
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

  /**
   * Advances simulation state to `songTimeSec`:
   * - Updates active hold tiles and awards completion bonus
   * - Detects missed black tiles that passed the bottom edge
   * - Evaluates Victory / Game Over transitions
   */
  public tick(songTimeSec: number, dtSec: number): EngineTickResult {
    const newlyMissed: TileRuntimeState[] = [];
    const completedHolds: TileRuntimeState[] = [];
    let scoreDelta = 0;

    if (this.outcome !== 'playing') {
      return {
        newlyMissed,
        completedHolds,
        scoreDelta: 0,
        activeModuleIndex: this.findActiveModuleIndex(songTimeSec),
        outcome: this.outcome,
      };
    }

    // 1. Update active hold tiles
    for (let lane = 0; lane < 4; lane++) {
      const active = this.heldLaneTile[lane];
      if (!active || !active.holding || active.holdCompleted) continue;

      const dur = Math.max(0.05, active.tile.durationSec);
      const elapsed = Math.max(0, songTimeSec - active.tile.timeSec);
      active.holdProgress = Math.min(1, elapsed / dur);

      // Continuous hold score accrual
      const holdTickPts = Math.round(140 * dtSec * this.getComboMultiplier());
      if (holdTickPts > 0) {
        this.score += holdTickPts;
        scoreDelta += holdTickPts;
      }

      if (active.holdProgress >= 0.94) {
        active.holdProgress = 1;
        active.holdCompleted = true;
        active.holding = false;
        this.heldLaneTile[lane] = null;
        const finishBonus = Math.round(150 * this.getComboMultiplier());
        this.score += finishBonus;
        scoreDelta += finishBonus;
        completedHolds.push(active);
      }
    }

    if (this.score > this.bestScore) this.bestScore = this.score;

    // 2. Check for missed black tiles
    for (const ts of this.tileStates) {
      if (ts.hit || ts.missed) continue;
      if (songTimeSec > ts.tile.timeSec + JUDGMENT_WINDOWS_SEC.MISS_AFTER) {
        ts.missed = true;
        ts.grade = 'MISS';
        this.missCount++;
        this.combo = 0;
        this.lives = Math.max(0, this.lives - 1);
        newlyMissed.push(ts);

        if (this.lives <= 0) {
          this.outcome = 'gameover';
          break;
        }
      }
    }

    // 3. Check victory condition: all tiles resolved & past final tile tail
    if (this.outcome === 'playing') {
      const lastTile = this.chart.tiles[this.chart.tiles.length - 1];
      const endTargetSec = lastTile
        ? lastTile.timeSec + lastTile.durationSec + 0.65
        : this.chart.durationSec;

      const allResolved = this.tileStates.every(
        (ts) => ts.missed || (ts.hit && (!ts.holding || ts.holdCompleted)),
      );

      if ((allResolved && songTimeSec >= endTargetSec - 0.3) || songTimeSec >= this.chart.durationSec + 0.3) {
        this.outcome = 'victory';
      }
    }

    return {
      newlyMissed,
      completedHolds,
      scoreDelta,
      activeModuleIndex: this.findActiveModuleIndex(songTimeSec),
      outcome: this.outcome,
    };
  }

  public findActiveModuleIndex(songTimeSec: number): number {
    for (let i = 0; i < this.chart.modules.length; i++) {
      const m = this.chart.modules[i];
      if (songTimeSec >= m.startSec - 0.25 && songTimeSec <= m.endSec + 0.25) {
        return i;
      }
    }
    if (this.chart.modules.length === 0) return 0;
    return songTimeSec < this.chart.modules[0].startSec
      ? 0
      : this.chart.modules.length - 1;
  }

  public getSnapshot(songTimeSec: number): RunStatsSnapshot {
    const totalTiles = this.tileStates.length;
    const resolvedTiles = this.tileStates.filter((t) => t.hit || t.missed).length;
    const attempted =
      this.perfectCount +
      this.greatCount +
      this.goodCount +
      this.missCount +
      this.whiteTileCount;

    const weightedHits =
      this.perfectCount * 1.0 + this.greatCount * 0.8 + this.goodCount * 0.55;
    const accuracy =
      attempted > 0 ? Math.round((weightedHits / attempted) * 100) : 100;

    let stars = 0;
    if (this.score >= this.starThresholds[2]) stars = 3;
    else if (this.score >= this.starThresholds[1]) stars = 2;
    else if (this.score >= this.starThresholds[0]) stars = 1;

    const progressRatio = Math.max(
      0,
      Math.min(1, songTimeSec / Math.max(1, this.chart.durationSec)),
    );

    return {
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
      outcome: this.outcome,
    };
  }
}
