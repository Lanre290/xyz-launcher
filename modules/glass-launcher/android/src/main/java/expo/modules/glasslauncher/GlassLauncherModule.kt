package expo.modules.glasslauncher

import android.content.BroadcastReceiver
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.ApplicationInfo
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.drawable.BitmapDrawable
import android.graphics.drawable.Drawable
import android.net.Uri
import android.os.Build
import android.provider.Settings
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File
import java.io.FileOutputStream

class GlassLauncherModule : Module() {
  private var packageReceiver: BroadcastReceiver? = null

  private val context: Context
    get() = requireNotNull(appContext.reactContext) { "React context is not available" }

  override fun definition() = ModuleDefinition {
    Name("GlassLauncher")

    Events("onAppsChanged")

    OnStartObserving {
      registerPackageReceiver()
    }

    OnStopObserving {
      unregisterPackageReceiver()
    }

    OnDestroy {
      unregisterPackageReceiver()
    }

    AsyncFunction("getInstalledApps") {
      queryLaunchableApps()
    }

    AsyncFunction("launchApp") { packageName: String, activityName: String? ->
      val pm = context.packageManager
      val intent = if (!activityName.isNullOrBlank()) {
        Intent(Intent.ACTION_MAIN).apply {
          addCategory(Intent.CATEGORY_LAUNCHER)
          component = ComponentName(packageName, activityName)
          flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_RESET_TASK_IF_NEEDED
        }
      } else {
        pm.getLaunchIntentForPackage(packageName)?.apply {
          flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_RESET_TASK_IF_NEEDED
        }
      }

      if (intent != null) {
        context.startActivity(intent)
        true
      } else {
        false
      }
    }

    AsyncFunction("openAppInfo") { packageName: String ->
      val intent = Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS).apply {
        data = Uri.fromParts("package", packageName, null)
        flags = Intent.FLAG_ACTIVITY_NEW_TASK
      }
      context.startActivity(intent)
      true
    }

    AsyncFunction("requestUninstallApp") { packageName: String ->
      val intent = Intent(Intent.ACTION_DELETE).apply {
        data = Uri.fromParts("package", packageName, null)
        flags = Intent.FLAG_ACTIVITY_NEW_TASK
      }
      context.startActivity(intent)
      true
    }

