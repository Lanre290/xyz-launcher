package expo.modules.glasslauncher

import android.app.ActivityOptions
import android.app.Notification
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.media.MediaMetadata
import android.media.session.MediaController
import android.media.session.MediaSessionManager
import android.media.session.PlaybackState
import android.net.Uri
import android.os.Build
import android.service.notification.NotificationListenerService
import android.service.notification.StatusBarNotification
import java.io.File
import java.io.FileOutputStream
import java.lang.ref.WeakReference

/**
 * Real Android NotificationListenerService powering both:
 * 1. Project Glass Notification Center & Lock Cover cards
 * 2. Active MediaSessionManager playback metadata & controls
 */
class GlassNotificationListenerService : NotificationListenerService() {

  override fun onListenerConnected() {
    super.onListenerConnected()
    instanceRef = WeakReference(this)
    onNotificationsUpdated?.invoke()
    onMediaUpdated?.invoke()
  }

  override fun onListenerDisconnected() {
    super.onListenerDisconnected()
    if (instanceRef?.get() === this) {
      instanceRef = null
    }
  }

  override fun onNotificationPosted(sbn: StatusBarNotification?) {
    if (sbn != null) {
      recordNotificationHistory(sbn)
    }
    onNotificationsUpdated?.invoke()
    if (sbn?.notification?.category == Notification.CATEGORY_TRANSPORT) {
      onMediaUpdated?.invoke()
    }
  }

  override fun onNotificationRemoved(sbn: StatusBarNotification?) {
    onNotificationsUpdated?.invoke()
    if (sbn?.notification?.category == Notification.CATEGORY_TRANSPORT) {
      onMediaUpdated?.invoke()
    }
  }

  private fun recordNotificationHistory(sbn: StatusBarNotification) {
    val notification = sbn.notification ?: return
    if ((notification.flags and Notification.FLAG_GROUP_SUMMARY) != 0) return
    if (sbn.isOngoing) return
    val extras = notification.extras
    val title = extras?.getCharSequence(Notification.EXTRA_TITLE)?.toString()?.trim().orEmpty()
    val text = (extras?.getCharSequence(Notification.EXTRA_BIG_TEXT)
      ?: extras?.getCharSequence(Notification.EXTRA_TEXT))?.toString()?.trim().orEmpty()
    if (title.isEmpty() && text.isEmpty()) return

    val appName = try {
      val appInfo = packageManager.getApplicationInfo(sbn.packageName, 0)
      packageManager.getApplicationLabel(appInfo).toString()
    } catch (_: Exception) {
      sbn.packageName
    }

    val entry = mapOf<String, Any>(
      "key" to "${sbn.key}_${sbn.postTime}",
      "packageName" to sbn.packageName,
      "appName" to appName,
      "title" to title,
      "text" to text,
      "subText" to "",
      "postTime" to sbn.postTime.toDouble(),
      "groupKey" to (sbn.groupKey ?: sbn.packageName),
      "isClearable" to true,
      "isOngoing" to false,
      "category" to (notification.category ?: "")
    )
    synchronized(historyBuffer) {
      historyBuffer.removeAll {
        it["packageName"] == sbn.packageName &&
          it["title"] == title &&
          it["text"] == text
      }
      historyBuffer.add(0, entry)
      while (historyBuffer.size > 80) {
        historyBuffer.removeAt(historyBuffer.size - 1)
      }
    }
  }

  fun readNotificationHistory(): List<Map<String, Any>> {
    synchronized(historyBuffer) {
      return historyBuffer.toList()
    }
  }

  fun clearNotificationHistory() {
    synchronized(historyBuffer) {
      historyBuffer.clear()
    }
  }

  fun readActiveNotifications(): List<Map<String, Any>> {
    val list = try {
      activeNotifications ?: emptyArray()
    } catch (_: Exception) {
      emptyArray()
    }

    val pm = packageManager
    val results = ArrayList<Map<String, Any>>(list.size)

    for (sbn in list) {
      val notification = sbn.notification ?: continue
      // Skip group summary placeholders when child notifications exist
      if ((notification.flags and Notification.FLAG_GROUP_SUMMARY) != 0) continue

      val extras = notification.extras
      val title = extras?.getCharSequence(Notification.EXTRA_TITLE)?.toString()?.trim().orEmpty()
      val text = (extras?.getCharSequence(Notification.EXTRA_BIG_TEXT)
        ?: extras?.getCharSequence(Notification.EXTRA_TEXT))?.toString()?.trim().orEmpty()
      val subText = extras?.getCharSequence(Notification.EXTRA_SUB_TEXT)?.toString()?.trim().orEmpty()

      if (title.isEmpty() && text.isEmpty()) continue

      val appName = try {
        val appInfo = pm.getApplicationInfo(sbn.packageName, 0)
        pm.getApplicationLabel(appInfo).toString()
      } catch (_: Exception) {
        sbn.packageName
      }

      val usesChronometer = extras?.getBoolean(Notification.EXTRA_SHOW_CHRONOMETER, false) ?: false

      results.add(
        mapOf(
          "key" to sbn.key,
          "packageName" to sbn.packageName,
          "appName" to appName,
          "title" to title,
          "text" to text,
          "subText" to subText,
          "postTime" to sbn.postTime.toDouble(),
          "whenTime" to notification.`when`.toDouble(),
          "usesChronometer" to usesChronometer,
          "groupKey" to (sbn.groupKey ?: sbn.packageName),
          "isClearable" to sbn.isClearable,
          "isOngoing" to sbn.isOngoing,
          "category" to (notification.category ?: "")
        )
      )
    }

    results.sortByDescending { it["postTime"] as Double }
    return results
  }

