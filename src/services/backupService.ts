import {
  loadDockPackages,
  loadFolders,
  loadHomeOrder,
  loadLauncherPrefs,
  saveDockPackages,
  saveFolders,
  saveHomeOrder,
  saveLauncherPrefs,
} from './layoutService';
import {
  loadControlLayout,
  saveControlLayout,
} from './controlCentreService';
import {
  loadGestureConfig,
  saveGestureConfig,
} from './gestureService';
import {
  loadQuickNote,
  loadTodos,
  loadWidgetDeck,
  saveQuickNote,
  saveTodos,
  saveWidgetDeck,
} from './widgetService';
import {
  loadFocusMode,
  saveFocusMode,
} from './focusAndClipboardService';

const BACKUP_VERSION = 1;

export interface LauncherBackupPayload {
  app: 'xyz';
  version: number;
  exportedAt: string;
  prefs: Awaited<ReturnType<typeof loadLauncherPrefs>>;
  dockPackages: Awaited<ReturnType<typeof loadDockPackages>>;
  folders: Awaited<ReturnType<typeof loadFolders>>;
  homeOrder: Awaited<ReturnType<typeof loadHomeOrder>>;
  controlLayout: Awaited<ReturnType<typeof loadControlLayout>>;
  gestureConfig: Awaited<ReturnType<typeof loadGestureConfig>>;
  widgetDeck: Awaited<ReturnType<typeof loadWidgetDeck>>;
  focusMode: Awaited<ReturnType<typeof loadFocusMode>>;
  quickNote: string;
  todos: Awaited<ReturnType<typeof loadTodos>>;
}

export async function exportLauncherBackupJson(): Promise<string> {
  const [
    prefs,
    dockPackages,
    folders,
    homeOrder,
    controlLayout,
    gestureConfig,
    widgetDeck,
    focusMode,
    quickNote,
    todos,
  ] = await Promise.all([
    loadLauncherPrefs(),
    loadDockPackages(),
    loadFolders(),
    loadHomeOrder(),
    loadControlLayout(),
    loadGestureConfig(),
    loadWidgetDeck(),
    loadFocusMode(),
    loadQuickNote(),
    loadTodos(),
  ]);

  const payload: LauncherBackupPayload = {
    app: 'xyz',
    version: BACKUP_VERSION,
    exportedAt: new Date().toISOString(),
    prefs,
    dockPackages,
    folders,
    homeOrder,
    controlLayout,
    gestureConfig,
    widgetDeck,
    focusMode,
    quickNote,
    todos,
  };

  return JSON.stringify(payload);
}

export async function importLauncherBackupJson(
  rawJson: string
): Promise<{ ok: boolean; reason?: string }> {
  try {
    const parsed = JSON.parse(rawJson.trim()) as Partial<LauncherBackupPayload>;
    if (!parsed || parsed.app !== 'xyz' || typeof parsed.version !== 'number') {
      return { ok: false, reason: 'Clipboard does not contain a valid xyz backup.' };
    }

    const tasks: Array<Promise<void>> = [];
    if (parsed.prefs) tasks.push(saveLauncherPrefs(parsed.prefs));
    if (Array.isArray(parsed.dockPackages)) {
      tasks.push(
        saveDockPackages(
          parsed.dockPackages,
          parsed.prefs?.dockMaxItems ?? 6
        )
      );
    }
    if (Array.isArray(parsed.folders)) tasks.push(saveFolders(parsed.folders));
    if (Array.isArray(parsed.homeOrder)) tasks.push(saveHomeOrder(parsed.homeOrder));
    if (parsed.controlLayout) tasks.push(saveControlLayout(parsed.controlLayout));
    if (parsed.gestureConfig) tasks.push(saveGestureConfig(parsed.gestureConfig));
    if (Array.isArray(parsed.widgetDeck)) tasks.push(saveWidgetDeck(parsed.widgetDeck));
    if (parsed.focusMode) tasks.push(saveFocusMode(parsed.focusMode));
    if (typeof parsed.quickNote === 'string') tasks.push(saveQuickNote(parsed.quickNote));
    if (Array.isArray(parsed.todos)) tasks.push(saveTodos(parsed.todos));

    await Promise.all(tasks);
    return { ok: true };
  } catch {
    return { ok: false, reason: 'Invalid JSON backup format.' };
  }
}
