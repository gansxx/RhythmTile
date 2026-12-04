import type { VisualTheme } from './themes';

export type SkinFontStyle = 'modern' | 'pixel' | 'editorial' | 'mono';
export type SkinShadowStyle = 'soft' | 'hard-pixel' | 'neon-glow' | 'flat';
export type SkinSurfacePattern = 'none' | 'scanlines' | 'pixel-grid' | 'paper-grain' | 'circuit';
export type SkinHudStyle = 'clean' | 'arcade-cabinet' | 'minimal-line' | 'glass';
export type SkinBackdropMode =
  | 'image'
  | 'procedural-pixel-sky'
  | 'procedural-grid'
  | 'procedural-waves'
  | 'solid';

export type SkinBackdropImageMotion =
  | 'none'
  | 'ken-burns'
  | 'parallax-drift'
  | 'beat-zoom'
  | 'breathing-pan';

export type SkinTileShape =
  | 'rounded'
  | 'pixel-bevel'
  | 'chamfered'
  | 'pill'
  | 'diamond-cap'
  | 'brutalist-block';

export type SkinTileTexture =
  | 'gloss'
  | 'pixel-dither'
  | 'stripes'
  | 'circuit-lines'
  | 'halftone'
  | 'clean';

export type SkinJudgmentLineStyle = 'glow-bar' | 'pixel-dashed' | 'laser-rail' | 'piano-keys';
export type SkinParticleShape = 'circle' | 'pixel-square' | 'diamond' | 'star' | 'note-bar';
export type SkinHitRingStyle = 'circle' | 'pixel-square' | 'diamond';
export type SkinAmbientEffect =
  | 'motes'
  | 'pixel-stars'
  | 'rain-streaks'
  | 'equalizer-blocks'
  | 'none';
export type SkinLaneHighlightStyle = 'gradient-beam' | 'pixel-flash' | 'checker-pulse';
export type SkinBackgroundMotionMode =
  | 'none'
  | 'aurora-shift'
  | 'hue-cycle'
  | 'pulse-gradient'
  | 'warp-grid';
export type SkinSectionIntensity = 'calm' | 'groove' | 'chorus' | 'drop';

export interface SkinDynamicSectionEffect {
  intensity: SkinSectionIntensity;
  startRatio?: number;
  endRatio?: number;
  trackOpacity: number; // 0.35..1.0
  tileOpacity: number; // 0.55..1.0
  bgColorA: string;
  bgColorB: string;
  accentOverride?: string;
  backdropModeOverride?: SkinBackdropMode;
  ambientOverride?: SkinAmbientEffect;
  pulseIntensity: number; // 0..1.5
  scanlineBoost?: number; // 0..0.2
}

export interface SkinDynamicEffects {
  enabled: boolean;
  opacityPulse: {
    trackMin: number;
    trackMax: number;
    tileMin: number;
    tileMax: number;
    speedHz: number;
    beatReactive: boolean;
  };
  backgroundMotion: {
    mode: SkinBackgroundMotionMode;
    palette: [string, string, string];
    speed: number;
    beatFlashStrength: number;
  };
  sections: SkinDynamicSectionEffect[];
}

export interface GameSkinPack {
  id: string;
  name: string;
  description: string;
  styleTag: string;
  author: 'builtin' | 'sample' | 'gemini' | 'openai';
  createdAt: number;
  isLight: boolean;
  ui: {
    fontStyle: SkinFontStyle;
    borderRadiusPx: number;
    borderWidthPx: number;
    shadowStyle: SkinShadowStyle;
    surfacePattern: SkinSurfacePattern;
    hudStyle: SkinHudStyle;
    backdropMode: SkinBackdropMode;
    backdropUrl?: string;
    backdropImageMotion?: SkinBackdropImageMotion;
    backdropImageAssetId?: string;
    canvasBaseColor: string;
    scrimTop: string;
    scrimBottom: string;
    surfaceBg: string;
    surfaceAltBg: string;
    borderColor: string;
    accentHex: string;
    accentTextHex: string;
    textPrimary: string;
    textMuted: string;
    dangerHex: string;
  };
  canvas: {
    trackBg: string;
    trackLaneAltBg: string;
    trackBorder: string;
    laneDivider: string;
    hitPadBg: string;
    hitPadActiveBg: string;
    whiteTileErrorFill: string;
    tileShape: SkinTileShape;
    tileTexture: SkinTileTexture;
    tileBorderWidth: number;
    tileFillTop: string;
    tileFillBottom: string;
    tileBorderColor: string;
    tileHighlight: string;
    tileHoldColor: string;
    tileChordColor: string;
    judgmentLineStyle: SkinJudgmentLineStyle;
    judgmentLineColor: string;
    judgmentGlowColor: string;
    particleShape: SkinParticleShape;
    particleColors: [string, string, string];
    hitRingStyle: SkinHitRingStyle;
    spectrumColor: string;
    ambientEffect: SkinAmbientEffect;
    scanlineOpacity: number;
    pixelateCanvas: boolean;
    laneHighlightStyle: SkinLaneHighlightStyle;
  };
  dynamicEffects?: SkinDynamicEffects;
}

