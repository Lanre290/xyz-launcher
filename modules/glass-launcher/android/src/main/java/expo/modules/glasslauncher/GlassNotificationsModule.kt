package expo.modules.glasslauncher

import android.content.Context
import android.content.Intent
import android.media.session.PlaybackState
import android.provider.Settings
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class GlassNotificationsModule : Module() {
  private val context: Context
    get() = requireNotNull(appContext.reactContext) { "React context is not available" }

  override fun definition() = ModuleDefinition {
    Name("GlassNotifications")

    Events("onNotificationsChanged", "onMediaSessionChanged")

    OnStartObserving {
      GlassNotificationListenerService.onNotificationsUpdated = {
        sendEvent("onNotificationsChanged", mapOf("timestamp" to System.currentTimeMillis().toDouble()))
      }
      GlassNotificationListenerService.onMediaUpdated = {
        sendEvent("onMediaSessionChanged", mapOf("timestamp" to System.currentTimeMillis().toDouble()))
      }
    }

    OnStopObserving {
      GlassNotificationListenerService.onNotificationsUpdated = null
      GlassNotificationListenerService.onMediaUpdated = null
    }

    AsyncFunction("isNotificationAccessEnabled") {
      val enabledListeners = Settings.Secure.getString(
        context.contentResolver,
        "enabled_notification_listeners"
      ).orEmpty()
      enabledListeners.contains(context.packageName)
    }

    AsyncFunction("openNotificationAccessSettings") {
      val intent = Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS).apply {
        flags = Intent.FLAG_ACTIVITY_NEW_TASK
      }
      context.startActivity(intent)
      true
    }

    AsyncFunction("getActiveNotifications") {
      GlassNotificationListenerService.getInstance()?.readActiveNotifications() ?: emptyList<Map<String, Any>>()
    }

    AsyncFunction("getNotificationHistory") {
      GlassNotificationListenerService.getInstance()?.readNotificationHistory() ?: emptyList<Map<String, Any>>()
    }

    AsyncFunction("clearNotificationHistory") {
      GlassNotificationListenerService.getInstance()?.clearNotificationHistory()
      true
    }

    AsyncFunction("openAppNotificationSettings") { packageName: String ->
      try {
        val intent = Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).apply {
          putExtra(Settings.EXTRA_APP_PACKAGE, packageName)
          addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        }
        context.startActivity(intent)
        true
      } catch (_: Exception) {
        false
      }
    }

    AsyncFunction("dismissNotification") { key: String ->
      GlassNotificationListenerService.getInstance()?.dismissByKey(key) ?: false
    }

    AsyncFunction("dismissAllNotifications") {
      GlassNotificationListenerService.getInstance()?.dismissAll() ?: false
    }

    AsyncFunction("openNotification") { key: String ->
      GlassNotificationListenerService.getInstance()?.openByKey(key) ?: false
    }

    AsyncFunction("getActiveMediaSession") {
      GlassNotificationListenerService.getInstance()?.readActiveMediaSession()
    }

    AsyncFunction("mediaPlayPause") {
      val controller = GlassNotificationListenerService.getInstance()?.getActiveMediaController()
        ?: return@AsyncFunction false
      val isPlaying = controller.playbackState?.state == PlaybackState.STATE_PLAYING
      if (isPlaying) {
        controller.transportControls.pause()
      } else {
        controller.transportControls.play()
      }
      true
    }

    AsyncFunction("mediaNext") {
      val controller = GlassNotificationListenerService.getInstance()?.getActiveMediaController()
        ?: return@AsyncFunction false
      controller.transportControls.skipToNext()
      true
    }

    AsyncFunction("mediaPrevious") {
      val controller = GlassNotificationListenerService.getInstance()?.getActiveMediaController()
        ?: return@AsyncFunction false
      controller.transportControls.skipToPrevious()
      true
    }

    AsyncFunction("mediaSeekTo") { positionMs: Double ->
      val controller = GlassNotificationListenerService.getInstance()?.getActiveMediaController()
        ?: return@AsyncFunction false
      controller.transportControls.seekTo(positionMs.toLong().coerceAtLeast(0L))
      true
    }

    AsyncFunction("mediaCustomAction") { actionId: String ->
      GlassNotificationListenerService.getInstance()?.triggerCustomMediaAction(actionId) ?: false
    }
  }
}
