export type AiPromptCategory =
  | 'all'
  | 'piano'
  | 'oriental'
  | 'electronic'
  | 'orchestral'
  | 'vocal-pop'
  | 'anime-rock'
  | 'rap-groove';

export type LyriaModelId = 'lyria-3.5' | 'lyria-3-clip-preview' | 'lyria-3-pro-preview';

export type AiDurationSec = 30 | 60 | 90 | 120 | 180 | 210 | 240;

export const DEFAULT_AI_DURATION_SEC: AiDurationSec = 90;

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
  hasLyrics: boolean;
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
    seconds: 30,
    label: '30 秒',
    sublabel: '极速片段',
    recommendedModel: 'lyria-3-clip-preview',
  },
  {
    seconds: 60,
    label: '1 分钟',
    sublabel: '标准单曲',
    recommendedModel: 'lyria-3.5',
  },
  {
    seconds: 90,
    label: '1 分半',
    sublabel: '默认推荐',
    recommendedModel: 'lyria-3.5',
  },
  {
    seconds: 120,
    label: '2 分钟',
    sublabel: '进阶长曲',
    recommendedModel: 'lyria-3.5',
  },
  {
    seconds: 180,
    label: '3 分钟',
    sublabel: '完整乐章',
    recommendedModel: 'lyria-3.5',
  },
  {
    seconds: 210,
    label: '3 分半',
    sublabel: '史诗扩展',
    recommendedModel: 'lyria-3.5',
  },
  {
    seconds: 240,
    label: '4 分钟',
    sublabel: '极限马拉松',
    recommendedModel: 'lyria-3.5',
  },
];

export const AI_CATEGORY_TABS: Array<{ id: AiPromptCategory; label: string }> = [
  { id: 'all', label: '全部模板' },
  { id: 'vocal-pop', label: '流行人声' },
  { id: 'anime-rock', label: '二次元燃曲' },
  { id: 'rap-groove', label: '说唱律动' },
  { id: 'piano', label: '抒情钢琴' },
  { id: 'oriental', label: '国风东方' },
  { id: 'electronic', label: '电子疾速' },
  { id: 'orchestral', label: '交响复古' },
];

