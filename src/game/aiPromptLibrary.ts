export type AiPromptCategory =
  | 'all'
  | 'piano'
  | 'oriental'
  | 'electronic'
  | 'orchestral';

export type LyriaModelId = 'lyria-3-clip-preview' | 'lyria-3-pro-preview';

export type AiDurationSec = 15 | 30 | 60 | 90 | 120;

export interface AiDurationOption {
  seconds: AiDurationSec;
  label: string;
  sublabel: string;
  recommendedModel: LyriaModelId;
}

export interface AiPromptTemplate {
  id: string;
  title: string;
  category: Exclude<AiPromptCategory, 'all'>;
  categoryLabel: string;
  bpmHint: number;
  defaultDurationSec: AiDurationSec;
  prompt: string;
}

export interface RandomAiMusicIdea {
  title: string;
  prompt: string;
  bpmHint: number;
  categoryLabel: string;
}

export const AI_DURATION_OPTIONS: AiDurationOption[] = [
  {
    seconds: 15,
    label: '15 秒',
    sublabel: '极速试玩',
    recommendedModel: 'lyria-3-clip-preview',
  },
  {
    seconds: 30,
    label: '30 秒',
    sublabel: '标准短曲',
    recommendedModel: 'lyria-3-clip-preview',
  },
  {
    seconds: 60,
    label: '60 秒',
    sublabel: '完整关卡',
    recommendedModel: 'lyria-3-pro-preview',
  },
  {
    seconds: 90,
    label: '90 秒',
    sublabel: '进阶加长',
    recommendedModel: 'lyria-3-pro-preview',
  },
  {
    seconds: 120,
    label: '120 秒',
    sublabel: '史诗长曲',
    recommendedModel: 'lyria-3-pro-preview',
  },
];

export const AI_CATEGORY_TABS: Array<{ id: AiPromptCategory; label: string }> = [
  { id: 'all', label: '全部模板' },
  { id: 'piano', label: '抒情钢琴' },
  { id: 'oriental', label: '国风东方' },
  { id: 'electronic', label: '电子疾速' },
  { id: 'orchestral', label: '交响复古' },
];

export const AI_PROMPT_TEMPLATES: AiPromptTemplate[] = [
  {
    id: 'midnight-jazz-piano',
    title: '午夜爵士钢琴',
    category: 'piano',
    categoryLabel: '抒情钢琴',
    bpmHint: 122,
    defaultDurationSec: 30,
    prompt:
      'Instrumental smooth midnight Tokyo jazz piano trio with warm upright bass, crisp brush snare swing, and articulate melodic piano runs, 122 BPM, strong rhythmic accents for a rhythm game.',
  },
  {
    id: 'sakura-music-box',
    title: '樱花物语八音盒',
    category: 'piano',
    categoryLabel: '抒情钢琴',
    bpmHint: 98,
    defaultDurationSec: 30,
    prompt:
      'Instrumental delicate spring cherry blossom solo piano and crystal music box duet, gentle rubato opening building into sparkling arpeggios, clear beat pulse, 98 BPM.',
  },
  {
    id: 'cerulean-waltz',
    title: '琉璃晨光圆舞',
    category: 'piano',
    categoryLabel: '抒情钢琴',
    bpmHint: 116,
    defaultDurationSec: 30,
    prompt:
      'Instrumental bright shimmering celesta, grand piano, and light chamber strings waltz with uplifting syncopated motifs and crisp downbeats, 116 BPM.',
  },
  {
    id: 'bamboo-flute-edm',
    title: '东方竹笛电音',
    category: 'oriental',
    categoryLabel: '国风东方',
    bpmHint: 140,
    defaultDurationSec: 30,
    prompt:
      'Instrumental energetic oriental melodic electronic dance track blending crisp Chinese bamboo flute arpeggios, plucked guzheng accents, and punchy bass drops, 140 BPM.',
  },
  {
    id: 'rainy-guzheng-zen',
    title: '竹林古筝细雨',
    category: 'oriental',
    categoryLabel: '国风东方',
    bpmHint: 106,
    defaultDurationSec: 30,
    prompt:
      'Instrumental modern neo-Chinese guzheng, pipa, and soft woodblock percussion over misty ambient pads, expressive pentatonic melody with crisp rhythmic phrasing, 106 BPM.',
  },
  {
    id: 'cyber-synthwave',
    title: '赛博霓虹合成波',
    category: 'electronic',
    categoryLabel: '电子疾速',
    bpmHint: 138,
    defaultDurationSec: 30,
    prompt:
      'Instrumental driving neon cyberpunk synthwave with punchy gated snare, pulsing analog arpeggio bassline, and soaring retro lead synth riffs, 138 BPM.',
  },
  {
    id: 'aurora-trance',
    title: '极光脉冲电音',
    category: 'electronic',
    categoryLabel: '电子疾速',
    bpmHint: 128,
    defaultDurationSec: 60,
    prompt:
      'Instrumental atmospheric Nordic uplifting trance with icy crystal plucks, progressive four-on-the-floor kick, energetic hi-hat subdivisions, and euphoric melodic drop, 128 BPM.',
  },
  {
    id: 'arcade-chiptune',
    title: '街机像素狂想',
    category: 'electronic',
    categoryLabel: '电子疾速',
    bpmHint: 152,
    defaultDurationSec: 30,
    prompt:
      'Instrumental high-speed retro 8-bit chiptune arcade boss theme with rapid square-wave arpeggios, snappy noise drums, and catchy heroic lead melody, 152 BPM.',
  },
  {
    id: 'crimson-symphony',
    title: '朱砂歌剧终章',
    category: 'orchestral',
    categoryLabel: '交响复古',
    bpmHint: 130,
    defaultDurationSec: 60,
    prompt:
      'Instrumental dramatic symphonic opera overture with virtuosic grand piano octaves, rapid staccato violin runs, brass stabs, and thunderous timpani hits, 130 BPM.',
  },
  {
    id: 'flamenco-fiesta',
    title: '弗拉门戈吉他',
    category: 'orchestral',
    categoryLabel: '交响复古',
    bpmHint: 132,
    defaultDurationSec: 30,
    prompt:
      'Instrumental fiery Spanish flamenco acoustic guitar showcase with crisp palmas handclaps, tight cajon percussion, and syncopated melodic flourishes, 132 BPM.',
  },
];

