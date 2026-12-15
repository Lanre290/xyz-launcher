import { useEffect } from 'react';
import { AppState } from 'react-native';
import {
  isSystemControlAvailable,
  SystemControlBridge,
} from '../native/systemBridge';
import { AnimationSpeed } from '../services/layoutService';
import { setAnimationSpeed } from '../animations/springs';

/**
 * Automatically switches Reanimated springs to battery-conscious reduced motion
 * whenever Android Power Saving Mode is active, and restores the user's chosen
 * animation speed when Power Saving Mode turns off (zero idle polling).
 */
export function useBatterySaverMotion(preferredSpeed: AnimationSpeed): void {
  useEffect(() => {
    let active = true;

    const sync = async () => {
      if (!isSystemControlAvailable) {
        setAnimationSpeed(preferredSpeed);
        return;
      }
      try {
        const st = await SystemControlBridge.getSystemState();
        if (!active) return;
        if (st?.powerSaveMode) {
          setAnimationSpeed('reduced');
        } else {
          setAnimationSpeed(preferredSpeed);
        }
      } catch {
        setAnimationSpeed(preferredSpeed);
      }
    };

    sync();

    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') sync();
    });

    return () => {
      active = false;
      sub.remove();
    };
  }, [preferredSpeed]);
}
