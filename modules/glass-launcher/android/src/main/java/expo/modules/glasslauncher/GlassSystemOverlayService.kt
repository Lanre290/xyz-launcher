package expo.modules.glasslauncher

import android.animation.ValueAnimator
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.Service
import android.bluetooth.BluetoothManager
import android.bluetooth.BluetoothProfile
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.ServiceInfo
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Outline
import android.graphics.Paint
import android.graphics.Path
import android.graphics.PixelFormat
import android.graphics.PorterDuff
import android.graphics.PorterDuffXfermode
import android.graphics.RectF
import android.graphics.SweepGradient
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.media.AudioDeviceInfo
import android.media.AudioManager
import android.media.session.PlaybackState
import android.net.Uri
import android.os.BatteryManager
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.provider.Settings
import android.text.TextUtils
import android.util.LruCache
import android.view.Gravity
import android.view.MotionEvent
import android.view.View
import android.view.ViewOutlineProvider
import android.view.WindowManager
import android.view.animation.DecelerateInterpolator
import android.view.animation.LinearInterpolator
import android.view.animation.OvershootInterpolator
import android.widget.FrameLayout
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.TextView
import java.io.File
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.Executors
import kotlin.math.abs
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt
import kotlin.math.sin

/**
 * System-wide Android WindowManager Overlay Service for xyz Launcher.
 *
 * Renders pixel-for-pixel native equivalents of:
 *  1. Dynamic Island (matching DynamicIslandPill.tsx: pure #000000 capsule,
 *     rounded HD https/file album art, 60fps 6-bar colorful spectrum waveform,
 *     detached dual-activity split bubble, inline interactive scrub bar, crisp
 *     Canvas vector icons, vertical/horizontal swipe switching & outside-tap collapse)
 *  2. MagSafe-style Charging Ring Popup (sweeping emerald ring + vector bolt)
 *  3. Draggable Edge Shortcuts Handle + Popup
 */
class GlassSystemOverlayService : Service() {

  private enum class ActivityKind {
    MEDIA,
    CALL,
    RECORDING,
    TIMER,
    BLUETOOTH,
    DND,
    SILENT,
    CHARGING,
    LOW_BATTERY
  }

  private data class OverlayActivity(
    val id: String,
    val kind: ActivityKind,
    val title: String,
    val subtitle: String,
    val accentHex: String,
    val packageName: String = "",
    val notificationKey: String = "",
    val artworkUri: String = "",
    val isPlaying: Boolean = false,
    val durationMs: Long = 0L,
    val positionMs: Long = 0L,
    val batteryPercent: Int = -1,
    val whenTime: Long = 0L
  )

  private enum class VectorIcon {
    PLAY,
    PAUSE,
    PREV,
    NEXT,
    AUDIO_OUT,
    MUSIC_NOTE,
    PHONE,
    PHONE_END,
    TIMER,
    MOON,
    BELL_OFF,
    HEADSET,
    BOLT,
    BATTERY_LOW
  }

  private lateinit var wm: WindowManager
  private val handler = Handler(Looper.getMainLooper())
  private val artExecutor = Executors.newSingleThreadExecutor()
  private val artCache = object : LruCache<String, Bitmap>(16) {}
  private val inFlightUris = HashSet<String>()

  // 1. Dynamic Island window & state
  private var islandContainer: FrameLayout? = null
  private var islandParams: WindowManager.LayoutParams? = null
  private var islandExpanded = false
  private var selectedIdx = 0
  private var activities: List<OverlayActivity> = emptyList()
  private var lastStructuralSignature = ""
  private var isScrubbingMedia = false
  private var liveMediaPosMs = 0L
  private var liveMediaDurMs = 0L
  private var optimisticMediaPlaying: Boolean? = null
  private var optimisticMediaUntilMs = 0L

  // Live tick views inside expanded/compact cards so 1s ticks NEVER rebuild the view hierarchy
  private var scrubLeftTimeTv: TextView? = null
  private var scrubRightTimeTv: TextView? = null
  private var scrubBarView: AppleScrubBarView? = null
  private var liveChronoTv: TextView? = null

  // 2. Charging Ring Popup window
  private var chargingContainer: FrameLayout? = null
  private var chargingParams: WindowManager.LayoutParams? = null
  private var chargingArcView: ChargingArcCanvasView? = null
  private var chargingPctText: TextView? = null
  private var chargingLabelText: TextView? = null
  private var chargingHideRunnable: Runnable? = null

  // 3. Edge Shortcuts Handle & Popup windows
  private var edgeHandleContainer: FrameLayout? = null
  private var edgeHandleParams: WindowManager.LayoutParams? = null
  private var edgePopupContainer: FrameLayout? = null
  private var edgePopupParams: WindowManager.LayoutParams? = null
  private var edgePopupOpen = false
  private var edgeSide: String = "right"
  private var pinnedPackages: List<String> = emptyList()

  private var batteryReceiver: BroadcastReceiver? = null
  private var prevChargingState: Boolean? = null
  private var latestBatteryPct: Int = -1
  private var latestIsCharging: Boolean = false
  private var latestIsWireless: Boolean = false

  private val pollRunnable = object : Runnable {
    override fun run() {
      if (!isLauncherForeground) {
        refreshIslandState()
      }
      handler.postDelayed(this, 1000L)
    }
  }

  override fun onBind(intent: Intent?): IBinder? = null

