package expo.modules.glasslauncher

import android.animation.ValueAnimator
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.Service
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.ServiceInfo
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.PixelFormat
import android.graphics.RectF
import android.graphics.SweepGradient
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.media.session.PlaybackState
import android.net.Uri
import android.os.BatteryManager
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.provider.Settings
import android.text.TextUtils
import android.view.Gravity
import android.view.MotionEvent
import android.view.View
import android.view.WindowManager
import android.view.animation.DecelerateInterpolator
import android.view.animation.OvershootInterpolator
import android.widget.FrameLayout
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.TextView
import java.io.File
import kotlin.math.abs
import kotlin.math.roundToInt

/**
 * System-wide Android WindowManager Overlay Service for xyz Launcher.
 *
 * Draws 3 sleek overlays on top of ANY currently open app (when user grants
 * "Display over other apps" / SYSTEM_ALERT_WINDOW):
 *  1. Dynamic Island (top-center, tucked right below exact camera cutout on phones)
 *  2. MagSafe-style Charging Ring Popup (bottom-right, fluid 3.8s animation on power connect)
 *  3. Draggable Edge Shortcuts Handle + Popup (right/left edge, pinned apps + quick actions)
 *
 * Automatically hides all 3 windows while xyz Launcher itself is in the foreground
 * so there is never any duplicate with the React Native Home Screen overlays.
 */
class GlassSystemOverlayService : Service() {

  private lateinit var wm: WindowManager
  private val handler = Handler(Looper.getMainLooper())

  // 1. Dynamic Island window
  private var islandContainer: FrameLayout? = null
  private var islandParams: WindowManager.LayoutParams? = null
  private var islandExpanded = false
  private var lastMediaTitle = ""
  private var lastMediaArtist = ""
  private var lastMediaPkg = ""
  private var lastMediaPlaying = false
  private var lastMediaArtUri = ""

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

  private val mediaPollRunnable = object : Runnable {
    override fun run() {
      if (!isLauncherForeground) {
        refreshIslandState()
      }
      handler.postDelayed(this, 1100L)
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

    handler.post(mediaPollRunnable)
  }

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    intent?.getStringArrayListExtra(EXTRA_PINNED_PACKAGES)?.let {
      pinnedPackages = it
      if (edgePopupOpen) {
        rebuildEdgePopupContent()
      }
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

    if (isTablet) {
      return statusBarPx + dp(6f)
    }

    // Exploit exact physical camera cutout bottom on phones
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
      try {
        val cutout = wm.currentWindowMetrics.windowInsets.displayCutout
        val topRect = cutout?.boundingRects?.firstOrNull {
          it.bottom > 0 && it.top < metrics.heightPixels / 4
        }
        if (topRect != null) {
          return topRect.bottom + dp(3f)
        }
      } catch (_: Exception) {
        // Fall through
      }
    }
    return (statusBarPx - dp(4f)).coerceAtLeast(dp(6f))
  }

  // ───────────────────────────────────────────────────────────────────────────
  // 1. SYSTEM-WIDE DYNAMIC ISLAND
  // ───────────────────────────────────────────────────────────────────────────