  fun dismissByKey(key: String): Boolean {
    return try {
      cancelNotification(key)
      true
    } catch (_: Exception) {
      false
    }
  }

  fun dismissAll(): Boolean {
    return try {
      cancelAllNotifications()
      true
    } catch (_: Exception) {
      false
    }
  }

  fun openByKey(key: String): Boolean {
    val sbn = try {
      activeNotifications?.firstOrNull { it.key == key }
    } catch (_: Exception) {
      null
    } ?: return false

    val pending = sbn.notification?.contentIntent
    if (pending != null) {
      try {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
          val options = ActivityOptions.makeBasic()
            .setPendingIntentBackgroundActivityStartMode(
              ActivityOptions.MODE_BACKGROUND_ACTIVITY_START_ALLOWED
            )
            .toBundle()
          pending.send(this, 0, null, null, null, null, options)
        } else {
          pending.send()
        }
        return true
      } catch (_: Exception) {
        // Fall through to package launch fallback if PendingIntent expired/failed
      }
    }

    return try {
      val launchIntent = packageManager.getLaunchIntentForPackage(sbn.packageName)?.apply {
        addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_RESET_TASK_IF_NEEDED)
      }
      if (launchIntent != null) {
        startActivity(launchIntent)
        true
      } else {
        false
      }
    } catch (_: Exception) {
      false
    }
  }

  fun getActiveMediaController(): MediaController? {
    val msm = getSystemService(Context.MEDIA_SESSION_SERVICE) as? MediaSessionManager ?: return null
    val component = ComponentName(this, GlassNotificationListenerService::class.java)
    val controllers = try {
      msm.getActiveSessions(component)
    } catch (_: SecurityException) {
      emptyList()
    } catch (_: Exception) {
      emptyList()
    }

    return controllers.firstOrNull {
      it.playbackState?.state == PlaybackState.STATE_PLAYING
    } ?: controllers.firstOrNull()
  }

  fun readActiveMediaSession(): Map<String, Any>? {
    val controller = getActiveMediaController() ?: return null
    val meta = controller.metadata
    val playback = controller.playbackState

    val title = meta?.getString(MediaMetadata.METADATA_KEY_TITLE).orEmpty()
    val artist = (meta?.getString(MediaMetadata.METADATA_KEY_ARTIST)
      ?: meta?.getString(MediaMetadata.METADATA_KEY_ALBUM_ARTIST)).orEmpty()
    val album = meta?.getString(MediaMetadata.METADATA_KEY_ALBUM).orEmpty()
    val durationMs = meta?.getLong(MediaMetadata.METADATA_KEY_DURATION) ?: 0L
    val positionMs = playback?.position ?: 0L
    val isPlaying = playback?.state == PlaybackState.STATE_PLAYING

    val artworkUri = resolveArtworkUri(controller, meta, title, artist)

    val customActions = playback?.customActions?.map { ca ->
      mapOf(
        "action" to (ca.action ?: ""),
        "name" to (ca.name?.toString() ?: "")
      )
    }?.filter { (it["action"] as String).isNotEmpty() } ?: emptyList()

    return mapOf(
      "packageName" to controller.packageName,
      "title" to title,
      "artist" to artist,
      "album" to album,
      "durationMs" to durationMs.toDouble(),
      "positionMs" to positionMs.toDouble(),
      "isPlaying" to isPlaying,
      "artworkUri" to artworkUri,
      "customActions" to customActions
    )
  }

  fun triggerCustomMediaAction(actionId: String): Boolean {
    val controller = getActiveMediaController() ?: return false
    val match = controller.playbackState?.customActions?.firstOrNull { it.action == actionId }
    return try {
      if (match != null) {
        controller.transportControls.sendCustomAction(match, match.extras)
      } else {
        controller.transportControls.sendCustomAction(actionId, null)
      }
      true
    } catch (_: Exception) {
      false
    }
  }

  private fun resolveArtworkUri(
    controller: MediaController,
    meta: MediaMetadata?,
    title: String,
    artist: String
  ): String {
    val cacheKey = "${controller.packageName}_${title.hashCode()}_${artist.hashCode()}"

    // 1. Prefer high-resolution HTTPS artwork URLs (e.g. Spotify 640px+ / YouTube Music HD)
    val rawUri = meta?.getString(MediaMetadata.METADATA_KEY_ALBUM_ART_URI)
      ?: meta?.getString(MediaMetadata.METADATA_KEY_ART_URI)
      ?: meta?.getString(MediaMetadata.METADATA_KEY_DISPLAY_ICON_URI)
    if (!rawUri.isNullOrBlank() && (rawUri.startsWith("https://") || rawUri.startsWith("http://"))) {
      return rawUri
    }

    // 2. Direct MediaMetadata Bitmaps (Album Art -> Art -> Display Icon)
    val metaBitmap = meta?.getBitmap(MediaMetadata.METADATA_KEY_ALBUM_ART)
      ?: meta?.getBitmap(MediaMetadata.METADATA_KEY_ART)
      ?: meta?.getBitmap(MediaMetadata.METADATA_KEY_DISPLAY_ICON)
    if (metaBitmap != null && !metaBitmap.isRecycled && metaBitmap.width > 0 && metaBitmap.height > 0) {
      val cached = cacheArtworkBitmapAtomic(metaBitmap, cacheKey)
      if (cached.isNotEmpty()) return cached
    }

    // 3. Content URI fallback (decoded & atomically cached)
    if (!rawUri.isNullOrBlank()) {
      try {
        contentResolver.openInputStream(Uri.parse(rawUri))?.use { stream ->
          val decoded = BitmapFactory.decodeStream(stream)
          if (decoded != null && decoded.width > 0 && decoded.height > 0) {
            val cached = cacheArtworkBitmapAtomic(decoded, cacheKey)
            decoded.recycle()
            if (cached.isNotEmpty()) return cached
          }
        }
      } catch (_: Exception) {
        // Fall through to notification large icon
      }
    }

    // 4. Fallback: active media notification's large icon for this package
    try {
      val matchingNotif = activeNotifications?.firstOrNull {
        it.packageName == controller.packageName &&
          (it.notification?.category == Notification.CATEGORY_TRANSPORT ||
            it.notification?.getLargeIcon() != null)
      }
      val icon = matchingNotif?.notification?.getLargeIcon()
      val drawable = icon?.loadDrawable(this)
      if (drawable != null) {
        val w = drawable.intrinsicWidth.coerceIn(64, 1024)
        val h = drawable.intrinsicHeight.coerceIn(64, 1024)
        val bmp = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888)
        val canvas = Canvas(bmp)
        drawable.setBounds(0, 0, w, h)
        drawable.draw(canvas)
        val cached = cacheArtworkBitmapAtomic(bmp, "${cacheKey}_notif")
        bmp.recycle()
        if (cached.isNotEmpty()) return cached
      }
    } catch (_: Exception) {
      // Ignore fallback failures
    }

    return ""
  }

  /**
   * Writes PNG atomically via temp file + rename so React Native's Image decoder
   * NEVER reads a partially written file (eliminates half-loaded / clipped cover art).
   */
  private fun cacheArtworkBitmapAtomic(bitmap: Bitmap, key: String): String {
    return try {
      val dir = File(cacheDir, "glass_media_art").apply { if (!exists()) mkdirs() }
      val safeKey = key.replace(Regex("[^a-zA-Z0-9._-]"), "_")
      val finalFile = File(dir, "$safeKey.png")
      if (finalFile.exists() && finalFile.length() > 128L) {
        return "${Uri.fromFile(finalFile)}?v=${finalFile.lastModified()}"
      }
      val tempFile = File(dir, "$safeKey.${System.nanoTime()}.tmp")
      FileOutputStream(tempFile).use { out ->
        bitmap.compress(Bitmap.CompressFormat.PNG, 92, out)
        out.flush()
      }
      if (!tempFile.renameTo(finalFile)) {
        tempFile.copyTo(finalFile, overwrite = true)
        tempFile.delete()
      }
      "${Uri.fromFile(finalFile)}?v=${finalFile.lastModified()}"
    } catch (_: Exception) {
      ""
    }
  }

  companion object {
    private val historyBuffer = ArrayList<Map<String, Any>>()

    @Volatile
    var instanceRef: WeakReference<GlassNotificationListenerService>? = null

    @Volatile
    var onNotificationsUpdated: (() -> Unit)? = null

    @Volatile
    var onMediaUpdated: (() -> Unit)? = null

    fun getInstance(): GlassNotificationListenerService? = instanceRef?.get()
  }
}
