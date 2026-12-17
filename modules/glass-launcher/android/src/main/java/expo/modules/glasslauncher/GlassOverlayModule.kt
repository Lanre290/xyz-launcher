package expo.modules.glasslauncher

import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.provider.Settings
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class GlassOverlayModule : Module() {
  private val context: Context
    get() = requireNotNull(appContext.reactContext) { "React context is not available" }

  override fun definition() = ModuleDefinition {
    Name("GlassOverlay")

    AsyncFunction("canDrawOverlays") {
      Settings.canDrawOverlays(context)
    }

    AsyncFunction("openOverlayPermissionSettings") {
      try {
        val intent = Intent(
          Settings.ACTION_MANAGE_OVERLAY_PERMISSION,
          Uri.parse("package:${context.packageName}")
        ).apply {
          flags = Intent.FLAG_ACTIVITY_NEW_TASK
        }
        context.startActivity(intent)
        true
      } catch (_: Exception) {
        false
      }
    }

    AsyncFunction("startSystemOverlay") { pinnedPackages: List<String>, edgeSide: String ->
      if (!Settings.canDrawOverlays(context)) {
        return@AsyncFunction false
      }
      val intent = Intent(context, GlassSystemOverlayService::class.java).apply {
        putStringArrayListExtra(
          GlassSystemOverlayService.EXTRA_PINNED_PACKAGES,
          ArrayList(pinnedPackages)
        )
        putExtra(GlassSystemOverlayService.EXTRA_EDGE_SIDE, edgeSide)
      }
      try {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
          context.startForegroundService(intent)
        } else {
          context.startService(intent)
        }
        true
      } catch (_: Exception) {
        false
      }
    }

    AsyncFunction("stopSystemOverlay") {
      try {
        context.stopService(Intent(context, GlassSystemOverlayService::class.java))
        true
      } catch (_: Exception) {
        false
      }
    }

    AsyncFunction("isSystemOverlayRunning") {
      GlassSystemOverlayService.isRunning
    }

    AsyncFunction("setLauncherForeground") { inForeground: Boolean ->
      GlassSystemOverlayService.notifyLauncherForeground(inForeground)
      true
    }
  }
}
