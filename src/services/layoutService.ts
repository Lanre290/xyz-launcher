import AsyncStorage from '@react-native-async-storage/async-storage';
import { AppCategory, InstalledApp } from '../native/launcherBridge';
import { HOME_LAYOUT } from '../design-system';

const DOCK_KEY = '@projectglass/dock_packages_v1';
const PREFS_KEY = '@projectglass/prefs_v2';
const FOLDERS_KEY = '@projectglass/folders_v1';
const GUIDE_SEEN_KEY = '@projectglass/guide_seen_v1';
const HOME_ORDER_KEY = '@projectglass/home_order_v1';

export type IconStyleMode = 'standard' | 'clear';
export type IconShapePreset = 'squircle' | 'circle' | 'rounded' | 'sharp' | 'teardrop';
export type IconSizePreset = 'small' | 'default' | 'large';
export type ThemeMode = 'auto' | 'light' | 'dark';
export type FontPreset = 'system' | 'rounded' | 'mono' | 'editorial';
export type AnimationSpeed = 'snappy' | 'balanced' | 'relaxed' | 'reduced';
export type PageTransitionStyle = 'slide' | 'depth' | 'fade';
export type BackdropMode =
  | 'system-wallpaper'
  | 'custom-photo'
  | 'liquid-ocean'
  | 'warm-taupe'
  | 'sunset-glass'
  | 'aurora-mist';

export interface LauncherPrefs {
  iconStyle: IconStyleMode;
  iconShape: IconShapePreset;
  backdropMode: BackdropMode;
  customWallpaperUri: string | null;
  // Phase 5 Personalization
  gridColumnsPhone: 4 | 5;
  gridRows: 4 | 5 | 6;
  dockMaxItems: 4 | 5 | 6;
  iconSizePreset: IconSizePreset;
  themeMode: ThemeMode;
  scheduledDarkEnabled: boolean;
  darkStartHour: number;
  darkEndHour: number;
  fontPreset: FontPreset;
  animationSpeed: AnimationSpeed;
  pageTransition: PageTransitionStyle;
  hapticsEnabled: boolean;
  showBadges: boolean;
  showAppLabels: boolean;
  dynamicIslandEnabled: boolean;
  systemOverlayEnabled: boolean;
  dynamicWallpaperEnabled: boolean;
  accentColor: string; // 'auto' or hex
  hiddenPackages: string[];
  customIcons: Record<string, string>;
  customLabels: Record<string, string>;
}

export interface AppFolder {
  id: string;
  name: string;
  packageNames: string[];
}

export const DEFAULT_PREFS: LauncherPrefs = {
  iconStyle: 'standard',
  iconShape: 'squircle',
  backdropMode: 'liquid-ocean',
  customWallpaperUri: null,
  gridColumnsPhone: 4,
  gridRows: 5,
  dockMaxItems: 4,
  iconSizePreset: 'default',
  themeMode: 'auto',
  scheduledDarkEnabled: false,
  darkStartHour: 20,
  darkEndHour: 7,
  fontPreset: 'system',
  animationSpeed: 'balanced',
  pageTransition: 'depth',
  hapticsEnabled: true,
  showBadges: true,
  showAppLabels: true,
  dynamicIslandEnabled: true,
  systemOverlayEnabled: false,
  dynamicWallpaperEnabled: false,
  accentColor: 'auto',
  hiddenPackages: [],
  customIcons: {},
  customLabels: {},
};

export const ICON_SIZE_MAP: Record<IconSizePreset, { home: number; dock: number }> = {
  small: { home: 52, dock: 48 },
  default: { home: 60, dock: 56 },
  large: { home: 66, dock: 60 },
};

export interface IconShapeRadii {
  borderTopLeftRadius: number;
  borderTopRightRadius: number;
  borderBottomLeftRadius: number;
  borderBottomRightRadius: number;
}

export function getIconShapeStyle(
  size: number,
  shape: IconShapePreset = 'squircle'
): IconShapeRadii {
  switch (shape) {
    case 'circle': {
      const r = Math.round(size / 2);
      return {
        borderTopLeftRadius: r,
        borderTopRightRadius: r,
        borderBottomLeftRadius: r,
        borderBottomRightRadius: r,
      };
    }
    case 'rounded': {
      const r = Math.round(size * 0.34);
      return {
        borderTopLeftRadius: r,
        borderTopRightRadius: r,
        borderBottomLeftRadius: r,
        borderBottomRightRadius: r,
      };
    }
    case 'sharp': {
      const r = Math.round(size * 0.12);
      return {
        borderTopLeftRadius: r,
        borderTopRightRadius: r,
        borderBottomLeftRadius: r,
        borderBottomRightRadius: r,
      };
    }
    case 'teardrop': {
      const r = Math.round(size / 2);
      return {
        borderTopLeftRadius: r,
        borderTopRightRadius: r,
        borderBottomLeftRadius: r,
        borderBottomRightRadius: Math.round(size * 0.14),
      };
    }
    default: {
      const r = Math.round(size * 0.24);
      return {
        borderTopLeftRadius: r,
        borderTopRightRadius: r,
        borderBottomLeftRadius: r,
        borderBottomRightRadius: r,
      };
    }
  }
}

