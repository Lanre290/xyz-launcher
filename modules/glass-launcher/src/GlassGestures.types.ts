export interface GlassGesturesNativeModule {
  isAccessibilityEnabled(): Promise<boolean>;
  openAccessibilitySettings(): Promise<boolean>;
  openOneHandedModeSettings(): Promise<boolean>;
  openDoubleTapWakeSettings(): Promise<boolean>;
  performLockScreen(): Promise<boolean>;
  performRecents(): Promise<boolean>;
  performScreenshot(): Promise<boolean>;
  performPowerDialog(): Promise<boolean>;
}