  override fun onCreate() {
    super.onCreate()
    wm = getSystemService(Context.WINDOW_SERVICE) as WindowManager
    instance = this
    isRunning = true

    startForegroundCompat()

    if (!Settings.canDrawOverlays(this)) {
      stopSelf()
      return
    }

    setupIslandWindow()
    setupChargingWindow()
    setupEdgeHandleWindow()
    registerBatteryReceiver()
    applyForegroundVisibility()

    handler.post(pollRunnable)
  }

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    intent?.getStringArrayListExtra(EXTRA_PINNED_PACKAGES)?.let {
      pinnedPackages = it
      if (edgePopupOpen) rebuildEdgePopupContent()
    }
    intent?.getStringExtra(EXTRA_EDGE_SIDE)?.let { nextSide ->
      if (nextSide != edgeSide) {
        edgeSide = nextSide
        updateEdgeHandleSide()
      }
    }
    applyForegroundVisibility()
    return START_STICKY
  }

  override fun onDestroy() {
    handler.removeCallbacksAndMessages(null)
    artExecutor.shutdownNow()
    unregisterBatteryReceiver()
    removeViewSafe(islandContainer)
    removeViewSafe(chargingContainer)
    removeViewSafe(edgeHandleContainer)
    removeViewSafe(edgePopupContainer)
    islandContainer = null
    chargingContainer = null
    edgeHandleContainer = null
    edgePopupContainer = null
    if (instance === this) instance = null
    isRunning = false
    super.onDestroy()
  }

  private fun dp(value: Float): Int =
    (value * resources.displayMetrics.density).roundToInt()

  private fun dpf(value: Float): Float =
    value * resources.displayMetrics.density

  private fun clipRounded(view: View, radiusPx: Int) {
    view.outlineProvider = object : ViewOutlineProvider() {
      override fun getOutline(v: View, outline: Outline) {
        outline.setRoundRect(0, 0, v.width, v.height, radiusPx.toFloat())
      }
    }
    view.clipToOutline = true
  }

  private fun formatMs(ms: Long): String {
    val totalSec = max(0L, ms / 1000L)
    val mins = totalSec / 60L
    val secs = totalSec % 60L
    return "$mins:${if (secs < 10L) "0" else ""}$secs"
  }

  private fun formatElapsed(whenTime: Long): String {
    if (whenTime <= 0L) return "0:00"
    val diffSec = max(0L, abs(System.currentTimeMillis() - whenTime) / 1000L)
    val mins = diffSec / 60L
    val secs = diffSec % 60L
    return "$mins:${if (secs < 10L) "0" else ""}$secs"
  }

  private fun startForegroundCompat() {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      val nm = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
      val channel = NotificationChannel(
        CHANNEL_ID,
        "xyz System Overlays",
        NotificationManager.IMPORTANCE_MIN
      ).apply {
        description = "Keeps Dynamic Island, Charging Ring, and Edge Panel active over other apps"
        setShowBadge(false)
      }
      nm.createNotificationChannel(channel)
    }

    val builder = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      Notification.Builder(this, CHANNEL_ID)
    } else {
      @Suppress("DEPRECATION")
      Notification.Builder(this)
    }
    val notification = builder
      .setContentTitle("xyz Overlays Active")
      .setContentText("Dynamic Island, Charging Ring & Edge Panel")
      .setSmallIcon(android.R.drawable.ic_media_play)
      .setOngoing(true)
      .build()

    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
      startForeground(
        NOTIFICATION_ID,
        notification,
        ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE
      )
    } else {
      startForeground(NOTIFICATION_ID, notification)
    }
  }

  private fun overlayType(): Int =
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY
    } else {
      @Suppress("DEPRECATION")
      WindowManager.LayoutParams.TYPE_PHONE
    }

  private fun computeIslandTopOffsetPx(): Int {
    val metrics = resources.displayMetrics
    val widthDp = metrics.widthPixels / metrics.density
    val isTablet = widthDp >= 600f
    val statusBarRes = resources.getIdentifier("status_bar_height", "dimen", "android")
    val statusBarPx = if (statusBarRes > 0) resources.getDimensionPixelSize(statusBarRes) else dp(28f)
    val pillHeightPx = dp(32f)

    if (isTablet) {
      return statusBarPx + dp(6f)
    }

    // Center the compact pill directly inside the physical camera cutout / status bar strip
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
      try {
        val cutout = wm.currentWindowMetrics.windowInsets.displayCutout
        val topRect = cutout?.boundingRects?.firstOrNull {
          it.bottom > 0 && it.top < metrics.heightPixels / 4
        }
        if (topRect != null) {
          val centerY = (topRect.top + topRect.bottom) / 2
          return (centerY - pillHeightPx / 2).coerceAtLeast(dp(2f))
        }
      } catch (_: Exception) {
      }
    }
    return ((statusBarPx - pillHeightPx) / 2).coerceAtLeast(dp(2f))
  }

  // ───────────────────────────────────────────────────────────────────────────
  // 1. SYSTEM-WIDE DYNAMIC ISLAND (EXACT MATCH TO DynamicIslandPill.tsx)
  // ───────────────────────────────────────────────────────────────────────────

  private fun islandWindowFlags(watchOutside: Boolean): Int {
    var flags = WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or
      WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN or
      WindowManager.LayoutParams.FLAG_LAYOUT_NO_LIMITS
    if (watchOutside) {
      flags = flags or WindowManager.LayoutParams.FLAG_WATCH_OUTSIDE_TOUCH
    }
    return flags
  }

  private fun setupIslandWindow() {
    val root = object : FrameLayout(this) {
      override fun onTouchEvent(event: MotionEvent?): Boolean {
        if (event?.actionMasked == MotionEvent.ACTION_OUTSIDE && islandExpanded) {
          setIslandExpandedState(false)
          return true
        }
        return super.onTouchEvent(event)
      }
    }
    // Give horizontal/bottom padding for elevation shadow, but ZERO top padding
    // so lp.y aligns the pill directly inside the camera cutout strip.
    root.clipChildren = false
    root.clipToPadding = false
    root.setPadding(dp(14f), 0, dp(14f), dp(16f))

    val lp = WindowManager.LayoutParams(
      WindowManager.LayoutParams.WRAP_CONTENT,
      WindowManager.LayoutParams.WRAP_CONTENT,
      overlayType(),
      islandWindowFlags(false),
      PixelFormat.TRANSLUCENT
    ).apply {
      gravity = Gravity.TOP or Gravity.CENTER_HORIZONTAL
      y = computeIslandTopOffsetPx()
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
        layoutInDisplayCutoutMode =
          WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_ALWAYS
      } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
        layoutInDisplayCutoutMode =
          WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES
      }
    }

    islandContainer = root
    islandParams = lp
    root.visibility = View.GONE
    try {
      wm.addView(root, lp)
    } catch (_: Exception) {
      islandContainer = null
    }
  }

  private fun setIslandExpandedState(expand: Boolean) {
    if (islandExpanded == expand) return
    islandExpanded = expand
    islandParams?.let { lp ->
      lp.flags = islandWindowFlags(expand)
      islandContainer?.let { root ->
        try {
          wm.updateViewLayout(root, lp)
        } catch (_: Exception) {
        }
      }
    }
    lastStructuralSignature = ""
    renderIslandView(animateMorph = true)
  }

  private fun stepIslandActivity(dir: Int, animateAxisY: Boolean = false) {
    if (activities.size <= 1) return
    selectedIdx = (selectedIdx + dir + activities.size) % activities.size
    lastStructuralSignature = ""
    renderIslandView(animateMorph = true, verticalFlickDir = if (animateAxisY) dir else 0)
  }

  private fun collectLiveActivities(): List<OverlayActivity> {
    val list = ArrayList<OverlayActivity>()
    val nls = GlassNotificationListenerService.getInstance()
    val notifs = nls?.readActiveNotifications() ?: emptyList()

    // 1. Active / Incoming Call
    val callNotif = notifs.firstOrNull { n ->
      val cat = (n["category"] as? String).orEmpty()
      val ongoing = (n["isOngoing"] as? Boolean) ?: false
      val pkg = (n["packageName"] as? String).orEmpty().lowercase()
      val title = (n["title"] as? String).orEmpty().lowercase()
      val text = (n["text"] as? String).orEmpty().lowercase()
      cat == "call" || (ongoing && (pkg.contains("dialer") || pkg.contains("incallui") ||
        title.contains("incoming call") || text.contains("ongoing call")))
    }
    if (callNotif != null) {
      list.add(
        OverlayActivity(
          id = "call:${callNotif["key"]}",
          kind = ActivityKind.CALL,
          title = (callNotif["title"] as? String).orEmpty().ifEmpty { "Active Call" },
          subtitle = (callNotif["text"] as? String).orEmpty().ifEmpty { "mobile" },
          accentHex = "#30D158",
          packageName = (callNotif["packageName"] as? String).orEmpty(),
          notificationKey = (callNotif["key"] as? String).orEmpty(),
          whenTime = ((callNotif["whenTime"] as? Number)?.toLong()) ?: System.currentTimeMillis()
        )
      )
    }

    // 2. Screen / Voice Recording
    val recNotif = notifs.firstOrNull { n ->
      val ongoing = (n["isOngoing"] as? Boolean) ?: false
      if (!ongoing || (callNotif != null && n["key"] == callNotif["key"])) return@firstOrNull false
      val hay = "${n["title"]} ${n["text"]} ${n["appName"]} ${n["packageName"]}".lowercase()
      hay.contains("screen record") || hay.contains("recording screen") ||
        hay.contains("voice record") || hay.contains("recorder")
    }
    if (recNotif != null) {
      list.add(
        OverlayActivity(
          id = "rec:${recNotif["key"]}",
          kind = ActivityKind.RECORDING,
          title = (recNotif["title"] as? String).orEmpty().ifEmpty { "Screen Recording" },
          subtitle = "Recording",
          accentHex = "#FF453A",
          packageName = (recNotif["packageName"] as? String).orEmpty(),
          notificationKey = (recNotif["key"] as? String).orEmpty(),
          whenTime = ((recNotif["whenTime"] as? Number)?.toLong()
            ?: (recNotif["postTime"] as? Number)?.toLong()) ?: System.currentTimeMillis()
        )
      )
    }

    // 3. System Timer / Stopwatch
    val timerNotif = notifs.firstOrNull { n ->
      val ongoing = (n["isOngoing"] as? Boolean) ?: false
      if (!ongoing) return@firstOrNull false
      if (callNotif != null && n["key"] == callNotif["key"]) return@firstOrNull false
      if (recNotif != null && n["key"] == recNotif["key"]) return@firstOrNull false
      val cat = (n["category"] as? String).orEmpty()
      val hay = "${n["packageName"]} ${n["title"]} ${n["text"]}".lowercase()
      cat == "alarm" || hay.contains("timer") || hay.contains("stopwatch")
    }
    if (timerNotif != null) {
      list.add(
        OverlayActivity(
          id = "timer:${timerNotif["key"]}",
          kind = ActivityKind.TIMER,
          title = (timerNotif["title"] as? String).orEmpty().ifEmpty { "Timer" },
          subtitle = (timerNotif["text"] as? String).orEmpty(),
          accentHex = "#FF9F0A",
          packageName = (timerNotif["packageName"] as? String).orEmpty(),
          notificationKey = (timerNotif["key"] as? String).orEmpty(),
          whenTime = ((timerNotif["whenTime"] as? Number)?.toLong()) ?: 0L
        )
      )
    }

    // 4. Now Playing Media
    val media = nls?.readActiveMediaSession()
    val mTitle = (media?.get("title") as? String).orEmpty()
    val mArtist = (media?.get("artist") as? String).orEmpty()
    if (mTitle.isNotEmpty() || mArtist.isNotEmpty()) {
      val artUri = (media?.get("artworkUri") as? String).orEmpty()
      if (artUri.isNotEmpty()) {
        ensureArtworkCachedAsync(artUri)
      }
      val pos = ((media?.get("positionMs") as? Number)?.toLong()) ?: 0L
      val dur = ((media?.get("durationMs") as? Number)?.toLong()) ?: 0L
      val rawPlaying = (media?.get("isPlaying") as? Boolean) ?: false
      val hold = optimisticMediaPlaying
      val effectivePlaying = if (hold != null && System.currentTimeMillis() < optimisticMediaUntilMs) {
        if (rawPlaying == hold) {
          optimisticMediaPlaying = null
          rawPlaying
        } else {
          hold
        }
      } else {
        optimisticMediaPlaying = null
        rawPlaying
      }
      list.add(
        OverlayActivity(
          id = "media:${media?.get("packageName")}",
          kind = ActivityKind.MEDIA,
          title = mTitle.ifEmpty { "Now Playing" },
          subtitle = mArtist.ifEmpty { (media?.get("album") as? String).orEmpty().ifEmpty { "Media" } },
          accentHex = "#FF6B9D",
          packageName = (media?.get("packageName") as? String).orEmpty(),
          artworkUri = artUri,
          isPlaying = effectivePlaying,
          durationMs = dur,
          positionMs = pos
        )
      )
    }

    // 5. Connected Bluetooth Audio Accessory
    val btName = resolveConnectedBluetoothAudioName()
    if (btName.isNotEmpty()) {
      list.add(
        OverlayActivity(
          id = "bt:$btName",
          kind = ActivityKind.BLUETOOTH,
          title = "Connected",
          subtitle = btName,
          accentHex = "#30D158",
          batteryPercent = resolveConnectedBluetoothBattery()
        )
      )
    }

    // 6. Do Not Disturb / Silent Mode
    val nm = getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager
    val dndOn = nm != null && nm.currentInterruptionFilter != NotificationManager.INTERRUPTION_FILTER_ALL
    if (dndOn) {
      list.add(
        OverlayActivity(
          id = "dnd",
          kind = ActivityKind.DND,
          title = "Do Not Disturb",
          subtitle = "On",
          accentHex = "#818CF8"
        )
      )
    } else {
      val am = getSystemService(Context.AUDIO_SERVICE) as? AudioManager
      if (am?.ringerMode == AudioManager.RINGER_MODE_SILENT) {
        list.add(
          OverlayActivity(
            id = "silent",
            kind = ActivityKind.SILENT,
            title = "Silent",
            subtitle = "Ringer muted",
            accentHex = "#FF453A"
          )
        )
      }
    }

    // 7. Low Battery (<= 20%) or Persistent Charging
    if (!latestIsCharging && latestBatteryPct in 1..20) {
      list.add(
        OverlayActivity(
          id = "low-batt",
          kind = ActivityKind.LOW_BATTERY,
          title = "Low Battery",
          subtitle = "$latestBatteryPct%",
          accentHex = "#FF453A",
          batteryPercent = latestBatteryPct
        )
      )
    } else if (latestIsCharging) {
      list.add(
        OverlayActivity(
          id = "charging",
          kind = ActivityKind.CHARGING,
          title = if (latestIsWireless) "Wireless Charging" else "Charging",
          subtitle = if (latestBatteryPct >= 0) "$latestBatteryPct%" else "Connected",
          accentHex = "#30D158",
          batteryPercent = latestBatteryPct
        )
      )
    }

    return list
  }

  private fun resolveConnectedBluetoothAudioName(): String {
    val am = getSystemService(Context.AUDIO_SERVICE) as? AudioManager ?: return ""
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
      try {
        val btDevice = am.getDevices(AudioManager.GET_DEVICES_OUTPUTS).firstOrNull { d ->
          d.type == AudioDeviceInfo.TYPE_BLUETOOTH_A2DP ||
            d.type == AudioDeviceInfo.TYPE_BLUETOOTH_SCO ||
            (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S && d.type == AudioDeviceInfo.TYPE_BLE_HEADSET)
        }
        val name = btDevice?.productName?.toString()?.trim().orEmpty()
        if (name.isNotEmpty() && !name.equals(Build.MODEL, ignoreCase = true)) {
          return name
        }
      } catch (_: Exception) {
      }
    }
    return ""
  }

  private fun resolveConnectedBluetoothBattery(): Int {
    return try {
      val bm = getSystemService(Context.BLUETOOTH_SERVICE) as? BluetoothManager ?: return -1
      val devices = bm.getConnectedDevices(BluetoothProfile.GATT) +
        (bm.adapter?.bondedDevices?.toList() ?: emptyList())
      for (dev in devices) {
        val m = dev.javaClass.getMethod("getBatteryLevel")
        val lvl = (m.invoke(dev) as? Int) ?: -1
        if (lvl in 0..100) return lvl
      }
      -1
    } catch (_: Exception) {
      -1
    }
  }

  private fun ensureArtworkCachedAsync(uri: String) {
    if (uri.isEmpty() || artCache.get(uri) != null) return
    synchronized(inFlightUris) {
      if (inFlightUris.contains(uri)) return
      inFlightUris.add(uri)
    }
    artExecutor.execute {
      var decoded: Bitmap? = null
      try {
        if (uri.startsWith("http://") || uri.startsWith("https://")) {
          val conn = (URL(uri).openConnection() as HttpURLConnection).apply {
            connectTimeout = 4500
            readTimeout = 4500
            doInput = true
            connect()
          }
          conn.inputStream.use { stream ->
            decoded = BitmapFactory.decodeStream(stream)
          }
          conn.disconnect()
        } else if (uri.startsWith("file://")) {
          val cleanPath = Uri.parse(uri).path
          if (cleanPath != null && File(cleanPath).exists()) {
            decoded = BitmapFactory.decodeFile(cleanPath)
          }
        }
      } catch (_: Exception) {
      } finally {
        synchronized(inFlightUris) {
          inFlightUris.remove(uri)
        }
      }

      val bmp = decoded
      if (bmp != null) {
        artCache.put(uri, bmp)
        handler.post {
          if (!isLauncherForeground) {
            lastStructuralSignature = ""
            renderIslandView(animateMorph = false)
          }
        }
      }
    }
  }

  private fun refreshIslandState() {
    val container = islandContainer ?: return
    if (isLauncherForeground) {
      container.visibility = View.GONE
      return
    }

    val nextList = collectLiveActivities()
    activities = nextList
    if (nextList.isEmpty()) {
      islandExpanded = false
      container.visibility = View.GONE
      lastStructuralSignature = ""
      return
    }

    if (selectedIdx >= nextList.size) {
      selectedIdx = 0
    }
    val active = nextList[selectedIdx]
    val secondary = if (!islandExpanded && nextList.size > 1) {
      nextList[(selectedIdx + 1) % nextList.size]
    } else {
      null
    }

    if (active.kind == ActivityKind.MEDIA && !isScrubbingMedia) {
      liveMediaPosMs = active.positionMs
      liveMediaDurMs = active.durationMs
    }

    if (container.visibility != View.VISIBLE) {
      container.visibility = View.VISIBLE
    }

    val hasArtBmp = active.artworkUri.isNotEmpty() && artCache.get(active.artworkUri) != null
    val secHasArt = secondary?.artworkUri?.isNotEmpty() == true && artCache.get(secondary.artworkUri) != null
    val sig = "${islandExpanded}|${selectedIdx}|${nextList.size}|${active.id}|${active.title}|" +
      "${active.subtitle}|${active.isPlaying}|${active.batteryPercent}|$hasArtBmp|${secondary?.id}|$secHasArt"

    if (sig != lastStructuralSignature || container.childCount == 0) {
      lastStructuralSignature = sig
      renderIslandView(animateMorph = false)
    } else {
      // Lightweight 1s live tick for scrubber & chronometers (zero layout flicker!)
      updateLiveTickViews(active)
    }
  }

  private fun updateLiveTickViews(active: OverlayActivity) {
    if (active.kind == ActivityKind.MEDIA && liveMediaDurMs > 0L && !isScrubbingMedia) {
      scrubLeftTimeTv?.text = formatMs(liveMediaPosMs)
      scrubRightTimeTv?.text = "-${formatMs(max(0L, liveMediaDurMs - liveMediaPosMs))}"
      scrubBarView?.setProgress((liveMediaPosMs.toFloat() / liveMediaDurMs.toFloat()).coerceIn(0f, 1f))
    } else if (active.kind == ActivityKind.CALL || active.kind == ActivityKind.RECORDING) {
      val elapsed = formatElapsed(active.whenTime)
      liveChronoTv?.text = if (islandExpanded && active.kind == ActivityKind.CALL) {
        "mobile · $elapsed"
      } else {
        elapsed
      }
    }
  }

  private fun getCompactWidthDp(kind: ActivityKind): Float = when (kind) {
    ActivityKind.MEDIA -> 178f
    ActivityKind.LOW_BATTERY,
    ActivityKind.DND,
    ActivityKind.BLUETOOTH,
    ActivityKind.RECORDING -> 222f
    else -> 204f
  }

  private fun getExpandedMetricsDp(kind: ActivityKind, hasScrub: Boolean): Triple<Float, Float, Float> =
    when (kind) {
      ActivityKind.MEDIA -> Triple(344f, if (hasScrub) 190f else 158f, 38f)
      ActivityKind.TIMER -> Triple(344f, 92f, 46f)
      ActivityKind.CALL -> Triple(344f, 88f, 44f)
      ActivityKind.RECORDING -> Triple(344f, 84f, 42f)
      ActivityKind.BLUETOOTH -> Triple(344f, 84f, 42f)
      ActivityKind.DND,
      ActivityKind.CHARGING,
      ActivityKind.LOW_BATTERY -> Triple(344f, 76f, 38f)
      ActivityKind.SILENT -> Triple(280f, 64f, 32f)
    }

  private fun vectorForKind(kind: ActivityKind): VectorIcon = when (kind) {
    ActivityKind.MEDIA -> VectorIcon.MUSIC_NOTE
    ActivityKind.CALL -> VectorIcon.PHONE
    ActivityKind.RECORDING -> VectorIcon.TIMER
    ActivityKind.TIMER -> VectorIcon.TIMER
    ActivityKind.BLUETOOTH -> VectorIcon.HEADSET
    ActivityKind.DND -> VectorIcon.MOON
    ActivityKind.SILENT -> VectorIcon.BELL_OFF
    ActivityKind.CHARGING -> VectorIcon.BOLT
    ActivityKind.LOW_BATTERY -> VectorIcon.BATTERY_LOW
  }

  private fun attachSwipeAndTapGesture(
    target: View,
    allowHorizontal: Boolean,
    allowVertical: Boolean,
    onTap: (() -> Unit)?
  ) {
    var downX = 0f
    var downY = 0f
    var moved = false
    val slop = dpf(10f)
    val trigger = dpf(20f)

    target.setOnTouchListener { v, ev ->
      when (ev.actionMasked) {
        MotionEvent.ACTION_DOWN -> {
          downX = ev.rawX
          downY = ev.rawY
          moved = false
          true
        }
        MotionEvent.ACTION_MOVE -> {
          val dx = ev.rawX - downX
          val dy = ev.rawY - downY
          if (abs(dx) > slop || abs(dy) > slop) {
            moved = true
            if (allowVertical && abs(dy) >= abs(dx) && activities.size > 1) {
              v.translationY = (dy * 0.35f).coerceIn(-dpf(18f), dpf(18f))
              v.translationX = 0f
            } else if (allowHorizontal && abs(dx) > abs(dy) && activities.size > 1) {
              v.translationX = (dx * 0.38f).coerceIn(-dpf(20f), dpf(20f))
              v.translationY = 0f
            }
          }
          true
        }
        MotionEvent.ACTION_UP, MotionEvent.ACTION_CANCEL -> {
          val dx = ev.rawX - downX
          val dy = ev.rawY - downY
          v.animate().translationX(0f).translationY(0f).setDuration(180L).start()
          if (!moved && ev.actionMasked == MotionEvent.ACTION_UP) {
            onTap?.invoke()
          } else if (activities.size > 1) {
            if (allowVertical && abs(dy) >= abs(dx) && abs(dy) > trigger) {
              stepIslandActivity(if (dy < 0) 1 else -1, animateAxisY = true)
            } else if (allowHorizontal && abs(dx) > abs(dy) && abs(dx) > trigger) {
              stepIslandActivity(if (dx < 0) 1 else -1, animateAxisY = false)
            }
          }
          true
        }
        else -> false
      }
    }
  }

  private fun renderIslandView(animateMorph: Boolean, verticalFlickDir: Int = 0) {
    val container = islandContainer ?: return
    if (activities.isEmpty()) return
    val active = activities[selectedIdx.coerceIn(0, activities.lastIndex)]
    val secondary = if (!islandExpanded && activities.size > 1) {
      activities[(selectedIdx + 1) % activities.size]
    } else {
      null
    }

    scrubLeftTimeTv = null
    scrubRightTimeTv = null
    scrubBarView = null
    liveChronoTv = null
    container.removeAllViews()

    val outerRow = LinearLayout(this).apply {
      orientation = LinearLayout.HORIZONTAL
      gravity = Gravity.CENTER
      clipChildren = false
      clipToPadding = false
    }

    if (!islandExpanded) {
      val wPx = dp(getCompactWidthDp(active.kind))
      val hPx = dp(32f)
      val rPx = dp(18f)

      val pill = FrameLayout(this).apply {
        background = GradientDrawable().apply {
          setColor(Color.BLACK)
          cornerRadius = rPx.toFloat()
          setStroke(max(1, dp(0.75f)), Color.argb(36, 255, 255, 255))
        }
        elevation = dpf(12f)
        layoutParams = LinearLayout.LayoutParams(wPx, hPx)
      }
      clipRounded(pill, rPx)
      pill.addView(buildCompactContent(active))

      attachSwipeAndTapGesture(
        pill,
        allowHorizontal = true,
        allowVertical = true,
        onTap = { setIslandExpandedState(true) }
      )
      outerRow.addView(pill)

      // Detached Circular Split Bubble (32dp x 32dp) right next to compact pill!
      if (secondary != null) {
        val bubbleSize = dp(32f)
        val bubble = FrameLayout(this).apply {
          background = GradientDrawable().apply {
            setColor(Color.BLACK)
            cornerRadius = (bubbleSize / 2f)
            setStroke(max(1, dp(0.75f)), Color.argb(36, 255, 255, 255))
          }
          elevation = dpf(10f)
          layoutParams = LinearLayout.LayoutParams(bubbleSize, bubbleSize).apply {
            marginStart = dp(8f)
          }
          setOnClickListener { stepIslandActivity(1, animateAxisY = false) }
        }
        clipRounded(bubble, bubbleSize / 2)

        if (secondary.kind == ActivityKind.MEDIA && secondary.artworkUri.isNotEmpty() &&
          artCache.get(secondary.artworkUri) != null
        ) {
          bubble.addView(
            createArtView(secondary.artworkUri, dp(24f), dp(12f)).apply {
              layoutParams = FrameLayout.LayoutParams(dp(24f), dp(24f), Gravity.CENTER)
            }
          )
        } else {
          bubble.addView(
            AppleVectorIconView(
              this,
              vectorForKind(secondary.kind),
              Color.parseColor(secondary.accentHex)
            ).apply {
              layoutParams = FrameLayout.LayoutParams(dp(16f), dp(16f), Gravity.CENTER)
            }
          )
        }
        outerRow.addView(bubble)
      }
    } else {
      val hasScrub = active.kind == ActivityKind.MEDIA && active.durationMs > 0L
      val (wDp, hDp, rDp) = getExpandedMetricsDp(active.kind, hasScrub)
      val wPx = dp(wDp)
      val hPx = dp(hDp)
      val rPx = dp(rDp)

      val card = FrameLayout(this).apply {
        background = GradientDrawable().apply {
          setColor(Color.BLACK)
          cornerRadius = rPx.toFloat()
          setStroke(max(1, dp(0.75f)), Color.argb(36, 255, 255, 255))
        }
        elevation = dpf(18f)
        layoutParams = LinearLayout.LayoutParams(wPx, hPx)
      }
      clipRounded(card, rPx)
      card.addView(buildExpandedContent(active, hasScrub))

      // Vertical dot rail on right edge when 2+ activities are active
      if (activities.size > 1) {
        val rail = LinearLayout(this).apply {
          orientation = LinearLayout.VERTICAL
          gravity = Gravity.CENTER
          layoutParams = FrameLayout.LayoutParams(
            FrameLayout.LayoutParams.WRAP_CONTENT,
            FrameLayout.LayoutParams.MATCH_PARENT,
            Gravity.END or Gravity.CENTER_VERTICAL
          ).apply {
            marginEnd = dp(6f)
          }
        }
        activities.forEachIndexed { idx, _ ->
          val isCurrent = idx == selectedIdx
          rail.addView(View(this).apply {
            background = GradientDrawable().apply {
              setColor(
                if (isCurrent) Color.argb(225, 255, 255, 255)
                else Color.argb(72, 255, 255, 255)
              )
              cornerRadius = dpf(2f)
            }
            layoutParams = LinearLayout.LayoutParams(
              dp(3.5f),
              dp(if (isCurrent) 9f else 3.5f)
            ).apply {
              topMargin = dp(2f)
              bottomMargin = dp(2f)
            }
          })
        }
        card.addView(rail)

        // Attach vertical swipe up/down switcher to expanded card background
        attachSwipeAndTapGesture(
          card,
          allowHorizontal = false,
          allowVertical = true,
          onTap = null
        )
      }

      outerRow.addView(card)
    }

    container.addView(outerRow)

    if (animateMorph) {
      outerRow.scaleX = if (islandExpanded) 0.88f else 0.94f
      outerRow.scaleY = if (islandExpanded) 0.82f else 0.94f
      outerRow.alpha = 0.78f
      if (verticalFlickDir != 0) {
        outerRow.translationY = -verticalFlickDir * dpf(14f)
      }
      outerRow.animate()
        .scaleX(1f)
        .scaleY(1f)
        .alpha(1f)
        .translationY(0f)
        .setDuration(240L)
        .setInterpolator(OvershootInterpolator(1.08f))
        .start()
    }
  }

  private fun buildCompactContent(active: OverlayActivity): View {
    val row = LinearLayout(this).apply {
      orientation = LinearLayout.HORIZONTAL
      gravity = Gravity.CENTER_VERTICAL
      setPadding(dp(11f), 0, dp(11f), 0)
      layoutParams = FrameLayout.LayoutParams(
        FrameLayout.LayoutParams.MATCH_PARENT,
        FrameLayout.LayoutParams.MATCH_PARENT
      )
    }

    when (active.kind) {
      ActivityKind.MEDIA -> {
        // Exact Apple compact music pill: 22dp rounded album art on left + 6-bar live waveform on right!
        row.addView(createArtView(active.artworkUri, dp(22f), dp(6f)))
        row.addView(View(this).apply {
          layoutParams = LinearLayout.LayoutParams(0, 1, 1f)
        })
        row.addView(
          SpectrumWaveformView(this, active.isPlaying, "music", compact = true).apply {
            layoutParams = LinearLayout.LayoutParams(dp(26f), dp(16f))
          }
        )
      }

      ActivityKind.CALL -> {
        row.addView(
          AppleVectorIconView(this, VectorIcon.PHONE, Color.parseColor("#30D158")).apply {
            layoutParams = LinearLayout.LayoutParams(dp(14f), dp(14f))
          }
        )
        val tv = createMetricText(formatElapsed(active.whenTime), "#30D158").apply {
          layoutParams = LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f).apply {
            marginStart = dp(7f)
          }
        }
        liveChronoTv = tv
        row.addView(tv)
        row.addView(
          SpectrumWaveformView(this, true, "call", compact = true).apply {
            layoutParams = LinearLayout.LayoutParams(dp(26f), dp(16f))
          }
        )
      }

      ActivityKind.RECORDING -> {
        row.addView(createRecordingConcentricDot())
        val tv = createMetricText(formatElapsed(active.whenTime), "#FF453A").apply {
          layoutParams = LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f).apply {
            marginStart = dp(7f)
          }
        }
        liveChronoTv = tv
        row.addView(tv)
        row.addView(
          SpectrumWaveformView(this, true, "recording", compact = true).apply {
            layoutParams = LinearLayout.LayoutParams(dp(26f), dp(16f))
          }
        )
      }

      ActivityKind.TIMER -> {
        val badge = FrameLayout(this).apply {
          background = GradientDrawable().apply {
            shape = GradientDrawable.OVAL
            setColor(Color.argb(52, 255, 159, 10))
          }
          layoutParams = LinearLayout.LayoutParams(dp(22f), dp(22f))
        }
        badge.addView(
          AppleVectorIconView(this, VectorIcon.TIMER, Color.parseColor("#FF9F0A")).apply {
            layoutParams = FrameLayout.LayoutParams(dp(13f), dp(13f), Gravity.CENTER)
          }
        )
        row.addView(badge)
        row.addView(View(this).apply { layoutParams = LinearLayout.LayoutParams(0, 1, 1f) })
        row.addView(createMetricText(active.subtitle.ifEmpty { "Timer" }, "#FF9F0A"))
      }

      ActivityKind.DND -> {
        val moonCircle = FrameLayout(this).apply {
          background = GradientDrawable().apply {
            shape = GradientDrawable.OVAL
            setColor(Color.WHITE)
          }
          layoutParams = LinearLayout.LayoutParams(dp(20f), dp(20f))
        }
        moonCircle.addView(
          AppleVectorIconView(this, VectorIcon.MOON, Color.parseColor("#6366F1")).apply {
            layoutParams = FrameLayout.LayoutParams(dp(12f), dp(12f), Gravity.CENTER)
          }
        )
        row.addView(moonCircle)
        row.addView(createCompactLabel("Do Not Disturb").apply {
          layoutParams = LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f).apply {
            marginStart = dp(7f)
          }
        })
        row.addView(createMetricText("On", "#818CF8"))
      }

      ActivityKind.SILENT -> {
        val bellPill = FrameLayout(this).apply {
          background = GradientDrawable().apply {
            setColor(Color.parseColor("#FF453A"))
            cornerRadius = dpf(11f)
          }
          layoutParams = LinearLayout.LayoutParams(dp(34f), dp(22f))
        }
        bellPill.addView(
          AppleVectorIconView(this, VectorIcon.BELL_OFF, Color.WHITE).apply {
            layoutParams = FrameLayout.LayoutParams(dp(12f), dp(12f), Gravity.CENTER)
          }
        )
        row.addView(bellPill)
        row.addView(View(this).apply { layoutParams = LinearLayout.LayoutParams(0, 1, 1f) })
        row.addView(createMetricText("Silent", "#FF453A"))
      }

      ActivityKind.BLUETOOTH -> {
        row.addView(
          AppleVectorIconView(this, VectorIcon.HEADSET, Color.WHITE).apply {
            layoutParams = LinearLayout.LayoutParams(dp(15f), dp(15f))
          }
        )
        row.addView(createCompactLabel(active.subtitle).apply {
          layoutParams = LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f).apply {
            marginStart = dp(7f)
            marginEnd = dp(6f)
          }
        })
        if (active.batteryPercent >= 0) {
          row.addView(createBtRingBadge(active.batteryPercent, compact = true))
        }
      }

      ActivityKind.LOW_BATTERY, ActivityKind.CHARGING -> {
        val isLow = active.kind == ActivityKind.LOW_BATTERY
        val hex = if (isLow) "#FF453A" else "#30D158"
        if (!isLow) {
          row.addView(
            AppleVectorIconView(this, VectorIcon.BOLT, Color.parseColor(hex)).apply {
              layoutParams = LinearLayout.LayoutParams(dp(13f), dp(13f)).apply {
                marginEnd = dp(5f)
              }
            }
          )
        }
        row.addView(createCompactLabel(if (isLow) "Low Battery" else "Charging").apply {
          layoutParams = LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f)
        })
        val pct = if (active.batteryPercent >= 0) active.batteryPercent else if (isLow) 15 else 80
        row.addView(createMetricText("$pct%", hex).apply {
          layoutParams = LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.WRAP_CONTENT,
            LinearLayout.LayoutParams.WRAP_CONTENT
          ).apply { marginEnd = dp(6f) }
        })
        row.addView(
          AppleBatteryGaugeView(this, pct, Color.parseColor(hex)).apply {
            layoutParams = LinearLayout.LayoutParams(dp(29f), dp(13f))
          }
        )
      }
    }

    return row
  }

  private fun buildExpandedContent(active: OverlayActivity, hasScrub: Boolean): View {
    if (active.kind == ActivityKind.MEDIA) {
      // Exact Apple "Glow / Echo" Media Expanded Card (344 x 190, radius 38)
      val col = LinearLayout(this).apply {
        orientation = LinearLayout.VERTICAL
        setPadding(dp(20f), dp(16f), dp(20f), dp(16f))
        layoutParams = FrameLayout.LayoutParams(
          FrameLayout.LayoutParams.MATCH_PARENT,
          FrameLayout.LayoutParams.MATCH_PARENT
        )
      }

      // 1. Top Row: 52dp rounded-13dp HD Album Art + Bold Title & Grey Artist + 6-Bar Spectrum
      val topRow = LinearLayout(this).apply {
        orientation = LinearLayout.HORIZONTAL
        gravity = Gravity.CENTER_VERTICAL
      }

      val identityRow = LinearLayout(this).apply {
        orientation = LinearLayout.HORIZONTAL
        gravity = Gravity.CENTER_VERTICAL
        layoutParams = LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f).apply {
          marginEnd = dp(12f)
        }
        setOnClickListener {
          setIslandExpandedState(false)
          if (active.packageName.isNotEmpty()) {
            launchPackageSafe(active.packageName)
          }
        }
      }
      identityRow.addView(createArtView(active.artworkUri, dp(52f), dp(13f)))

      val textCol = LinearLayout(this).apply {
        orientation = LinearLayout.VERTICAL
        layoutParams = LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f).apply {
          marginStart = dp(13f)
        }
      }
      textCol.addView(TextView(this).apply {
        text = active.title
        setTextColor(Color.WHITE)
        textSize = 16f
        typeface = Typeface.create("sans-serif", Typeface.BOLD)
        letterSpacing = -0.02f
        maxLines = 1
        ellipsize = TextUtils.TruncateAt.END
      })
      textCol.addView(TextView(this).apply {
        text = active.subtitle
        setTextColor(Color.argb(143, 255, 255, 255))
        textSize = 13.5f
        typeface = Typeface.create("sans-serif-medium", Typeface.NORMAL)
        maxLines = 1
        ellipsize = TextUtils.TruncateAt.END
        setPadding(0, dp(2f), 0, 0)
      })
      identityRow.addView(textCol)
      topRow.addView(identityRow)

      topRow.addView(
        SpectrumWaveformView(this, active.isPlaying, "music", compact = false).apply {
          layoutParams = LinearLayout.LayoutParams(dp(30f), dp(22f))
        }
      )
      col.addView(topRow)

      col.addView(View(this).apply { layoutParams = LinearLayout.LayoutParams(1, 0, 1f) })

      // 2. Middle Row: Inline Apple Scrubber (1:20 ━━━━━━ -2:15)
      if (hasScrub) {
        val scrubRow = LinearLayout(this).apply {
          orientation = LinearLayout.HORIZONTAL
          gravity = Gravity.CENTER_VERTICAL
        }
        val leftTv = TextView(this).apply {
          text = formatMs(liveMediaPosMs)
          setTextColor(Color.argb(135, 255, 255, 255))
          textSize = 11f
          typeface = Typeface.create("sans-serif-medium", Typeface.NORMAL)
          minWidth = dp(32f)
        }
        val rightTv = TextView(this).apply {
          text = "-${formatMs(max(0L, liveMediaDurMs - liveMediaPosMs))}"
          setTextColor(Color.argb(135, 255, 255, 255))
          textSize = 11f
          typeface = Typeface.create("sans-serif-medium", Typeface.NORMAL)
          gravity = Gravity.END
          minWidth = dp(34f)
        }
        val initProgress = if (liveMediaDurMs > 0L) {
          (liveMediaPosMs.toFloat() / liveMediaDurMs.toFloat()).coerceIn(0f, 1f)
        } else 0f

        val bar = AppleScrubBarView(this, initProgress) { ratio, commit ->
          isScrubbingMedia = !commit
          val targetMs = (ratio * liveMediaDurMs.toFloat()).toLong().coerceIn(0L, liveMediaDurMs)
          liveMediaPosMs = targetMs
          leftTv.text = formatMs(targetMs)
          rightTv.text = "-${formatMs(max(0L, liveMediaDurMs - targetMs))}"
          if (commit) {
            GlassNotificationListenerService.getInstance()
              ?.getActiveMediaController()
              ?.transportControls
              ?.seekTo(targetMs)
          }
        }.apply {
          layoutParams = LinearLayout.LayoutParams(0, dp(22f), 1f).apply {
            marginStart = dp(10f)
            marginEnd = dp(10f)
          }
        }

        scrubLeftTimeTv = leftTv
        scrubRightTimeTv = rightTv
        scrubBarView = bar

        scrubRow.addView(leftTv)
        scrubRow.addView(bar)
        scrubRow.addView(rightTv)
        col.addView(scrubRow)

        col.addView(View(this).apply { layoutParams = LinearLayout.LayoutParams(1, 0, 1f) })
      }

      // 3. Bottom Row: Left spacer + Centered Crisp Vector Transport + Right Audio Output Icon
      val transportRow = LinearLayout(this).apply {
        orientation = LinearLayout.HORIZONTAL
        gravity = Gravity.CENTER_VERTICAL
      }
      transportRow.addView(View(this).apply {
        layoutParams = LinearLayout.LayoutParams(dp(34f), dp(34f))
      })

      val centerControls = LinearLayout(this).apply {
        orientation = LinearLayout.HORIZONTAL
        gravity = Gravity.CENTER
        layoutParams = LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f)
      }
      centerControls.addView(createVectorHitBtn(VectorIcon.PREV, dp(24f), dp(14f)) {
        optimisticMediaPlaying = null
        GlassNotificationListenerService.getInstance()
          ?.getActiveMediaController()
          ?.transportControls
          ?.skipToPrevious()
      })
      centerControls.addView(
        createVectorHitBtn(
          if (active.isPlaying) VectorIcon.PAUSE else VectorIcon.PLAY,
          dp(30f),
          dp(18f)
        ) {
          val c = GlassNotificationListenerService.getInstance()?.getActiveMediaController()
          if (c != null) {
            val targetPlaying = !active.isPlaying
            optimisticMediaPlaying = targetPlaying
            optimisticMediaUntilMs = System.currentTimeMillis() + 1400L
            if (targetPlaying) c.transportControls.play() else c.transportControls.pause()
            refreshIslandState()
          }
        }
      )
      centerControls.addView(createVectorHitBtn(VectorIcon.NEXT, dp(24f), dp(14f)) {
        optimisticMediaPlaying = null
        GlassNotificationListenerService.getInstance()
          ?.getActiveMediaController()
          ?.transportControls
          ?.skipToNext()
      })
      transportRow.addView(centerControls)

      val audioOutSlot = FrameLayout(this).apply {
        layoutParams = LinearLayout.LayoutParams(dp(34f), dp(34f))
        setOnClickListener {
          setIslandExpandedState(false)
          openBluetoothSettingsSafe()
        }
      }
      audioOutSlot.addView(
        AppleVectorIconView(this, VectorIcon.AUDIO_OUT, Color.argb(210, 255, 255, 255)).apply {
          layoutParams = FrameLayout.LayoutParams(dp(21f), dp(21f), Gravity.CENTER)
        }
      )
      transportRow.addView(audioOutSlot)

      col.addView(transportRow)
      return col
    }

    // Wide Pill Layouts (Call, Recording, Timer, DND, Silent, Bluetooth, Battery)
    val wideRow = LinearLayout(this).apply {
      orientation = LinearLayout.HORIZONTAL
      gravity = Gravity.CENTER_VERTICAL
      setPadding(dp(18f), 0, dp(18f), 0)
      layoutParams = FrameLayout.LayoutParams(
        FrameLayout.LayoutParams.MATCH_PARENT,
        FrameLayout.LayoutParams.MATCH_PARENT
      )
    }

    when (active.kind) {
      ActivityKind.CALL -> {
        val avatar = FrameLayout(this).apply {
          background = GradientDrawable().apply {
            shape = GradientDrawable.OVAL
            setColor(Color.argb(42, 255, 255, 255))
          }
          layoutParams = LinearLayout.LayoutParams(dp(46f), dp(46f))
        }
        avatar.addView(
          AppleVectorIconView(this, VectorIcon.PHONE, Color.WHITE).apply {
            layoutParams = FrameLayout.LayoutParams(dp(20f), dp(20f), Gravity.CENTER)
          }
        )
        wideRow.addView(avatar)

        val col = LinearLayout(this).apply {
          orientation = LinearLayout.VERTICAL
          layoutParams = LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f).apply {
            marginStart = dp(12f)
            marginEnd = dp(10f)
          }
          setOnClickListener { openActivityTarget(active) }
        }
        val subTv = TextView(this).apply {
          text = "mobile · ${formatElapsed(active.whenTime)}"
          setTextColor(Color.argb(145, 255, 255, 255))
          textSize = 12f
        }
        liveChronoTv = subTv
        col.addView(subTv)
        col.addView(TextView(this).apply {
          text = active.title
          setTextColor(Color.WHITE)
          textSize = 16f
          typeface = Typeface.create("sans-serif", Typeface.BOLD)
          maxLines = 1
          ellipsize = TextUtils.TruncateAt.END
        })
        wideRow.addView(col)

        wideRow.addView(createCircleActionBtn("#FF453A", VectorIcon.PHONE_END) {
          setIslandExpandedState(false)
        }.apply {
          layoutParams = LinearLayout.LayoutParams(dp(44f), dp(44f)).apply {
            marginEnd = dp(10f)
          }
        })
        wideRow.addView(createCircleActionBtn("#30D158", VectorIcon.PHONE) {
          openActivityTarget(active)
        })
      }

      ActivityKind.RECORDING -> {
        val leftCol = LinearLayout(this).apply {
          orientation = LinearLayout.VERTICAL
          layoutParams = LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f)
        }
        val topTime = LinearLayout(this).apply {
          orientation = LinearLayout.HORIZONTAL
          gravity = Gravity.CENTER_VERTICAL
        }
        topTime.addView(createRecordingConcentricDot())
        val tv = createMetricText(formatElapsed(active.whenTime), "#FF453A").apply {
          textSize = 14f
          setPadding(dp(7f), 0, 0, 0)
        }
        liveChronoTv = tv
        topTime.addView(tv)
        leftCol.addView(topTime)

        leftCol.addView(TextView(this).apply {
          text = active.title
          setTextColor(Color.argb(185, 255, 255, 255))
          textSize = 15f
          typeface = Typeface.create("sans-serif-medium", Typeface.NORMAL)
          maxLines = 1
          ellipsize = TextUtils.TruncateAt.END
        })
        wideRow.addView(leftCol)

        val stopRing = FrameLayout(this).apply {
          background = GradientDrawable().apply {
            shape = GradientDrawable.OVAL
            setColor(Color.argb(42, 255, 69, 58))
            setStroke(dp(2.5f), Color.parseColor("#FF453A"))
          }
          layoutParams = LinearLayout.LayoutParams(dp(46f), dp(46f))
          setOnClickListener { openActivityTarget(active) }
        }
        stopRing.addView(View(this).apply {
          background = GradientDrawable().apply {
            setColor(Color.parseColor("#FF453A"))
            cornerRadius = dpf(4f)
          }
          layoutParams = FrameLayout.LayoutParams(dp(17f), dp(17f), Gravity.CENTER)
        })
        wideRow.addView(stopRing)
      }

      ActivityKind.TIMER -> {
        val amberBtn = FrameLayout(this).apply {
          background = GradientDrawable().apply {
            shape = GradientDrawable.OVAL
            setColor(Color.argb(66, 255, 159, 10))
          }
          layoutParams = LinearLayout.LayoutParams(dp(48f), dp(48f))
          setOnClickListener { openActivityTarget(active) }
        }
        amberBtn.addView(
          AppleVectorIconView(this, VectorIcon.TIMER, Color.parseColor("#FF9F0A")).apply {
            layoutParams = FrameLayout.LayoutParams(dp(22f), dp(22f), Gravity.CENTER)
          }
        )
        wideRow.addView(amberBtn)
        wideRow.addView(View(this).apply { layoutParams = LinearLayout.LayoutParams(0, 1, 1f) })
        wideRow.addView(TextView(this).apply {
          text = "Timer  "
          setTextColor(Color.parseColor("#FF9F0A"))
          textSize = 13.5f
          typeface = Typeface.create("sans-serif-medium", Typeface.NORMAL)
        })
        wideRow.addView(TextView(this).apply {
          text = active.subtitle.ifEmpty { active.title }
          setTextColor(Color.parseColor("#FF9F0A"))
          textSize = 30f
          typeface = Typeface.create("sans-serif-light", Typeface.NORMAL)
        })
      }

      ActivityKind.DND -> {
        val moonCircle = FrameLayout(this).apply {
          background = GradientDrawable().apply {
            shape = GradientDrawable.OVAL
            setColor(Color.WHITE)
          }
          layoutParams = LinearLayout.LayoutParams(dp(42f), dp(42f))
        }
        moonCircle.addView(
          AppleVectorIconView(this, VectorIcon.MOON, Color.parseColor("#6366F1")).apply {
            layoutParams = FrameLayout.LayoutParams(dp(20f), dp(20f), Gravity.CENTER)
          }
        )
        wideRow.addView(moonCircle)
        wideRow.addView(TextView(this).apply {
          text = "Do Not Disturb"
          setTextColor(Color.WHITE)
          textSize = 16f
          typeface = Typeface.create("sans-serif-medium", Typeface.NORMAL)
          layoutParams = LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f).apply {
            marginStart = dp(13f)
          }
        })
        wideRow.addView(TextView(this).apply {
          text = "On"
          setTextColor(Color.parseColor("#818CF8"))
          textSize = 15.5f
          typeface = Typeface.create("sans-serif-medium", Typeface.NORMAL)
        })
        wideRow.setOnClickListener {
          val nm = getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager
          if (nm?.isNotificationPolicyAccessGranted == true) {
            nm.setInterruptionFilter(NotificationManager.INTERRUPTION_FILTER_ALL)
          }
          setIslandExpandedState(false)
        }
      }

      ActivityKind.SILENT -> {
        val badge = FrameLayout(this).apply {
          background = GradientDrawable().apply {
            setColor(Color.parseColor("#FF453A"))
            cornerRadius = dpf(18f)
          }
          layoutParams = LinearLayout.LayoutParams(dp(54f), dp(36f))
        }
        badge.addView(
          AppleVectorIconView(this, VectorIcon.BELL_OFF, Color.WHITE).apply {
            layoutParams = FrameLayout.LayoutParams(dp(18f), dp(18f), Gravity.CENTER)
          }
        )
        wideRow.addView(badge)
        wideRow.addView(View(this).apply { layoutParams = LinearLayout.LayoutParams(0, 1, 1f) })
        wideRow.addView(TextView(this).apply {
          text = "Silent"
          setTextColor(Color.parseColor("#FF453A"))
          textSize = 16f
          typeface = Typeface.create("sans-serif-medium", Typeface.NORMAL)
        })
      }

      ActivityKind.BLUETOOTH -> {
        val iconCircle = FrameLayout(this).apply {
          background = GradientDrawable().apply {
            shape = GradientDrawable.OVAL
            setColor(Color.argb(32, 255, 255, 255))
          }
          layoutParams = LinearLayout.LayoutParams(dp(44f), dp(44f))
        }
        iconCircle.addView(
          AppleVectorIconView(this, VectorIcon.HEADSET, Color.WHITE).apply {
            layoutParams = FrameLayout.LayoutParams(dp(23f), dp(23f), Gravity.CENTER)
          }
        )
        wideRow.addView(iconCircle)

        val col = LinearLayout(this).apply {
          orientation = LinearLayout.VERTICAL
          layoutParams = LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f).apply {
            marginStart = dp(13f)
            marginEnd = dp(10f)
          }
        }
        col.addView(TextView(this).apply {
          text = "Connected"
          setTextColor(Color.argb(148, 255, 255, 255))
          textSize = 12.5f
        })
        col.addView(TextView(this).apply {
          text = active.subtitle
          setTextColor(Color.WHITE)
          textSize = 15.5f
          typeface = Typeface.create("sans-serif", Typeface.BOLD)
          maxLines = 1
          ellipsize = TextUtils.TruncateAt.END
        })
        wideRow.addView(col)

        if (active.batteryPercent >= 0) {
          wideRow.addView(createBtRingBadge(active.batteryPercent, compact = false))
        }
        wideRow.setOnClickListener {
          setIslandExpandedState(false)
          openBluetoothSettingsSafe()
        }
      }

      ActivityKind.CHARGING, ActivityKind.LOW_BATTERY -> {
        val isLow = active.kind == ActivityKind.LOW_BATTERY
        val hex = if (isLow) "#FF453A" else "#30D158"
        wideRow.addView(
          AppleVectorIconView(
            this,
            if (isLow) VectorIcon.BATTERY_LOW else VectorIcon.BOLT,
            Color.parseColor(hex)
          ).apply {
            layoutParams = LinearLayout.LayoutParams(dp(20f), dp(20f)).apply {
              marginEnd = dp(10f)
            }
          }
        )
        wideRow.addView(TextView(this).apply {
          text = active.title
          setTextColor(Color.WHITE)
          textSize = 16f
          typeface = Typeface.create("sans-serif-medium", Typeface.NORMAL)
          layoutParams = LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f)
        })
        val pct = if (active.batteryPercent >= 0) active.batteryPercent else if (isLow) 15 else 80
        wideRow.addView(createMetricText("$pct%", hex).apply {
          textSize = 16f
          layoutParams = LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.WRAP_CONTENT,
            LinearLayout.LayoutParams.WRAP_CONTENT
          ).apply { marginEnd = dp(10f) }
        })
        wideRow.addView(
          AppleBatteryGaugeView(this, pct, Color.parseColor(hex)).apply {
            layoutParams = LinearLayout.LayoutParams(dp(40f), dp(18f))
          }
        )
      }

      ActivityKind.MEDIA -> {}
    }

    return wideRow
  }

  private fun openActivityTarget(active: OverlayActivity) {
    setIslandExpandedState(false)
    if (active.notificationKey.isNotEmpty()) {
      val opened = GlassNotificationListenerService.getInstance()?.openByKey(active.notificationKey) ?: false
      if (opened) return
    }
    if (active.packageName.isNotEmpty()) {
      launchPackageSafe(active.packageName)
    }
  }

  private fun openBluetoothSettingsSafe() {
    try {
      startActivity(Intent(Settings.ACTION_BLUETOOTH_SETTINGS).apply {
        flags = Intent.FLAG_ACTIVITY_NEW_TASK
      })
    } catch (_: Exception) {
    }
  }

  private fun createArtView(uri: String, sizePx: Int, radiusPx: Int): View {
    val bmp = if (uri.isNotEmpty()) artCache.get(uri) else null
    if (bmp != null) {
      val iv = ImageView(this).apply {
        scaleType = ImageView.ScaleType.CENTER_CROP
        setImageBitmap(bmp)
        layoutParams = LinearLayout.LayoutParams(sizePx, sizePx)
      }
      clipRounded(iv, radiusPx)
      return iv
    }
    if (uri.isNotEmpty()) {
      ensureArtworkCachedAsync(uri)
    }
    val box = FrameLayout(this).apply {
      background = GradientDrawable().apply {
        setColor(Color.argb(46, 255, 107, 157))
        cornerRadius = radiusPx.toFloat()
      }
      layoutParams = LinearLayout.LayoutParams(sizePx, sizePx)
    }
    val iconSize = (sizePx * 0.48f).roundToInt()
    box.addView(
      AppleVectorIconView(this, VectorIcon.MUSIC_NOTE, Color.parseColor("#FF6B9D")).apply {
        layoutParams = FrameLayout.LayoutParams(iconSize, iconSize, Gravity.CENTER)
      }
    )
    return box
  }

  private fun createCompactLabel(textStr: String): TextView = TextView(this).apply {
    text = textStr
    setTextColor(Color.WHITE)
    textSize = 12.5f
    typeface = Typeface.create("sans-serif-medium", Typeface.NORMAL)
    maxLines = 1
    ellipsize = TextUtils.TruncateAt.END
  }

  private fun createMetricText(textStr: String, hexColor: String): TextView = TextView(this).apply {
    text = textStr
    setTextColor(Color.parseColor(hexColor))
    textSize = 12.5f
    typeface = Typeface.create("sans-serif", Typeface.BOLD)
  }

  private fun createRecordingConcentricDot(): View {
    val outer = FrameLayout(this).apply {
      background = GradientDrawable().apply {
        shape = GradientDrawable.OVAL
        setStroke(max(1, dp(1.5f)), Color.parseColor("#FF453A"))
      }
      layoutParams = LinearLayout.LayoutParams(dp(14f), dp(14f))
    }
    outer.addView(View(this).apply {
      background = GradientDrawable().apply {
        shape = GradientDrawable.OVAL
        setColor(Color.parseColor("#FF453A"))
      }
      layoutParams = FrameLayout.LayoutParams(dp(7f), dp(7f), Gravity.CENTER)
    })
    return outer
  }

  private fun createBtRingBadge(pct: Int, compact: Boolean): View {
    val size = dp(if (compact) 22f else 44f)
    val ring = FrameLayout(this).apply {
      background = GradientDrawable().apply {
        shape = GradientDrawable.OVAL
        setStroke(dp(if (compact) 1.8f else 3f), Color.parseColor("#30D158"))
      }
      layoutParams = LinearLayout.LayoutParams(size, size)
    }
    ring.addView(TextView(this).apply {
      text = if (compact) "$pct" else "$pct%"
      setTextColor(Color.parseColor("#30D158"))
      textSize = if (compact) 8.5f else 11.5f
      typeface = Typeface.create("sans-serif", Typeface.BOLD)
      gravity = Gravity.CENTER
      layoutParams = FrameLayout.LayoutParams(
        FrameLayout.LayoutParams.WRAP_CONTENT,
        FrameLayout.LayoutParams.WRAP_CONTENT,
        Gravity.CENTER
      )
    })
    return ring
  }

  private fun createVectorHitBtn(
    icon: VectorIcon,
    iconSizePx: Int,
    horizPadPx: Int,
    onClick: () -> Unit
  ): View {
    val slot = FrameLayout(this).apply {
      setPadding(horizPadPx, dp(4f), horizPadPx, dp(4f))
      setOnClickListener { onClick() }
    }
    slot.addView(
      AppleVectorIconView(this, icon, Color.WHITE).apply {
        layoutParams = FrameLayout.LayoutParams(iconSizePx, iconSizePx, Gravity.CENTER)
      }
    )
    return slot
  }

  private fun createCircleActionBtn(
    bgHex: String,
    icon: VectorIcon,
    onClick: () -> Unit
  ): FrameLayout {
    val circle = FrameLayout(this).apply {
      background = GradientDrawable().apply {
        shape = GradientDrawable.OVAL
        setColor(Color.parseColor(bgHex))
      }
      layoutParams = LinearLayout.LayoutParams(dp(44f), dp(44f))
      setOnClickListener { onClick() }
    }
    circle.addView(
      AppleVectorIconView(this, icon, Color.WHITE).apply {
        layoutParams = FrameLayout.LayoutParams(dp(20f), dp(20f), Gravity.CENTER)
      }
    )
    return circle
  }

  // ───────────────────────────────────────────────────────────────────────────
  // 2. SYSTEM-WIDE MAGSAFE CHARGING RING POPUP
  // ───────────────────────────────────────────────────────────────────────────

  private fun setupChargingWindow() {
    val root = FrameLayout(this)
    val cardBg = GradientDrawable().apply {
      setColor(Color.argb(238, 8, 12, 22))
      cornerRadius = dpf(28f)
      setStroke(max(1, dp(1f)), Color.argb(72, 255, 255, 255))
    }

    val row = LinearLayout(this).apply {
      orientation = LinearLayout.HORIZONTAL
      gravity = Gravity.CENTER_VERTICAL
      background = cardBg
      elevation = dpf(14f)
      setPadding(dp(14f), dp(12f), dp(18f), dp(12f))
    }

    val arcView = ChargingArcCanvasView(this).apply {
      layoutParams = LinearLayout.LayoutParams(dp(48f), dp(48f))
    }
    chargingArcView = arcView
    row.addView(arcView)

    val textCol = LinearLayout(this).apply {
      orientation = LinearLayout.VERTICAL
      layoutParams = LinearLayout.LayoutParams(
        LinearLayout.LayoutParams.WRAP_CONTENT,
        LinearLayout.LayoutParams.WRAP_CONTENT
      ).apply { marginStart = dp(12f) }
    }

    val pctTv = TextView(this).apply {
      text = "80%"
      setTextColor(Color.parseColor("#30D158"))
      textSize = 18f
      typeface = Typeface.create("sans-serif-medium", Typeface.BOLD)
    }
    chargingPctText = pctTv
    textCol.addView(pctTv)

    val lblTv = TextView(this).apply {
      text = "Charging"
      setTextColor(Color.argb(215, 255, 255, 255))
      textSize = 12.5f
    }
    chargingLabelText = lblTv
    textCol.addView(lblTv)

    row.addView(textCol)
    root.addView(row)
    root.visibility = View.GONE

    val lp = WindowManager.LayoutParams(
      WindowManager.LayoutParams.WRAP_CONTENT,
      WindowManager.LayoutParams.WRAP_CONTENT,
      overlayType(),
      WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or
        WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE or
        WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN,
      PixelFormat.TRANSLUCENT
    ).apply {
      gravity = Gravity.BOTTOM or Gravity.END
      x = dp(18f)
      y = dp(46f)
    }

    chargingContainer = root
    chargingParams = lp
    try {
      wm.addView(root, lp)
    } catch (_: Exception) {
      chargingContainer = null
    }
  }

  private fun showChargingPopup(percent: Int, isWireless: Boolean) {
    if (isLauncherForeground) return
    val root = chargingContainer ?: return
    val arc = chargingArcView ?: return

    chargingHideRunnable?.let { handler.removeCallbacks(it) }

    chargingPctText?.text = if (percent >= 0) "$percent%" else "Charging"
    chargingLabelText?.text = if (isWireless) "Wireless Charging" else "Charging"

    root.visibility = View.VISIBLE
    root.alpha = 0f
    root.translationY = dpf(28f)
    root.scaleX = 0.86f
    root.scaleY = 0.86f
    root.animate()
      .alpha(1f)
      .translationY(0f)
      .scaleX(1f)
      .scaleY(1f)
      .setDuration(320L)
      .setInterpolator(OvershootInterpolator(1.1f))
      .start()

    arc.animateSweep((percent.coerceIn(5, 100)) / 100f)

    val hideTask = Runnable {
      root.animate()
        .alpha(0f)
        .translationY(dpf(20f))
        .scaleX(0.9f)
        .scaleY(0.9f)
        .setDuration(260L)
        .setInterpolator(DecelerateInterpolator())
        .withEndAction { root.visibility = View.GONE }
        .start()
    }
    chargingHideRunnable = hideTask
    handler.postDelayed(hideTask, 3800L)
  }

  private fun registerBatteryReceiver() {
    val receiver = object : BroadcastReceiver() {
      override fun onReceive(ctx: Context?, intent: Intent?) {
        if (intent == null) return
        val status = intent.getIntExtra(BatteryManager.EXTRA_STATUS, -1)
        val plugged = intent.getIntExtra(BatteryManager.EXTRA_PLUGGED, 0)
        val level = intent.getIntExtra(BatteryManager.EXTRA_LEVEL, -1)
        val scale = intent.getIntExtra(BatteryManager.EXTRA_SCALE, 100).coerceAtLeast(1)
        val pct = if (level >= 0) ((level * 100f) / scale).roundToInt() else -1
        val isCharging =
          status == BatteryManager.BATTERY_STATUS_CHARGING ||
            status == BatteryManager.BATTERY_STATUS_FULL ||
            plugged != 0
        val isWireless = plugged == BatteryManager.BATTERY_PLUGGED_WIRELESS

        latestBatteryPct = pct
        latestIsCharging = isCharging
        latestIsWireless = isWireless

        if (prevChargingState != null && isCharging && prevChargingState == false) {
          handler.post { showChargingPopup(pct, isWireless) }
        }
        prevChargingState = isCharging
      }
    }
    batteryReceiver = receiver
    val filter = IntentFilter(Intent.ACTION_BATTERY_CHANGED)
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
      registerReceiver(receiver, filter, Context.RECEIVER_NOT_EXPORTED)
    } else {
      registerReceiver(receiver, filter)
    }
  }

  private fun unregisterBatteryReceiver() {
    batteryReceiver?.let {
      try {
        unregisterReceiver(it)
      } catch (_: Exception) {
      }
    }
    batteryReceiver = null
  }

  // ───────────────────────────────────────────────────────────────────────────
  // 3. SYSTEM-WIDE DRAGGABLE EDGE SHORTCUTS HANDLE + POPUP
  // ───────────────────────────────────────────────────────────────────────────

  private fun setupEdgeHandleWindow() {
    val root = FrameLayout(this)
    val pill = View(this).apply {
      background = GradientDrawable().apply {
        setColor(Color.argb(170, 22, 26, 38))
        cornerRadius = dpf(6f)
        setStroke(max(1, dp(1f)), Color.argb(135, 255, 255, 255))
      }
      layoutParams = FrameLayout.LayoutParams(dp(9f), dp(72f), Gravity.CENTER)
    }
    root.addView(pill)
    root.setPadding(dp(6f), dp(10f), dp(6f), dp(10f))

    val screenHeight = resources.displayMetrics.heightPixels
    val lp = WindowManager.LayoutParams(
      WindowManager.LayoutParams.WRAP_CONTENT,
      WindowManager.LayoutParams.WRAP_CONTENT,
      overlayType(),
      WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or
        WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN,
      PixelFormat.TRANSLUCENT
    ).apply {
      gravity = Gravity.TOP or if (edgeSide == "left") Gravity.START else Gravity.END
      x = 0
      y = (screenHeight * 0.42f).roundToInt()
    }

    var startY = 0
    var startTouchY = 0f
    var startTouchX = 0f
    var dragged = false

    root.setOnTouchListener { _, event ->
      when (event.actionMasked) {
        MotionEvent.ACTION_DOWN -> {
          startY = lp.y
          startTouchY = event.rawY
          startTouchX = event.rawX
          dragged = false
          true
        }
        MotionEvent.ACTION_MOVE -> {
          val dy = event.rawY - startTouchY
          val dx = event.rawX - startTouchX
          if (abs(dy) > dp(6f)) {
            dragged = true
            lp.y = (startY + dy.roundToInt()).coerceIn(dp(70f), screenHeight - dp(150f))
            try {
              wm.updateViewLayout(root, lp)
            } catch (_: Exception) {
            }
          } else if ((edgeSide == "right" && dx < -dp(24f)) || (edgeSide == "left" && dx > dp(24f))) {
            dragged = true
            toggleEdgePopup(true)
          }
          true
        }
        MotionEvent.ACTION_UP -> {
          if (!dragged) {
            toggleEdgePopup(!edgePopupOpen)
          }
          true
        }
        else -> false
      }
    }

    edgeHandleContainer = root
    edgeHandleParams = lp
    root.visibility = View.GONE
    try {
      wm.addView(root, lp)
    } catch (_: Exception) {
      edgeHandleContainer = null
    }
  }

  private fun updateEdgeHandleSide() {
    val root = edgeHandleContainer ?: return
    val lp = edgeHandleParams ?: return
    lp.gravity = Gravity.TOP or if (edgeSide == "left") Gravity.START else Gravity.END
    try {
      wm.updateViewLayout(root, lp)
    } catch (_: Exception) {
    }
  }

  private fun toggleEdgePopup(open: Boolean) {
    edgePopupOpen = open
    if (!open) {
      removeViewSafe(edgePopupContainer)
      edgePopupContainer = null
      edgePopupParams = null
      return
    }
    if (isLauncherForeground) return

    removeViewSafe(edgePopupContainer)
    val root = FrameLayout(this)
    edgePopupContainer = root
    rebuildEdgePopupContent()

    val lp = WindowManager.LayoutParams(
      WindowManager.LayoutParams.WRAP_CONTENT,
      WindowManager.LayoutParams.WRAP_CONTENT,
      overlayType(),
      WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or
        WindowManager.LayoutParams.FLAG_WATCH_OUTSIDE_TOUCH or
        WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN,
      PixelFormat.TRANSLUCENT
    ).apply {
      gravity = Gravity.CENTER_VERTICAL or if (edgeSide == "left") Gravity.START else Gravity.END
      x = dp(14f)
    }
    edgePopupParams = lp

    root.setOnTouchListener { _, event ->
      if (event.actionMasked == MotionEvent.ACTION_OUTSIDE) {
        toggleEdgePopup(false)
        true
      } else {
        false
      }
    }

    try {
      wm.addView(root, lp)
    } catch (_: Exception) {
      edgePopupContainer = null
    }
  }

  private fun rebuildEdgePopupContent() {
    val root = edgePopupContainer ?: return
    root.removeAllViews()

    val cardBg = GradientDrawable().apply {
      setColor(Color.argb(240, 10, 14, 24))
      cornerRadius = dpf(26f)
      setStroke(max(1, dp(1f)), Color.argb(72, 255, 255, 255))
    }

    val col = LinearLayout(this).apply {
      orientation = LinearLayout.VERTICAL
      background = cardBg
      elevation = dpf(18f)
      setPadding(dp(12f), dp(12f), dp(12f), dp(12f))
      layoutParams = FrameLayout.LayoutParams(dp(156f), WindowManager.LayoutParams.WRAP_CONTENT)
    }

    val header = LinearLayout(this).apply {
      orientation = LinearLayout.HORIZONTAL
      gravity = Gravity.CENTER_VERTICAL
    }
    header.addView(TextView(this).apply {
      text = "Edge"
      setTextColor(Color.WHITE)
      textSize = 13.5f
      typeface = Typeface.create("sans-serif-medium", Typeface.BOLD)
      layoutParams = LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f)
    })
    header.addView(TextView(this).apply {
      text = "×"
      setTextColor(Color.argb(180, 255, 255, 255))
      textSize = 17f
      setPadding(dp(6f), dp(0f), dp(2f), dp(0f))
      setOnClickListener { toggleEdgePopup(false) }
    })
    col.addView(header)

    val pm = packageManager
    pinnedPackages.take(4).forEach { pkg ->
      try {
        val appInfo = pm.getApplicationInfo(pkg, 0)
        val label = pm.getApplicationLabel(appInfo).toString()
        val iconDrawable = pm.getApplicationIcon(appInfo)
        val appRow = LinearLayout(this).apply {
          orientation = LinearLayout.HORIZONTAL
          gravity = Gravity.CENTER_VERTICAL
          setPadding(dp(6f), dp(7f), dp(6f), dp(7f))
          setOnClickListener {
            toggleEdgePopup(false)
            launchPackageSafe(pkg)
          }
        }
        val iv = ImageView(this).apply {
          setImageDrawable(iconDrawable)
          layoutParams = LinearLayout.LayoutParams(dp(26f), dp(26f))
        }
        val tv = TextView(this).apply {
          text = label
          setTextColor(Color.WHITE)
          textSize = 12.5f
          maxLines = 1
          ellipsize = TextUtils.TruncateAt.END
          layoutParams = LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f).apply {
            marginStart = dp(8f)
          }
        }
        appRow.addView(iv)
        appRow.addView(tv)
        col.addView(appRow)
      } catch (_: Exception) {
      }
    }

    col.addView(View(this).apply {
      setBackgroundColor(Color.argb(40, 255, 255, 255))
      layoutParams = LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, dp(1f)).apply {
        topMargin = dp(6f)
        bottomMargin = dp(6f)
      }
    })

    col.addView(createEdgeActionButton("Home") {
      toggleEdgePopup(false)
      val homeIntent = Intent(Intent.ACTION_MAIN).apply {
        addCategory(Intent.CATEGORY_HOME)
        flags = Intent.FLAG_ACTIVITY_NEW_TASK
      }
      startActivity(homeIntent)
    })
    col.addView(createEdgeActionButton("Recent Apps") {
      toggleEdgePopup(false)
      GlassAccessibilityService.instance?.openRecentApps()
    })
    col.addView(createEdgeActionButton("Lock Screen") {
      toggleEdgePopup(false)
      GlassAccessibilityService.instance?.lockDevice()
    })

    root.addView(col)
  }

  private fun createEdgeActionButton(label: String, onClick: () -> Unit): TextView =
    TextView(this).apply {
      text = label
      setTextColor(Color.argb(235, 255, 255, 255))
      textSize = 12.5f
      typeface = Typeface.create("sans-serif-medium", Typeface.NORMAL)
      setPadding(dp(8f), dp(7f), dp(8f), dp(7f))
      setOnClickListener { onClick() }
    }

  private fun launchPackageSafe(packageName: String) {
    try {
      val intent = packageManager.getLaunchIntentForPackage(packageName)?.apply {
        flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_RESET_TASK_IF_NEEDED
      }
      if (intent != null) startActivity(intent)
    } catch (_: Exception) {
    }
  }

  private fun applyForegroundVisibility() {
    handler.post {
      if (isLauncherForeground) {
        islandExpanded = false
        islandContainer?.visibility = View.GONE
        chargingContainer?.visibility = View.GONE
        edgeHandleContainer?.visibility = View.GONE
        if (edgePopupOpen) toggleEdgePopup(false)
      } else {
        edgeHandleContainer?.visibility = View.VISIBLE
        lastStructuralSignature = ""
        refreshIslandState()
      }
    }
  }

  private fun removeViewSafe(view: View?) {
    if (view == null) return
    try {
      wm.removeView(view)
    } catch (_: Exception) {
    }
  }

  // ───────────────────────────────────────────────────────────────────────────
  // CUSTOM CANVAS VIEWS (PIXEL-IDENTICAL TO DynamicIslandPill.tsx)
  // ───────────────────────────────────────────────────────────────────────────

  /** 60fps 6-Bar Animated Spectrum Waveform matching AudioWaveform in DynamicIslandPill.tsx */
  private class SpectrumWaveformView(
    context: Context,
    private val active: Boolean,
    palette: String,
    private val compact: Boolean
  ) : View(context) {
    private val colors: IntArray = when (palette) {
      "call" -> intArrayOf(
        Color.parseColor("#30D158"), Color.parseColor("#4ADE80"),
        Color.parseColor("#86EFAC"), Color.parseColor("#4ADE80"),
        Color.parseColor("#30D158"), Color.parseColor("#22C55E")
      )
      "recording" -> intArrayOf(
        Color.parseColor("#FF453A"), Color.parseColor("#FF6961"),
        Color.parseColor("#FF453A"), Color.parseColor("#FF6961"),
        Color.parseColor("#FF453A"), Color.parseColor("#FF3B30")
      )
      else -> intArrayOf(
        Color.parseColor("#FF5E7E"), Color.parseColor("#FF8A65"),
        Color.parseColor("#FF6B9D"), Color.parseColor("#C084FC"),
        Color.parseColor("#F472B6"), Color.parseColor("#FF758F")
      )
    }
    private val paint = Paint(Paint.ANTI_ALIAS_FLAG)
    private val rect = RectF()
    private val speeds = floatArrayOf(7.2f, 9.4f, 6.1f, 10.3f, 7.8f, 8.6f)
    private val phases = floatArrayOf(0.0f, 1.3f, 2.5f, 0.8f, 3.4f, 1.9f)
    private val highs = floatArrayOf(0.85f, 1.0f, 0.78f, 1.0f, 0.88f, 0.72f)
    private val lows = floatArrayOf(0.24f, 0.34f, 0.22f, 0.36f, 0.26f, 0.22f)
    private var phaseTime = 0f
    private var animator: ValueAnimator? = null

    override fun onAttachedToWindow() {
      super.onAttachedToWindow()
      if (active) {
        animator = ValueAnimator.ofFloat(0f, (Math.PI * 20).toFloat()).apply {
          duration = 10000L
          repeatCount = ValueAnimator.INFINITE
          interpolator = LinearInterpolator()
          addUpdateListener {
            phaseTime = it.animatedValue as Float
            invalidate()
          }
          start()
        }
      }
    }

    override fun onDetachedFromWindow() {
      animator?.cancel()
      animator = null
      super.onDetachedFromWindow()
    }

    override fun onDraw(canvas: Canvas) {
      super.onDraw(canvas)
      val density = resources.displayMetrics.density
      val barW = (if (compact) 2.3f else 2.8f) * density
      val gap = 2.2f * density
      val totalW = 6 * barW + 5 * gap
      val startX = (width - totalW) / 2f
      val cy = height / 2f

      for (i in 0 until 6) {
        val ratio = if (active) {
          val w = (sin((phaseTime * speeds[i] * 0.22f + phases[i]).toDouble()).toFloat() + 1f) * 0.5f
          lows[i] + (highs[i] - lows[i]) * w
        } else {
          if (i % 2 == 0) 0.32f else 0.48f
        }
        val barH = max(barW, height * ratio)
        val left = startX + i * (barW + gap)
        rect.set(left, cy - barH / 2f, left + barW, cy + barH / 2f)
        paint.color = colors[i]
        canvas.drawRoundRect(rect, barW / 2f, barW / 2f, paint)
      }
    }
  }

  /** Interactive Apple Scrubber Track matching inlineScrubRow in DynamicIslandPill.tsx */
  private class AppleScrubBarView(
    context: Context,
    initialProgress: Float,
    private val onScrub: (Float, Boolean) -> Unit
  ) : View(context) {
    private var progress = initialProgress.coerceIn(0f, 1f)
    private val trackPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
      color = Color.argb(56, 255, 255, 255)
    }
    private val fillPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
      color = Color.WHITE
    }
    private val rect = RectF()

    fun setProgress(next: Float) {
      progress = next.coerceIn(0f, 1f)
      invalidate()
    }

    override fun onTouchEvent(event: MotionEvent): Boolean {
      parent?.requestDisallowInterceptTouchEvent(true)
      val ratio = (event.x / max(1f, width.toFloat())).coerceIn(0f, 1f)
      when (event.actionMasked) {
        MotionEvent.ACTION_DOWN, MotionEvent.ACTION_MOVE -> {
          progress = ratio
          invalidate()
          onScrub(ratio, false)
          return true
        }
        MotionEvent.ACTION_UP, MotionEvent.ACTION_CANCEL -> {
          progress = ratio
          invalidate()
          onScrub(ratio, true)
          return true
        }
      }
      return super.onTouchEvent(event)
    }

    override fun onDraw(canvas: Canvas) {
      super.onDraw(canvas)
      val barH = 4.5f * resources.displayMetrics.density
      val top = (height - barH) / 2f
      val r = barH / 2f
      rect.set(0f, top, width.toFloat(), top + barH)
      canvas.drawRoundRect(rect, r, r, trackPaint)
      val fillW = width * progress
      if (fillW > 0.5f) {
        rect.set(0f, top, fillW, top + barH)
        canvas.drawRoundRect(rect, r, r, fillPaint)
      }
    }
  }

  /** Sculpted Apple Horizontal Battery Pill Gauge matching AppleBatteryGauge in DynamicIslandPill.tsx */
  private class AppleBatteryGaugeView(
    context: Context,
    private val percent: Int,
    private val accentColor: Int
  ) : View(context) {
    private val strokePaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
      style = Paint.Style.STROKE
      strokeWidth = 1.3f * context.resources.displayMetrics.density
      color = Color.argb(110, Color.red(accentColor), Color.green(accentColor), Color.blue(accentColor))
    }
    private val fillPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
      style = Paint.Style.FILL
      color = accentColor
    }
    private val nubPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
      style = Paint.Style.FILL
      color = Color.argb(145, Color.red(accentColor), Color.green(accentColor), Color.blue(accentColor))
    }
    private val rect = RectF()

    override fun onDraw(canvas: Canvas) {
      super.onDraw(canvas)
      val d = resources.displayMetrics.density
      val nubW = 2f * d
      val gap = 1.5f * d
      val bodyW = width - nubW - gap
      val h = height.toFloat()
      val pad = strokePaint.strokeWidth / 2f
      val r = h * 0.34f
      rect.set(pad, pad, bodyW - pad, h - pad)
      canvas.drawRoundRect(rect, r, r, strokePaint)

      val innerPad = 2.2f * d
      val maxFillW = max(0f, bodyW - innerPad * 2f)
      val clamped = percent.coerceIn(6, 100) / 100f
      rect.set(innerPad, innerPad, innerPad + maxFillW * clamped, h - innerPad)
      canvas.drawRoundRect(rect, h * 0.22f, h * 0.22f, fillPaint)

      val nubH = h * 0.44f
      rect.set(bodyW + gap, (h - nubH) / 2f, width.toFloat(), (h + nubH) / 2f)
      canvas.drawRoundRect(rect, 1.5f * d, 1.5f * d, nubPaint)
    }
  }

  /** Crisp Anti-Aliased Vector Icons (zero system emoji fonts!) */
  private class AppleVectorIconView(
    context: Context,
    private val icon: VectorIcon,
    private val tintColor: Int
  ) : View(context) {
    private val fillPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
      style = Paint.Style.FILL
      color = tintColor
    }
    private val strokePaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
      style = Paint.Style.STROKE
      strokeCap = Paint.Cap.ROUND
      strokeJoin = Paint.Join.ROUND
      color = tintColor
    }
    private val clearPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
      xfermode = PorterDuffXfermode(PorterDuff.Mode.CLEAR)
    }
    private val path = Path()
    private val rect = RectF()

    init {
      setLayerType(LAYER_TYPE_SOFTWARE, null)
    }

    override fun onDraw(canvas: Canvas) {
      super.onDraw(canvas)
      val w = width.toFloat()
      val h = height.toFloat()
      if (w <= 0f || h <= 0f) return
      strokePaint.strokeWidth = max(1.6f, min(w, h) * 0.095f)

      when (icon) {
        VectorIcon.PLAY -> {
          path.reset()
          path.moveTo(w * 0.24f, h * 0.16f)
          path.lineTo(w * 0.84f, h * 0.50f)
          path.lineTo(w * 0.24f, h * 0.84f)
          path.close()
          canvas.drawPath(path, fillPaint)
        }
        VectorIcon.PAUSE -> {
          val barW = w * 0.22f
          val r = barW * 0.35f
          rect.set(w * 0.20f, h * 0.16f, w * 0.20f + barW, h * 0.84f)
          canvas.drawRoundRect(rect, r, r, fillPaint)
          rect.set(w * 0.58f, h * 0.16f, w * 0.58f + barW, h * 0.84f)
          canvas.drawRoundRect(rect, r, r, fillPaint)
        }
        VectorIcon.NEXT -> {
          // Twin right-pointing Apple fast-forward triangles
          path.reset()
          path.moveTo(w * 0.08f, h * 0.20f)
          path.lineTo(w * 0.50f, h * 0.50f)
          path.lineTo(w * 0.08f, h * 0.80f)
          path.close()
          path.moveTo(w * 0.50f, h * 0.20f)
          path.lineTo(w * 0.92f, h * 0.50f)
          path.lineTo(w * 0.50f, h * 0.80f)
          path.close()
          canvas.drawPath(path, fillPaint)
        }
        VectorIcon.PREV -> {
          // Twin left-pointing Apple rewind triangles
          path.reset()
          path.moveTo(w * 0.92f, h * 0.20f)
          path.lineTo(w * 0.50f, h * 0.50f)
          path.lineTo(w * 0.92f, h * 0.80f)
          path.close()
          path.moveTo(w * 0.50f, h * 0.20f)
          path.lineTo(w * 0.08f, h * 0.50f)
          path.lineTo(w * 0.50f, h * 0.80f)
          path.close()
          canvas.drawPath(path, fillPaint)
        }
        VectorIcon.AUDIO_OUT -> {
          // Apple AirPlay / concentric broadcast arcs + bottom triangle
          rect.set(w * 0.12f, h * 0.10f, w * 0.88f, h * 0.86f)
          canvas.drawArc(rect, 195f, 150f, false, strokePaint)
          rect.set(w * 0.27f, h * 0.25f, w * 0.73f, h * 0.71f)
          canvas.drawArc(rect, 195f, 150f, false, strokePaint)
          path.reset()
          path.moveTo(w * 0.50f, h * 0.54f)
          path.lineTo(w * 0.72f, h * 0.88f)
          path.lineTo(w * 0.28f, h * 0.88f)
          path.close()
          canvas.drawPath(path, fillPaint)
        }
        VectorIcon.MUSIC_NOTE -> {
          canvas.drawCircle(w * 0.30f, h * 0.74f, w * 0.15f, fillPaint)
          canvas.drawCircle(w * 0.72f, h * 0.66f, w * 0.15f, fillPaint)
          strokePaint.strokeWidth = max(1.8f, w * 0.11f)
          canvas.drawLine(w * 0.42f, h * 0.74f, w * 0.42f, h * 0.22f, strokePaint)
          canvas.drawLine(w * 0.84f, h * 0.66f, w * 0.84f, h * 0.16f, strokePaint)
          canvas.drawLine(w * 0.42f, h * 0.22f, w * 0.84f, h * 0.16f, strokePaint)
        }
        VectorIcon.MOON -> {
          canvas.drawCircle(w * 0.50f, h * 0.50f, w * 0.38f, fillPaint)
          canvas.drawCircle(w * 0.65f, h * 0.36f, w * 0.32f, clearPaint)
        }
        VectorIcon.BOLT -> {
          path.reset()
          path.moveTo(w * 0.56f, h * 0.08f)
          path.lineTo(w * 0.22f, h * 0.54f)
          path.lineTo(w * 0.48f, h * 0.54f)
          path.lineTo(w * 0.42f, h * 0.92f)
          path.lineTo(w * 0.78f, h * 0.44f)
          path.lineTo(w * 0.52f, h * 0.44f)
          path.close()
          canvas.drawPath(path, fillPaint)
        }
        VectorIcon.HEADSET -> {
          rect.set(w * 0.16f, h * 0.16f, w * 0.84f, h * 0.84f)
          canvas.drawArc(rect, 180f, 180f, false, strokePaint)
          rect.set(w * 0.12f, h * 0.48f, w * 0.30f, h * 0.84f)
          canvas.drawRoundRect(rect, w * 0.08f, w * 0.08f, fillPaint)
          rect.set(w * 0.70f, h * 0.48f, w * 0.88f, h * 0.84f)
          canvas.drawRoundRect(rect, w * 0.08f, w * 0.08f, fillPaint)
        }
        VectorIcon.TIMER -> {
          canvas.drawCircle(w * 0.50f, h * 0.54f, w * 0.35f, strokePaint)
          canvas.drawLine(w * 0.38f, h * 0.12f, w * 0.62f, h * 0.12f, strokePaint)
          canvas.drawLine(w * 0.50f, h * 0.54f, w * 0.66f, h * 0.38f, strokePaint)
        }
        VectorIcon.BELL_OFF -> {
          path.reset()
          path.moveTo(w * 0.50f, h * 0.16f)
          path.lineTo(w * 0.78f, h * 0.68f)
          path.lineTo(w * 0.22f, h * 0.68f)
          path.close()
          canvas.drawPath(path, fillPaint)
          canvas.drawCircle(w * 0.50f, h * 0.78f, w * 0.09f, fillPaint)
          canvas.drawLine(w * 0.18f, h * 0.18f, w * 0.82f, h * 0.82f, strokePaint)
        }
        VectorIcon.PHONE, VectorIcon.PHONE_END -> {
          canvas.save()
          if (icon == VectorIcon.PHONE_END) {
            canvas.rotate(135f, w * 0.5f, h * 0.5f)
          }
          rect.set(w * 0.18f, h * 0.18f, w * 0.82f, h * 0.82f)
          canvas.drawArc(rect, 115f, 130f, false, strokePaint.apply { strokeWidth = w * 0.16f })
          canvas.restore()
        }
        VectorIcon.BATTERY_LOW -> {
          rect.set(w * 0.10f, h * 0.26f, w * 0.82f, h * 0.74f)
          canvas.drawRoundRect(rect, w * 0.10f, w * 0.10f, strokePaint)
          rect.set(w * 0.18f, h * 0.34f, w * 0.34f, h * 0.66f)
          canvas.drawRoundRect(rect, w * 0.05f, w * 0.05f, fillPaint)
        }
      }
    }
  }

  /** Custom native Canvas sweeping green MagSafe charging ring with crisp vector lightning bolt */
  private class ChargingArcCanvasView(context: Context) : View(context) {
    private var progress = 0f
    private val trackPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
      style = Paint.Style.STROKE
      strokeWidth = 5f * context.resources.displayMetrics.density
      color = Color.argb(55, 48, 209, 88)
    }
    private val arcPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
      style = Paint.Style.STROKE
      strokeWidth = 5f * context.resources.displayMetrics.density
      strokeCap = Paint.Cap.ROUND
    }
    private val boltPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
      style = Paint.Style.FILL
      color = Color.parseColor("#30D158")
    }
    private val boltPath = Path()
    private val rect = RectF()

    fun animateSweep(target: Float) {
      ValueAnimator.ofFloat(0f, target).apply {
        duration = 850L
        interpolator = DecelerateInterpolator(1.6f)
        addUpdateListener {
          progress = it.animatedValue as Float
          invalidate()
        }
        start()
      }
    }

    override fun onDraw(canvas: Canvas) {
      super.onDraw(canvas)
      val w = width.toFloat()
      val h = height.toFloat()
      val pad = trackPaint.strokeWidth
      rect.set(pad, pad, w - pad, h - pad)
      canvas.drawOval(rect, trackPaint)
      arcPaint.shader = SweepGradient(
        w / 2f,
        h / 2f,
        intArrayOf(
          Color.parseColor("#30D158"),
          Color.parseColor("#34D399"),
          Color.parseColor("#6EE7B7"),
          Color.parseColor("#30D158")
        ),
        null
      )
      canvas.drawArc(rect, -90f, 360f * progress, false, arcPaint)

      boltPath.reset()
      boltPath.moveTo(w * 0.54f, h * 0.26f)
      boltPath.lineTo(w * 0.36f, h * 0.52f)
      boltPath.lineTo(w * 0.49f, h * 0.52f)
      boltPath.lineTo(w * 0.45f, h * 0.74f)
      boltPath.lineTo(w * 0.64f, h * 0.47f)
      boltPath.lineTo(w * 0.51f, h * 0.47f)
      boltPath.close()
      canvas.drawPath(boltPath, boltPaint)
    }
  }

  companion object {
    const val CHANNEL_ID = "xyz_overlay_channel"
    const val NOTIFICATION_ID = 4109
    const val EXTRA_PINNED_PACKAGES = "pinned_packages"
    const val EXTRA_EDGE_SIDE = "edge_side"

    @Volatile
    var isRunning: Boolean = false

    @Volatile
    var isLauncherForeground: Boolean = true

    @Volatile
    var instance: GlassSystemOverlayService? = null

    fun notifyLauncherForeground(inForeground: Boolean) {
      isLauncherForeground = inForeground
      instance?.applyForegroundVisibility()
    }
  }
}