const VALID_COLOR_RE =
  /^(#[0-9a-fA-F]{3,8}|rgba?\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}(\s*,\s*(0|1|0?\.\d+))?\s*\))$/;

const VALID_FONT_STYLES = new Set<SkinFontStyle>(['modern', 'pixel', 'editorial', 'mono']);
const VALID_SHADOW_STYLES = new Set<SkinShadowStyle>(['soft', 'hard-pixel', 'neon-glow', 'flat']);
const VALID_SURFACE_PATTERNS = new Set<SkinSurfacePattern>([
  'none',
  'scanlines',
  'pixel-grid',
  'paper-grain',
  'circuit',
]);
const VALID_HUD_STYLES = new Set<SkinHudStyle>(['clean', 'arcade-cabinet', 'minimal-line', 'glass']);
const VALID_BACKDROP_MODES = new Set<SkinBackdropMode>([
  'image',
  'procedural-pixel-sky',
  'procedural-grid',
  'procedural-waves',
  'solid',
]);
const VALID_BACKDROP_IMAGE_MOTIONS = new Set<SkinBackdropImageMotion>([
  'none',
  'ken-burns',
  'parallax-drift',
  'beat-zoom',
  'breathing-pan',
]);
const VALID_TILE_SHAPES = new Set<SkinTileShape>([
  'rounded',
  'pixel-bevel',
  'chamfered',
  'pill',
  'diamond-cap',
  'brutalist-block',
]);
const VALID_TILE_TEXTURES = new Set<SkinTileTexture>([
  'gloss',
  'pixel-dither',
  'stripes',
  'circuit-lines',
  'halftone',
  'clean',
]);
const VALID_JUDGMENT_STYLES = new Set<SkinJudgmentLineStyle>([
  'glow-bar',
  'pixel-dashed',
  'laser-rail',
  'piano-keys',
]);
const VALID_PARTICLE_SHAPES = new Set<SkinParticleShape>([
  'circle',
  'pixel-square',
  'diamond',
  'star',
  'note-bar',
]);
const VALID_RING_SHAPES = new Set<SkinHitRingStyle>(['circle', 'pixel-square', 'diamond']);
const VALID_AMBIENT_EFFECTS = new Set<SkinAmbientEffect>([
  'motes',
  'pixel-stars',
  'rain-streaks',
  'equalizer-blocks',
  'none',
]);
const VALID_LANE_HIGHLIGHTS = new Set<SkinLaneHighlightStyle>([
  'gradient-beam',
  'pixel-flash',
  'checker-pulse',
]);
const VALID_BG_MOTION_MODES = new Set<SkinBackgroundMotionMode>([
  'none',
  'aurora-shift',
  'hue-cycle',
  'pulse-gradient',
  'warp-grid',
]);
const VALID_SECTION_INTENSITIES = new Set<SkinSectionIntensity>([
  'calm',
  'groove',
  'chorus',
  'drop',
]);

function safeColor(val: unknown, fallback: string): string {
  if (typeof val !== 'string') return fallback;
  const trimmed = val.trim();
  return VALID_COLOR_RE.test(trimmed) ? trimmed : fallback;
}

function safeEnum<T extends string>(val: unknown, allowed: Set<T>, fallback: T): T {
  return typeof val === 'string' && allowed.has(val as T) ? (val as T) : fallback;
}

function safeNumber(val: unknown, min: number, max: number, fallback: number): number {
  const num = typeof val === 'number' ? val : Number(val);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(min, Math.min(max, num));
}

function safeLocalBackdropUrl(val: unknown): string | undefined {
  if (typeof val !== 'string') return undefined;
  const trimmed = val.trim();
  if (/^\/src\/assets\/images\/[a-zA-Z0-9._-]+\.(jpg|jpeg|png|webp)$/.test(trimmed)) {
    return trimmed;
  }
  if (/^\/assets\/[a-zA-Z0-9._/-]+\.(jpg|jpeg|png|webp)$/.test(trimmed)) {
    return trimmed;
  }
  if (
    /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]{16,}$/i.test(trimmed) &&
    trimmed.length <= 4_500_000
  ) {
    return trimmed;
  }
  if (/^blob:(https?:\/\/|capacitor:\/\/|appassets\.androidplatform\.net)/i.test(trimmed)) {
    return trimmed;
  }
  return undefined;
}

function safeBackdropAssetId(val: unknown): string | undefined {
  if (typeof val !== 'string') return undefined;
  const trimmed = val.trim();
  return /^[a-zA-Z0-9_-]{4,64}$/.test(trimmed) ? trimmed : undefined;
}

export const PIXEL_ARCADE_SKIN: GameSkinPack = {
  id: 'skin-pixel-arcade',
  name: '像素街机 8-Bit',
  description:
    '完整像素风改造样例：直角像素方块、3D阶梯高光与抖动纹理、像素星海、CRT扫描线、硬阴影街机HUD与像素粒子特效。',
  styleTag: '像素样例 · 结构改造',
  author: 'sample',
  createdAt: 1796200000000,
  isLight: false,
  ui: {
    fontStyle: 'pixel',
    borderRadiusPx: 0,
    borderWidthPx: 3,
    shadowStyle: 'hard-pixel',
    surfacePattern: 'pixel-grid',
    hudStyle: 'arcade-cabinet',
    backdropMode: 'image',
    backdropUrl: '/src/assets/images/theme_pixel_arcade_1796205963983.jpg',
    canvasBaseColor: '#0e0b24',
    scrimTop: 'rgba(12, 9, 32, 0.42)',
    scrimBottom: 'rgba(10, 8, 26, 0.72)',
    surfaceBg: 'rgba(20, 17, 46, 0.94)',
    surfaceAltBg: 'rgba(32, 27, 68, 0.94)',
    borderColor: '#facc15',
    accentHex: '#facc15',
    accentTextHex: '#0e0b24',
    textPrimary: '#fefce8',
    textMuted: '#c4b5fd',
    dangerHex: '#ff4d6d',
  },
  canvas: {
    trackBg: 'rgba(24, 20, 52, 0.94)',
    trackLaneAltBg: 'rgba(31, 26, 66, 0.94)',
    trackBorder: '#facc15',
    laneDivider: 'rgba(167, 139, 250, 0.35)',
    hitPadBg: 'rgba(17, 13, 40, 0.96)',
    hitPadActiveBg: 'rgba(250, 204, 21, 0.36)',
    whiteTileErrorFill: 'rgba(255, 77, 109, 0.85)',
    tileShape: 'pixel-bevel',
    tileTexture: 'pixel-dither',
    tileBorderWidth: 3,
    tileFillTop: '#38bdf8',
    tileFillBottom: '#1d4ed8',
    tileBorderColor: '#f8fafc',
    tileHighlight: '#bae6fd',
    tileHoldColor: '#34d399',
    tileChordColor: '#facc15',
    judgmentLineStyle: 'pixel-dashed',
    judgmentLineColor: '#facc15',
    judgmentGlowColor: 'rgba(250, 204, 21, 0.42)',
    particleShape: 'pixel-square',
    particleColors: ['#facc15', '#34d399', '#38bdf8'],
    hitRingStyle: 'pixel-square',
    spectrumColor: '#34d399',
    ambientEffect: 'pixel-stars',
    scanlineOpacity: 0.14,
    pixelateCanvas: true,
    laneHighlightStyle: 'checker-pulse',
  },
};