export const AI_PROMPT_TEMPLATES: AiPromptTemplate[] = [
  // --- 带歌词人声模板 (6+ templates with full [Verse]/[Chorus]/[Bridge] structure) ---
  {
    id: 'neon-city-pop-lyrics',
    title: '霓虹夜航 (带歌词)',
    category: 'vocal-pop',
    categoryLabel: '流行人声',
    bpmHint: 118,
    defaultDurationSec: 90,
    hasLyrics: true,
    prompt: `Modern Mandarin & English city-pop synth ballad with crisp Rhodes electric piano, slap bassline, bright four-on-the-floor snare, and clear emotional female vocals, 118 BPM.

[Verse 1]
夜风吹过玻璃橱窗的倒影
Neon lights reflect the quiet street
指尖点亮节拍的每一次共鸣
Heartbeats counting every step we meet

[Chorus]
Run into the midnight glow, don't let go
顺着星轨划破整片夜空
Spinning to the rhythm high and low
此刻心跳与旋律彻底相融

[Verse 2]
地铁穿行城市底层的梦境
Silver rain is falling on the glass
所有犹豫化作琴键的轻吟
Every passing shadow fades at last

[Bridge]
屏住呼吸听倒数三二一
Lift the melody into the sky

[Chorus]
Run into the midnight glow, don't let go
顺着星轨划破整片夜空`,
  },
  {
    id: 'anime-starlight-op-lyrics',
    title: '星穹破晓OP (带歌词)',
    category: 'anime-rock',
    categoryLabel: '二次元燃曲',
    bpmHint: 154,
    defaultDurationSec: 120,
    hasLyrics: true,
    prompt: `High-energy Japanese anime opening rock anthem with fast double-kick drums, bright overdrive guitars, sparkling piano arpeggios, and passionate soaring vocals, 154 BPM, ideal for rhythm games.

[Intro]
Fast piano arpeggio into explosive guitar riff and snare roll.

[Verse 1]
駆け抜ける風の中 迷いを振り切って
Looking at the horizon burning bright
零れ落ちた光さえ 明日を照らすから
We will never fade into the night

[Chorus]
Break the sky! 響き渡るメロディ
Catch the starlight burning in our hands
止まらない鼓動が 未来を解き放つ
Standing tall across the distant lands

[Verse 2]
傷跡の数だけ 強くなれるはずさ
Every beat ignites another spark

[Bridge]
Half-time emotional piano and vocal buildup, rising tom-toms into final climax.

[Chorus]
Break the sky! 響き渡るメロディ
We are shining brighter than before!`,
  },
  {
    id: 'oriental-opera-lyrics',
    title: '青衫戏韵 (国风带歌词)',
    category: 'oriental',
    categoryLabel: '国风东方',
    bpmHint: 126,
    defaultDurationSec: 120,
    hasLyrics: true,
    prompt: `Neo-Chinese gufeng rock and Peking opera fusion featuring crisp guzheng plucks, soaring dizi bamboo flute, punchy taiko drums, electric guitar riffs, and expressive Mandarin vocals with delicate opera inflection, 126 BPM.

[Intro]
Solo guzheng pentatonic cascade with crisp woodblock hits.

[Verse 1]
青石巷口雨落微凉 纸伞摇晃旧时光
墨染长街灯火几行 琴声悠扬过画廊
袖底翻飞水袖如霜 一曲唱罢意难忘

[Chorus]
看月落乌啼 满城飞絮舞轻狂
鼓点敲碎梦境 拨动千年的弦响
这一身傲骨迎风立 唱尽人间几度沧桑

[Verse 2]
竹林深处风起苍茫 笛声清越破云障
提笔落墨写尽锋芒 江湖夜雨共一觞

[Chorus]
看月落乌啼 满城飞絮舞轻狂
鼓点敲碎梦境 拨动千年的弦响`,
  },
  {
    id: 'cyber-rap-flow-lyrics',
    title: '零点脉冲Rap (带歌词)',
    category: 'rap-groove',
    categoryLabel: '说唱律动',
    bpmHint: 132,
    defaultDurationSec: 90,
    hasLyrics: true,
    prompt: `Futuristic cyberpunk hip-hop and trap fusion with booming 808 sub-bass, razor-sharp hi-hat triplets, glitch synth stabs, and tight rhythmic male rap flow with melodic sung hook, 132 BPM.

[Verse 1]
Signal locked in, neon grid beneath my feet
Checking every subdivision on the 808 beat
Clockwork precision when the synth hits sharp
Cutting through the static in the midnight dark
一格一拍踩准节拍的重心
Zero hesitation let the tempo begin

[Chorus]
Bounce to the pulse, feel the bassline drop
Hands on the keys and we never gonna stop
光影交错在指尖翻涌
Riding on the wave till the morning comes

[Verse 2]
Double-time flow switching up the cadence fast
Turning every combo into gold that lasts
Sub-bass heavy like a thunder roll
Rhythm in the circuit taking full control

[Chorus]
Bounce to the pulse, feel the bassline drop
Hands on the keys and we never gonna stop`,
  },
  {
    id: 'stadium-rock-anthem-lyrics',
    title: '破浪摇滚合唱 (带歌词)',
    category: 'anime-rock',
    categoryLabel: '二次元燃曲',
    bpmHint: 142,
    defaultDurationSec: 120,
    hasLyrics: true,
    prompt: `Anthemic alternative stadium rock with driving bass guitar, punchy acoustic drum kit, layered electric guitar chords, bright synth pad, and energetic lead vocals with gang-vocal chorus, 142 BPM.

[Verse 1]
Turn the amp up high till the walls shake down
Dusty boots racing through a sleepless town
Counting four beats on the edge of dawn
Everything we waited for is coming on

[Chorus]
Whoa-oh, raise your voice into the storm
Whoa-oh, let the burning rhythm form
We are louder than the thunder overhead
Dancing on the wire where the lightning led

[Verse 2]
Strings ringing out under crimson skies
No turning back when the tempo flies

[Chorus]
Whoa-oh, raise your voice into the storm
We are unstoppable tonight!`,
  },
  {
    id: 'acoustic-folk-morning-lyrics',
    title: '晨雾民谣诗 (带歌词)',
    category: 'vocal-pop',
    categoryLabel: '流行人声',
    bpmHint: 102,
    defaultDurationSec: 90,
    hasLyrics: true,
    prompt: `Warm indie acoustic folk ballad with fingerpicked acoustic guitar, upright piano chords, gentle cajon groove, light tambourine, and intimate warm Mandarin & English acoustic vocals, 102 BPM.

[Verse 1]
清晨的薄雾漫过木窗台
Sunlight spilling gently on the floor
旧吉他和弦轻轻被拨开
Counting quiet moments by the door

[Chorus]
Sing a simple song while the breeze blows by
所有远方都在脚下缓缓展开
Hold onto the warmth in a golden sky
跟着风声轻哼这一段告白

[Verse 2]
咖啡余温陪着街角慢下来
Footsteps echo softly down the lane

[Chorus]
Sing a simple song while the breeze blows by
跟着风声轻哼这一段告白`,
  },

  // --- 纯音乐与经典风格模板 ---
  {
    id: 'midnight-jazz-piano',
    title: '午夜爵士钢琴',
    category: 'piano',
    categoryLabel: '抒情钢琴',
    bpmHint: 122,
    defaultDurationSec: 90,
    hasLyrics: false,
    prompt:
      'Instrumental smooth midnight Tokyo jazz piano trio with warm upright bass, crisp brush snare swing, and articulate melodic piano runs, 122 BPM, strong rhythmic accents for a rhythm game.',
  },
  {
    id: 'sakura-music-box',
    title: '樱花物语八音盒',
    category: 'piano',
    categoryLabel: '抒情钢琴',
    bpmHint: 98,
    defaultDurationSec: 90,
    hasLyrics: false,
    prompt:
      'Instrumental delicate spring cherry blossom solo piano and crystal music box duet, gentle opening building into sparkling arpeggios, clear beat pulse, 98 BPM.',
  },
  {
    id: 'cerulean-waltz',
    title: '琉璃晨光圆舞',
    category: 'piano',
    categoryLabel: '抒情钢琴',
    bpmHint: 116,
    defaultDurationSec: 90,
    hasLyrics: false,
    prompt:
      'Instrumental bright shimmering celesta, grand piano, and light chamber strings waltz with uplifting syncopated motifs and crisp downbeats, 116 BPM.',
  },
  {
    id: 'bamboo-flute-edm',
    title: '东方竹笛电音',
    category: 'oriental',
    categoryLabel: '国风东方',
    bpmHint: 140,
    defaultDurationSec: 90,
    hasLyrics: false,
    prompt:
      'Instrumental energetic oriental melodic electronic dance track blending crisp Chinese bamboo flute arpeggios, plucked guzheng accents, and punchy bass drops, 140 BPM.',
  },
  {
    id: 'rainy-guzheng-zen',
    title: '竹林古筝细雨',
    category: 'oriental',
    categoryLabel: '国风东方',
    bpmHint: 106,
    defaultDurationSec: 90,
    hasLyrics: false,
    prompt:
      'Instrumental modern neo-Chinese guzheng, pipa, and soft woodblock percussion over misty ambient pads, expressive pentatonic melody with crisp rhythmic phrasing, 106 BPM.',
  },
  {
    id: 'cyber-synthwave',
    title: '赛博霓虹合成波',
    category: 'electronic',
    categoryLabel: '电子疾速',
    bpmHint: 138,
    defaultDurationSec: 90,
    hasLyrics: false,
    prompt:
      'Instrumental driving neon cyberpunk synthwave with punchy gated snare, pulsing analog arpeggio bassline, and soaring retro lead synth riffs, 138 BPM.',
  },
  {
    id: 'aurora-trance',
    title: '极光脉冲电音',
    category: 'electronic',
    categoryLabel: '电子疾速',
    bpmHint: 128,
    defaultDurationSec: 120,
    hasLyrics: false,
    prompt:
      'Instrumental atmospheric Nordic uplifting trance with icy crystal plucks, progressive four-on-the-floor kick, energetic hi-hat subdivisions, and euphoric melodic drop, 128 BPM.',
  },
  {
    id: 'arcade-chiptune',
    title: '街机像素狂想',
    category: 'electronic',
    categoryLabel: '电子疾速',
    bpmHint: 152,
    defaultDurationSec: 90,
    hasLyrics: false,
    prompt:
      'Instrumental high-speed retro 8-bit chiptune arcade boss theme with rapid square-wave arpeggios, snappy noise drums, and catchy heroic lead melody, 152 BPM.',
  },
  {
    id: 'uk-garage-future-bass',
    title: '液态鼓打贝斯',
    category: 'electronic',
    categoryLabel: '电子疾速',
    bpmHint: 164,
    defaultDurationSec: 120,
    hasLyrics: false,
    prompt:
      'Instrumental high-speed liquid drum and bass with shimmering Rhodes chords, crisp breakbeat snare rolls, deep rolling sub-bass, and bright synth plucks, 164 BPM.',
  },
  {
    id: 'crimson-symphony',
    title: '朱砂歌剧终章',
    category: 'orchestral',
    categoryLabel: '交响复古',
    bpmHint: 130,
    defaultDurationSec: 120,
    hasLyrics: false,
    prompt:
      'Instrumental dramatic symphonic opera overture with virtuosic grand piano octaves, rapid staccato violin runs, brass stabs, and thunderous timpani hits, 130 BPM.',
  },
  {
    id: 'flamenco-fiesta',
    title: '弗拉门戈吉他',
    category: 'orchestral',
    categoryLabel: '交响复古',
    bpmHint: 132,
    defaultDurationSec: 90,
    hasLyrics: false,
    prompt:
      'Instrumental fiery Spanish flamenco acoustic guitar showcase with crisp palmas handclaps, tight cajon percussion, and syncopated melodic flourishes, 132 BPM.',
  },
  {
    id: 'lofi-hiphop-study',
    title: '雨夜Lo-Fi节拍',
    category: 'rap-groove',
    categoryLabel: '说唱律动',
    bpmHint: 92,
    defaultDurationSec: 90,
    hasLyrics: false,
    prompt:
      'Instrumental warm vinyl crackle lo-fi boom-bap groove with dusty jazz guitar chords, mellow upright piano, crisp rimshot snare, and subtle rain ambiance, 92 BPM.',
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

export function resolveLyriaModelForDuration(
  durationSec: number,
  hasImages = false,
): LyriaModelId {
  if (hasImages || durationSec > 30) {
    return 'lyria-3.5';
  }
  return 'lyria-3-clip-preview';
}

export function clampAiDurationSec(raw: unknown): AiDurationSec {
  const num = Number(raw);
  if (!Number.isFinite(num)) return DEFAULT_AI_DURATION_SEC;
  if (num <= 45) return 30;
  if (num <= 75) return 60;
  if (num <= 105) return 90;
  if (num <= 150) return 120;
  if (num <= 195) return 180;
  if (num <= 225) return 210;
  return 240;
}

export function formatDurationLabel(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}:${String(rem).padStart(2, '0')}`;
}

/**
 * Formats a complete Lyria prompt with explicit timestamp sections for longer tracks (60s-240s)
 * so Lyria 3.5 naturally structures intro/verse/chorus/bridge/outro up to the target duration.
 */
export function buildStructuredDurationPrompt(
  prompt: string,
  durationSec: number,
  bpmHint?: number,
  styleHint?: string,
): string {
  const clamped = Math.max(15, Math.min(240, Math.round(durationSec)));
  const styleLine = styleHint?.trim() ? `Style direction: ${styleHint.trim()}. ` : '';
  const bpmLine =
    typeof bpmHint === 'number' && bpmHint >= 70 && bpmHint <= 180
      ? `Target tempo around ${Math.round(bpmHint)} BPM with clear rhythmic accents suitable for a piano tiles rhythm game. `
      : 'Include clear rhythmic phrasing and melodic dynamics suitable for a rhythm game. ';

  if (clamped <= 35) {
    return `Target track length: approximately ${clamped} seconds. ${styleLine}${bpmLine}${prompt.trim()}`;
  }

  const introEnd = Math.round(clamped * 0.14);
  const verse1End = Math.round(clamped * 0.36);
  const chorus1End = Math.round(clamped * 0.58);
  const bridgeEnd = Math.round(clamped * 0.74);
  const climaxEnd = Math.round(clamped * 0.92);

  const timeline =
    `Full-length ${clamped}-second composition timeline: ` +
    `[0:00 - ${formatDurationLabel(introEnd)}] Intro establishing motif; ` +
    `[${formatDurationLabel(introEnd)} - ${formatDurationLabel(verse1End)}] Verse groove building pulse; ` +
    `[${formatDurationLabel(verse1End)} - ${formatDurationLabel(chorus1End)}] Energetic Chorus; ` +
    `[${formatDurationLabel(chorus1End)} - ${formatDurationLabel(bridgeEnd)}] Contrast Bridge & breakdown; ` +
    `[${formatDurationLabel(bridgeEnd)} - ${formatDurationLabel(climaxEnd)}] Peak Climax Drop; ` +
    `[${formatDurationLabel(climaxEnd)} - ${formatDurationLabel(clamped)}] Natural Outro ending cleanly around ${formatDurationLabel(clamped)}. `;

  return `${timeline}${styleLine}${bpmLine}${prompt.trim()}`;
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
