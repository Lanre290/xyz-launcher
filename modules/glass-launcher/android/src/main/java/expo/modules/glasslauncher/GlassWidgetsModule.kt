package expo.modules.glasslauncher

import android.Manifest
import android.app.AlarmManager
import android.app.AppOpsManager
import android.app.usage.UsageStatsManager
import android.appwidget.AppWidgetManager
import android.bluetooth.BluetoothAdapter
import android.bluetooth.BluetoothDevice
import android.bluetooth.BluetoothManager
import android.content.ClipData
import android.content.ClipboardManager
import android.content.ComponentName
import android.content.ContentUris
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import android.net.TrafficStats
import android.os.Build
import android.os.Process
import android.provider.CalendarContract
import android.provider.ContactsContract
import android.provider.MediaStore
import android.provider.Settings
import androidx.core.content.ContextCompat
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.util.Calendar

class GlassWidgetsModule : Module() {
  private val context: Context
    get() = requireNotNull(appContext.reactContext) { "React context is not available" }

  override fun definition() = ModuleDefinition {
    Name("GlassWidgets")

    View(GlassAppWidgetView::class) {
      Prop("appWidgetId") { view: GlassAppWidgetView, widgetId: Int ->
        view.setAppWidgetId(widgetId)
      }
    }

    AsyncFunction("getNextAlarm") {
      val am = context.getSystemService(Context.ALARM_SERVICE) as? AlarmManager
        ?: return@AsyncFunction null
      val next = try {
        am.nextAlarmClock
      } catch (_: Exception) {
        null
      } ?: return@AsyncFunction null
      mapOf(
        "triggerTimeMs" to next.triggerTime.toDouble()
      )
    }

    AsyncFunction("getBluetoothDeviceBatteries") {
      val bm = context.getSystemService(Context.BLUETOOTH_SERVICE) as? BluetoothManager
      val adapter: BluetoothAdapter? = bm?.adapter
      if (adapter == null || !adapter.isEnabled) {
        return@AsyncFunction emptyList<Map<String, Any>>()
      }
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
        val granted = ContextCompat.checkSelfPermission(
          context,
          Manifest.permission.BLUETOOTH_CONNECT
        ) == PackageManager.PERMISSION_GRANTED
        if (!granted) return@AsyncFunction emptyList<Map<String, Any>>()
      }

      val results = ArrayList<Map<String, Any>>()
      val bonded = try {
        adapter.bondedDevices ?: emptySet()
      } catch (_: SecurityException) {
        emptySet()
      }

      for (device in bonded) {
        try {
          val batteryMethod = BluetoothDevice::class.java.getMethod("getBatteryLevel")
          val level = (batteryMethod.invoke(device) as? Int) ?: -1
          if (level in 0..100) {
            val connectedMethod = try {
              BluetoothDevice::class.java.getMethod("isConnected")
            } catch (_: Exception) {
              null
            }
            val isConnected = (connectedMethod?.invoke(device) as? Boolean) ?: true
            results.add(
              mapOf(
                "name" to (device.name ?: "Bluetooth Device"),
                "batteryPercent" to level,
                "connected" to isConnected
              )
            )
          }
        } catch (_: Exception) {
          // Device doesn't report battery level
        }
      }
      results
    }

    AsyncFunction("getNetworkSnapshot") {
      val cm = context.getSystemService(Context.CONNECTIVITY_SERVICE) as? ConnectivityManager
      val activeNet = cm?.activeNetwork
      val caps = if (activeNet != null) cm.getNetworkCapabilities(activeNet) else null
      val transport = when {
        caps == null -> "Offline"
        caps.hasTransport(NetworkCapabilities.TRANSPORT_WIFI) -> "Wi-Fi"
        caps.hasTransport(NetworkCapabilities.TRANSPORT_CELLULAR) -> "Mobile Data"
        caps.hasTransport(NetworkCapabilities.TRANSPORT_ETHERNET) -> "Ethernet"
        else -> "Connected"
      }

      val totalRx = TrafficStats.getTotalRxBytes().coerceAtLeast(0L)
      val totalTx = TrafficStats.getTotalTxBytes().coerceAtLeast(0L)
      val mobileRx = TrafficStats.getMobileRxBytes().coerceAtLeast(0L)
      val mobileTx = TrafficStats.getMobileTxBytes().coerceAtLeast(0L)

      mapOf(
        "transport" to transport,
        "totalRxBytes" to totalRx.toDouble(),
        "totalTxBytes" to totalTx.toDouble(),
        "mobileTotalBytes" to (mobileRx + mobileTx).toDouble(),
        "timestampMs" to System.currentTimeMillis().toDouble()
      )
    }