export const ORIGAMI_STUDIO_SKIN: GameSkinPack = {
  id: 'skin-origami-paper',
  name: '几何折纸工坊',
  description:
    '切角几何纸艺方块、细纹宣纸肌理、菱形折纸粒子与极简细线界面，适合清新钢琴与民谣曲目。',
  styleTag: '几何折纸 · 浅色纸艺',
  author: 'sample',
  createdAt: 1796200001000,
  isLight: true,
  ui: {
    fontStyle: 'editorial',
    borderRadiusPx: 6,
    borderWidthPx: 2,
    shadowStyle: 'flat',
    surfacePattern: 'paper-grain',
    hudStyle: 'minimal-line',
    backdropMode: 'procedural-waves',
    canvasBaseColor: '#f5f0e6',
    scrimTop: 'rgba(245, 240, 230, 0.25)',
    scrimBottom: 'rgba(232, 224, 208, 0.45)',
    surfaceBg: 'rgba(255, 253, 248, 0.96)',
    surfaceAltBg: 'rgba(244, 238, 227, 0.96)',
    borderColor: '#b45309',
    accentHex: '#c2410c',
    accentTextHex: '#fffbeb',
    textPrimary: '#1c1917',
    textMuted: '#57534e',
    dangerHex: '#dc2626',
  },
  canvas: {
    trackBg: 'rgba(255, 252, 245, 0.96)',
    trackLaneAltBg: 'rgba(247, 241, 230, 0.96)',
    trackBorder: '#c2410c',
    laneDivider: 'rgba(120, 113, 108, 0.24)',
    hitPadBg: 'rgba(239, 231, 217, 0.96)',
    hitPadActiveBg: 'rgba(194, 65, 12, 0.22)',
    whiteTileErrorFill: 'rgba(220, 38, 38, 0.78)',
    tileShape: 'chamfered',
    tileTexture: 'stripes',
    tileBorderWidth: 2,
    tileFillTop: '#292524',
    tileFillBottom: '#1c1917',
    tileBorderColor: '#d97706',
    tileHighlight: 'rgba(251, 191, 36, 0.7)',
    tileHoldColor: '#0d9488',
    tileChordColor: '#ea580c',
    judgmentLineStyle: 'piano-keys',
    judgmentLineColor: '#c2410c',
    judgmentGlowColor: 'rgba(194, 65, 12, 0.25)',
    particleShape: 'diamond',
    particleColors: ['#c2410c', '#0d9488', '#d97706'],
    hitRingStyle: 'diamond',
    spectrumColor: 'rgba(194, 65, 12, 0.45)',
    ambientEffect: 'motes',
    scanlineOpacity: 0,
    pixelateCanvas: false,
    laneHighlightStyle: 'gradient-beam',
  },
};

export const CYBER_TERMINAL_SKIN: GameSkinPack = {
  id: 'skin-cyber-terminal',
  name: '矢量终端矩阵',
  description:
    '等宽极客终端美学：直角回路纹理方块、激光判定轨、柱状频谱背景与脉冲扫描特效。',
  styleTag: '终端矩阵 · 硬件线框',
  author: 'sample',
  createdAt: 1796200002000,
  isLight: false,
  ui: {
    fontStyle: 'mono',
    borderRadiusPx: 2,
    borderWidthPx: 2,
    shadowStyle: 'neon-glow',
    surfacePattern: 'circuit',
    hudStyle: 'arcade-cabinet',
    backdropMode: 'procedural-grid',
    canvasBaseColor: '#050b09',
    scrimTop: 'rgba(4, 12, 9, 0.45)',
    scrimBottom: 'rgba(4, 10, 8, 0.75)',
    surfaceBg: 'rgba(8, 22, 17, 0.94)',
    surfaceAltBg: 'rgba(12, 34, 26, 0.94)',
    borderColor: '#10b981',
    accentHex: '#34d399',
    accentTextHex: '#042f2e',
    textPrimary: '#ecfdf5',
    textMuted: '#6ee7b7',
    dangerHex: '#f43f5e',
  },
  canvas: {
    trackBg: 'rgba(6, 17, 13, 0.95)',
    trackLaneAltBg: 'rgba(9, 24, 19, 0.95)',
    trackBorder: '#10b981',
    laneDivider: 'rgba(52, 211, 153, 0.22)',
    hitPadBg: 'rgba(5, 14, 11, 0.96)',
    hitPadActiveBg: 'rgba(52, 211, 153, 0.3)',
    whiteTileErrorFill: 'rgba(244, 63, 94, 0.85)',
    tileShape: 'brutalist-block',
    tileTexture: 'circuit-lines',
    tileBorderWidth: 2,
    tileFillTop: '#065f46',
    tileFillBottom: '#022c22',
    tileBorderColor: '#34d399',
    tileHighlight: '#a7f3d0',
    tileHoldColor: '#22d3ee',
    tileChordColor: '#fbbf24',
    judgmentLineStyle: 'laser-rail',
    judgmentLineColor: '#34d399',
    judgmentGlowColor: 'rgba(52, 211, 153, 0.45)',
    particleShape: 'note-bar',
    particleColors: ['#34d399', '#22d3ee', '#fef08a'],
    hitRingStyle: 'diamond',
    spectrumColor: 'rgba(52, 211, 153, 0.65)',
    ambientEffect: 'equalizer-blocks',
    scanlineOpacity: 0.1,
    pixelateCanvas: false,
    laneHighlightStyle: 'pixel-flash',
  },
};

