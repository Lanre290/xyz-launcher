import AsyncStorage from '@react-native-async-storage/async-storage';

const GESTURES_KEY = '@projectglass/gestures_v1';

export type GestureTrigger =
  | 'doubleTap'
  | 'swipeDown'
  | 'twoFingerSwipeDown'
  | 'swipeUp'
  | 'swipeUpHold'
  | 'threeFingerSwipe'
  | 'pinchIn';

export type GestureAction =
  | 'none'
  | 'lock-screen'
  | 'notification-centre'
  | 'control-centre'
  | 'app-library'
  | 'search'
  | 'recent-apps'
  | 'screenshot'
  | 'edit-mode'
  | 'flashlight'
  | 'camera'
  | 'calculator'
  | 'voice-recorder'
  | 'one-handed-settings'
  | 'edge-panel';

export type EdgePanelSide = 'right' | 'left';

export interface GestureConfig {
  mappings: Record<GestureTrigger, GestureAction>;
  edgePanelEnabled: boolean;
  edgePanelSide: EdgePanelSide;
}

export const DEFAULT_GESTURE_CONFIG: GestureConfig = {
  mappings: {
    doubleTap: 'lock-screen',
    swipeDown: 'notification-centre',
    twoFingerSwipeDown: 'control-centre',
    swipeUp: 'app-library',
    swipeUpHold: 'recent-apps',
    threeFingerSwipe: 'screenshot',
    pinchIn: 'edit-mode',
  },
  edgePanelEnabled: true,
  edgePanelSide: 'right',
};

export const GESTURE_TRIGGER_META: Array<{
  trigger: GestureTrigger;
  label: string;
  subtitle: string;
}> = [
  {
    trigger: 'doubleTap',
    label: 'Double-Tap Home',
    subtitle: 'Tap twice on empty home space',
  },
  {
    trigger: 'swipeDown',
    label: 'Swipe Down',
    subtitle: 'Single-finger swipe down (left side opens Notifications, right Control Centre)',
  },
  {
    trigger: 'twoFingerSwipeDown',
    label: 'Two-Finger Swipe Down',
    subtitle: 'Pull down with two fingers anywhere',
  },
  {
    trigger: 'swipeUp',
    label: 'Swipe Up',
    subtitle: 'Quick upward flick on Home Screen',
  },
  {
    trigger: 'swipeUpHold',
    label: 'Swipe Up & Hold',
    subtitle: 'Long upward drag for Recent Apps',
  },
  {
    trigger: 'threeFingerSwipe',
    label: 'Three-Finger Swipe',
    subtitle: 'Swipe with three fingers for Screenshot',
  },
  {
    trigger: 'pinchIn',
    label: 'Pinch In',
    subtitle: 'Two-finger pinch to edit home layout',
  },
];

export const GESTURE_ACTION_OPTIONS: Array<{
  action: GestureAction;
  label: string;
}> = [
  { action: 'lock-screen', label: 'Lock Device' },
  { action: 'notification-centre', label: 'Notification Centre' },
  { action: 'control-centre', label: 'Control Centre' },
  { action: 'app-library', label: 'App Library' },
  { action: 'search', label: 'Universal Search' },
  { action: 'recent-apps', label: 'Recent Apps' },
  { action: 'screenshot', label: 'Take Screenshot' },
  { action: 'edit-mode', label: 'Edit Home Screen' },
  { action: 'edge-panel', label: 'Edge Shortcuts Panel' },
  { action: 'flashlight', label: 'Toggle Flashlight' },
  { action: 'camera', label: 'Open Camera' },
  { action: 'calculator', label: 'Open Calculator' },
  { action: 'voice-recorder', label: 'Voice Recorder' },
  { action: 'one-handed-settings', label: 'One-Handed Mode' },
  { action: 'none', label: 'Disabled' },
];

export function nextGestureAction(current: GestureAction): GestureAction {
  const idx = GESTURE_ACTION_OPTIONS.findIndex((o) => o.action === current);
  if (idx === -1) return GESTURE_ACTION_OPTIONS[0].action;
  return GESTURE_ACTION_OPTIONS[(idx + 1) % GESTURE_ACTION_OPTIONS.length].action;
}

export function labelForGestureAction(action: GestureAction): string {
  return (
    GESTURE_ACTION_OPTIONS.find((o) => o.action === action)?.label ?? 'Disabled'
  );
}

export async function loadGestureConfig(): Promise<GestureConfig> {
  try {
    const raw = await AsyncStorage.getItem(GESTURES_KEY);
    if (!raw) return DEFAULT_GESTURE_CONFIG;
    const parsed = JSON.parse(raw);
    return {
      ...DEFAULT_GESTURE_CONFIG,
      ...parsed,
      mappings: {
        ...DEFAULT_GESTURE_CONFIG.mappings,
        ...(parsed?.mappings ?? {}),
      },
    };
  } catch {
    return DEFAULT_GESTURE_CONFIG;
  }
}

export async function saveGestureConfig(config: GestureConfig): Promise<void> {
  try {
    await AsyncStorage.setItem(GESTURES_KEY, JSON.stringify(config));
  } catch {
    // Non-fatal
  }
}