    AsyncFunction("hasCalendarPermission") {
      ContextCompat.checkSelfPermission(
        context,
        Manifest.permission.READ_CALENDAR
      ) == PackageManager.PERMISSION_GRANTED
    }

    AsyncFunction("getUpcomingCalendarEvents") { limit: Int? ->
      val granted = ContextCompat.checkSelfPermission(
        context,
        Manifest.permission.READ_CALENDAR
      ) == PackageManager.PERMISSION_GRANTED
      if (!granted) return@AsyncFunction emptyList<Map<String, Any>>()

      val maxItems = (limit ?: 5).coerceIn(1, 15)
      val now = System.currentTimeMillis()
      val end = now + 7L * 24L * 60L * 60L * 1000L

      val builder = CalendarContract.Instances.CONTENT_URI.buildUpon()
      ContentUris.appendId(builder, now)
      ContentUris.appendId(builder, end)

      val projection = arrayOf(
        CalendarContract.Instances.EVENT_ID,
        CalendarContract.Instances.TITLE,
        CalendarContract.Instances.BEGIN,
        CalendarContract.Instances.END,
        CalendarContract.Instances.ALL_DAY
      )

      val events = ArrayList<Map<String, Any>>()
      try {
        context.contentResolver.query(
          builder.build(),
          projection,
          null,
          null,
          "${CalendarContract.Instances.BEGIN} ASC"
        )?.use { cursor ->
          while (cursor.moveToNext() && events.size < maxItems) {
            val id = cursor.getLong(0)
            val title = cursor.getString(1)?.trim().orEmpty()
            val begin = cursor.getLong(2)
            val endMs = cursor.getLong(3)
            val allDay = cursor.getInt(4) == 1
            if (title.isNotEmpty()) {
              events.add(
                mapOf(
                  "id" to "$id-$begin",
                  "title" to title,
                  "startMs" to begin.toDouble(),
                  "endMs" to endMs.toDouble(),
                  "allDay" to allDay
                )
              )
            }
          }
        }
      } catch (_: Exception) {
        // Non-fatal
      }
      events
    }

    AsyncFunction("openVoiceRecorder") {
      try {
        val intent = Intent(MediaStore.Audio.Media.RECORD_SOUND_ACTION).apply {
          addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        }
        context.startActivity(intent)
        true
      } catch (_: Exception) {
        false
      }
    }

    AsyncFunction("openScreenRecorder") {
      val candidates = listOf(
        Intent("com.samsung.android.app.smartcapture.action.SCREEN_RECORDER"),
        Intent("android.settings.CAST_SETTINGS"),
        Intent(Settings.ACTION_DISPLAY_SETTINGS)
      )
      for (intent in candidates) {
        try {
          intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
          context.startActivity(intent)
          return@AsyncFunction true
        } catch (_: Exception) {
          // Try next fallback
        }
      }
      false
    }

    AsyncFunction("hasContactsPermission") {
      ContextCompat.checkSelfPermission(
        context,
        Manifest.permission.READ_CONTACTS
      ) == PackageManager.PERMISSION_GRANTED
    }

