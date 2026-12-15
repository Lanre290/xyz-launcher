import AsyncStorage from '@react-native-async-storage/async-storage';

const FOCUS_KEY = '@projectglass/focus_mode_v1';
const CLIPBOARD_KEY = '@projectglass/clipboard_history_v1';

export type FocusModeId = 'off' | 'work' | 'sleep' | 'personal';

export interface FocusModeProfile {
  id: FocusModeId;
  label: string;
  subtitle: string;
  icon: string;
  color: string;
  enableDnd: boolean;
  muteBadges: boolean;
  dimOverlay: boolean;
}

export const FOCUS_MODES: FocusModeProfile[] = [
  {
    id: 'off',
    label: 'Off',
    subtitle: 'Normal alerts & badges',
    icon: 'sunny-outline',
    color: '#38BDF8',
    enableDnd: false,
    muteBadges: false,
    dimOverlay: false,
  },
  {
    id: 'work',
    label: 'Work Focus',
    subtitle: 'Mute notification badges & minimize distractions',
    icon: 'briefcase-outline',
    color: '#60A5FA',
    enableDnd: true,
    muteBadges: true,
    dimOverlay: false,
  },
  {
    id: 'sleep',
    label: 'Sleep',
    subtitle: 'Do Not Disturb, muted badges & calm dimmed glass',
    icon: 'moon-outline',
    color: '#A78BFA',
    enableDnd: true,
    muteBadges: true,
    dimOverlay: true,
  },
  {
    id: 'personal',
    label: 'Personal',
    subtitle: 'Quiet badges while keeping alerts relaxed',
    icon: 'person-outline',
    color: '#34D399',
    enableDnd: false,
    muteBadges: true,
    dimOverlay: false,
  },
];

export function getFocusProfile(id: FocusModeId): FocusModeProfile {
  return FOCUS_MODES.find((f) => f.id === id) ?? FOCUS_MODES[0];
}

export async function loadFocusMode(): Promise<FocusModeId> {
  try {
    const raw = await AsyncStorage.getItem(FOCUS_KEY);
    if (raw === 'work' || raw === 'sleep' || raw === 'personal') return raw;
    return 'off';
  } catch {
    return 'off';
  }
}

export async function saveFocusMode(mode: FocusModeId): Promise<void> {
  try {
    await AsyncStorage.setItem(FOCUS_KEY, mode);
  } catch {
    // Non-fatal
  }
}

export interface ClipboardItem {
  id: string;
  text: string;
  pinned: boolean;
  createdAt: number;
}

export async function loadClipboardHistory(): Promise<ClipboardItem[]> {
  try {
    const raw = await AsyncStorage.getItem(CLIPBOARD_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export async function saveClipboardHistory(items: ClipboardItem[]): Promise<void> {
  try {
    await AsyncStorage.setItem(CLIPBOARD_KEY, JSON.stringify(items.slice(0, 30)));
  } catch {
    // Non-fatal
  }
}

export function formatDurationShort(ms: number): string {
  if (ms <= 0) return '0m';
  const totalMins = Math.max(1, Math.round(ms / 60_000));
  const hrs = Math.floor(totalMins / 60);
  const mins = totalMins % 60;
  if (hrs > 0) return `${hrs}h ${mins}m`;
  return `${mins}m`;
}
