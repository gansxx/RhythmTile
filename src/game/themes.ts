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
  ambientStyle: 'mist' | 'lantern' | 'pulse' | 'prism';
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
};

export const THEME_LIST: VisualTheme[] = Object.values(VISUAL_THEMES);

/**
 * Classifies an audio track's acoustic signature (BPM, brightness, bass punch,
 * and energy dynamics) into the most fitting dynamic background theme.
 */
export function selectThemeFromAudioFeatures(features: AudioFeatures): ThemeId {
  const { bpm, brightness, bassRatio, averageEnergy } = features;

  // High-tempo or heavy bass electronic pulse
  if (bpm >= 134 || (bassRatio >= 0.56 && averageEnergy >= 0.44)) {
    return 'obsidian-pulse';
  }

  // Bright, airy harmonic timbre (celesta, bell, acoustic pop)
  if (brightness >= 0.44 && bassRatio < 0.44) {
    return 'cerulean-glass';
  }

  // Warm mid-tempo swing / jazz / groove tracks
  if (bpm >= 115 && bpm < 134) {
    return 'amber-dusk';
  }

  // Calm, lyrical, classical / nocturnal ballads
  return 'ink-nocturne';
}
