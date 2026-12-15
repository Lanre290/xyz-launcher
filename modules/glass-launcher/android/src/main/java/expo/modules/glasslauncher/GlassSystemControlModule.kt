package expo.modules.glasslauncher

import android.app.NotificationManager
import android.bluetooth.BluetoothManager
import android.content.BroadcastReceiver
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.res.Configuration
import android.hardware.camera2.CameraCharacteristics
import android.hardware.camera2.CameraManager
import android.location.LocationManager
import android.media.AudioDeviceInfo
import android.media.AudioManager
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import android.net.Uri
import android.net.wifi.WifiManager
import android.nfc.NfcAdapter
import android.os.BatteryManager
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.os.PowerManager
import android.provider.AlarmClock
import android.provider.MediaStore
import android.provider.Settings
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import kotlin.math.roundToInt

class GlassSystemControlModule : Module() {
  private var torchEnabled: Boolean = false
  private var torchCallback: CameraManager.TorchCallback? = null
  private var batteryReceiver: BroadcastReceiver? = null
  private var lastBatteryPercent: Int = -1
  private var lastIsCharging: Boolean? = null
  private var lastChargingType: String? = null

  private val context: Context
    get() = requireNotNull(appContext.reactContext) { "React context is not available" }

  override fun definition() = ModuleDefinition {
    Name("GlassSystemControl")

    Events("onTorchChanged", "onBatteryChanged")

    OnStartObserving {
      registerTorchCallback()
      registerBatteryReceiver()
    }

    OnStopObserving {
      unregisterTorchCallback()
      unregisterBatteryReceiver()
    }

    OnDestroy {
      unregisterTorchCallback()
      unregisterBatteryReceiver()
    }

    AsyncFunction("getSystemState") {
      buildSystemState()
    }

    AsyncFunction("setTorchEnabled") { enabled: Boolean ->
      val cm = context.getSystemService(Context.CAMERA_SERVICE) as? CameraManager
        ?: return@AsyncFunction false
      val cameraId = findTorchCameraId(cm) ?: return@AsyncFunction false
      try {
        cm.setTorchMode(cameraId, enabled)
        torchEnabled = enabled
        true
      } catch (_: Exception) {
        false
      }
    }

    AsyncFunction("setBrightness") { normalized: Double ->
      if (!Settings.System.canWrite(context)) {
        return@AsyncFunction false
      }
      val clamped = normalized.coerceIn(0.02, 1.0)
      val value = (clamped * 255.0).roundToInt().coerceIn(5, 255)
      try {
        Settings.System.putInt(
          context.contentResolver,
          Settings.System.SCREEN_BRIGHTNESS_MODE,
          Settings.System.SCREEN_BRIGHTNESS_MODE_MANUAL
        )
        Settings.System.putInt(
          context.contentResolver,
          Settings.System.SCREEN_BRIGHTNESS,
          value
        )
        true
      } catch (_: Exception) {
        false
      }
    }

    AsyncFunction("setAutoBrightness") { enabled: Boolean ->
      if (!Settings.System.canWrite(context)) {
        return@AsyncFunction false
      }
      try {
        Settings.System.putInt(
          context.contentResolver,
          Settings.System.SCREEN_BRIGHTNESS_MODE,
          if (enabled) Settings.System.SCREEN_BRIGHTNESS_MODE_AUTOMATIC
          else Settings.System.SCREEN_BRIGHTNESS_MODE_MANUAL
        )
        true
      } catch (_: Exception) {
        false
      }
    }

    AsyncFunction("cycleScreenTimeout") {
      if (!Settings.System.canWrite(context)) {
        return@AsyncFunction -1
      }
      val steps = intArrayOf(30_000, 60_000, 120_000, 300_000)
      val current = try {
        Settings.System.getInt(context.contentResolver, Settings.System.SCREEN_OFF_TIMEOUT, 60_000)
      } catch (_: Exception) {
        60_000
      }
      val next = steps.firstOrNull { it > current } ?: steps.first()
      try {
        Settings.System.putInt(context.contentResolver, Settings.System.SCREEN_OFF_TIMEOUT, next)
        next
      } catch (_: Exception) {
        -1
      }
    }

    AsyncFunction("setVolume") { normalized: Double, streamType: String? ->
      val audio = context.getSystemService(Context.AUDIO_SERVICE) as? AudioManager
        ?: return@AsyncFunction false
      val stream = when (streamType) {
        "ring" -> AudioManager.STREAM_RING
        "alarm" -> AudioManager.STREAM_ALARM
        else -> AudioManager.STREAM_MUSIC
      }
      val maxVol = audio.getStreamMaxVolume(stream).coerceAtLeast(1)
      val target = (normalized.coerceIn(0.0, 1.0) * maxVol).roundToInt().coerceIn(0, maxVol)
      try {
        audio.setStreamVolume(stream, target, 0)
        true
      } catch (_: Exception) {
        false
      }
    }

    AsyncFunction("cycleRingerMode") {
      val audio = context.getSystemService(Context.AUDIO_SERVICE) as? AudioManager
        ?: return@AsyncFunction "normal"
      val nm = context.getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager
      val canSilent = nm?.isNotificationPolicyAccessGranted == true

      val target = when (audio.ringerMode) {
        AudioManager.RINGER_MODE_NORMAL -> AudioManager.RINGER_MODE_VIBRATE
        AudioManager.RINGER_MODE_VIBRATE ->
          if (canSilent) AudioManager.RINGER_MODE_SILENT else AudioManager.RINGER_MODE_NORMAL
        else -> AudioManager.RINGER_MODE_NORMAL
      }

      try {
        audio.ringerMode = target
      } catch (_: Exception) {
        // Ignore if restricted
      }

      when (audio.ringerMode) {
        AudioManager.RINGER_MODE_SILENT -> "silent"
        AudioManager.RINGER_MODE_VIBRATE -> "vibrate"
        else -> "normal"
      }
    }

    AsyncFunction("setRotationLocked") { locked: Boolean ->
      if (!Settings.System.canWrite(context)) {
        return@AsyncFunction false
      }
      try {
        Settings.System.putInt(
          context.contentResolver,
          Settings.System.ACCELEROMETER_ROTATION,
          if (locked) 0 else 1
        )
        true
      } catch (_: Exception) {
        false
      }
    }

    AsyncFunction("setDndEnabled") { enabled: Boolean ->
      val nm = context.getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager
        ?: return@AsyncFunction false
      if (!nm.isNotificationPolicyAccessGranted) {
        return@AsyncFunction false
      }
      try {
        nm.setInterruptionFilter(
          if (enabled) NotificationManager.INTERRUPTION_FILTER_PRIORITY
          else NotificationManager.INTERRUPTION_FILTER_ALL
        )
        true
      } catch (_: Exception) {
        false
      }
    }

    AsyncFunction("openWriteSettingsPermission") {
      startSafeIntent(
        Intent(Settings.ACTION_MANAGE_WRITE_SETTINGS).apply {
          data = Uri.parse("package:${context.packageName}")
        }
      )
    }

    AsyncFunction("openDndPermissionSettings") {
      startSafeIntent(Intent(Settings.ACTION_NOTIFICATION_POLICY_ACCESS_SETTINGS))
    }

    AsyncFunction("openInternetPanel") {
      val intent = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
        Intent(Settings.Panel.ACTION_INTERNET_CONNECTIVITY)
      } else {
        Intent(Settings.ACTION_WIFI_SETTINGS)
      }
      startSafeIntent(intent)
    }

