import { generateProportionalChart } from './rhythmGenerator';
import type {
  AudioFeatures,
  MusicCategoryId,
  RatioScalePreset,
  RemixStyleId,
  StageConfig,
} from './types';

export interface MusicCategoryMeta {
  id: MusicCategoryId;
  label: string;
  description: string;
}

export const MUSIC_CATEGORIES: MusicCategoryMeta[] = [
  {
    id: 'piano',
    label: '抒情钢琴',
    description: 'Solo piano, music box, jazz piano, gentle lyrical acoustic ballads, celesta.',
  },
  {
    id: 'oriental',
    label: '国风东方',
    description: 'Chinese guzheng, bamboo flute (dizi), pipa, pentatonic traditional or neo-Chinese fusion.',
  },
  {
    id: 'electronic',
    label: '电子疾速',
    description: 'Synthwave, EDM, trance, future bass, cyber club beats, high-energy electronic drops.',
  },
  {
    id: 'orchestral',
    label: '交响复古',
    description: 'Symphonic orchestra, opera, strings, brass, flamenco acoustic guitar, dramatic classical.',
  },
  {
    id: 'pixel-arcade',
    label: '像素街机',
    description: '8-bit chiptune, retro arcade boss theme, square-wave video game music.',
  },
  {
    id: 'groove',
    label: '轻快律动',
    description: 'Funk, jazz swing, Latin groove, pop percussion, upbeat rhythmic jam.',
  },
];

export const MUSIC_CATEGORY_MAP: Record<MusicCategoryId, MusicCategoryMeta> =
  Object.fromEntries(MUSIC_CATEGORIES.map((c) => [c.id, c])) as Record<
    MusicCategoryId,
    MusicCategoryMeta
  >;

export const DECISION_CATEGORY_CRITERIA: Record<MusicCategoryId, string> =
  Object.fromEntries(MUSIC_CATEGORIES.map((c) => [c.id, c.description])) as Record<
    MusicCategoryId,
    string
  >;

export interface RemixStyleOption {
  id: RemixStyleId;
  label: string;
  description: string;
  ratioScaleSuggestion: RatioScalePreset;
}

export const REMIX_STYLES: RemixStyleOption[] = [
  {
    id: 'standard',
    label: '经典重编',
    description: '使用新随机种子重新排布四轨落点与双押呼吸感',
    ratioScaleSuggestion: 1.0,
  },
  {
    id: 'hyper',
    label: '疾速狂热',
    description: '高密度 1.5x 倍率重排，适合进阶手速刷分挑战',
    ratioScaleSuggestion: 1.5,
  },
  {
    id: 'chill',
    label: '舒缓轻享',
    description: '0.75x 舒缓节奏与更多长按延音，轻松沉浸听歌',
    ratioScaleSuggestion: 0.75,
  },
  {
    id: 'mirror',
    label: '镜像反转',
    description: '将左右四轨完整镜像翻转（0↔3、1↔2），训练逆向肌群',
    ratioScaleSuggestion: 1.0,
  },
  {
    id: 'syncopated',
    label: '切分双押',
    description: '提升 1.25x 律动密度并强化副歌重拍双押手感',
    ratioScaleSuggestion: 1.25,
  },
];

/**
 * Lightweight local acoustic + keyword classifier for instant offline categorization
 * when the user chooses offline classification or has no API key configured.
 */
export function classifyMusicLightweight(input: {
  title: string;
  prompt?: string;
  bpm?: number;
  features?: AudioFeatures;
}): {
  category: MusicCategoryId;
  confidence: number;
  method: 'acoustic-lite';
} {
  const text = `${input.title} ${input.prompt ?? ''}`.toLowerCase();

  if (/(8-bit|chiptune|pixel|arcade|像素|街机|复古游戏)/.test(text)) {
    return { category: 'pixel-arcade', confidence: 0.88, method: 'acoustic-lite' };
  }
  if (/(guzheng|dizi|pipa|bamboo|oriental|古筝|竹笛|国风|东方|竹林|烟雨|青岚|古琴)/.test(text)) {
    return { category: 'oriental', confidence: 0.87, method: 'acoustic-lite' };
  }
  if (/(synth|edm|trance|cyber|electronic|bass drop|电音|合成|赛博|脉冲|极光|黑曜)/.test(text)) {
    return { category: 'electronic', confidence: 0.86, method: 'acoustic-lite' };
  }
  if (/(symphon|opera|orchestr|violin|flamenco|交响|歌剧|朱砂|弦乐|弗拉门戈)/.test(text)) {
    return { category: 'orchestral', confidence: 0.85, method: 'acoustic-lite' };
  }
  if (/(funk|latin|groove|swing|爵士|律动|拉丁|摇摆)/.test(text)) {
    return { category: 'groove', confidence: 0.83, method: 'acoustic-lite' };
  }
  if (/(piano|music box|waltz|celesta|sakura|钢琴|八音盒|圆舞|樱|夜曲|月光|晴空)/.test(text)) {
    return { category: 'piano', confidence: 0.84, method: 'acoustic-lite' };
  }

  // Fallback purely on detected acoustic features
  const bpm = input.features?.bpm ?? input.bpm ?? 116;
  const bass = input.features?.bassRatio ?? 0.4;
  const bright = input.features?.brightness ?? 0.45;
  const dyn = input.features?.dynamicRange ?? 0.45;

  if (bpm >= 144 && bright >= 0.55) {
    return { category: 'pixel-arcade', confidence: 0.72, method: 'acoustic-lite' };
  }
  if (bpm >= 132 || bass >= 0.54) {
    return { category: 'electronic', confidence: 0.76, method: 'acoustic-lite' };
  }
  if (dyn >= 0.58 && bpm >= 115) {
    return { category: 'orchestral', confidence: 0.74, method: 'acoustic-lite' };
  }
  if (bpm >= 116 && bpm < 132) {
    return { category: 'groove', confidence: 0.7, method: 'acoustic-lite' };
  }
  return { category: 'piano', confidence: 0.75, method: 'acoustic-lite' };
}