export const PRISM_PULSE_DYNAMIC_SKIN: GameSkinPack = {
  id: 'skin-prism-pulse-dynamic',
  name: '霓虹流光 · 动态极光',
  description:
    '分段动态特效预设：背景极光随 Calm/Groove/Chorus/Drop 段落流转，轨道与方块随节拍呼吸透明脉动。',
  styleTag: '动态特效 · 极光呼吸',
  author: 'sample',
  createdAt: 1796200003000,
  isLight: false,
  ui: {
    fontStyle: 'modern',
    borderRadiusPx: 14,
    borderWidthPx: 2,
    shadowStyle: 'neon-glow',
    surfacePattern: 'scanlines',
    hudStyle: 'glass',
    backdropMode: 'procedural-grid',
    canvasBaseColor: '#090d1f',
    scrimTop: 'rgba(8, 12, 30, 0.35)',
    scrimBottom: 'rgba(8, 10, 24, 0.72)',
    surfaceBg: 'rgba(13, 20, 46, 0.88)',
    surfaceAltBg: 'rgba(22, 32, 68, 0.9)',
    borderColor: '#38bdf8',
    accentHex: '#38bdf8',
    accentTextHex: '#041226',
    textPrimary: '#f0f9ff',
    textMuted: '#bae6fd',
    dangerHex: '#fb7185',
  },
  canvas: {
    trackBg: 'rgba(11, 18, 40, 0.86)',
    trackLaneAltBg: 'rgba(19, 29, 62, 0.86)',
    trackBorder: '#38bdf8',
    laneDivider: 'rgba(125, 211, 252, 0.25)',
    hitPadBg: 'rgba(10, 16, 36, 0.92)',
    hitPadActiveBg: 'rgba(56, 189, 248, 0.36)',
    whiteTileErrorFill: 'rgba(251, 113, 133, 0.84)',
    tileShape: 'chamfered',
    tileTexture: 'gloss',
    tileBorderWidth: 2,
    tileFillTop: '#38bdf8',
    tileFillBottom: '#6366f1',
    tileBorderColor: '#e0f2fe',
    tileHighlight: '#ffffff',
    tileHoldColor: '#2dd4bf',
    tileChordColor: '#f472b6',
    judgmentLineStyle: 'laser-rail',
    judgmentLineColor: '#38bdf8',
    judgmentGlowColor: 'rgba(56, 189, 248, 0.45)',
    particleShape: 'diamond',
    particleColors: ['#38bdf8', '#f472b6', '#a78bfa'],
    hitRingStyle: 'diamond',
    spectrumColor: 'rgba(56, 189, 248, 0.65)',
    ambientEffect: 'motes',
    scanlineOpacity: 0.06,
    pixelateCanvas: false,
    laneHighlightStyle: 'gradient-beam',
  },
  dynamicEffects: {
    enabled: true,
    opacityPulse: {
      trackMin: 0.72,
      trackMax: 0.96,
      tileMin: 0.84,
      tileMax: 1.0,
      speedHz: 0.85,
      beatReactive: true,
    },
    backgroundMotion: {
      mode: 'aurora-shift',
      palette: ['#0f172a', '#4f46e5', '#ec4899'],
      speed: 0.65,
      beatFlashStrength: 0.32,
    },
    sections: [
      {
        intensity: 'calm',
        trackOpacity: 0.74,
        tileOpacity: 0.88,
        bgColorA: '#090d1f',
        bgColorB: '#1e1b4b',
        accentOverride: '#38bdf8',
        backdropModeOverride: 'procedural-waves',
        ambientOverride: 'motes',
        pulseIntensity: 0.35,
        scanlineBoost: 0.02,
      },
      {
        intensity: 'groove',
        trackOpacity: 0.84,
        tileOpacity: 0.94,
        bgColorA: '#0c1430',
        bgColorB: '#312e81',
        accentOverride: '#22d3ee',
        backdropModeOverride: 'procedural-waves',
        ambientOverride: 'motes',
        pulseIntensity: 0.65,
        scanlineBoost: 0.05,
      },
      {
        intensity: 'chorus',
        trackOpacity: 0.92,
        tileOpacity: 0.98,
        bgColorA: '#17103b',
        bgColorB: '#701a75',
        accentOverride: '#f472b6',
        backdropModeOverride: 'procedural-grid',
        ambientOverride: 'equalizer-blocks',
        pulseIntensity: 1.0,
        scanlineBoost: 0.09,
      },
      {
        intensity: 'drop',
        trackOpacity: 0.98,
        tileOpacity: 1.0,
        bgColorA: '#1f0a2c',
        bgColorB: '#be185d',
        accentOverride: '#facc15',
        backdropModeOverride: 'procedural-grid',
        ambientOverride: 'equalizer-blocks',
        pulseIntensity: 1.35,
        scanlineBoost: 0.14,
      },
    ],
  },
};

export const INK_CLOUD_DYNAMIC_SKIN: GameSkinPack = {
  id: 'skin-ink-cloud-dynamic',
  name: '水墨流云 · 意境动态',
  description:
    '浅色国风动态模板：宣纸水墨随乐章强弱晕染渐变，舒缓段轻透素雅、高潮段朱砂鎏金脉动。',
  styleTag: '动态特效 · 水墨丹青',
  author: 'sample',
  createdAt: 1796200004000,
  isLight: true,
  ui: {
    fontStyle: 'editorial',
    borderRadiusPx: 10,
    borderWidthPx: 2,
    shadowStyle: 'soft',
    surfacePattern: 'paper-grain',
    hudStyle: 'minimal-line',
    backdropMode: 'procedural-waves',
    canvasBaseColor: '#f4efe6',
    scrimTop: 'rgba(244, 239, 230, 0.25)',
    scrimBottom: 'rgba(229, 220, 204, 0.45)',
    surfaceBg: 'rgba(255, 252, 245, 0.92)',
    surfaceAltBg: 'rgba(242, 235, 222, 0.94)',
    borderColor: '#0f766e',
    accentHex: '#b91c1c',
    accentTextHex: '#fff7ed',
    textPrimary: '#1c1917',
    textMuted: '#57534e',
    dangerHex: '#dc2626',
  },
  canvas: {
    trackBg: 'rgba(255, 251, 243, 0.88)',
    trackLaneAltBg: 'rgba(245, 239, 226, 0.88)',
    trackBorder: '#0f766e',
    laneDivider: 'rgba(28, 25, 23, 0.16)',
    hitPadBg: 'rgba(235, 226, 209, 0.94)',
    hitPadActiveBg: 'rgba(185, 28, 28, 0.22)',
    whiteTileErrorFill: 'rgba(220, 38, 38, 0.8)',
    tileShape: 'diamond-cap',
    tileTexture: 'stripes',
    tileBorderWidth: 2,
    tileFillTop: '#1c1917',
    tileFillBottom: '#292524',
    tileBorderColor: '#0f766e',
    tileHighlight: 'rgba(245, 158, 11, 0.72)',
    tileHoldColor: '#0f766e',
    tileChordColor: '#b91c1c',
    judgmentLineStyle: 'piano-keys',
    judgmentLineColor: '#b91c1c',
    judgmentGlowColor: 'rgba(185, 28, 28, 0.28)',
    particleShape: 'note-bar',
    particleColors: ['#b91c1c', '#0f766e', '#d97706'],
    hitRingStyle: 'circle',
    spectrumColor: 'rgba(15, 118, 110, 0.45)',
    ambientEffect: 'motes',
    scanlineOpacity: 0,
    pixelateCanvas: false,
    laneHighlightStyle: 'gradient-beam',
  },
  dynamicEffects: {
    enabled: true,
    opacityPulse: {
      trackMin: 0.78,
      trackMax: 0.96,
      tileMin: 0.88,
      tileMax: 1.0,
      speedHz: 0.55,
      beatReactive: true,
    },
    backgroundMotion: {
      mode: 'pulse-gradient',
      palette: ['#f4efe6', '#ccfbf1', '#fecaca'],
      speed: 0.45,
      beatFlashStrength: 0.2,
    },
    sections: [
      {
        intensity: 'calm',
        trackOpacity: 0.78,
        tileOpacity: 0.9,
        bgColorA: '#f4efe6',
        bgColorB: '#e7e5e4',
        accentOverride: '#0f766e',
        backdropModeOverride: 'procedural-waves',
        ambientOverride: 'motes',
        pulseIntensity: 0.3,
      },
      {
        intensity: 'groove',
        trackOpacity: 0.86,
        tileOpacity: 0.95,
        bgColorA: '#f0fdf4',
        bgColorB: '#ccfbf1',
        accentOverride: '#0d9488',
        backdropModeOverride: 'procedural-waves',
        ambientOverride: 'rain-streaks',
        pulseIntensity: 0.6,
      },
      {
        intensity: 'chorus',
        trackOpacity: 0.93,
        tileOpacity: 1.0,
        bgColorA: '#fef3c7',
        bgColorB: '#fed7aa',
        accentOverride: '#c2410c',
        backdropModeOverride: 'procedural-waves',
        ambientOverride: 'motes',
        pulseIntensity: 0.95,
      },
      {
        intensity: 'drop',
        trackOpacity: 0.98,
        tileOpacity: 1.0,
        bgColorA: '#ffe4e6',
        bgColorB: '#fecdd3',
        accentOverride: '#b91c1c',
        backdropModeOverride: 'procedural-grid',
        ambientOverride: 'equalizer-blocks',
        pulseIntensity: 1.25,
      },
    ],
  },
};