  private fun setupIslandWindow() {
    val root = FrameLayout(this)
    val lp = WindowManager.LayoutParams(
      WindowManager.LayoutParams.WRAP_CONTENT,
      WindowManager.LayoutParams.WRAP_CONTENT,
      overlayType(),
      WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or
        WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN or
        WindowManager.LayoutParams.FLAG_LAYOUT_NO_LIMITS,
      PixelFormat.TRANSLUCENT
    ).apply {
      gravity = Gravity.TOP or Gravity.CENTER_HORIZONTAL
      y = computeIslandTopOffsetPx()
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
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

  private fun refreshIslandState() {
    val container = islandContainer ?: return
    if (isLauncherForeground) {
      container.visibility = View.GONE
      return
    }

    val media = GlassNotificationListenerService.getInstance()?.readActiveMediaSession()
    val title = (media?.get("title") as? String).orEmpty()
    val artist = (media?.get("artist") as? String).orEmpty()
    val pkg = (media?.get("packageName") as? String).orEmpty()
    val playing = (media?.get("isPlaying") as? Boolean) ?: false
    val artUri = (media?.get("artworkUri") as? String).orEmpty()

    if (title.isEmpty() && artist.isEmpty()) {
      islandExpanded = false
      container.visibility = View.GONE
      lastMediaTitle = ""
      return
    }

    val changed =
      title != lastMediaTitle ||
        artist != lastMediaArtist ||
        playing != lastMediaPlaying ||
        artUri != lastMediaArtUri ||
        container.childCount == 0

    lastMediaTitle = title
    lastMediaArtist = artist
    lastMediaPkg = pkg
    lastMediaPlaying = playing
    lastMediaArtUri = artUri

    if (container.visibility != View.VISIBLE) {
      container.visibility = View.VISIBLE
    }
    if (changed) {
      renderIslandView()
    }
  }

  private fun renderIslandView() {
    val container = islandContainer ?: return
    container.removeAllViews()

    val pillBg = GradientDrawable().apply {
      setColor(Color.BLACK)
      cornerRadius = dp(if (islandExpanded) 34f else 19f).toFloat()
      setStroke(dp(0.8f).coerceAtLeast(1), Color.argb(40, 255, 255, 255))
    }

    if (!islandExpanded) {
      // Compact Apple Pitch-Black Capsule
      val row = LinearLayout(this).apply {
        orientation = LinearLayout.HORIZONTAL
        gravity = Gravity.CENTER_VERTICAL
        background = pillBg
        elevation = dp(10f).toFloat()
        setPadding(dp(10f), dp(6f), dp(12f), dp(6f))
        layoutParams = FrameLayout.LayoutParams(dp(186f), dp(36f))
        setOnClickListener {
          islandExpanded = true
          renderIslandView()
        }
      }

      val artView = createArtImageView(dp(22f), dp(6f))
      row.addView(artView)

      val titleView = TextView(this).apply {
        text = lastMediaTitle.ifEmpty { "Now Playing" }
        setTextColor(Color.WHITE)
        textSize = 12f
        typeface = Typeface.create("sans-serif-medium", Typeface.NORMAL)
        maxLines = 1
        ellipsize = TextUtils.TruncateAt.END
        layoutParams = LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f).apply {
          marginStart = dp(8f)
          marginEnd = dp(8f)
        }
      }
      row.addView(titleView)

      val eqDot = View(this).apply {
        background = GradientDrawable().apply {
          shape = GradientDrawable.OVAL
          setColor(if (lastMediaPlaying) Color.parseColor("#FF6B9D") else Color.argb(120, 255, 255, 255))
        }
        layoutParams = LinearLayout.LayoutParams(dp(7f), dp(7f))
      }
      row.addView(eqDot)
      container.addView(row)
    } else {
      // Expanded Apple Media Capsule
      val card = LinearLayout(this).apply {
        orientation = LinearLayout.VERTICAL
        background = pillBg
        elevation = dp(16f).toFloat()
        setPadding(dp(18f), dp(14f), dp(18f), dp(14f))
        layoutParams = FrameLayout.LayoutParams(dp(336f), WindowManager.LayoutParams.WRAP_CONTENT)
      }

      val topRow = LinearLayout(this).apply {
        orientation = LinearLayout.HORIZONTAL
        gravity = Gravity.CENTER_VERTICAL
        setOnClickListener {
          islandExpanded = false
          renderIslandView()
          if (lastMediaPkg.isNotEmpty()) {
            launchPackageSafe(lastMediaPkg)
          }
        }
      }

      topRow.addView(createArtImageView(dp(48f), dp(12f)))

      val textCol = LinearLayout(this).apply {
        orientation = LinearLayout.VERTICAL
        layoutParams = LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f).apply {
          marginStart = dp(12f)
          marginEnd = dp(8f)
        }
      }
      textCol.addView(TextView(this).apply {
        text = lastMediaTitle.ifEmpty { "Now Playing" }
        setTextColor(Color.WHITE)
        textSize = 15f
        typeface = Typeface.create("sans-serif-medium", Typeface.BOLD)
        maxLines = 1
        ellipsize = TextUtils.TruncateAt.END
      })
      textCol.addView(TextView(this).apply {
        text = lastMediaArtist.ifEmpty { "Media" }
        setTextColor(Color.argb(165, 255, 255, 255))
        textSize = 12.5f
        maxLines = 1
        ellipsize = TextUtils.TruncateAt.END
      })
      topRow.addView(textCol)

      val closeBtn = TextView(this).apply {
        text = "✕"
        setTextColor(Color.argb(180, 255, 255, 255))
        textSize = 15f
        gravity = Gravity.CENTER
        setPadding(dp(8f), dp(4f), dp(4f), dp(4f))
        setOnClickListener {
          islandExpanded = false
          renderIslandView()
        }
      }
      topRow.addView(closeBtn)
      card.addView(topRow)

      // Transport Controls Row
      val controlsRow = LinearLayout(this).apply {
        orientation = LinearLayout.HORIZONTAL
        gravity = Gravity.CENTER
        layoutParams = LinearLayout.LayoutParams(
          LinearLayout.LayoutParams.MATCH_PARENT,
          LinearLayout.LayoutParams.WRAP_CONTENT
        ).apply {
          topMargin = dp(12f)
        }
      }

      controlsRow.addView(createTransportBtn("⏮", 20f) {
        GlassNotificationListenerService.getInstance()?.getActiveMediaController()?.transportControls?.skipToPrevious()
      })
      controlsRow.addView(createTransportBtn(if (lastMediaPlaying) "⏸" else "▶", 24f) {
        val c = GlassNotificationListenerService.getInstance()?.getActiveMediaController()
        if (c != null) {
          if (c.playbackState?.state == PlaybackState.STATE_PLAYING) {
            c.transportControls.pause()
            lastMediaPlaying = false
          } else {
            c.transportControls.play()
            lastMediaPlaying = true
          }
          renderIslandView()
        }
      })
      controlsRow.addView(createTransportBtn("⏭", 20f) {
        GlassNotificationListenerService.getInstance()?.getActiveMediaController()?.transportControls?.skipToNext()
      })

      card.addView(controlsRow)
      container.addView(card)

      card.scaleX = 0.88f
      card.scaleY = 0.84f
      card.alpha = 0.7f
      card.animate()
        .scaleX(1f)
        .scaleY(1f)
        .alpha(1f)
        .setDuration(220L)
        .setInterpolator(OvershootInterpolator(1.05f))
        .start()
    }
  }

