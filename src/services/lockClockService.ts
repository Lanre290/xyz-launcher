import AsyncStorage from '@react-native-async-storage/async-storage';

const LOCK_CLOCK_KEY = '@projectglass/lock_clock_v1';

export type LockClockFontId =
  | 'tall'
  | 'classic'
  | 'rounded'
  | 'condensed'
  | 'editorial'
  | 'serif-light'
  | 'italic'
  | 'mono';
export type LockClockMaterial = 'glass' | 'solid';

export interface LockClockConfig {
  font: LockClockFontId;
  material: LockClockMaterial;
  /** 0.08 (ultra-clear hollow glass) -> 1.0 (dense frosted / solid) */
  glassIntensity: number;
  /** 1.0 (normal) -> 1.55 (ultra-tall iOS 26.2 stretched numerals) */
  stretchY: number;
  tintColor: string;
  showOnScreenWake: boolean;
  albumArtWallpaper: boolean;
}

export const DEFAULT_LOCK_CLOCK_CONFIG: LockClockConfig = {
  font: 'tall',
  material: 'glass',
  glassIntensity: 0.24,
  stretchY: 1.95,
  tintColor: '#FFFFFF',
  showOnScreenWake: false,
  albumArtWallpaper: true,
};

export const LOCK_CLOCK_COLORS: Array<{ id: string; color: string }> = [
  { id: 'white', color: '#FFFFFF' },
  { id: 'ice', color: '#BAE6FD' },
  { id: 'mint', color: '#A7F3D0' },
  { id: 'rose', color: '#FECDD3' },
  { id: 'lavender', color: '#DDD6FE' },
  { id: 'gold', color: '#FDE68A' },
];

export async function loadLockClockConfig(): Promise<LockClockConfig> {
  try {
    const raw = await AsyncStorage.getItem(LOCK_CLOCK_KEY);
    if (!raw) return DEFAULT_LOCK_CLOCK_CONFIG;
    return { ...DEFAULT_LOCK_CLOCK_CONFIG, ...JSON.parse(raw) };
  } catch {
    return DEFAULT_LOCK_CLOCK_CONFIG;
  }
}

export async function saveLockClockConfig(
  config: LockClockConfig
): Promise<void> {
  try {
    await AsyncStorage.setItem(LOCK_CLOCK_KEY, JSON.stringify(config));
  } catch {
    // Non-fatal
  }
}