    AsyncFunction("isDefaultLauncher") {
      val intent = Intent(Intent.ACTION_MAIN).apply {
        addCategory(Intent.CATEGORY_HOME)
      }
      val resolveInfo = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
        context.packageManager.resolveActivity(
          intent,
          PackageManager.ResolveInfoFlags.of(PackageManager.MATCH_DEFAULT_ONLY.toLong())
        )
      } else {
        @Suppress("DEPRECATION")
        context.packageManager.resolveActivity(intent, PackageManager.MATCH_DEFAULT_ONLY)
      }
      resolveInfo?.activityInfo?.packageName == context.packageName
    }

    AsyncFunction("openDefaultLauncherSettings") {
      val intent = Intent(Settings.ACTION_HOME_SETTINGS).apply {
        flags = Intent.FLAG_ACTIVITY_NEW_TASK
      }
      context.startActivity(intent)
      true
    }

    AsyncFunction("openWallpaperSettings") {
      val intent = Intent(Intent.ACTION_SET_WALLPAPER).apply {
        flags = Intent.FLAG_ACTIVITY_NEW_TASK
      }
      val chooser = Intent.createChooser(intent, "Choose Wallpaper").apply {
        flags = Intent.FLAG_ACTIVITY_NEW_TASK
      }
      context.startActivity(chooser)
      true
    }

    AsyncFunction("getDisplayCutoutInfo") {
      val density = context.resources.displayMetrics.density.coerceAtLeast(1f)
      val screenHeightPx = context.resources.displayMetrics.heightPixels
      val defaultResult = mapOf(
        "hasTopCutout" to false,
        "top" to 0.0,
        "bottom" to 0.0,
        "left" to 0.0,
        "right" to 0.0,
        "centerX" to 0.0,
        "width" to 0.0,
        "height" to 0.0,
        "safeInsetTop" to 0.0
      )

      if (Build.VERSION.SDK_INT < Build.VERSION_CODES.P) {
        return@AsyncFunction defaultResult
      }

      val activity = appContext.currentActivity ?: return@AsyncFunction defaultResult
      val rootInsets = activity.window?.decorView?.rootWindowInsets ?: return@AsyncFunction defaultResult
      val cutout = rootInsets.displayCutout ?: return@AsyncFunction defaultResult
      val safeTopDp = cutout.safeInsetTop / density.toDouble()

      // Find the physical top camera punch-hole / notch bounding rect
      val topRect = cutout.boundingRects.firstOrNull { rect ->
        rect.bottom > 0 && rect.top < screenHeightPx / 4
      }

      if (topRect != null) {
        val topDp = topRect.top / density.toDouble()
        val bottomDp = topRect.bottom / density.toDouble()
        val leftDp = topRect.left / density.toDouble()
        val rightDp = topRect.right / density.toDouble()
        mapOf(
          "hasTopCutout" to true,
          "top" to topDp,
          "bottom" to bottomDp,
          "left" to leftDp,
          "right" to rightDp,
          "centerX" to ((leftDp + rightDp) / 2.0),
          "width" to (rightDp - leftDp),
          "height" to (bottomDp - topDp),
          "safeInsetTop" to safeTopDp
        )
      } else if (safeTopDp > 0.0) {
        mapOf(
          "hasTopCutout" to true,
          "top" to 0.0,
          "bottom" to safeTopDp,
          "left" to 0.0,
          "right" to 0.0,
          "centerX" to 0.0,
          "width" to 0.0,
          "height" to safeTopDp,
          "safeInsetTop" to safeTopDp
        )
      } else {
        defaultResult
      }
    }
  }

  private fun queryLaunchableApps(): List<Map<String, Any>> {
    val pm = context.packageManager
    val selfPackage = context.packageName
    val mainIntent = Intent(Intent.ACTION_MAIN, null).apply {
      addCategory(Intent.CATEGORY_LAUNCHER)
    }

    val resolved = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
      pm.queryIntentActivities(
        mainIntent,
        PackageManager.ResolveInfoFlags.of(0L)
      )
    } else {
      @Suppress("DEPRECATION")
      pm.queryIntentActivities(mainIntent, 0)
    }

    val iconCacheDir = File(context.cacheDir, "glass_icons").apply {
      if (!exists()) mkdirs()
    }

    val seen = HashSet<String>()
    val apps = ArrayList<Map<String, Any>>(resolved.size)

    for (info in resolved) {
      val activityInfo = info.activityInfo ?: continue
      val packageName = activityInfo.packageName ?: continue
      if (packageName == selfPackage) continue

      val key = "$packageName/${activityInfo.name}"
      if (!seen.add(key)) continue

      val label = info.loadLabel(pm)?.toString()?.trim().orEmpty().ifEmpty { packageName }

      val pkgInfo = try {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
          pm.getPackageInfo(packageName, PackageManager.PackageInfoFlags.of(0L))
        } else {
          @Suppress("DEPRECATION")
          pm.getPackageInfo(packageName, 0)
        }
      } catch (_: Exception) {
        null
      }

      val lastUpdateTime = pkgInfo?.lastUpdateTime ?: 0L
      val firstInstallTime = pkgInfo?.firstInstallTime ?: 0L
      val appInfo = activityInfo.applicationInfo
      val isSystemApp = (appInfo.flags and ApplicationInfo.FLAG_SYSTEM) != 0

      val iconUri = getOrCacheIconUri(
        pm = pm,
        cacheDir = iconCacheDir,
        packageName = packageName,
        activityName = activityInfo.name,
        lastUpdateTime = lastUpdateTime,
        drawableProvider = { info.loadIcon(pm) }
      )

      val category = mapAndroidCategory(appInfo)

      apps.add(
        mapOf(
          "id" to key,
          "packageName" to packageName,
          "activityName" to activityInfo.name,
          "label" to label,
          "iconUri" to iconUri,
          "category" to category,
          "firstInstallTime" to firstInstallTime.toDouble(),
          "isSystemApp" to isSystemApp
        )
      )
    }

    apps.sortBy { (it["label"] as String).lowercase() }
    return apps
  }

  private fun getOrCacheIconUri(
    pm: PackageManager,
    cacheDir: File,
    packageName: String,
    activityName: String,
    lastUpdateTime: Long,
    drawableProvider: () -> Drawable
  ): String {
    val safeName = "${packageName}_${activityName.hashCode()}_$lastUpdateTime.png"
      .replace(Regex("[^a-zA-Z0-9._-]"), "_")
    val iconFile = File(cacheDir, safeName)

    if (!iconFile.exists() || iconFile.length() == 0L) {
      try {
        val drawable = drawableProvider()
        val bitmap = drawableToBitmap(drawable, ICON_SIZE_PX)
        FileOutputStream(iconFile).use { out ->
          bitmap.compress(Bitmap.CompressFormat.PNG, 95, out)
        }
        if (drawable !is BitmapDrawable) {
          bitmap.recycle()
        }
      } catch (_: Exception) {
        return ""
      }
    }

    return Uri.fromFile(iconFile).toString()
  }

  private fun drawableToBitmap(drawable: Drawable, sizePx: Int): Bitmap {
    if (drawable is BitmapDrawable && drawable.bitmap != null) {
      val bmp = drawable.bitmap
      if (bmp.width == sizePx && bmp.height == sizePx) {
        return bmp
      }
    }
    val bitmap = Bitmap.createBitmap(sizePx, sizePx, Bitmap.Config.ARGB_8888)
    val canvas = Canvas(bitmap)
    drawable.setBounds(0, 0, canvas.width, canvas.height)
    drawable.draw(canvas)
    return bitmap
  }

  private fun mapAndroidCategory(appInfo: ApplicationInfo): String {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return "Other"
    return when (appInfo.category) {
      ApplicationInfo.CATEGORY_SOCIAL -> "Social"
      ApplicationInfo.CATEGORY_AUDIO,
      ApplicationInfo.CATEGORY_VIDEO -> "Entertainment"
      ApplicationInfo.CATEGORY_IMAGE -> "Creativity"
      ApplicationInfo.CATEGORY_GAME -> "Games"
      ApplicationInfo.CATEGORY_PRODUCTIVITY -> "Productivity"
      ApplicationInfo.CATEGORY_NEWS -> "Information"
      ApplicationInfo.CATEGORY_MAPS -> "Travel"
      ApplicationInfo.CATEGORY_ACCESSIBILITY -> "Utilities"
      else -> "Other"
    }
  }

  private fun registerPackageReceiver() {
    if (packageReceiver != null) return
    val receiver = object : BroadcastReceiver() {
      override fun onReceive(ctx: Context?, intent: Intent?) {
        val action = intent?.action ?: return
        val pkg = intent.data?.schemeSpecificPart ?: ""
        sendEvent(
          "onAppsChanged",
          mapOf(
            "action" to action,
            "packageName" to pkg
          )
        )
      }
    }
    val filter = IntentFilter().apply {
      addAction(Intent.ACTION_PACKAGE_ADDED)
      addAction(Intent.ACTION_PACKAGE_REMOVED)
      addAction(Intent.ACTION_PACKAGE_CHANGED)
      addAction(Intent.ACTION_PACKAGE_REPLACED)
      addDataScheme("package")
    }
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
      context.registerReceiver(receiver, filter, Context.RECEIVER_NOT_EXPORTED)
    } else {
      context.registerReceiver(receiver, filter)
    }
    packageReceiver = receiver
  }

  private fun unregisterPackageReceiver() {
    packageReceiver?.let {
      try {
        context.unregisterReceiver(it)
      } catch (_: Exception) {
        // Receiver already unregistered
      }
    }
    packageReceiver = null
  }

  companion object {
    private const val ICON_SIZE_PX = 192
  }
}
