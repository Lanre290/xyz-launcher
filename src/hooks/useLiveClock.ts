import { useEffect, useState } from 'react';
import { AppState } from 'react-native';

/**
 * Battery-conscious live clock hook for Galaxy S21.
 * Only ticks while the launcher is in the foreground (and enabled),
 * immediately syncing to the exact minute boundary on resume.
 */
export function useLiveClock(enabled: boolean = true): Date {
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    if (!enabled) return;

    let timer: ReturnType<typeof setTimeout> | null = null;
    let isForeground = AppState.currentState === 'active';

    const scheduleNextMinute = () => {
      if (!isForeground) return;
      const current = new Date();
      setNow(current);
      const msUntilNextMinute =
        (60 - current.getSeconds()) * 1000 - current.getMilliseconds() + 50;
      timer = setTimeout(scheduleNextMinute, Math.max(500, msUntilNextMinute));
    };

    scheduleNextMinute();

    const sub = AppState.addEventListener('change', (state) => {
      isForeground = state === 'active';
      if (timer) {
        clearTimeout(timer);
        timer = null;
      }
      if (isForeground) {
        scheduleNextMinute();
      }
    });

    return () => {
      if (timer) clearTimeout(timer);
      sub.remove();
    };
  }, [enabled]);

  return now;
}
