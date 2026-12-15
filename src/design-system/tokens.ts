export type GlassMaterialVariant =
  | 'clear'
  | 'frosted'
  | 'dock'
  | 'pill'
  | 'widget'
  | 'control';

export interface GlassMaterialSpec {
  /** Ultra-clear translucent glass fill (low alpha so backgrounds stay rich, never milky) */
  fillColors: [string, string, string];
  /** Razor-sharp 1px specular rim highlight gradient */
  rimColors: [string, string, string, string];
  /** Subtle inner top-edge sheen */
  innerGlowColor: string;
  /** Subtle bottom inner caustic bounce light */
  bottomCausticColor: string;
  /** Real Android RenderEffect blur intensity (kept optically clear, not cloudy) */
  blurIntensity: number;
  /** Blur reduction factor for smooth 120Hz Android GPU performance */
  blurReduction: number;
  /** Specular interior tint alpha for SkSL refraction shader (0.03..0.09) */
  shaderTintAlpha: number;
  /** Rim stroke width in dp */
  rimWidth: number;
}

export const GLASS_MATERIALS: Record<GlassMaterialVariant, GlassMaterialSpec> = {
  clear: {
    fillColors: [
      'rgba(255, 255, 255, 0.11)',
      'rgba(255, 255, 255, 0.03)',
      'rgba(255, 255, 255, 0.07)',
    ],
    rimColors: [
      'rgba(255, 255, 255, 0.90)',
      'rgba(255, 255, 255, 0.24)',
      'rgba(255, 255, 255, 0.14)',
      'rgba(255, 255, 255, 0.70)',
    ],
    innerGlowColor: 'rgba(255, 255, 255, 0.14)',
    bottomCausticColor: 'rgba(255, 255, 255, 0.08)',
    blurIntensity: 52,
    blurReduction: 2,
    shaderTintAlpha: 0.05,
    rimWidth: 1.0,
  },
  frosted: {
    fillColors: [
      'rgba(255, 255, 255, 0.14)',
      'rgba(255, 255, 255, 0.05)',
      'rgba(255, 255, 255, 0.10)',
    ],
    rimColors: [
      'rgba(255, 255, 255, 0.92)',
      'rgba(255, 255, 255, 0.26)',
      'rgba(255, 255, 255, 0.16)',
      'rgba(255, 255, 255, 0.72)',
    ],
    innerGlowColor: 'rgba(255, 255, 255, 0.16)',
    bottomCausticColor: 'rgba(255, 255, 255, 0.09)',
    blurIntensity: 62,
    blurReduction: 2,
    shaderTintAlpha: 0.07,
    rimWidth: 1.0,
  },
  dock: {
    fillColors: [
      'rgba(255, 255, 255, 0.12)',
      'rgba(255, 255, 255, 0.04)',
      'rgba(255, 255, 255, 0.08)',
    ],
    rimColors: [
      'rgba(255, 255, 255, 0.94)',
      'rgba(255, 255, 255, 0.28)',
      'rgba(255, 255, 255, 0.18)',
      'rgba(255, 255, 255, 0.76)',
    ],
    innerGlowColor: 'rgba(255, 255, 255, 0.16)',
    bottomCausticColor: 'rgba(255, 255, 255, 0.10)',
    blurIntensity: 60,
    blurReduction: 2,
    shaderTintAlpha: 0.05,
    rimWidth: 1.05,
  },
  pill: {
    fillColors: [
      'rgba(255, 255, 255, 0.11)',
      'rgba(255, 255, 255, 0.03)',
      'rgba(255, 255, 255, 0.07)',
    ],
    rimColors: [
      'rgba(255, 255, 255, 0.88)',
      'rgba(255, 255, 255, 0.24)',
      'rgba(255, 255, 255, 0.15)',
      'rgba(255, 255, 255, 0.68)',
    ],
    innerGlowColor: 'rgba(255, 255, 255, 0.14)',
    bottomCausticColor: 'rgba(255, 255, 255, 0.08)',
    blurIntensity: 48,
    blurReduction: 2,
    shaderTintAlpha: 0.05,
    rimWidth: 0.95,
  },
  widget: {
    fillColors: [
      'rgba(255, 255, 255, 0.10)',
      'rgba(255, 255, 255, 0.03)',
      'rgba(255, 255, 255, 0.07)',
    ],
    rimColors: [
      'rgba(255, 255, 255, 0.94)',
      'rgba(255, 255, 255, 0.26)',
      'rgba(255, 255, 255, 0.16)',
      'rgba(255, 255, 255, 0.76)',
    ],
    innerGlowColor: 'rgba(255, 255, 255, 0.14)',
    bottomCausticColor: 'rgba(255, 255, 255, 0.09)',
    blurIntensity: 54,
    blurReduction: 2,
    shaderTintAlpha: 0.045,
    rimWidth: 1.05,
  },
  control: {
    fillColors: [
      'rgba(255, 255, 255, 0.13)',
      'rgba(255, 255, 255, 0.04)',
      'rgba(255, 255, 255, 0.09)',
    ],
    rimColors: [
      'rgba(255, 255, 255, 0.88)',
      'rgba(255, 255, 255, 0.24)',
      'rgba(255, 255, 255, 0.14)',
      'rgba(255, 255, 255, 0.70)',
    ],
    innerGlowColor: 'rgba(255, 255, 255, 0.15)',
    bottomCausticColor: 'rgba(255, 255, 255, 0.08)',
    blurIntensity: 56,
    blurReduction: 2,
    shaderTintAlpha: 0.06,
    rimWidth: 1.0,
  },
};

export const COLORS = {
  textPrimary: '#FFFFFF',
  textSecondary: 'rgba(255, 255, 255, 0.78)',
  textMuted: 'rgba(255, 255, 255, 0.56)',
  textShadow: 'rgba(0, 0, 0, 0.35)',
  accentBlue: '#0A84FF',
  accentCyan: '#64D2FF',
  accentGreen: '#30D158',
  accentOrange: '#FF9F0A',
  accentRed: '#FF453A',
  scrimDark: 'rgba(8, 16, 30, 0.42)',
} as const;

export const SPACING = {
  xs: 4,
  sm: 8,
  md: 14,
  lg: 20,
  xl: 28,
} as const;

export const RADII = {
  icon: 15,
  card: 26,
  widget: 28,
  dock: 34,
  pill: 999,
} as const;

export const HOME_LAYOUT = {
  columns: 4,
  iconSize: 60,
  dockIconSize: 58,
  dockMaxItems: 4,
  horizontalPadding: 20,
  gridRowGap: 18,
} as const;

export const TYPOGRAPHY = {
  appLabel: {
    fontSize: 12,
    fontWeight: '500' as const,
    letterSpacing: -0.1,
    color: COLORS.textPrimary,
    textShadowColor: COLORS.textShadow,
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 3,
  },
  widgetTitle: {
    fontSize: 15,
    fontWeight: '600' as const,
    letterSpacing: -0.2,
    color: COLORS.textPrimary,
  },
  widgetHero: {
    fontSize: 44,
    fontWeight: '300' as const,
    letterSpacing: -1.5,
    color: COLORS.textPrimary,
  },
  pillLabel: {
    fontSize: 13,
    fontWeight: '500' as const,
    letterSpacing: -0.1,
    color: COLORS.textPrimary,
  },
  sectionHeading: {
    fontSize: 22,
    fontWeight: '700' as const,
    letterSpacing: -0.4,
    color: COLORS.textPrimary,
  },
} as const;