    AsyncFunction("searchContacts") { query: String ->
      val granted = ContextCompat.checkSelfPermission(
        context,
        Manifest.permission.READ_CONTACTS
      ) == PackageManager.PERMISSION_GRANTED
      val trimmed = query.trim()
      if (!granted || trimmed.isEmpty()) return@AsyncFunction emptyList<Map<String, Any>>()

      val results = ArrayList<Map<String, Any>>()
      val seen = HashSet<String>()
      val projection = arrayOf(
        ContactsContract.CommonDataKinds.Phone.CONTACT_ID,
        ContactsContract.CommonDataKinds.Phone.DISPLAY_NAME,
        ContactsContract.CommonDataKinds.Phone.NUMBER
      )
      val selection = "${ContactsContract.CommonDataKinds.Phone.DISPLAY_NAME} LIKE ? OR ${ContactsContract.CommonDataKinds.Phone.NUMBER} LIKE ?"
      val likeArg = "%$trimmed%"
      try {
        context.contentResolver.query(
          ContactsContract.CommonDataKinds.Phone.CONTENT_URI,
          projection,
          selection,
          arrayOf(likeArg, likeArg),
          "${ContactsContract.CommonDataKinds.Phone.DISPLAY_NAME} ASC"
        )?.use { cursor ->
          while (cursor.moveToNext() && results.size < 8) {
            val id = cursor.getString(0) ?: continue
            val name = cursor.getString(1)?.trim().orEmpty()
            val phone = cursor.getString(2)?.trim().orEmpty()
            if (name.isNotEmpty() && phone.isNotEmpty() && seen.add("$id:$phone")) {
              results.add(
                mapOf(
                  "id" to "$id:$phone",
                  "name" to name,
                  "phone" to phone
                )
              )
            }
          }
        }
      } catch (_: Exception) {
        // Non-fatal
      }
      results
    }

    AsyncFunction("getInstalledAndroidWidgets") {
      val manager = AppWidgetManager.getInstance(context)
      val pm = context.packageManager
      val providers = try {
        manager.installedProviders
      } catch (_: Exception) {
        emptyList()
      }

      providers.take(80).map { info ->
        val label = try {
          info.loadLabel(pm)?.toString()?.trim().orEmpty()
        } catch (_: Exception) {
          info.provider.shortClassName
        }
        val appName = try {
          val appInfo = pm.getApplicationInfo(info.provider.packageName, 0)
          pm.getApplicationLabel(appInfo).toString()
        } catch (_: Exception) {
          info.provider.packageName
        }
        mapOf(
          "component" to info.provider.flattenToString(),
          "packageName" to info.provider.packageName,
          "appName" to appName,
          "label" to if (label.isNotEmpty()) label else appName,
          "minWidth" to info.minWidth,
          "minHeight" to info.minHeight
        )
      }.sortedBy { (it["appName"] as String).lowercase() }
    }

    AsyncFunction("bindAndroidWidget") { providerComponent: String ->
      val comp = ComponentName.unflattenFromString(providerComponent)
        ?: return@AsyncFunction mapOf("appWidgetId" to -1, "bound" to false)
      val host = GlassAppWidgetHostManager.getHost(context)
      GlassAppWidgetHostManager.ensureListening(context)
      val manager = AppWidgetManager.getInstance(context)
      val appWidgetId = host.allocateAppWidgetId()
      val allowed = try {
        manager.bindAppWidgetIdIfAllowed(appWidgetId, comp)
      } catch (_: Exception) {
        false
      }

      if (allowed) {
        return@AsyncFunction mapOf("appWidgetId" to appWidgetId, "bound" to true)
      }

      // Ask Android system to grant widget bind permission for this launcher
      try {
        val bindIntent = Intent(AppWidgetManager.ACTION_APPWIDGET_BIND).apply {
          putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, appWidgetId)
          putExtra(AppWidgetManager.EXTRA_APPWIDGET_PROVIDER, comp)
          addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        }
        val activity = appContext.currentActivity
        if (activity != null) {
          activity.startActivityForResult(bindIntent, 9201)
        } else {
          context.startActivity(bindIntent)
        }
      } catch (_: Exception) {
        host.deleteAppWidgetId(appWidgetId)
        return@AsyncFunction mapOf("appWidgetId" to -1, "bound" to false)
      }