    AsyncFunction("openBluetoothSettings") {
      startSafeIntent(Intent(Settings.ACTION_BLUETOOTH_SETTINGS))
    }

    AsyncFunction("openAirplaneModeSettings") {
      startSafeIntent(Intent(Settings.ACTION_AIRPLANE_MODE_SETTINGS))
    }

    AsyncFunction("openLocationSettings") {
      startSafeIntent(Intent(Settings.ACTION_LOCATION_SOURCE_SETTINGS))
    }

    AsyncFunction("openPowerSaveSettings") {
      startSafeIntent(Intent(Settings.ACTION_BATTERY_SAVER_SETTINGS))
    }

    AsyncFunction("openNfcSettings") {
      if (!startSafeIntent(Intent(Settings.ACTION_NFC_SETTINGS))) {
        startSafeIntent(Intent(Settings.ACTION_WIRELESS_SETTINGS))
      } else {
        true
      }
    }

    AsyncFunction("openHotspotSettings") {
      val tetherIntent = Intent(Intent.ACTION_MAIN).apply {
        component = ComponentName(
          "com.android.settings",
          "com.android.settings.TetherSettings"
        )
      }
      if (!startSafeIntent(tetherIntent)) {
        startSafeIntent(Intent(Settings.ACTION_WIRELESS_SETTINGS))
      } else {
        true
      }
    }

