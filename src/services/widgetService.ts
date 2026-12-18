import AsyncStorage from '@react-native-async-storage/async-storage';

const WIDGETS_KEY = '@projectglass/widgets_v1';
const NOTES_KEY = '@projectglass/quick_note_v1';
const TODOS_KEY = '@projectglass/todos_v1';
const PHOTOS_KEY = '@projectglass/photo_memories_v1';
const WEATHER_CITY_KEY = '@projectglass/weather_city_v1';

export type WidgetType =
  | 'digital-clock'
  | 'analog-clock'
  | 'calendar-events'
  | 'weather'
  | 'battery'
  | 'music'
  | 'quick-notes'
  | 'todo-list'
  | 'quick-actions'
  | 'alarm'
  | 'photo-memories'
  | 'network-data'
  | 'screen-time'
  | 'android-widget';

export type WidgetSize = '2x1' | '2x2' | '4x2';
export type WidgetGlassStyle = 'clear' | 'frosted' | 'frameless';

export interface WidgetItemConfig {
  id: string;
  type: WidgetType;
  androidWidgetId?: number;
  androidWidgetLabel?: string;
}

/**
 * A single slot on the Home Screen widget deck.
 * When `items.length > 1`, it behaves as an interactive Smart Stack!
 */
export interface WidgetSlotConfig {
  id: string;
  size: WidgetSize;
  glassStyle: WidgetGlassStyle;
  items: WidgetItemConfig[];
  /** Zero-based Home Screen page index (defaults to 0 if omitted) */
  pageIndex?: number;
}

export interface TodoItem {
  id: string;
  text: string;
  done: boolean;
}

export interface WeatherCity {
  name: string;
  latitude: number;
  longitude: number;
}

export const DEFAULT_WEATHER_CITY: WeatherCity = {
  name: 'Lagos',
  latitude: 6.5244,
  longitude: 3.3792,
};

export const WIDGET_CATALOG: Array<{
  type: WidgetType;
  title: string;
  subtitle: string;
  icon: string;
  defaultSize: WidgetSize;
}> = [
  {
    type: 'digital-clock',
    title: 'Digital Clock',
    subtitle: 'Live time & date in Liquid Glass',
    icon: 'time-outline',
    defaultSize: '2x2',
  },
  {
    type: 'analog-clock',
    title: 'Analog Clock',
    subtitle: 'Minimal glass dial with live hands',
    icon: 'watch-outline',
    defaultSize: '2x2',
  },
  {
    type: 'weather',
    title: 'Weather',
    subtitle: 'Live temperature & forecast (Open-Meteo)',
    icon: 'partly-sunny-outline',
    defaultSize: '2x2',
  },
  {
    type: 'battery',
    title: 'Battery & Devices',
    subtitle: 'Phone % plus Bluetooth earbuds/watch battery',
    icon: 'battery-charging-outline',
    defaultSize: '2x2',
  },
  {
    type: 'calendar-events',
    title: 'Calendar & Events',
    subtitle: 'Date and upcoming Android calendar events',
    icon: 'calendar-outline',
    defaultSize: '4x2',
  },
  {
    type: 'music',
    title: 'Music Player',
    subtitle: 'Now playing artwork & transport controls',
    icon: 'musical-notes-outline',
    defaultSize: '4x2',
  },
  {
    type: 'quick-notes',
    title: 'Quick Notes',
    subtitle: 'Instant sticky note right on your home screen',
    icon: 'document-text-outline',
    defaultSize: '2x2',
  },
  {
    type: 'todo-list',
    title: 'To-Do List',
    subtitle: 'Interactive checklist with 1-tap completion',
    icon: 'checkbox-outline',
    defaultSize: '4x2',
  },
  {
    type: 'quick-actions',
    title: 'Quick Actions',
    subtitle: 'Flashlight, Camera, Calculator, Voice Recorder',
    icon: 'flash-outline',
    defaultSize: '4x2',
  },
  {
    type: 'alarm',
    title: 'Next Alarm',
    subtitle: 'Reads your real next Android alarm',
    icon: 'alarm-outline',
    defaultSize: '2x1',
  },
  {
    type: 'network-data',
    title: 'Network & Data',
    subtitle: 'Live download/upload speed & mobile usage',
    icon: 'speedometer-outline',
    defaultSize: '2x2',
  },
  {
    type: 'screen-time',
    title: 'Screen Time',
    subtitle: 'Daily screen time & top used Android apps',
    icon: 'hourglass-outline',
    defaultSize: '2x2',
  },
  {
    type: 'photo-memories',
    title: 'Photo Memories',
    subtitle: 'Cycles your chosen gallery photos smoothly',
    icon: 'images-outline',
    defaultSize: '2x2',
  },
];

// Default deck starts empty so the signature GlassClockWidget stays clean until the user adds widgets/Smart Stacks
export const DEFAULT_WIDGET_DECK: WidgetSlotConfig[] = [];

export async function loadWidgetDeck(): Promise<WidgetSlotConfig[]> {
  try {
    const raw = await AsyncStorage.getItem(WIDGETS_KEY);
    if (!raw) return DEFAULT_WIDGET_DECK;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : DEFAULT_WIDGET_DECK;
  } catch {
    return DEFAULT_WIDGET_DECK;
  }
}

export async function saveWidgetDeck(deck: WidgetSlotConfig[]): Promise<void> {
  try {
    await AsyncStorage.setItem(WIDGETS_KEY, JSON.stringify(deck));
  } catch {
    // Non-fatal
  }
}

export async function loadQuickNote(): Promise<string> {
  try {
    return (await AsyncStorage.getItem(NOTES_KEY)) ?? '';
  } catch {
    return '';
  }
}

export async function saveQuickNote(text: string): Promise<void> {
  try {
    await AsyncStorage.setItem(NOTES_KEY, text);
  } catch {
    // Non-fatal
  }
}

export async function loadTodos(): Promise<TodoItem[]> {
  try {
    const raw = await AsyncStorage.getItem(TODOS_KEY);
    if (!raw) {
      return [
        { id: 't1', text: 'Tap + to add tasks', done: false },
      ];
    }
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export async function saveTodos(items: TodoItem[]): Promise<void> {
  try {
    await AsyncStorage.setItem(TODOS_KEY, JSON.stringify(items));
  } catch {
    // Non-fatal
  }
}

export async function loadPhotoMemories(): Promise<string[]> {
  try {
    const raw = await AsyncStorage.getItem(PHOTOS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export async function savePhotoMemories(uris: string[]): Promise<void> {
  try {
    await AsyncStorage.setItem(PHOTOS_KEY, JSON.stringify(uris));
  } catch {
    // Non-fatal
  }
}

export async function loadWeatherCity(): Promise<WeatherCity> {
  try {
    const raw = await AsyncStorage.getItem(WEATHER_CITY_KEY);
    if (!raw) return DEFAULT_WEATHER_CITY;
    return { ...DEFAULT_WEATHER_CITY, ...JSON.parse(raw) };
  } catch {
    return DEFAULT_WEATHER_CITY;
  }
}

export async function saveWeatherCity(city: WeatherCity): Promise<void> {
  try {
    await AsyncStorage.setItem(WEATHER_CITY_KEY, JSON.stringify(city));
  } catch {
    // Non-fatal
  }
}
