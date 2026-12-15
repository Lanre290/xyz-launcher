package expo.modules.glasslauncher

import android.accessibilityservice.AccessibilityService
import android.os.Build
import android.view.accessibility.AccessibilityEvent

/**
 * Optional, privacy-first Accessibility Service for xyz Launcher.
 * Reads ZERO screen content and logs ZERO events — used exclusively to
 * execute user-triggered OS global actions (Lock Screen, Recent Apps, Screenshot).
 */
class GlassAccessibilityService : AccessibilityService() {

  override fun onServiceConnected() {
    super.onServiceConnected()
    instance = this
  }

  override fun onAccessibilityEvent(event: AccessibilityEvent?) {
    // Intentionally no-op: xyz never inspects accessibility events or screen content.
  }

  override fun onInterrupt() {
    // No-op
  }

  override fun onDestroy() {
    if (instance === this) {
      instance = null
    }
    super.onDestroy()
  }

  fun lockDevice(): Boolean {
    return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
      performGlobalAction(GLOBAL_ACTION_LOCK_SCREEN)
    } else {
      false
    }
  }

  fun openRecentApps(): Boolean {
    return performGlobalAction(GLOBAL_ACTION_RECENTS)
  }

  fun captureScreenshot(): Boolean {
    return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
      performGlobalAction(GLOBAL_ACTION_TAKE_SCREENSHOT)
    } else {
      false
    }
  }

  fun openPowerMenu(): Boolean {
    return performGlobalAction(GLOBAL_ACTION_POWER_DIALOG)
  }

  companion object {
    @Volatile
    var instance: GlassAccessibilityService? = null
  }
}