      mapOf("appWidgetId" to appWidgetId, "bound" to false)
    }

    AsyncFunction("deleteAndroidWidget") { appWidgetId: Int ->
      if (appWidgetId <= 0) return@AsyncFunction false
      try {
        GlassAppWidgetHostManager.getHost(context).deleteAppWidgetId(appWidgetId)
        true
      } catch (_: Exception) {
        false
      }
    }

    AsyncFunction("hasUsageStatsPermission") {
      checkUsageStatsPermission()
    }

    AsyncFunction("openUsageStatsSettings") {
      try {
        val intent = Intent(Settings.ACTION_USAGE_ACCESS_SETTINGS).apply {
          addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        }
        context.startActivity(intent)
        true
      } catch (_: Exception) {
        false
      }
    }

    AsyncFunction("getDailyAppUsage") {
      if (!checkUsageStatsPermission()) {
        return@AsyncFunction mapOf(
          "granted" to false,
          "totalScreenTimeMs" to 0.0,
          "apps" to emptyList<Map<String, Any>>()
        )
      }
      val usm = context.getSystemService(Context.USAGE_STATS_SERVICE) as? UsageStatsManager
        ?: return@AsyncFunction mapOf(
          "granted" to false,
          "totalScreenTimeMs" to 0.0,
          "apps" to emptyList<Map<String, Any>>()
        )

      val cal = Calendar.getInstance().apply {
        set(Calendar.HOUR_OF_DAY, 0)
        set(Calendar.MINUTE, 0)
        set(Calendar.SECOND, 0)
        set(Calendar.MILLISECOND, 0)
      }
      val start = cal.timeInMillis
      val end = System.currentTimeMillis()
      val stats = try {
        usm.queryUsageStats(UsageStatsManager.INTERVAL_DAILY, start, end) ?: emptyList()
      } catch (_: Exception) {
        emptyList()
      }

      val pm = context.packageManager
      val merged = HashMap<String, Long>()
      for (s in stats) {
        val t = s.totalTimeInForeground
        if (t > 10_000L && s.packageName != context.packageName) {
          merged[s.packageName] = (merged[s.packageName] ?: 0L) + t
        }
      }

      var totalMs = 0L
      val appList = merged.entries
        .sortedByDescending { it.value }
        .take(12)
        .map { (pkg, ms) ->
          totalMs += ms
          val label = try {
            val ai = pm.getApplicationInfo(pkg, 0)
            pm.getApplicationLabel(ai).toString()
          } catch (_: Exception) {
            pkg
          }
          mapOf(
            "packageName" to pkg,
            "appName" to label,
            "totalTimeMs" to ms.toDouble()
          )
        }

      mapOf(
        "granted" to true,
        "totalScreenTimeMs" to totalMs.toDouble(),
        "apps" to appList
      )
    }

    AsyncFunction("getClipboardText") {
      try {
        val cm = context.getSystemService(Context.CLIPBOARD_SERVICE) as? ClipboardManager
        val clip = cm?.primaryClip
        if (clip != null && clip.itemCount > 0) {
          clip.getItemAt(0).coerceToText(context)?.toString()?.trim().orEmpty()
        } else {
          ""
        }
      } catch (_: Exception) {
        ""
      }
    }

    AsyncFunction("setClipboardText") { text: String ->
      try {
        val cm = context.getSystemService(Context.CLIPBOARD_SERVICE) as? ClipboardManager
          ?: return@AsyncFunction false
        cm.setPrimaryClip(ClipData.newPlainText("xyz", text))
        true
      } catch (_: Exception) {
        false
      }
    }
  }

  private fun checkUsageStatsPermission(): Boolean {
    return try {
      val appOps = context.getSystemService(Context.APP_OPS_SERVICE) as? AppOpsManager
        ?: return false
      val mode = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
        appOps.unsafeCheckOpNoThrow(
          AppOpsManager.OPSTR_GET_USAGE_STATS,
          Process.myUid(),
          context.packageName
        )
      } else {
        @Suppress("DEPRECATION")
        appOps.checkOpNoThrow(
          AppOpsManager.OPSTR_GET_USAGE_STATS,
          Process.myUid(),
          context.packageName
        )
      }
      mode == AppOpsManager.MODE_ALLOWED
    } catch (_: Exception) {
      false
    }
  }
}
