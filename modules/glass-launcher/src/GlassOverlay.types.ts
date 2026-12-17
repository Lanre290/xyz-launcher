export interface GlassOverlayNativeModule {
  canDrawOverlays(): Promise<boolean>;
  openOverlayPermissionSettings(): Promise<boolean>;
  startSystemOverlay(
    pinnedPackages: string[],
    edgeSide: 'left' | 'right'
  ): Promise<boolean>;
  stopSystemOverlay(): Promise<boolean>;
  isSystemOverlayRunning(): Promise<boolean>;
  setLauncherForeground(inForeground: boolean): Promise<boolean>;
}
