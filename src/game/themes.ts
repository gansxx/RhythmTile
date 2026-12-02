import type { AudioFeatures, ThemeId } from './types';

export interface VisualTheme {
  id: ThemeId;
  name: string;
  englishName: string;
  moodLabel: string;
  backdropUrl: string;
  isLight: boolean;
  canvasBaseColor: string;
  scrimTop: string;
  scrimBottom: string;
  trackBg: string;
  trackLaneAltBg: string;
  trackBorder: string;
  laneDivider: string;
  tileFillTop: string;
  tileFillBottom: string;
  tileHighlight: string;
  tileHoldRibbon: string;
  tileChordAccent: string;
  judgmentLineColor: string;
  judgmentGlowColor: string;
  hitPadBg: string;
  hitPadActiveBg: string;
  particleColors: [string, string, string];
  spectrumColor: string;
  accentHex: string;
  accentTextHex: string;
  hudSurface: string;
  hudBorder: string;
  hudTextPrimary: string;
  hudTextMuted: string;
  whiteTileErrorFill: string;
  ambientStyle:
    | 'mist'
    | 'lantern'
    | 'pulse'
    | 'prism'
    | 'petal'
    | 'rain'
    | 'spotlight'
    | 'aurora';
}

export const VISUAL_THEMES: Record<ThemeId, VisualTheme> = {
  'ink-nocturne': {
    id: 'ink-nocturne',
    name: '月夜墨韵',
    englishName: 'Ink Nocturne',
    moodLabel: '古典抒情 · 深蓝墨彩',
    backdropUrl: '/src/assets/images/theme_ink_nocturne_1795944972228.jpg',
    isLight: false,
    canvasBaseColor: '#0b132b',
    scrimTop: 'rgba(8, 13, 30, 0.56)',
    scrimBottom: 'rgba(8, 13, 30, 0.72)',
    trackBg: 'rgba(248, 246, 240, 0.94)',
    trackLaneAltBg: 'rgba(239, 236, 228, 0.94)',
    trackBorder: 'rgba(229, 198, 125, 0.42)',
    laneDivider: 'rgba(15, 23, 42, 0.12)',
    tileFillTop: '#16203c',
    tileFillBottom: '#0b1120',
    tileHighlight: 'rgba(241, 211, 138, 0.55)',
    tileHoldRibbon: '#d4a84f',
    tileChordAccent: '#f0c869',
    judgmentLineColor: '#d4a84f',
    judgmentGlowColor: 'rgba(212, 168, 79, 0.35)',
    hitPadBg: 'rgba(232, 226, 212, 0.95)',
    hitPadActiveBg: 'rgba(212, 168, 79, 0.32)',
    particleColors: ['#f3d68b', '#93c5fd', '#ffffff'],
    spectrumColor: 'rgba(226, 194, 118, 0.48)',
    accentHex: '#d4a84f',
    accentTextHex: '#0b132b',
    hudSurface: 'rgba(11, 19, 43, 0.88)',
    hudBorder: 'rgba(229, 198, 125, 0.28)',
    hudTextPrimary: '#f8fafc',
    hudTextMuted: '#cbd5e1',
    whiteTileErrorFill: 'rgba(220, 38, 38, 0.82)',
    ambientStyle: 'mist',
  },
  'amber-dusk': {
    id: 'amber-dusk',
    name: '京都暮色',
    englishName: 'Amber Dusk',
    moodLabel: '暖调爵士 · 纸灯余晖',
    backdropUrl: '/src/assets/images/theme_amber_dusk_1795944973992.jpg',
    isLight: false,
    canvasBaseColor: '#23140d',
    scrimTop: 'rgba(28, 15, 10, 0.48)',
    scrimBottom: 'rgba(24, 12, 8, 0.68)',
    trackBg: 'rgba(253, 248, 240, 0.95)',
    trackLaneAltBg: 'rgba(246, 237, 223, 0.95)',
    trackBorder: 'rgba(234, 152, 82, 0.5)',
    laneDivider: 'rgba(67, 29, 14, 0.13)',
    tileFillTop: '#331c13',
    tileFillBottom: '#1c0e09',
    tileHighlight: 'rgba(246, 173, 98, 0.6)',
    tileHoldRibbon: '#d97736',
    tileChordAccent: '#f4a261',
    judgmentLineColor: '#d97736',
    judgmentGlowColor: 'rgba(217, 119, 54, 0.35)',
    hitPadBg: 'rgba(242, 229, 211, 0.96)',
    hitPadActiveBg: 'rgba(217, 119, 54, 0.3)',
    particleColors: ['#f4a261', '#fde68a', '#ffffff'],
    spectrumColor: 'rgba(244, 162, 97, 0.52)',
    accentHex: '#e07a38',
    accentTextHex: '#fffbeb',
    hudSurface: 'rgba(34, 18, 12, 0.88)',
    hudBorder: 'rgba(244, 162, 97, 0.3)',
    hudTextPrimary: '#fffbeb',
    hudTextMuted: '#e7cbb3',
    whiteTileErrorFill: 'rgba(220, 38, 38, 0.82)',
    ambientStyle: 'lantern',
  },
  'obsidian-pulse': {
    id: 'obsidian-pulse',
    name: '黑曜脉冲',
    englishName: 'Obsidian Pulse',
    moodLabel: '高能电子 · 玄石光裂',
    backdropUrl: '/src/assets/images/theme_obsidian_pulse_1795944974153.jpg',
    isLight: false,
    canvasBaseColor: '#0c1110',
    scrimTop: 'rgba(9, 13, 12, 0.5)',
    scrimBottom: 'rgba(9, 13, 12, 0.72)',
    trackBg: 'rgba(242, 245, 243, 0.95)',
    trackLaneAltBg: 'rgba(230, 236, 233, 0.95)',
    trackBorder: 'rgba(52, 211, 153, 0.38)',
    laneDivider: 'rgba(15, 23, 22, 0.14)',
    tileFillTop: '#141f1c',
    tileFillBottom: '#070b0a',
    tileHighlight: 'rgba(52, 211, 153, 0.55)',
    tileHoldRibbon: '#10b981',
    tileChordAccent: '#f59e0b',
    judgmentLineColor: '#10b981',
    judgmentGlowColor: 'rgba(16, 185, 129, 0.34)',
    hitPadBg: 'rgba(220, 229, 224, 0.96)',
    hitPadActiveBg: 'rgba(16, 185, 129, 0.28)',
    particleColors: ['#34d399', '#fbbf24', '#ecfdf5'],
    spectrumColor: 'rgba(52, 211, 153, 0.5)',
    accentHex: '#10b981',
    accentTextHex: '#042f2e',
    hudSurface: 'rgba(11, 18, 16, 0.9)',
    hudBorder: 'rgba(52, 211, 153, 0.3)',
    hudTextPrimary: '#ecfdf5',
    hudTextMuted: '#a7c4bc',
    whiteTileErrorFill: 'rgba(220, 38, 38, 0.84)',
    ambientStyle: 'pulse',
  },
  'cerulean-glass': {
    id: 'cerulean-glass',
    name: '晴空琉璃',
    englishName: 'Cerulean Glass',
    moodLabel: '清澈晶莹 · 日光穹顶',
    backdropUrl: '/src/assets/images/theme_cerulean_glass_1795944974457.jpg',
    isLight: true,
    canvasBaseColor: '#dbeafe',
    scrimTop: 'rgba(241, 247, 255, 0.25)',
    scrimBottom: 'rgba(191, 219, 254, 0.42)',
    trackBg: 'rgba(255, 255, 255, 0.96)',
    trackLaneAltBg: 'rgba(241, 247, 254, 0.96)',
    trackBorder: 'rgba(2, 132, 199, 0.3)',
    laneDivider: 'rgba(15, 23, 42, 0.1)',
    tileFillTop: '#1e3a5f',
    tileFillBottom: '#0f223d',
    tileHighlight: 'rgba(125, 211, 252, 0.65)',
    tileHoldRibbon: '#0284c7',
    tileChordAccent: '#38bdf8',
    judgmentLineColor: '#0284c7',
    judgmentGlowColor: 'rgba(2, 132, 199, 0.3)',
    hitPadBg: 'rgba(232, 243, 254, 0.96)',
    hitPadActiveBg: 'rgba(2, 132, 199, 0.25)',
    particleColors: ['#0284c7', '#38bdf8', '#f0f9ff'],
    spectrumColor: 'rgba(2, 132, 199, 0.45)',
    accentHex: '#0284c7',
    accentTextHex: '#ffffff',
    hudSurface: 'rgba(255, 255, 255, 0.92)',
    hudBorder: 'rgba(14, 116, 144, 0.22)',
    hudTextPrimary: '#0f172a',
    hudTextMuted: '#475569',
    whiteTileErrorFill: 'rgba(220, 38, 38, 0.82)',
    ambientStyle: 'prism',
  },
  'sakura-mist': {
    id: 'sakura-mist',
    name: '樱吹雪',
    englishName: 'Sakura Mist',
    moodLabel: '春日庭院 · 晨岚落樱',
    backdropUrl: '/src/assets/images/theme_sakura_mist_1796052223229.jpg',
    isLight: true,
    canvasBaseColor: '#fdf2f8',
    scrimTop: 'rgba(255, 245, 248, 0.28)',
    scrimBottom: 'rgba(251, 232, 238, 0.46)',
    trackBg: 'rgba(255, 252, 253, 0.96)',
    trackLaneAltBg: 'rgba(253, 243, 247, 0.96)',
    trackBorder: 'rgba(190, 24, 93, 0.26)',
    laneDivider: 'rgba(80, 7, 36, 0.1)',
    tileFillTop: '#3d1c2b',
    tileFillBottom: '#220e17',
    tileHighlight: 'rgba(249, 168, 212, 0.6)',
    tileHoldRibbon: '#be185d',
    tileChordAccent: '#f472b6',
    judgmentLineColor: '#be185d',
    judgmentGlowColor: 'rgba(190, 24, 93, 0.28)',
    hitPadBg: 'rgba(252, 236, 243, 0.96)',
    hitPadActiveBg: 'rgba(190, 24, 93, 0.22)',
    particleColors: ['#f472b6', '#fbcfe8', '#ffffff'],
    spectrumColor: 'rgba(190, 24, 93, 0.42)',
    accentHex: '#be185d',
    accentTextHex: '#fff1f2',
    hudSurface: 'rgba(255, 252, 253, 0.93)',
    hudBorder: 'rgba(190, 24, 93, 0.22)',
    hudTextPrimary: '#1f1218',
    hudTextMuted: '#644653',
    whiteTileErrorFill: 'rgba(220, 38, 38, 0.82)',
    ambientStyle: 'petal',
  },
  'bamboo-rain': {
    id: 'bamboo-rain',
    name: '竹林听雨',
    englishName: 'Bamboo Rain',
    moodLabel: '水墨清音 · 青岚细雨',
    backdropUrl: '/src/assets/images/theme_bamboo_rain_1796052225927.jpg',
    isLight: true,
    canvasBaseColor: '#ecfdf5',
    scrimTop: 'rgba(240, 250, 246, 0.26)',
    scrimBottom: 'rgba(216, 239, 229, 0.45)',
    trackBg: 'rgba(252, 255, 253, 0.95)',
    trackLaneAltBg: 'rgba(241, 249, 245, 0.95)',
    trackBorder: 'rgba(5, 150, 105, 0.28)',
    laneDivider: 'rgba(6, 78, 59, 0.11)',
    tileFillTop: '#16352b',
    tileFillBottom: '#0a1c16',
    tileHighlight: 'rgba(110, 231, 183, 0.58)',
    tileHoldRibbon: '#059669',
    tileChordAccent: '#34d399',
    judgmentLineColor: '#059669',
    judgmentGlowColor: 'rgba(5, 150, 105, 0.28)',
    hitPadBg: 'rgba(232, 245, 239, 0.96)',
    hitPadActiveBg: 'rgba(5, 150, 105, 0.24)',
    particleColors: ['#10b981', '#6ee7b7', '#ffffff'],
    spectrumColor: 'rgba(5, 150, 105, 0.44)',
    accentHex: '#047857',
    accentTextHex: '#ecfdf5',
    hudSurface: 'rgba(252, 255, 253, 0.93)',
    hudBorder: 'rgba(4, 120, 87, 0.22)',
    hudTextPrimary: '#0f241d',
    hudTextMuted: '#426055',
    whiteTileErrorFill: 'rgba(220, 38, 38, 0.82)',
    ambientStyle: 'rain',
  },
  'crimson-opera': {
    id: 'crimson-opera',
    name: '朱砂剧场',
    englishName: 'Crimson Opera',
    moodLabel: '交响殿堂 · 丝绒金幕',
    backdropUrl: '/src/assets/images/theme_crimson_opera_1796052225732.jpg',
    isLight: false,
    canvasBaseColor: '#1a0a0e',
    scrimTop: 'rgba(20, 7, 11, 0.52)',
    scrimBottom: 'rgba(18, 6, 10, 0.74)',
    trackBg: 'rgba(252, 246, 242, 0.95)',
    trackLaneAltBg: 'rgba(244, 235, 229, 0.95)',
    trackBorder: 'rgba(225, 29, 72, 0.44)',
    laneDivider: 'rgba(69, 10, 10, 0.13)',
    tileFillTop: '#36131c',
    tileFillBottom: '#19070c',
    tileHighlight: 'rgba(253, 186, 116, 0.62)',
    tileHoldRibbon: '#e11d48',
    tileChordAccent: '#f59e0b',
    judgmentLineColor: '#e11d48',
    judgmentGlowColor: 'rgba(225, 29, 72, 0.34)',
    hitPadBg: 'rgba(242, 230, 224, 0.96)',
    hitPadActiveBg: 'rgba(225, 29, 72, 0.28)',
    particleColors: ['#fb7185', '#fcd34d', '#fff1f2'],
    spectrumColor: 'rgba(244, 63, 94, 0.5)',
    accentHex: '#e11d48',
    accentTextHex: '#fff1f2',
    hudSurface: 'rgba(28, 10, 15, 0.9)',
    hudBorder: 'rgba(244, 63, 94, 0.32)',
    hudTextPrimary: '#fff5f5',
    hudTextMuted: '#e2c2c9',
    whiteTileErrorFill: 'rgba(220, 38, 38, 0.85)',
    ambientStyle: 'spotlight',
  },
  'aurora-fjord': {
    id: 'aurora-fjord',
    name: '极光峡湾',
    englishName: 'Aurora Fjord',
    moodLabel: '北欧星夜 · 冰湖极光',
    backdropUrl: '/src/assets/images/theme_aurora_fjord_1796052226254.jpg',
    isLight: false,
    canvasBaseColor: '#07141d',
    scrimTop: 'rgba(6, 16, 24, 0.48)',
    scrimBottom: 'rgba(5, 14, 22, 0.72)',
    trackBg: 'rgba(243, 249, 252, 0.95)',
    trackLaneAltBg: 'rgba(232, 242, 248, 0.95)',
    trackBorder: 'rgba(45, 212, 191, 0.42)',
    laneDivider: 'rgba(15, 23, 42, 0.12)',
    tileFillTop: '#102938',
    tileFillBottom: '#071520',
    tileHighlight: 'rgba(94, 234, 212, 0.62)',
    tileHoldRibbon: '#14b8a6',
    tileChordAccent: '#38bdf8',
    judgmentLineColor: '#14b8a6',
    judgmentGlowColor: 'rgba(20, 184, 166, 0.34)',
    hitPadBg: 'rgba(225, 239, 246, 0.96)',
    hitPadActiveBg: 'rgba(20, 184, 166, 0.28)',
    particleColors: ['#2dd4bf', '#7dd3fc', '#f0fdfa'],
    spectrumColor: 'rgba(45, 212, 191, 0.5)',
    accentHex: '#2dd4bf',
    accentTextHex: '#042f2e',
    hudSurface: 'rgba(8, 22, 33, 0.9)',
    hudBorder: 'rgba(45, 212, 191, 0.3)',
    hudTextPrimary: '#f0fdfa',
    hudTextMuted: '#a5c8d4',
    whiteTileErrorFill: 'rgba(220, 38, 38, 0.84)',
    ambientStyle: 'aurora',
  },
};