    AsyncFunction("openCastSettings") {
      if (!startSafeIntent(Intent(Settings.ACTION_CAST_SETTINGS))) {
        startSafeIntent(Intent(Settings.ACTION_DISPLAY_SETTINGS))
      } else {
        true
      }
    }

    AsyncFunction("openDisplaySettings") {
      startSafeIntent(Intent(Settings.ACTION_DISPLAY_SETTINGS))
    }

    AsyncFunction("openSystemSettings") {
      startSafeIntent(Intent(Settings.ACTION_SETTINGS))
    }

    AsyncFunction("openCamera") {
      startSafeIntent(Intent(MediaStore.INTENT_ACTION_STILL_IMAGE_CAMERA))
    }

    AsyncFunction("openTimer") {
      if (!startSafeIntent(Intent(AlarmClock.ACTION_SHOW_TIMERS))) {
        startSafeIntent(Intent(AlarmClock.ACTION_SHOW_ALARMS))
      } else {
        true
      }
    }

    AsyncFunction("openAlarms") {
      startSafeIntent(Intent(AlarmClock.ACTION_SHOW_ALARMS))
    }

    AsyncFunction("openCalculator") {
      startSafeIntent(
        Intent(Intent.ACTION_MAIN).apply {
          addCategory(Intent.CATEGORY_APP_CALCULATOR)
        }
      )
    }
  }

  private fun startSafeIntent(intent: Intent): Boolean {
    return try {
      intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      context.startActivity(intent)
      true
    } catch (_: Exception) {
      false
    }
  }

  private fun buildSystemState(): Map<String, Any> {
    val audio = context.getSystemService(Context.AUDIO_SERVICE) as? AudioManager
    val maxMusic = audio?.getStreamMaxVolume(AudioManager.STREAM_MUSIC)?.coerceAtLeast(1) ?: 15
    val curMusic = audio?.getStreamVolume(AudioManager.STREAM_MUSIC) ?: 0
    val volumeNormalized = curMusic.toDouble() / maxMusic.toDouble()

    val ringerMode = when (audio?.ringerMode) {
      AudioManager.RINGER_MODE_SILENT -> "silent"
      AudioManager.RINGER_MODE_VIBRATE -> "vibrate"
      else -> "normal"
    }

    val brightnessRaw = try {
      Settings.System.getInt(context.contentResolver, Settings.System.SCREEN_BRIGHTNESS, 128)
    } catch (_: Exception) {
      128
    }
    val brightnessNormalized = (brightnessRaw.toDouble() / 255.0).coerceIn(0.0, 1.0)

    val autoBrightness = try {
      Settings.System.getInt(
        context.contentResolver,
        Settings.System.SCREEN_BRIGHTNESS_MODE,
        Settings.System.SCREEN_BRIGHTNESS_MODE_MANUAL
      ) == Settings.System.SCREEN_BRIGHTNESS_MODE_AUTOMATIC
    } catch (_: Exception) {
      false
    }

    val screenTimeoutMs = try {
      Settings.System.getInt(context.contentResolver, Settings.System.SCREEN_OFF_TIMEOUT, 60_000)
    } catch (_: Exception) {
      60_000
    }

    val rotationLocked = try {
      Settings.System.getInt(context.contentResolver, Settings.System.ACCELEROMETER_ROTATION, 1) == 0
    } catch (_: Exception) {
      false
    }

    val airplaneMode = try {
      Settings.Global.getInt(context.contentResolver, Settings.Global.AIRPLANE_MODE_ON, 0) != 0
    } catch (_: Exception) {
      false
    }

    val wifiManager = context.applicationContext.getSystemService(Context.WIFI_SERVICE) as? WifiManager
    val wifiEnabled = try {
      wifiManager?.isWifiEnabled == true
    } catch (_: Exception) {
      false
    }

    val connManager = context.getSystemService(Context.CONNECTIVITY_SERVICE) as? ConnectivityManager
    val activeCaps = connManager?.getNetworkCapabilities(connManager.activeNetwork)
    val wifiConnected = activeCaps?.hasTransport(NetworkCapabilities.TRANSPORT_WIFI) == true
    val cellularConnected = activeCaps?.hasTransport(NetworkCapabilities.TRANSPORT_CELLULAR) == true

    val bluetoothEnabled = try {
      val bm = context.getSystemService(Context.BLUETOOTH_SERVICE) as? BluetoothManager
      bm?.adapter?.isEnabled == true
    } catch (_: SecurityException) {
      false
    } catch (_: Exception) {
      false
    }

    val locationManager = context.getSystemService(Context.LOCATION_SERVICE) as? LocationManager
    val locationEnabled = try {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
        locationManager?.isLocationEnabled == true
      } else {
        @Suppress("DEPRECATION")
        locationManager?.isProviderEnabled(LocationManager.GPS_PROVIDER) == true
      }
    } catch (_: Exception) {
      false
    }

    val powerManager = context.getSystemService(Context.POWER_SERVICE) as? PowerManager
    val powerSaveMode = try {
      powerManager?.isPowerSaveMode == true
    } catch (_: Exception) {
      false
    }

    val nfcEnabled = try {
      NfcAdapter.getDefaultAdapter(context)?.isEnabled == true
    } catch (_: Exception) {
      false
    }

    val darkModeEnabled =
      (context.resources.configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK) ==
        Configuration.UI_MODE_NIGHT_YES

    val nm = context.getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager
    val dndPermissionGranted = nm?.isNotificationPolicyAccessGranted == true
    val dndEnabled = if (nm != null) {
      nm.currentInterruptionFilter != NotificationManager.INTERRUPTION_FILTER_ALL
    } else {
      false
    }

    val batteryIntent = context.registerReceiver(null, IntentFilter(Intent.ACTION_BATTERY_CHANGED))
    val (batteryPercent, isCharging, chargingType) = parseBatteryIntent(batteryIntent)

    val (audioOutputName, audioOutputType) = resolveActiveAudioOutput(audio)

    return mapOf(
      "torchEnabled" to torchEnabled,
      "brightness" to brightnessNormalized,
      "autoBrightness" to autoBrightness,
      "screenTimeoutMs" to screenTimeoutMs,
      "volume" to volumeNormalized,
      "ringerMode" to ringerMode,
      "audioOutputName" to audioOutputName,
      "audioOutputType" to audioOutputType,
      "rotationLocked" to rotationLocked,
      "airplaneMode" to airplaneMode,
      "wifiEnabled" to wifiEnabled,
      "wifiConnected" to wifiConnected,
      "cellularConnected" to cellularConnected,
      "bluetoothEnabled" to bluetoothEnabled,
      "locationEnabled" to locationEnabled,
      "powerSaveMode" to powerSaveMode,
      "nfcEnabled" to nfcEnabled,
      "darkModeEnabled" to darkModeEnabled,
      "dndEnabled" to dndEnabled,
      "canWriteSettings" to Settings.System.canWrite(context),
      "canAccessDnd" to dndPermissionGranted,
      "batteryPercent" to batteryPercent,
      "isCharging" to isCharging,
      "chargingType" to chargingType
    )
  }

  private fun resolveActiveAudioOutput(audio: AudioManager?): Pair<String, String> {
    if (audio == null) return Pair("Phone Speaker", "speaker")
    return try {
      val outputs = audio.getDevices(AudioManager.GET_DEVICES_OUTPUTS)
      // 1. Prefer connected Bluetooth / BLE audio devices
      val btDevice = outputs.firstOrNull { dev ->
        dev.type == AudioDeviceInfo.TYPE_BLUETOOTH_A2DP ||
          (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S &&
            (dev.type == AudioDeviceInfo.TYPE_BLE_HEADSET ||
              dev.type == AudioDeviceInfo.TYPE_BLE_SPEAKER)) ||
          dev.type == AudioDeviceInfo.TYPE_BLUETOOTH_SCO
      }
      if (btDevice != null) {
        val rawName = btDevice.productName?.toString()?.trim().orEmpty()
        val cleanName = if (rawName.isNotEmpty() && !rawName.equals(Build.MODEL, ignoreCase = true)) {
          rawName
        } else {
          "Bluetooth Audio"
        }
        return Pair(cleanName, "bluetooth")
      }

      // 2. Wired / USB headphones
      val wired = outputs.firstOrNull { dev ->
        dev.type == AudioDeviceInfo.TYPE_WIRED_HEADSET ||
          dev.type == AudioDeviceInfo.TYPE_WIRED_HEADPHONES ||
          dev.type == AudioDeviceInfo.TYPE_USB_HEADSET ||
          dev.type == AudioDeviceInfo.TYPE_USB_DEVICE
      }
      if (wired != null) {
        val rawName = wired.productName?.toString()?.trim().orEmpty()
        val cleanName = if (rawName.isNotEmpty() && !rawName.equals(Build.MODEL, ignoreCase = true)) {
          rawName
        } else {
          "Headphones"
        }
        return Pair(cleanName, "headphones")
      }

      Pair("Phone Speaker", "speaker")
    } catch (_: Exception) {
      Pair("Phone Speaker", "speaker")
    }
  }

  private fun findTorchCameraId(cm: CameraManager): String? {
    return try {
      cm.cameraIdList.firstOrNull { id ->
        val chars = cm.getCameraCharacteristics(id)
        val hasFlash = chars.get(CameraCharacteristics.FLASH_INFO_AVAILABLE) == true
        val facing = chars.get(CameraCharacteristics.LENS_FACING)
        hasFlash && facing == CameraCharacteristics.LENS_FACING_BACK
      } ?: cm.cameraIdList.firstOrNull { id ->
        cm.getCameraCharacteristics(id).get(CameraCharacteristics.FLASH_INFO_AVAILABLE) == true
      }
    } catch (_: Exception) {
      null
    }
  }

  private fun registerTorchCallback() {
    if (torchCallback != null) return
    val cm = context.getSystemService(Context.CAMERA_SERVICE) as? CameraManager ?: return
    val cb = object : CameraManager.TorchCallback() {
      override fun onTorchModeChanged(cameraId: String, enabled: Boolean) {
        torchEnabled = enabled
        sendEvent("onTorchChanged", mapOf("enabled" to enabled))
      }
    }
    try {
      cm.registerTorchCallback(cb, Handler(Looper.getMainLooper()))
      torchCallback = cb
    } catch (_: Exception) {
      // Ignore on devices without torch
    }
  }

  private fun unregisterTorchCallback() {
    val cb = torchCallback ?: return
    val cm = context.getSystemService(Context.CAMERA_SERVICE) as? CameraManager
    try {
      cm?.unregisterTorchCallback(cb)
    } catch (_: Exception) {
      // Ignore
    }
    torchCallback = null
  }

  private fun parseBatteryIntent(intent: Intent?): Triple<Int, Boolean, String> {
    val level = intent?.getIntExtra(BatteryManager.EXTRA_LEVEL, -1) ?: -1
    val scale = intent?.getIntExtra(BatteryManager.EXTRA_SCALE, 100) ?: 100
    val percent = if (level >= 0 && scale > 0) ((level * 100f) / scale).roundToInt() else -1
    val status = intent?.getIntExtra(BatteryManager.EXTRA_STATUS, -1) ?: -1
    val isCharging = status == BatteryManager.BATTERY_STATUS_CHARGING ||
      status == BatteryManager.BATTERY_STATUS_FULL
    val plugged = intent?.getIntExtra(BatteryManager.EXTRA_PLUGGED, 0) ?: 0
    val chargingType = when {
      !isCharging -> "none"
      (plugged and BatteryManager.BATTERY_PLUGGED_WIRELESS) != 0 -> "wireless"
      (plugged and BatteryManager.BATTERY_PLUGGED_AC) != 0 -> "ac"
      (plugged and BatteryManager.BATTERY_PLUGGED_USB) != 0 -> "usb"
      else -> "ac"
    }
    return Triple(percent, isCharging, chargingType)
  }

  private fun registerBatteryReceiver() {
    if (batteryReceiver != null) return
    val receiver = object : BroadcastReceiver() {
      override fun onReceive(ctx: Context?, intent: Intent?) {
        val (percent, charging, type) = parseBatteryIntent(intent)
        if (percent == lastBatteryPercent && charging == lastIsCharging && type == lastChargingType) {
          return
        }
        lastBatteryPercent = percent
        lastIsCharging = charging
        lastChargingType = type
        sendEvent(
          "onBatteryChanged",
          mapOf(
            "batteryPercent" to percent,
            "isCharging" to charging,
            "chargingType" to type
          )
        )
      }
    }
    try {
      context.registerReceiver(receiver, IntentFilter(Intent.ACTION_BATTERY_CHANGED))
      batteryReceiver = receiver
    } catch (_: Exception) {
      // Non-fatal
    }
  }

  private fun unregisterBatteryReceiver() {
    val receiver = batteryReceiver ?: return
    try {
      context.unregisterReceiver(receiver)
    } catch (_: Exception) {
      // Ignore
    }
    batteryReceiver = null
  }
}