export const BUILTIN_SAMPLE_SKINS: GameSkinPack[] = [
  PRISM_PULSE_DYNAMIC_SKIN,
  INK_CLOUD_DYNAMIC_SKIN,
  PIXEL_ARCADE_SKIN,
  ORIGAMI_STUDIO_SKIN,
  CYBER_TERMINAL_SKIN,
];

export const SAMPLE_SKIN_PACKS: GameSkinPack[] = BUILTIN_SAMPLE_SKINS;

/**
 * Converts one of the 8 classic illustrated VisualThemes into a full GameSkinPack
 * so the unified renderer handles both built-in painterly themes and AI-generated
 * structural skin packs seamlessly.
 */
export function buildSkinFromVisualTheme(theme: VisualTheme): GameSkinPack {
  return {
    id: `theme-${theme.id}`,
    name: theme.name,
    description: theme.moodLabel,
    styleTag: '经典插画主题',
    author: 'builtin',
    createdAt: 0,
    isLight: theme.isLight,
    ui: {
      fontStyle: 'modern',
      borderRadiusPx: 14,
      borderWidthPx: 1,
      shadowStyle: 'soft',
      surfacePattern: 'none',
      hudStyle: 'clean',
      backdropMode: 'image',
      backdropUrl: theme.backdropUrl,
      canvasBaseColor: theme.canvasBaseColor,
      scrimTop: theme.scrimTop,
      scrimBottom: theme.scrimBottom,
      surfaceBg: theme.hudSurface,
      surfaceAltBg: theme.isLight ? 'rgba(241, 245, 249, 0.94)' : 'rgba(20, 29, 49, 0.88)',
      borderColor: theme.hudBorder,
      accentHex: theme.accentHex,
      accentTextHex: theme.accentTextHex,
      textPrimary: theme.hudTextPrimary,
      textMuted: theme.hudTextMuted,
      dangerHex: '#ef4444',
    },
    canvas: {
      trackBg: theme.trackBg,
      trackLaneAltBg: theme.trackLaneAltBg,
      trackBorder: theme.trackBorder,
      laneDivider: theme.laneDivider,
      hitPadBg: theme.hitPadBg,
      hitPadActiveBg: theme.hitPadActiveBg,
      whiteTileErrorFill: theme.whiteTileErrorFill,
      tileShape: 'rounded',
      tileTexture: 'gloss',
      tileBorderWidth: 2,
      tileFillTop: theme.tileFillTop,
      tileFillBottom: theme.tileFillBottom,
      tileBorderColor: theme.tileHighlight,
      tileHighlight: theme.tileHighlight,
      tileHoldColor: theme.tileHoldRibbon,
      tileChordColor: theme.tileChordAccent,
      judgmentLineStyle: 'glow-bar',
      judgmentLineColor: theme.judgmentLineColor,
      judgmentGlowColor: theme.judgmentGlowColor,
      particleShape: 'circle',
      particleColors: [...theme.particleColors],
      hitRingStyle: 'circle',
      spectrumColor: theme.spectrumColor,
      ambientEffect: theme.ambientStyle === 'rain' ? 'rain-streaks' : 'motes',
      scanlineOpacity: 0,
      pixelateCanvas: false,
      laneHighlightStyle: 'gradient-beam',
    },
  };
}

/**
 * Strictly validates and sanitizes an AI-generated or imported GameSkinPack JSON.
 * Guarantees safe color formats, clamped numeric bounds, enum whitelists, and zero
 * untrusted URLs or raw CSS/JS injection.
 */