  private fun createArtImageView(sizePx: Int, radiusPx: Int): ImageView {
    val iv = ImageView(this).apply {
      scaleType = ImageView.ScaleType.CENTER_CROP
      layoutParams = LinearLayout.LayoutParams(sizePx, sizePx)
      background = GradientDrawable().apply {
        setColor(Color.argb(60, 255, 107, 157))
        cornerRadius = radiusPx.toFloat()
      }
      clipToOutline = true
    }

    if (lastMediaArtUri.startsWith("file://")) {
      try {
        val cleanPath = Uri.parse(lastMediaArtUri).path
        if (cleanPath != null && File(cleanPath).exists()) {
          val bmp = BitmapFactory.decodeFile(cleanPath)
          if (bmp != null) {
            iv.setImageBitmap(bmp)
          }
        }
      } catch (_: Exception) {
        // Leave gradient placeholder
      }
    }
    return iv
  }

  private fun createTransportBtn(symbol: String, sp: Float, onClick: () -> Unit): TextView {
    return TextView(this).apply {
      text = symbol
      setTextColor(Color.WHITE)
      textSize = sp
      gravity = Gravity.CENTER
      setPadding(dp(22f), dp(6f), dp(22f), dp(6f))
      setOnClickListener { onClick() }
    }
  }

  // ───────────────────────────────────────────────────────────────────────────
  // 2. SYSTEM-WIDE MAGSAFE CHARGING RING POPUP
  // ───────────────────────────────────────────────────────────────────────────