/**
 * Generates a playable Remix variant stage from an existing StageConfig.
 * Keeps the original audio reference (synthTrackId or IndexedDB bytes) while
 * regenerating a distinct rhythmic chart (seed, multiplier, mirroring, or chord boost).
 */
export function createRemixStage(
  source: StageConfig,
  options: {
    remixTitle: string;
    remixStyle: RemixStyleId;
    ratioScale: RatioScalePreset;
    seed?: number;
  },
): StageConfig {
  const seed = options.seed ?? Math.floor(Date.now() % 100000);
  const styleMeta =
    REMIX_STYLES.find((s) => s.id === options.remixStyle) ?? REMIX_STYLES[0];

  let nextChart = source.analysis
    ? generateProportionalChart(source.analysis, {
        ratioScale: options.ratioScale,
        seed,
      })
    : source.chart
      ? {
          ...source.chart,
          tiles: source.chart.tiles.map((t) => ({ ...t })),
          modules: source.chart.modules.map((m) => ({ ...m })),
        }
      : undefined;

  if (nextChart) {
    if (options.remixStyle === 'mirror') {
      nextChart = {
        ...nextChart,
        tiles: nextChart.tiles.map((t) => ({
          ...t,
          id: `${t.id}-m`,
          lane: 3 - t.lane,
        })),
      };
    } else if (options.remixStyle === 'syncopated') {
      // Enhance groove & chorus accents by adding complementary chord taps on selected single hits
      const augmented = [...nextChart.tiles];
      let addedChords = 0;
      for (let i = 0; i < nextChart.tiles.length; i += 7) {
        const base = nextChart.tiles[i];
        if (base.kind === 'tap') {
          const pairLane = (base.lane + 2) % 4;
          const chordGroupId = `rmx-ch-${i}`;
          augmented.push({
            ...base,
            id: `${base.id}-rmx`,
            lane: pairLane,
            kind: 'chord',
            chordGroupId,
          });
          addedChords += 1;
        }
      }
      augmented.sort((a, b) => a.timeSec - b.timeSec || a.lane - b.lane);
      nextChart = {
        ...nextChart,
        tiles: augmented,
        metrics: {
          ...nextChart.metrics,
          totalTiles: augmented.length,
          chordPairCount: nextChart.metrics.chordPairCount + addedChords,
        },
      };
    }
  }

  const tileCount = nextChart?.tiles.length ?? 80;
  const maxPossibleScore = Math.max(2400, tileCount * 360);

  return {
    ...source,
    id: `remix-${Date.now()}-${Math.floor(Math.random() * 999)}`,
    title: options.remixTitle.trim() || `${source.title} (${styleMeta.label})`,
    subtitle: `Remix · ${styleMeta.label} · ${options.ratioScale}x · ${source.bpm} BPM`,
    composerTag: `基于「${source.title}」Remix`,
    difficultyLabel: `Remix · ${styleMeta.label}`,
    ratioScale: options.ratioScale,
    targetScore: Math.round(maxPossibleScore * 0.6),
    starThresholds: [
      Math.round(maxPossibleScore * 0.35),
      Math.round(maxPossibleScore * 0.6),
      Math.round(maxPossibleScore * 0.85),
    ],
    chart: nextChart,
    remixOfId: source.remixOfId ?? source.id,
    remixStyle: options.remixStyle,
    createdAt: Date.now(),
  };
}