export function sanitizeGameSkinPack(
  raw: unknown,
  options: {
    fallbackName?: string;
    author?: GameSkinPack['author'];
    id?: string;
  } = {},
): GameSkinPack {
  const base = PIXEL_ARCADE_SKIN;
  const obj = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const rawUi =
    obj.ui && typeof obj.ui === 'object' ? (obj.ui as Record<string, unknown>) : {};
  const rawCanvas =
    obj.canvas && typeof obj.canvas === 'object'
      ? (obj.canvas as Record<string, unknown>)
      : {};

  const cleanText = (val: unknown, maxLen: number, fallback: string): string => {
    if (typeof val !== 'string') return fallback;
    const stripped = val.replace(/<[^>]*>/g, '').replace(/[<>]/g, '').trim();
    return stripped ? stripped.slice(0, maxLen) : fallback;
  };

  const name = cleanText(obj.name, 28, options.fallbackName || 'AI 定制界面风格');
  const description = cleanText(
    obj.description,
    120,
    '由外部 AI 动态生成的方块几何与界面风格方案。',
  );
  const styleTag = cleanText(obj.styleTag, 24, 'AI 动态皮肤');
  const isLight = Boolean(obj.isLight);

  const backdropUrl = safeLocalBackdropUrl(rawUi.backdropUrl);
  const backdropImageAssetId = safeBackdropAssetId(rawUi.backdropImageAssetId);
  const backdropImageMotion = rawUi.backdropImageMotion
    ? safeEnum(rawUi.backdropImageMotion, VALID_BACKDROP_IMAGE_MOTIONS, 'ken-burns')
    : undefined;
  let backdropMode = safeEnum(
    rawUi.backdropMode,
    VALID_BACKDROP_MODES,
    backdropUrl || backdropImageAssetId ? 'image' : 'procedural-grid',
  );
  if (backdropMode === 'image' && !backdropUrl && !backdropImageAssetId) {
    backdropMode = 'procedural-pixel-sky';
  }

  const rawParticles = Array.isArray(rawCanvas.particleColors)
    ? rawCanvas.particleColors
    : [];
  const particleColors: [string, string, string] = [
    safeColor(rawParticles[0], base.canvas.particleColors[0]),
    safeColor(rawParticles[1], base.canvas.particleColors[1]),
    safeColor(rawParticles[2], base.canvas.particleColors[2]),
  ];

  const accentHex = safeColor(rawUi.accentHex, isLight ? '#0284c7' : '#facc15');
  const fontStyle = safeEnum(rawUi.fontStyle, VALID_FONT_STYLES, 'modern');
  const canvasBaseColor = safeColor(
    rawUi.canvasBaseColor,
    isLight ? '#f1f5f9' : '#0f172a',
  );

  // Optional segmented dynamic effects sanitization
  let dynamicEffects: SkinDynamicEffects | undefined;
  const rawDyn =
    obj.dynamicEffects && typeof obj.dynamicEffects === 'object'
      ? (obj.dynamicEffects as Record<string, unknown>)
      : null;
  if (rawDyn && rawDyn.enabled !== false) {
    const rawPulse =
      rawDyn.opacityPulse && typeof rawDyn.opacityPulse === 'object'
        ? (rawDyn.opacityPulse as Record<string, unknown>)
        : {};
    const trackMin = safeNumber(rawPulse.trackMin, 0.35, 1.0, 0.74);
    const trackMax = safeNumber(rawPulse.trackMax, trackMin, 1.0, 0.96);
    const tileMin = safeNumber(rawPulse.tileMin, 0.55, 1.0, 0.85);
    const tileMax = safeNumber(rawPulse.tileMax, tileMin, 1.0, 1.0);

    const rawMotion =
      rawDyn.backgroundMotion && typeof rawDyn.backgroundMotion === 'object'
        ? (rawDyn.backgroundMotion as Record<string, unknown>)
        : {};
    const rawPalette = Array.isArray(rawMotion.palette) ? rawMotion.palette : [];
    const palette: [string, string, string] = [
      safeColor(rawPalette[0], canvasBaseColor),
      safeColor(rawPalette[1], accentHex),
      safeColor(rawPalette[2], safeColor(rawCanvas.tileHoldColor, '#10b981')),
    ];

    const rawSections = Array.isArray(rawDyn.sections) ? rawDyn.sections : [];
    const sections: SkinDynamicSectionEffect[] = [];
    for (const item of rawSections.slice(0, 12)) {
      if (!item || typeof item !== 'object') continue;
      const s = item as Record<string, unknown>;
      const intensity = safeEnum(s.intensity, VALID_SECTION_INTENSITIES, 'groove');
      const startRatio =
        typeof s.startRatio === 'number' && Number.isFinite(s.startRatio)
          ? Math.max(0, Math.min(1, s.startRatio))
          : undefined;
      const endRatio =
        typeof s.endRatio === 'number' && Number.isFinite(s.endRatio)
          ? Math.max(0, Math.min(1, s.endRatio))
          : undefined;
      sections.push({
        intensity,
        startRatio,
        endRatio,
        trackOpacity: safeNumber(s.trackOpacity, 0.35, 1.0, 0.85),
        tileOpacity: safeNumber(s.tileOpacity, 0.55, 1.0, 0.96),
        bgColorA: safeColor(s.bgColorA, palette[0]),
        bgColorB: safeColor(s.bgColorB, palette[1]),
        accentOverride:
          typeof s.accentOverride === 'string' && VALID_COLOR_RE.test(s.accentOverride.trim())
            ? s.accentOverride.trim()
            : undefined,
        backdropModeOverride:
          typeof s.backdropModeOverride === 'string' &&
          VALID_BACKDROP_MODES.has(s.backdropModeOverride as SkinBackdropMode) &&
          s.backdropModeOverride !== 'image'
            ? (s.backdropModeOverride as SkinBackdropMode)
            : undefined,
        ambientOverride:
          typeof s.ambientOverride === 'string' &&
          VALID_AMBIENT_EFFECTS.has(s.ambientOverride as SkinAmbientEffect)
            ? (s.ambientOverride as SkinAmbientEffect)
            : undefined,
        pulseIntensity: safeNumber(s.pulseIntensity, 0, 1.5, 0.75),
        scanlineBoost:
          s.scanlineBoost !== undefined ? safeNumber(s.scanlineBoost, 0, 0.2, 0) : undefined,
      });
    }

    dynamicEffects = {
      enabled: true,
      opacityPulse: {
        trackMin,
        trackMax,
        tileMin,
        tileMax,
        speedHz: safeNumber(rawPulse.speedHz, 0.15, 3.0, 0.75),
        beatReactive: Boolean(rawPulse.beatReactive ?? true),
      },
      backgroundMotion: {
        mode: safeEnum(rawMotion.mode, VALID_BG_MOTION_MODES, 'aurora-shift'),
        palette,
        speed: safeNumber(rawMotion.speed, 0.1, 2.5, 0.6),
        beatFlashStrength: safeNumber(rawMotion.beatFlashStrength, 0, 0.6, 0.25),
      },
      sections,
    };
  }

  return {
    id:
      options.id ||
      (typeof obj.id === 'string' && /^[a-zA-Z0-9_-]{4,48}$/.test(obj.id)
        ? obj.id
        : `ai-skin-${Date.now()}`),
    name,
    description,
    styleTag,
    author: options.author ?? (obj.author === 'openai' ? 'openai' : 'gemini'),
    createdAt: typeof obj.createdAt === 'number' ? obj.createdAt : Date.now(),
    isLight,
    ui: {
      fontStyle,
      borderRadiusPx: Math.round(
        safeNumber(rawUi.borderRadiusPx, 0, 24, fontStyle === 'pixel' ? 0 : 12),
      ),
      borderWidthPx: Math.round(
        safeNumber(rawUi.borderWidthPx, 1, 4, fontStyle === 'pixel' ? 3 : 1),
      ),
      shadowStyle: safeEnum(
        rawUi.shadowStyle,
        VALID_SHADOW_STYLES,
        fontStyle === 'pixel' ? 'hard-pixel' : 'soft',
      ),
      surfacePattern: safeEnum(rawUi.surfacePattern, VALID_SURFACE_PATTERNS, 'none'),
      hudStyle: safeEnum(rawUi.hudStyle, VALID_HUD_STYLES, 'clean'),
      backdropMode,
      backdropUrl,
      ...(backdropImageMotion ? { backdropImageMotion } : {}),
      ...(backdropImageAssetId ? { backdropImageAssetId } : {}),
      canvasBaseColor,
      scrimTop: safeColor(
        rawUi.scrimTop,
        isLight ? 'rgba(255,255,255,0.22)' : 'rgba(8,12,26,0.45)',
      ),
      scrimBottom: safeColor(
        rawUi.scrimBottom,
        isLight ? 'rgba(226,232,240,0.42)' : 'rgba(8,12,26,0.72)',
      ),
      surfaceBg: safeColor(
        rawUi.surfaceBg,
        isLight ? 'rgba(255,255,255,0.95)' : 'rgba(15,23,42,0.94)',
      ),
      surfaceAltBg: safeColor(
        rawUi.surfaceAltBg,
        isLight ? 'rgba(241,245,249,0.95)' : 'rgba(28,37,62,0.94)',
      ),
      borderColor: safeColor(
        rawUi.borderColor,
        isLight ? 'rgba(15,23,42,0.18)' : 'rgba(148,163,184,0.3)',
      ),
      accentHex,
      accentTextHex: safeColor(rawUi.accentTextHex, isLight ? '#ffffff' : '#0f172a'),
      textPrimary: safeColor(rawUi.textPrimary, isLight ? '#0f172a' : '#f8fafc'),
      textMuted: safeColor(rawUi.textMuted, isLight ? '#475569' : '#cbd5e1'),
      dangerHex: safeColor(rawUi.dangerHex, '#ef4444'),
    },
    canvas: {
      trackBg: safeColor(
        rawCanvas.trackBg,
        isLight ? 'rgba(255,255,255,0.96)' : 'rgba(18,24,44,0.94)',
      ),
      trackLaneAltBg: safeColor(
        rawCanvas.trackLaneAltBg,
        isLight ? 'rgba(241,245,249,0.96)' : 'rgba(25,33,58,0.94)',
      ),
      trackBorder: safeColor(rawCanvas.trackBorder, accentHex),
      laneDivider: safeColor(
        rawCanvas.laneDivider,
        isLight ? 'rgba(15,23,42,0.14)' : 'rgba(148,163,184,0.22)',
      ),
      hitPadBg: safeColor(
        rawCanvas.hitPadBg,
        isLight ? 'rgba(226,232,240,0.96)' : 'rgba(12,18,34,0.96)',
      ),
      hitPadActiveBg: safeColor(rawCanvas.hitPadActiveBg, 'rgba(250,204,21,0.32)'),
      whiteTileErrorFill: safeColor(
        rawCanvas.whiteTileErrorFill,
        'rgba(239,68,68,0.82)',
      ),
      tileShape: safeEnum(
        rawCanvas.tileShape,
        VALID_TILE_SHAPES,
        fontStyle === 'pixel' ? 'pixel-bevel' : 'rounded',
      ),
      tileTexture: safeEnum(
        rawCanvas.tileTexture,
        VALID_TILE_TEXTURES,
        fontStyle === 'pixel' ? 'pixel-dither' : 'gloss',
      ),
      tileBorderWidth: Math.round(
        safeNumber(rawCanvas.tileBorderWidth, 1, 4, fontStyle === 'pixel' ? 3 : 2),
      ),
      tileFillTop: safeColor(rawCanvas.tileFillTop, '#1e293b'),
      tileFillBottom: safeColor(rawCanvas.tileFillBottom, '#0f172a'),
      tileBorderColor: safeColor(rawCanvas.tileBorderColor, accentHex),
      tileHighlight: safeColor(rawCanvas.tileHighlight, 'rgba(255,255,255,0.45)'),
      tileHoldColor: safeColor(rawCanvas.tileHoldColor, '#10b981'),
      tileChordColor: safeColor(rawCanvas.tileChordColor, accentHex),
      judgmentLineStyle: safeEnum(
        rawCanvas.judgmentLineStyle,
        VALID_JUDGMENT_STYLES,
        fontStyle === 'pixel' ? 'pixel-dashed' : 'glow-bar',
      ),
      judgmentLineColor: safeColor(rawCanvas.judgmentLineColor, accentHex),
      judgmentGlowColor: safeColor(
        rawCanvas.judgmentGlowColor,
        'rgba(250,204,21,0.35)',
      ),
      particleShape: safeEnum(
        rawCanvas.particleShape,
        VALID_PARTICLE_SHAPES,
        fontStyle === 'pixel' ? 'pixel-square' : 'circle',
      ),
      particleColors,
      hitRingStyle: safeEnum(
        rawCanvas.hitRingStyle,
        VALID_RING_SHAPES,
        fontStyle === 'pixel' ? 'pixel-square' : 'circle',
      ),
      spectrumColor: safeColor(rawCanvas.spectrumColor, accentHex),
      ambientEffect: safeEnum(rawCanvas.ambientEffect, VALID_AMBIENT_EFFECTS, 'motes'),
      scanlineOpacity: safeNumber(rawCanvas.scanlineOpacity, 0, 0.25, 0),
      pixelateCanvas: Boolean(rawCanvas.pixelateCanvas || fontStyle === 'pixel'),
      laneHighlightStyle: safeEnum(
        rawCanvas.laneHighlightStyle,
        VALID_LANE_HIGHLIGHTS,
        fontStyle === 'pixel' ? 'checker-pulse' : 'gradient-beam',
      ),
    },
    ...(dynamicEffects ? { dynamicEffects } : {}),
  };
}