  private fun setupChargingWindow() {
    val root = FrameLayout(this)
    val cardBg = GradientDrawable().apply {
      setColor(Color.argb(232, 10, 14, 24))
      cornerRadius = dp(28f).toFloat()
      setStroke(dp(1f).coerceAtLeast(1), Color.argb(72, 255, 255, 255))
    }

    val row = LinearLayout(this).apply {
      orientation = LinearLayout.HORIZONTAL
      gravity = Gravity.CENTER_VERTICAL
      background = cardBg
      elevation = dp(14f).toFloat()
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
      ).apply {
        marginStart = dp(12f)
      }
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
    root.translationY = dp(28f).toFloat()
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
        .translationY(dp(20f).toFloat())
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

        if (prevChargingState != null && isCharging && prevChargingState == false) {
          val isWireless = plugged == BatteryManager.BATTERY_PLUGGED_WIRELESS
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
        cornerRadius = dp(6f).toFloat()
        setStroke(dp(1f).coerceAtLeast(1), Color.argb(135, 255, 255, 255))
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
      setColor(Color.argb(236, 12, 16, 28))
      cornerRadius = dp(26f).toFloat()
      setStroke(dp(1f).coerceAtLeast(1), Color.argb(72, 255, 255, 255))
    }

    val col = LinearLayout(this).apply {
      orientation = LinearLayout.VERTICAL
      background = cardBg
      elevation = dp(18f).toFloat()
      setPadding(dp(12f), dp(12f), dp(12f), dp(12f))
      layoutParams = FrameLayout.LayoutParams(dp(156f), WindowManager.LayoutParams.WRAP_CONTENT)
    }

    // Header + Close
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
      text = "✕"
      setTextColor(Color.argb(180, 255, 255, 255))
      textSize = 14f
      setPadding(dp(6f), dp(2f), dp(2f), dp(2f))
      setOnClickListener { toggleEdgePopup(false) }
    })
    col.addView(header)

    // Pinned Quick Apps (up to 4)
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
        // Skip uninstalled package
      }
    }

    // Divider
    col.addView(View(this).apply {
      setBackgroundColor(Color.argb(40, 255, 255, 255))
      layoutParams = LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, dp(1f)).apply {
        topMargin = dp(6f)
        bottomMargin = dp(6f)
      }
    })

    // Quick System Actions
    col.addView(createEdgeActionButton("⌂  Home") {
      toggleEdgePopup(false)
      val homeIntent = Intent(Intent.ACTION_MAIN).apply {
        addCategory(Intent.CATEGORY_HOME)
        flags = Intent.FLAG_ACTIVITY_NEW_TASK
      }
      startActivity(homeIntent)
    })
    col.addView(createEdgeActionButton("▢  Recents") {
      toggleEdgePopup(false)
      GlassAccessibilityService.instance?.openRecentApps()
    })
    col.addView(createEdgeActionButton("🔒  Lock Screen") {
      toggleEdgePopup(false)
      GlassAccessibilityService.instance?.lockDevice()
    })

    root.addView(col)
  }

  private fun createEdgeActionButton(label: String, onClick: () -> Unit): TextView {
    return TextView(this).apply {
      text = label
      setTextColor(Color.argb(235, 255, 255, 255))
      textSize = 12.5f
      typeface = Typeface.create("sans-serif-medium", Typeface.NORMAL)
      setPadding(dp(8f), dp(7f), dp(8f), dp(7f))
      setOnClickListener { onClick() }
    }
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

  /** Custom native Canvas sweeping green MagSafe charging ring */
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
      color = Color.parseColor("#30D158")
      textAlign = Paint.Align.CENTER
      textSize = 18f * context.resources.displayMetrics.density
      typeface = Typeface.DEFAULT_BOLD
    }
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
      val pad = trackPaint.strokeWidth
      rect.set(pad, pad, width - pad, height - pad)
      canvas.drawOval(rect, trackPaint)
      arcPaint.shader = SweepGradient(
        width / 2f,
        height / 2f,
        intArrayOf(
          Color.parseColor("#30D158"),
          Color.parseColor("#34D399"),
          Color.parseColor("#6EE7B7"),
          Color.parseColor("#30D158")
        ),
        null
      )
      canvas.drawArc(rect, -90f, 360f * progress, false, arcPaint)
      val yPos = height / 2f - (boltPaint.descent() + boltPaint.ascent()) / 2f
      canvas.drawText("⚡", width / 2f, yPos, boltPaint)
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
