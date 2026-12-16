package expo.modules.glasslauncher

import android.app.KeyguardManager
import android.app.WallpaperManager
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.graphics.BitmapFactory
import android.net.Uri
import android.os.Build
import android.view.WindowManager
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class GlassLockScreenModule : Module() {
  private var screenOnReceiver: BroadcastReceiver? = null

  private val context: Context
    get() = requireNotNull(appContext.reactContext) { "React context is not available" }

  override fun definition() = ModuleDefinition {
    Name("GlassLockScreen")

    Events("onScreenWoke")

    OnStartObserving {
      registerScreenOnReceiver()
    }

    OnStopObserving {
      unregisterScreenOnReceiver()
    }

    OnDestroy {
      unregisterScreenOnReceiver()
    }

    AsyncFunction("setShowWhenLocked") { enabled: Boolean ->
      val activity = appContext.currentActivity ?: return@AsyncFunction false
      activity.runOnUiThread {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O_MR1) {
          activity.setShowWhenLocked(enabled)
        } else {
          @Suppress("DEPRECATION")
          if (enabled) {
            activity.window.addFlags(WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED)
          } else {
            activity.window.clearFlags(WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED)
          }
        }
      }
      true
    }

    AsyncFunction("requestUnlock") {
      val activity = appContext.currentActivity ?: return@AsyncFunction false
      val km = context.getSystemService(Context.KEYGUARD_SERVICE) as? KeyguardManager
        ?: return@AsyncFunction false
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && km.isKeyguardLocked) {
        activity.runOnUiThread {
          km.requestDismissKeyguard(activity, null)
        }
        true
      } else {
        false
      }
    }

    AsyncFunction("applyWallpaperToLockScreen") { imageUri: String ->
      try {
        val uri = Uri.parse(imageUri)
        val bitmap = context.contentResolver.openInputStream(uri)?.use { stream ->
          BitmapFactory.decodeStream(stream)
        } ?: return@AsyncFunction false
        val wm = WallpaperManager.getInstance(context)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
          wm.setBitmap(bitmap, null, true, WallpaperManager.FLAG_LOCK)
        } else {
          wm.setBitmap(bitmap)
        }
        true
      } catch (_: Exception) {
        false
      }
    }
  }

  private fun registerScreenOnReceiver() {
    if (screenOnReceiver != null) return
    val receiver = object : BroadcastReceiver() {
      override fun onReceive(ctx: Context?, intent: Intent?) {
        if (intent?.action == Intent.ACTION_SCREEN_ON) {
          val km = context.getSystemService(Context.KEYGUARD_SERVICE) as? KeyguardManager
          val locked = km?.isKeyguardLocked ?: false
          sendEvent("onScreenWoke", mapOf("isLocked" to locked))
        }
      }
    }
    try {
      context.registerReceiver(receiver, IntentFilter(Intent.ACTION_SCREEN_ON))
      screenOnReceiver = receiver
    } catch (_: Exception) {
      // Non-fatal
    }
  }

  private fun unregisterScreenOnReceiver() {
    val receiver = screenOnReceiver ?: return
    try {
      context.unregisterReceiver(receiver)
    } catch (_: Exception) {
      // Ignore
    }
    screenOnReceiver = null
  }
}