export function applySkinCssVariables(skin: GameSkinPack): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  root.dataset.skinFont = skin.ui.fontStyle;
  root.dataset.skinShadow = skin.ui.shadowStyle;
  root.dataset.skinPattern =
    skin.ui.surfacePattern === 'pixel-grid'
      ? 'pixel-dither'
      : skin.ui.surfacePattern === 'circuit'
        ? 'grid'
        : skin.ui.surfacePattern === 'paper-grain'
          ? 'dots'
          : skin.ui.surfacePattern;
  root.dataset.skinHud = skin.ui.hudStyle;
  root.dataset.skinPixelated = String(skin.canvas.pixelateCanvas);

  root.style.setProperty('--skin-radius', `${skin.ui.borderRadiusPx}px`);
  root.style.setProperty(
    '--skin-radius-sm',
    `${Math.max(0, Math.round(skin.ui.borderRadiusPx * 0.65))}px`,
  );
  root.style.setProperty('--skin-border-width', `${skin.ui.borderWidthPx}px`);
  root.style.setProperty('--skin-border-color', skin.ui.borderColor);
  root.style.setProperty('--skin-panel-border', skin.ui.borderColor);
  root.style.setProperty('--skin-surface', skin.ui.surfaceBg);
  root.style.setProperty('--skin-panel-bg', skin.ui.surfaceBg);
  root.style.setProperty('--skin-surface-alt', skin.ui.surfaceAltBg);
  root.style.setProperty('--skin-accent', skin.ui.accentHex);
  root.style.setProperty('--skin-accent-text', skin.ui.accentTextHex);
  root.style.setProperty('--skin-accent-contrast', skin.ui.accentTextHex);
  root.style.setProperty('--skin-text', skin.ui.textPrimary);
  root.style.setProperty('--skin-text-primary', skin.ui.textPrimary);
  root.style.setProperty('--skin-text-muted', skin.ui.textMuted);
  root.style.setProperty('--skin-text-secondary', skin.ui.textMuted);
  root.style.setProperty(
    '--skin-blur',
    skin.ui.fontStyle === 'pixel' || skin.ui.shadowStyle === 'hard-pixel' ? '0px' : '14px',
  );
  root.style.setProperty('--skin-scanline-opacity', String(skin.canvas.scanlineOpacity));

  const shadowValue =
    skin.ui.shadowStyle === 'hard-pixel'
      ? '4px 4px 0px rgba(0, 0, 0, 0.9)'
      : skin.ui.shadowStyle === 'neon-glow'
        ? `0 0 18px ${skin.canvas.judgmentGlowColor}`
        : skin.ui.shadowStyle === 'flat'
          ? 'none'
          : '0 10px 28px rgba(0, 0, 0, 0.22)';
  root.style.setProperty('--skin-shadow', shadowValue);

  const displayFont =
    skin.ui.fontStyle === 'pixel'
      ? "'Silkscreen', 'Press Start 2P', 'Noto Sans SC', monospace"
      : skin.ui.fontStyle === 'mono'
        ? "'JetBrains Mono', 'Noto Sans SC', monospace"
        : skin.ui.fontStyle === 'editorial'
          ? "Georgia, 'Noto Serif SC', 'Noto Sans SC', serif"
          : "'Outfit', 'Noto Sans SC', system-ui, sans-serif";
  root.style.setProperty('--font-display', displayFont);
}