const RANDOM_MOODS = [
  { zh: '星夜', en: 'starlit nocturnal', category: '抒情钢琴' },
  { zh: '流光', en: 'luminous sparkling', category: '电子疾速' },
  { zh: '绯红', en: 'dramatic crimson', category: '交响复古' },
  { zh: '青岚', en: 'misty emerald', category: '国风东方' },
  { zh: '琥珀', en: 'warm sunset amber', category: '抒情钢琴' },
  { zh: '极速', en: 'high-adrenaline neon', category: '电子疾速' },
  { zh: '雪霁', en: 'crystalline winter', category: '抒情钢琴' },
  { zh: '烟雨', en: 'poetic rain-washed', category: '国风东方' },
];

const RANDOM_STYLES = [
  {
    zh: '爵士钢琴',
    en: 'virtuosic jazz piano with upright bass and crisp swing drums',
    bpmRange: [112, 132] as const,
  },
  {
    zh: '国风电音',
    en: 'Chinese dizi flute and guzheng fused with punchy future bass drums',
    bpmRange: [126, 146] as const,
  },
  {
    zh: '合成脉冲',
    en: 'cyberpunk synthwave with driving arpeggiators and tight snare hits',
    bpmRange: [128, 150] as const,
  },
  {
    zh: '交响钢琴',
    en: 'dramatic concert grand piano with staccato orchestra strings and timpani',
    bpmRange: [116, 138] as const,
  },
  {
    zh: '像素疾风',
    en: 'energetic 8-bit chiptune lead melodies with snappy retro percussion',
    bpmRange: [136, 158] as const,
  },
  {
    zh: '拉丁律动',
    en: 'percussive acoustic guitar, piano montuno, and crisp cajon grooves',
    bpmRange: [118, 136] as const,
  },
  {
    zh: '晶铃华尔兹',
    en: 'shimmering celesta, acoustic piano, and rhythmic pizzicato strings',
    bpmRange: [98, 122] as const,
  },
];

const RANDOM_STRUCTURES = [
  'starting with an atmospheric intro that builds cleanly into a dense syncopated climax',
  'featuring alternating calm melodic phrases and fast rhythmic arpeggio bursts',
  'packed with crisp percussion accents, memorable hook phrases, and tight beat subdivisions',
  'progressing from delicate plucked motifs to an exhilarating high-energy chorus drop',
];

export function resolveLyriaModelForDuration(durationSec: number): LyriaModelId {
  return durationSec > 30 ? 'lyria-3-pro-preview' : 'lyria-3-clip-preview';
}

export function clampAiDurationSec(raw: unknown): AiDurationSec {
  const num = Number(raw);
  if (num <= 20) return 15;
  if (num <= 45) return 30;
  if (num <= 75) return 60;
  if (num <= 105) return 90;
  return 120;
}

export function generateRandomAiMusicIdea(
  excludeTitle?: string,
  rng: () => number = Math.random,
): RandomAiMusicIdea {
  let attempt = 0;
  while (attempt < 6) {
    attempt++;
    const mood = RANDOM_MOODS[Math.floor(rng() * RANDOM_MOODS.length)] ?? RANDOM_MOODS[0];
    const style = RANDOM_STYLES[Math.floor(rng() * RANDOM_STYLES.length)] ?? RANDOM_STYLES[0];
    const structure =
      RANDOM_STRUCTURES[Math.floor(rng() * RANDOM_STRUCTURES.length)] ??
      RANDOM_STRUCTURES[0];
    const [minBpm, maxBpm] = style.bpmRange;
    const bpmHint = Math.round(minBpm + rng() * (maxBpm - minBpm));
    const title = `${mood.zh}${style.zh}`;

    if (title === excludeTitle && attempt < 6) {
      continue;
    }

    return {
      title,
      bpmHint,
      categoryLabel: mood.category,
      prompt: `Instrumental ${mood.en} ${style.en}, ${structure}, clear rhythmic accents ideal for a piano tiles rhythm game, ${bpmHint} BPM.`,
    };
  }

  const fallback = AI_PROMPT_TEMPLATES[0];
  return {
    title: fallback.title,
    prompt: fallback.prompt,
    bpmHint: fallback.bpmHint,
    categoryLabel: fallback.categoryLabel,
  };
}