export const WALLPAPER_ACCENT_MAP: Record<BackdropMode, string> = {
  'liquid-ocean': '#38BDF8',
  'warm-taupe': '#E6B88A',
  'sunset-glass': '#FB7185',
  'aurora-mist': '#34D399',
  'custom-photo': '#60A5FA',
  'system-wallpaper': '#38BDF8',
};

export function resolveAccentColor(prefs: LauncherPrefs): string {
  if (prefs.accentColor && prefs.accentColor !== 'auto') {
    return prefs.accentColor;
  }
  return WALLPAPER_ACCENT_MAP[prefs.backdropMode] ?? '#38BDF8';
}

export function resolveFontFamily(preset: FontPreset): string | undefined {
  switch (preset) {
    case 'mono':
      return 'monospace';
    case 'editorial':
      return 'serif';
    case 'rounded':
      return 'sans-serif-medium';
    default:
      return undefined;
  }
}

export function resolveEffectiveTheme(prefs: LauncherPrefs): 'light' | 'dark' {
  if (prefs.themeMode === 'light' || prefs.themeMode === 'dark') {
    return prefs.themeMode;
  }
  if (prefs.scheduledDarkEnabled) {
    const hour = new Date().getHours();
    const start = prefs.darkStartHour;
    const end = prefs.darkEndHour;
    const isDarkWindow =
      start > end ? hour >= start || hour < end : hour >= start && hour < end;
    return isDarkWindow ? 'dark' : 'light';
  }
  return 'dark';
}

const PREFERRED_DOCK_HINTS = [
  ['dialer', 'phone', 'contacts'],
  ['messaging', 'messages', 'sms', 'whatsapp'],
  ['chrome', 'sbrowser', 'browser', 'firefox', 'brave'],
  ['camera', 'gallery', 'photos'],
];

