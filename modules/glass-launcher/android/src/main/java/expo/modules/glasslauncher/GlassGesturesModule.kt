package expo.modules.glasslauncher

import android.content.Context
import android.content.Intent
import android.provider.Settings
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class GlassGesturesModule : Module() {
  private val context: Context
    get() = requireNotNull(appContext.reactContext) { "React context is not available" }

  override fun definition() = ModuleDefinition {
    Name("GlassGestures")

    AsyncFunction("isAccessibilityEnabled") {
      GlassAccessibilityService.instance != null
    }

    AsyncFunction("openAccessibilitySettings") {
      launchSettingsIntent(Settings.ACTION_ACCESSIBILITY_SETTINGS)
    }

    AsyncFunction("openOneHandedModeSettings") {
      // Try Android 12+ One-Handed settings, fall back to Display / Advanced Features
      val intents = listOf(
        Intent("android.settings.ONE_HANDED_SETTINGS"),
        Intent(Settings.ACTION_DISPLAY_SETTINGS),
        Intent(Settings.ACTION_SETTINGS)
      )
      for (intent in intents) {
        if (tryStartActivity(intent)) return@AsyncFunction true
      }
      false
    }

    AsyncFunction("openDoubleTapWakeSettings") {
      // Double-tap to wake is firmware/One UI controlled on Samsung Galaxy S21
      val intents = listOf(
        Intent("com.samsung.android.settings.MOTION_AND_GESTURE"),
        Intent(Settings.ACTION_DISPLAY_SETTINGS),
        Intent(Settings.ACTION_SETTINGS)
      )
      for (intent in intents) {
        if (tryStartActivity(intent)) return@AsyncFunction true
      }
      false
    }

    AsyncFunction("performLockScreen") {
      GlassAccessibilityService.instance?.lockDevice() ?: false
    }

    AsyncFunction("performRecents") {
      GlassAccessibilityService.instance?.openRecentApps() ?: false
    }

    AsyncFunction("performScreenshot") {
      GlassAccessibilityService.instance?.captureScreenshot() ?: false
    }

    AsyncFunction("performPowerDialog") {
      GlassAccessibilityService.instance?.openPowerMenu() ?: false
    }
  }

  private fun launchSettingsIntent(action: String): Boolean {
    return tryStartActivity(Intent(action))
  }

  private fun tryStartActivity(intent: Intent): Boolean {
    return try {
      intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      context.startActivity(intent)
      true
    } catch (_: Exception) {
      false
    }
  }
}
