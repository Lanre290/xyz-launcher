import AsyncStorage from '@react-native-async-storage/async-storage';

const CC_LAYOUT_KEY = '@projectglass/cc_layout_v2';

export type ControlTileId =
  | 'flashlight'
  | 'auto-brightness'
  | 'location'
  | 'power-save'
  | 'hotspot'
  | 'nfc'
  | 'screen-timeout'
  | 'dark-mode'
  | 'smart-view'
  | 'timer'
  | 'alarms'
  | 'calculator'
  | 'camera'
  | 'screen-record'
  | 'voice-recorder'
  | 'settings';

export type ControlTileSpan = 1 | 2;
export type PanelHorizontalAlign = 'left' | 'center' | 'right';

export interface ControlTileConfig {
  id: ControlTileId;
  /** 1 = 1x1 circular button, 2 = 2x1 wide pill */
  span: ControlTileSpan;
}

export interface ControlCentreLayout {
  tiles: ControlTileConfig[];
  /** Custom panel width in dp on tablets (340..520) */
  panelWidth: number;
  /** Custom panel horizontal anchor on tablets */
  panelAlign: PanelHorizontalAlign;
}

export interface ControlTileCatalogItem {
  id: ControlTileId;
  label: string;
  subtitle: string;
}

export const CONTROL_TILE_CATALOG: ControlTileCatalogItem[] = [
  { id: 'flashlight', label: 'Flashlight', subtitle: 'Instant torch toggle' },
  { id: 'location', label: 'Location', subtitle: 'GPS status & settings' },
  { id: 'power-save', label: 'Power Saving', subtitle: 'Battery saver status' },
  { id: 'hotspot', label: 'Hotspot', subtitle: 'Mobile hotspot & tethering' },
  { id: 'nfc', label: 'NFC', subtitle: 'Tap & pay status' },
  { id: 'auto-brightness', label: 'Auto-Bright', subtitle: 'Instant adaptive toggle' },
  { id: 'screen-timeout', label: 'Timeout', subtitle: 'Cycle 30s / 1m / 2m / 5m' },
  { id: 'dark-mode', label: 'Dark Mode', subtitle: 'Display theme settings' },
  { id: 'smart-view', label: 'Smart View', subtitle: 'Wireless screen cast' },
  { id: 'timer', label: 'Timer', subtitle: 'Open clock timers' },
  { id: 'alarms', label: 'Alarms', subtitle: 'Open alarms' },
  { id: 'calculator', label: 'Calculator', subtitle: 'Quick calculator' },
  { id: 'camera', label: 'Camera', subtitle: 'Instant camera launch' },
  { id: 'screen-record', label: 'Screen Rec', subtitle: 'Record screen video' },
  { id: 'voice-recorder', label: 'Voice Memo', subtitle: 'Quick voice recorder' },
  { id: 'settings', label: 'Settings', subtitle: 'Android system settings' },
];

export const DEFAULT_CONTROL_LAYOUT: ControlCentreLayout = {
  tiles: [
    { id: 'flashlight', span: 1 },
    { id: 'location', span: 1 },
    { id: 'power-save', span: 2 },
    { id: 'hotspot', span: 1 },
    { id: 'nfc', span: 1 },
    { id: 'timer', span: 1 },
    { id: 'camera', span: 1 },
  ],
  panelWidth: 376,
  panelAlign: 'right',
};

export async function loadControlLayout(): Promise<ControlCentreLayout> {
  try {
    const raw = await AsyncStorage.getItem(CC_LAYOUT_KEY);
    if (!raw) return DEFAULT_CONTROL_LAYOUT;
    const parsed = JSON.parse(raw);
    const validIds = new Set(CONTROL_TILE_CATALOG.map((c) => c.id));
    const tiles: ControlTileConfig[] = Array.isArray(parsed.tiles)
      ? parsed.tiles
          .filter(
            (t: unknown): t is ControlTileConfig =>
              typeof t === 'object' &&
              t !== null &&
              validIds.has((t as ControlTileConfig).id)
          )
          .map((t: ControlTileConfig) => ({
            id: t.id,
            span: t.span === 2 ? 2 : 1,
          }))
      : DEFAULT_CONTROL_LAYOUT.tiles;

    const panelWidth =
      typeof parsed.panelWidth === 'number'
        ? Math.max(330, Math.min(520, parsed.panelWidth))
        : DEFAULT_CONTROL_LAYOUT.panelWidth;

    const panelAlign: PanelHorizontalAlign =
      parsed.panelAlign === 'left' ||
      parsed.panelAlign === 'center' ||
      parsed.panelAlign === 'right'
        ? parsed.panelAlign
        : 'right';

    return {
      tiles: tiles.length > 0 ? tiles : DEFAULT_CONTROL_LAYOUT.tiles,
      panelWidth,
      panelAlign,
    };
  } catch {
    return DEFAULT_CONTROL_LAYOUT;
  }
}

export async function saveControlLayout(
  layout: ControlCentreLayout
): Promise<void> {
  try {
    await AsyncStorage.setItem(CC_LAYOUT_KEY, JSON.stringify(layout));
  } catch {
    // Non-fatal
  }
}

/**
 * Packs mixed 1-column and 2-column tiles cleanly into 4-column rows.
 */
export function packTileRows(
  tiles: ControlTileConfig[]
): ControlTileConfig[][] {
  const rows: ControlTileConfig[][] = [];
  let currentRow: ControlTileConfig[] = [];
  let usedCols = 0;

  for (const tile of tiles) {
    if (usedCols + tile.span > 4) {
      rows.push(currentRow);
      currentRow = [];
      usedCols = 0;
    }
    currentRow.push(tile);
    usedCols += tile.span;
    if (usedCols === 4) {
      rows.push(currentRow);
      currentRow = [];
      usedCols = 0;
    }
  }

  if (currentRow.length > 0) {
    rows.push(currentRow);
  }

  return rows;
}
