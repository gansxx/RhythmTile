import type {
  AchievementId,
  DailyChallengeConfig,
  PlayerProgress,
  RatioScalePreset,
  RunStatsSnapshot,
  StageConfig,
} from './types';

export interface AchievementMeta {
  id: AchievementId;
  title: string;
  description: string;
}

export const ACHIEVEMENT_CATALOG: AchievementMeta[] = [
  {
    id: 'first-clear',
    title: '初入音律',
    description: '完成任意一首曲目的关卡演奏',
  },
  {
    id: 'full-combo',
    title: '全连大师',
    description: '单局无漏击、无踩白块完成整首曲目',
  },
  {
    id: 'combo-50',
    title: '五十连击',
    description: '单局最高连击达到 50 以上',
  },
  {
    id: 'fever-surge',
    title: '狂热节拍',
    description: '在演奏中成功蓄满并触发 FEVER 2× 狂热时刻',
  },
  {
    id: 'endless-lap-3',
    title: '无尽行者',
    description: '在无尽模式中坚持进入第 3 轮以上',
  },
  {
    id: 'ai-composer',
    title: 'AI 作曲家',
    description: '通过 Lyria AI 生成并保存一首原创音乐',
  },
  {
    id: 'skin-collector',
    title: '百变画师',
    description: '应用像素风或 AI 动态生成的界面风格皮肤',
  },
  {
    id: 'daily-champion',
    title: '每日打卡',
    description: '完成当日「每日节奏挑战」目标',
  },
];

export function getTodayDateKey(now = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function hashDateKey(dateKey: string): number {
  let h = 2166136261;
  for (let i = 0; i < dateKey.length; i++) {
    h ^= dateKey.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

export function getDailyChallenge(
  stages: StageConfig[],
  dateKey = getTodayDateKey(),
): DailyChallengeConfig {
  const h = hashDateKey(dateKey);
  const pool = stages.filter((s) => s.source === 'builtin');
  const picked = (pool.length > 0 ? pool : stages)[h % Math.max(1, (pool.length > 0 ? pool : stages).length)];
  const ratios: RatioScalePreset[] = [1.0, 1.25, 1.25, 1.5];
  const ratioScale = ratios[h % ratios.length];
  const targetAccuracy = ratioScale >= 1.5 ? 82 : 88;
  const targetCombo = ratioScale >= 1.25 ? 25 : 20;

  return {
    dateKey,
    stageId: picked?.id ?? '',
    stageTitle: picked?.title ?? '每日精选曲目',
    ratioScale,
    targetAccuracy,
    targetCombo,
    label: `今日挑战 · ${ratioScale}x 精准度 ≥ ${targetAccuracy}% 或 ${targetCombo} 连击`,
  };
}

export function computeMasteryRank(
  accuracy: number,
  missCount: number,
  whiteTileCount: number,
): 'S+' | 'S' | 'A' | 'B' | 'C' {
  if (accuracy >= 96 && missCount === 0 && whiteTileCount === 0) return 'S+';
  if (accuracy >= 92) return 'S';
  if (accuracy >= 84) return 'A';
  if (accuracy >= 72) return 'B';
  return 'C';
}

export function computeNextStreak(
  prevDateKey: string | null,
  prevStreak: number,
  todayKey: string,
): number {
  if (!prevDateKey) return 1;
  if (prevDateKey === todayKey) return Math.max(1, prevStreak);

  const prevMs = Date.parse(`${prevDateKey}T00:00:00Z`);
  const todayMs = Date.parse(`${todayKey}T00:00:00Z`);
  if (!Number.isFinite(prevMs) || !Number.isFinite(todayMs)) return 1;

  const diffDays = Math.round((todayMs - prevMs) / 86_400_000);
  if (diffDays === 1) return prevStreak + 1;
  return 1;
}

export function createDefaultPlayerProgress(): PlayerProgress {
  return {
    totalPlays: 0,
    dailyStreak: 0,
    lastPlayedDate: null,
    completedDailyDates: [],
    unlockedAchievements: [],
    totalFeversTriggered: 0,
  };
}

export function evaluateRunProgress(
  prev: PlayerProgress,
  snapshot: RunStatsSnapshot,
  context: {
    stageId: string;
    dailyChallenge: DailyChallengeConfig;
    todayKey: string;
    feverTriggeredInRun: boolean;
  },
): {
  next: PlayerProgress;
  newlyUnlocked: AchievementId[];
  dailyCompletedNow: boolean;
} {
  const unlocked = new Set<AchievementId>(prev.unlockedAchievements);
  const newlyUnlocked: AchievementId[] = [];

  const grant = (id: AchievementId) => {
    if (!unlocked.has(id)) {
      unlocked.add(id);
      newlyUnlocked.push(id);
    }
  };

  if (snapshot.outcome === 'victory') {
    grant('first-clear');
    if (snapshot.missCount === 0 && snapshot.whiteTileCount === 0 && snapshot.resolvedTiles > 0) {
      grant('full-combo');
    }
  }
  if (snapshot.maxCombo >= 50) {
    grant('combo-50');
  }
  if (context.feverTriggeredInRun) {
    grant('fever-surge');
  }
  if (snapshot.mode === 'endless' && snapshot.endlessLap >= 3) {
    grant('endless-lap-3');
  }

  let dailyCompletedNow = false;
  const completedDates = new Set(prev.completedDailyDates);
  const matchesDailyStage = context.stageId === context.dailyChallenge.stageId;
  const meetsDailyCriteria =
    snapshot.outcome === 'victory' &&
    (snapshot.accuracy >= context.dailyChallenge.targetAccuracy ||
      snapshot.maxCombo >= context.dailyChallenge.targetCombo);

  if (matchesDailyStage && meetsDailyCriteria && !completedDates.has(context.todayKey)) {
    completedDates.add(context.todayKey);
    dailyCompletedNow = true;
    grant('daily-champion');
  }

  const nextStreak = computeNextStreak(
    prev.lastPlayedDate,
    prev.dailyStreak,
    context.todayKey,
  );

  const next: PlayerProgress = {
    totalPlays: prev.totalPlays + 1,
    dailyStreak: nextStreak,
    lastPlayedDate: context.todayKey,
    completedDailyDates: Array.from(completedDates).slice(-30),
    unlockedAchievements: Array.from(unlocked),
    totalFeversTriggered:
      prev.totalFeversTriggered + (context.feverTriggeredInRun ? 1 : 0),
  };

  return { next, newlyUnlocked, dailyCompletedNow };
}
