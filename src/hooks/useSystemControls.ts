import { useCallback, useEffect, useState } from 'react';
import { AppState } from 'react-native';
import {
  isSystemControlAvailable,
  SystemControlBridge,
  SystemControlState,
} from '../native/systemBridge';

const FALLBACK_STATE: SystemControlState = {
  torchEnabled: false,
  brightness: 0.6,
  autoBrightness: false,
  screenTimeoutMs: 60_000,
  volume: 0.5,
  ringerMode: 'normal',
  audioOutputName: 'Phone Speaker',
  audioOutputType: 'speaker',
  rotationLocked: false,
  airplaneMode: false,
  wifiEnabled: false,
  wifiConnected: false,
  cellularConnected: false,
  bluetoothEnabled: false,
  locationEnabled: false,
  powerSaveMode: false,
  nfcEnabled: false,
  darkModeEnabled: false,
  dndEnabled: false,
  canWriteSettings: false,
  canAccessDnd: false,
  batteryPercent: -1,
  isCharging: false,
};

export function useSystemControls(active: boolean) {
  const [state, setState] = useState<SystemControlState>(FALLBACK_STATE);

  const refresh = useCallback(async () => {
    if (!isSystemControlAvailable) return;
    const next = await SystemControlBridge.getSystemState();
    if (next) setState(next);
  }, []);

  useEffect(() => {
    if (!active) return;
    const timer = setTimeout(() => {
      refresh();
    }, 60);
    return () => clearTimeout(timer);
  }, [active, refresh]);

  useEffect(() => {
    if (!isSystemControlAvailable) return;

    const unsubTorch = SystemControlBridge.subscribeTorchChanged((enabled) => {
      setState((prev) => ({ ...prev, torchEnabled: enabled }));
    });

    const appSub = AppState.addEventListener('change', (appState) => {
      if (appState === 'active' && active) {
        refresh();
      }
    });

    return () => {
      unsubTorch();
      appSub.remove();
    };
  }, [active, refresh]);

  const toggleTorch = useCallback(async () => {
    const target = !state.torchEnabled;
    const ok = await SystemControlBridge.setTorchEnabled(target);
    if (ok) {
      setState((prev) => ({ ...prev, torchEnabled: target }));
    }
    return ok;
  }, [state.torchEnabled]);

  const setBrightness = useCallback(
    async (value: number) => {
      if (!state.canWriteSettings) {
        await SystemControlBridge.openWriteSettingsPermission();
        return false;
      }
      setState((prev) => ({
        ...prev,
        brightness: value,
        autoBrightness: false,
      }));
      return SystemControlBridge.setBrightness(value);
    },
    [state.canWriteSettings]
  );

  const toggleAutoBrightness = useCallback(async () => {
    if (!state.canWriteSettings) {
      await SystemControlBridge.openWriteSettingsPermission();
      return false;
    }
    const target = !state.autoBrightness;
    const ok = await SystemControlBridge.setAutoBrightness(target);
    if (ok) {
      setState((prev) => ({ ...prev, autoBrightness: target }));
    }
    return ok;
  }, [state.canWriteSettings, state.autoBrightness]);

  const cycleScreenTimeout = useCallback(async () => {
    if (!state.canWriteSettings) {
      await SystemControlBridge.openWriteSettingsPermission();
      return -1;
    }
    const nextMs = await SystemControlBridge.cycleScreenTimeout();
    if (nextMs > 0) {
      setState((prev) => ({ ...prev, screenTimeoutMs: nextMs }));
    }
    return nextMs;
  }, [state.canWriteSettings]);

  const setVolume = useCallback(async (value: number) => {
    setState((prev) => ({ ...prev, volume: value }));
    return SystemControlBridge.setVolume(value, 'music');
  }, []);

  const cycleRingerMode = useCallback(async () => {
    const mode = await SystemControlBridge.cycleRingerMode();
    setState((prev) => ({ ...prev, ringerMode: mode }));
    return mode;
  }, []);

  const toggleRotationLock = useCallback(async () => {
    if (!state.canWriteSettings) {
      await SystemControlBridge.openWriteSettingsPermission();
      return false;
    }
    const target = !state.rotationLocked;
    const ok = await SystemControlBridge.setRotationLocked(target);
    if (ok) {
      setState((prev) => ({ ...prev, rotationLocked: target }));
    }
    return ok;
  }, [state.canWriteSettings, state.rotationLocked]);

  const toggleDnd = useCallback(async () => {
    if (!state.canAccessDnd) {
      await SystemControlBridge.openDndPermissionSettings();
      return false;
    }
    const target = !state.dndEnabled;
    const ok = await SystemControlBridge.setDndEnabled(target);
    if (ok) {
      setState((prev) => ({ ...prev, dndEnabled: target }));
    }
    return ok;
  }, [state.canAccessDnd, state.dndEnabled]);

  return {
    state,
    available: isSystemControlAvailable,
    refresh,
    toggleTorch,
    setBrightness,
    toggleAutoBrightness,
    cycleScreenTimeout,
    setVolume,
    cycleRingerMode,
    toggleRotationLock,
    toggleDnd,
    openInternetPanel: SystemControlBridge.openInternetPanel,
    openBluetoothSettings: SystemControlBridge.openBluetoothSettings,
    openAirplaneModeSettings: SystemControlBridge.openAirplaneModeSettings,
    openLocationSettings: SystemControlBridge.openLocationSettings,
    openPowerSaveSettings: SystemControlBridge.openPowerSaveSettings,
    openNfcSettings: SystemControlBridge.openNfcSettings,
    openHotspotSettings: SystemControlBridge.openHotspotSettings,
    openCastSettings: SystemControlBridge.openCastSettings,
    openDisplaySettings: SystemControlBridge.openDisplaySettings,
    openSystemSettings: SystemControlBridge.openSystemSettings,
    openCamera: SystemControlBridge.openCamera,
    openTimer: SystemControlBridge.openTimer,
    openAlarms: SystemControlBridge.openAlarms,
    openCalculator: SystemControlBridge.openCalculator,
  };
}