export async function loadDockPackages(): Promise<string[] | null> {
  try {
    const raw = await AsyncStorage.getItem(DOCK_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export async function saveDockPackages(
  packageNames: string[],
  maxItems = 6
): Promise<void> {
  try {
    await AsyncStorage.setItem(
      DOCK_KEY,
      JSON.stringify(packageNames.slice(0, maxItems))
    );
  } catch {
    // Non-fatal persistence error
  }
}

export function resolveDefaultDockApps(apps: InstalledApp[]): InstalledApp[] {
  const chosen: InstalledApp[] = [];
  const usedIds = new Set<string>();

  for (const hints of PREFERRED_DOCK_HINTS) {
    const match = apps.find(
      (app) =>
        !usedIds.has(app.id) &&
        hints.some(
          (hint) =>
            app.packageName.toLowerCase().includes(hint) ||
            app.label.toLowerCase().includes(hint)
        )
    );
    if (match) {
      chosen.push(match);
      usedIds.add(match.id);
    }
  }

  for (const app of apps) {
    if (chosen.length >= HOME_LAYOUT.dockMaxItems) break;
    if (!usedIds.has(app.id)) {
      chosen.push(app);
      usedIds.add(app.id);
    }
  }

  return chosen;
}

export async function loadLauncherPrefs(): Promise<LauncherPrefs> {
  try {
    const raw = await AsyncStorage.getItem(PREFS_KEY);
    if (!raw) return DEFAULT_PREFS;
    return { ...DEFAULT_PREFS, ...JSON.parse(raw) };
  } catch {
    return DEFAULT_PREFS;
  }
}

export async function saveLauncherPrefs(prefs: LauncherPrefs): Promise<void> {
  try {
    await AsyncStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // Non-fatal persistence error
  }
}

export async function loadFolders(): Promise<AppFolder[]> {
  try {
    const raw = await AsyncStorage.getItem(FOLDERS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export async function saveFolders(folders: AppFolder[]): Promise<void> {
  try {
    await AsyncStorage.setItem(FOLDERS_KEY, JSON.stringify(folders));
  } catch {
    // Non-fatal persistence error
  }
}

export async function hasSeenGuide(): Promise<boolean> {
  try {
    return (await AsyncStorage.getItem(GUIDE_SEEN_KEY)) === '1';
  } catch {
    return true;
  }
}

export async function markGuideSeen(): Promise<void> {
  try {
    await AsyncStorage.setItem(GUIDE_SEEN_KEY, '1');
  } catch {
    // Non-fatal
  }
}

export async function loadHomeOrder(): Promise<string[]> {
  try {
    const raw = await AsyncStorage.getItem(HOME_ORDER_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export async function saveHomeOrder(order: string[]): Promise<void> {
  try {
    await AsyncStorage.setItem(HOME_ORDER_KEY, JSON.stringify(order));
  } catch {
    // Non-fatal
  }
}

export interface LibraryCategoryGroup {
  id: string;
  title: string;
  apps: InstalledApp[];
}

const KEYWORD_CATEGORY_FALLBACKS: Array<{
  category: AppCategory;
  keywords: string[];
}> = [
  {
    category: 'Social',
    keywords: [
      'whatsapp',
      'instagram',
      'facebook',
      'messenger',
      'snapchat',
      'telegram',
      'discord',
      'reddit',
      'twitter',
      'x.android',
      'tiktok',
      'signal',
      'messages',
      'dialer',
      'phone',
      'contacts',
    ],
  },
  {
    category: 'Entertainment',
    keywords: [
      'youtube',
      'spotify',
      'netflix',
      'disney',
      'twitch',
      'music',
      'podcast',
      'primevideo',
      'vlc',
      'plex',
    ],
  },
  {
    category: 'Creativity',
    keywords: [
      'camera',
      'gallery',
      'photos',
      'lightroom',
      'canva',
      'capcut',
      'snapseed',
      'sketch',
      'draw',
    ],
  },
  {
    category: 'Productivity',
    keywords: [
      'gmail',
      'mail',
      'calendar',
      'notes',
      'keep',
      'docs',
      'sheets',
      'drive',
      'notion',
      'slack',
      'teams',
      'outlook',
      'office',
      'todo',
    ],
  },
  {
    category: 'Utilities',
    keywords: [
      'settings',
      'calculator',
      'clock',
      'files',
      'myfiles',
      'weather',
      'compass',
      'wallet',
      'pay',
      'samsungpass',
      'health',
    ],
  },
  {
    category: 'Travel',
    keywords: ['maps', 'waze', 'uber', 'lyft', 'booking', 'airbnb', 'transit'],
  },
];

function inferCategory(app: InstalledApp): AppCategory {
  if (app.category && app.category !== 'Other') {
    return app.category;
  }
  const haystack = `${app.packageName} ${app.label}`.toLowerCase();
  for (const rule of KEYWORD_CATEGORY_FALLBACKS) {
    if (rule.keywords.some((kw) => haystack.includes(kw))) {
      return rule.category;
    }
  }
  return 'Other';
}

const CATEGORY_ORDER: AppCategory[] = [
  'Social',
  'Entertainment',
  'Creativity',
  'Productivity',
  'Utilities',
  'Games',
  'Travel',
  'Information',
  'Other',
];

/**
 * Builds iOS-style App Library groups:
 * 1. Suggestions (top 4 everyday apps)
 * 2. Recently Added (sorted by firstInstallTime descending)
 * 3. Auto-categorised folders based on Android ApplicationInfo.category + smart package hints
 */
export function buildAppLibraryGroups(
  apps: InstalledApp[]
): LibraryCategoryGroup[] {
  if (apps.length === 0) return [];

  const groups: LibraryCategoryGroup[] = [];

  // 1. Suggestions
  const suggestions = resolveDefaultDockApps(apps);
  if (suggestions.length > 0) {
    groups.push({
      id: 'suggestions',
      title: 'Suggestions',
      apps: suggestions,
    });
  }

  // 2. Recently Added (non-system apps first, sorted newest install time)
  const recentlyAdded = [...apps]
    .filter((a) => !a.isSystemApp || a.firstInstallTime > 0)
    .sort((a, b) => b.firstInstallTime - a.firstInstallTime)
    .slice(0, 8);
  if (recentlyAdded.length > 0) {
    groups.push({
      id: 'recently-added',
      title: 'Recently Added',
      apps: recentlyAdded,
    });
  }

  // 3. Category buckets
  const buckets = new Map<AppCategory, InstalledApp[]>();
  for (const app of apps) {
    const cat = inferCategory(app);
    const list = buckets.get(cat) ?? [];
    list.push(app);
    buckets.set(cat, list);
  }

  for (const cat of CATEGORY_ORDER) {
    const list = buckets.get(cat);
    if (list && list.length > 0) {
      groups.push({
        id: `cat-${cat.toLowerCase()}`,
        title: cat,
        apps: list,
      });
    }
  }

  return groups;
}