export const THEME_LIST: VisualTheme[] = Object.values(VISUAL_THEMES);
export const VISUAL_THEME_LIST: VisualTheme[] = THEME_LIST;

/**
 * Classifies an audio track's acoustic signature (BPM, brightness, bass punch,
 * and energy dynamics) into the most fitting dynamic background theme across
 * our 8 illustrated visual styles.
 */
export function selectThemeFromAudioFeatures(features: AudioFeatures): ThemeId {
  const { bpm, brightness, bassRatio, averageEnergy, dynamicRange } = features;

  // High-tempo heavy bass electronic pulse
  if (bpm >= 134 || (bassRatio >= 0.56 && averageEnergy >= 0.44)) {
    return dynamicRange >= 0.58 && brightness < 0.42
      ? 'crimson-opera'
      : 'obsidian-pulse';
  }

  // Bright, airy harmonic timbre (celesta, bell, acoustic pop, spring piano)
  if (brightness >= 0.44 && bassRatio < 0.44) {
    return bpm <= 108 ? 'sakura-mist' : 'cerulean-glass';
  }

  // Dramatic mid-tempo orchestral / high dynamic contrast
  if (bpm >= 115 && bpm < 134) {
    if (dynamicRange >= 0.58) {
      return 'crimson-opera';
    }
    return brightness >= 0.38 ? 'aurora-fjord' : 'amber-dusk';
  }

  // Serene gentle acoustic / bamboo-like mid-low brightness
  if (bpm >= 95 && bpm < 115 && brightness >= 0.32 && bassRatio < 0.42) {
    return 'bamboo-rain';
  }

  // Calm, lyrical, classical / nocturnal ballads
  return 'ink-nocturne';
}