export const SKIN_JSON_SYSTEM_PROMPT = `You are a game UI & 2D rhythm-tile art director designing a complete structural visual skin for the piano rhythm game "音律黑块 (Rhythm Tiles)".
Return ONLY a single valid JSON object (no markdown, no explanation) matching this exact schema so that the tiles, particle geometry, borders, shadows, typography, scanlines, and procedural backdrop genuinely transform in structure (not just colors):
{
  "name": "Chinese skin name <= 14 chars",
  "description": "Chinese concise description <= 60 chars highlighting structural changes",
  "styleTag": "Short Chinese tag <= 10 chars",
  "isLight": false,
  "ui": {
    "fontStyle": "pixel" | "modern" | "editorial" | "mono",
    "borderRadiusPx": 0..22,
    "borderWidthPx": 1..3,
    "shadowStyle": "hard-pixel" | "soft" | "neon-glow" | "flat",
    "surfacePattern": "none" | "scanlines" | "pixel-grid" | "paper-grain" | "circuit",
    "hudStyle": "clean" | "arcade-cabinet" | "minimal-line" | "glass",
    "backdropMode": "procedural-pixel-sky" | "procedural-grid" | "procedural-waves" | "solid",
    "backdropImageMotion": "ken-burns" | "parallax-drift" | "beat-zoom" | "breathing-pan" | "none",
    "canvasBaseColor": "#hex",
    "scrimTop": "rgba(...)",
    "scrimBottom": "rgba(...)",
    "surfaceBg": "rgba(...)",
    "surfaceAltBg": "rgba(...)",
    "borderColor": "#hex or rgba(...)",
    "accentHex": "#hex",
    "accentTextHex": "#hex (high contrast on accentHex)",
    "textPrimary": "#hex (WCAG AA contrast >= 4.5:1 on surfaceBg)",
    "textMuted": "#hex",
    "dangerHex": "#hex"
  },
  "canvas": {
    "trackBg": "rgba(...)",
    "trackLaneAltBg": "rgba(...)",
    "trackBorder": "#hex",
    "laneDivider": "rgba(...)",
    "hitPadBg": "rgba(...)",
    "hitPadActiveBg": "rgba(...)",
    "whiteTileErrorFill": "rgba(...)",
    "tileShape": "rounded" | "pixel-bevel" | "chamfered" | "pill" | "diamond-cap" | "brutalist-block",
    "tileTexture": "gloss" | "pixel-dither" | "stripes" | "circuit-lines" | "halftone" | "clean",
    "tileBorderWidth": 1..4,
    "tileFillTop": "#hex (high contrast against trackBg)",
    "tileFillBottom": "#hex",
    "tileBorderColor": "#hex",
    "tileHighlight": "#hex or rgba(...)",
    "tileHoldColor": "#hex",
    "tileChordColor": "#hex",
    "judgmentLineStyle": "glow-bar" | "pixel-dashed" | "laser-rail" | "piano-keys",
    "judgmentLineColor": "#hex",
    "judgmentGlowColor": "rgba(...)",
    "particleShape": "circle" | "pixel-square" | "diamond" | "star" | "note-bar",
    "particleColors": ["#hex", "#hex", "#hex"],
    "hitRingStyle": "circle" | "pixel-square" | "diamond",
    "spectrumColor": "#hex or rgba(...)",
    "ambientEffect": "motes" | "pixel-stars" | "rain-streaks" | "equalizer-blocks" | "none",
    "scanlineOpacity": 0..0.22,
    "pixelateCanvas": true or false,
    "laneHighlightStyle": "gradient-beam" | "pixel-flash" | "checker-pulse"
  },
  "dynamicEffects": {
    "enabled": true,
    "opacityPulse": {
      "trackMin": 0.68..0.88,
      "trackMax": 0.90..1.0,
      "tileMin": 0.80..0.94,
      "tileMax": 0.96..1.0,
      "speedHz": 0.4..1.5,
      "beatReactive": true
    },
    "backgroundMotion": {
      "mode": "aurora-shift" | "hue-cycle" | "pulse-gradient" | "warp-grid",
      "palette": ["#hex", "#hex", "#hex"],
      "speed": 0.3..1.5,
      "beatFlashStrength": 0.1..0.45
    },
    "sections": [
      {
        "intensity": "calm" | "groove" | "chorus" | "drop",
        "startRatio": 0.0..1.0 (optional timeline slice),
        "endRatio": 0.0..1.0 (optional timeline slice),
        "trackOpacity": 0.65..0.98,
        "tileOpacity": 0.82..1.0,
        "bgColorA": "#hex",
        "bgColorB": "#hex",
        "accentOverride": "#hex",
        "backdropModeOverride": "procedural-waves" | "procedural-grid" | "procedural-pixel-sky",
        "ambientOverride": "motes" | "pixel-stars" | "rain-streaks" | "equalizer-blocks",
        "pulseIntensity": 0.2..1.4,
        "scanlineBoost": 0..0.15
      }
    ]
  }
}
Provide 4 dynamicEffects.sections matching calm, groove, chorus, and drop so background colors, opacity breathing, and ambient mood evolve smoothly with the song sections while keeping falling tiles crisp and readable against trackBg.`;
