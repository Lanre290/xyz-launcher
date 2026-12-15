package expo.modules.glasslauncher

import android.appwidget.AppWidgetHost
import android.appwidget.AppWidgetHostView
import android.appwidget.AppWidgetManager
import android.content.Context
import android.widget.FrameLayout
import expo.modules.kotlin.AppContext
import expo.modules.kotlin.views.ExpoView

object GlassAppWidgetHostManager {
  const val HOST_ID = 0x58595A // "XYZ"
  private var host: AppWidgetHost? = null
  private var listening = false

  fun getHost(context: Context): AppWidgetHost {
    val existing = host
    if (existing != null) return existing
    val created = AppWidgetHost(context.applicationContext, HOST_ID)
    host = created
    return created
  }

  fun ensureListening(context: Context) {
    val h = getHost(context)
    if (!listening) {
      try {
        h.startListening()
        listening = true
      } catch (_: Exception) {
        // Non-fatal
      }
    }
  }
}

class GlassAppWidgetView(
  context: Context,
  appContext: AppContext
) : ExpoView(context, appContext) {
  private var currentWidgetId: Int = -1
  private var hostView: AppWidgetHostView? = null

  fun setAppWidgetId(widgetId: Int) {
    if (widgetId == currentWidgetId) return
    currentWidgetId = widgetId
    removeAllViews()
    hostView = null

    if (widgetId <= 0) return

    try {
      GlassAppWidgetHostManager.ensureListening(context)
      val manager = AppWidgetManager.getInstance(context)
      val info = manager.getAppWidgetInfo(widgetId) ?: return
      val view = GlassAppWidgetHostManager.getHost(context)
        .createView(context.applicationContext, widgetId, info)
      view.setAppWidget(widgetId, info)
      val params = FrameLayout.LayoutParams(
        FrameLayout.LayoutParams.MATCH_PARENT,
        FrameLayout.LayoutParams.MATCH_PARENT
      )
      addView(view, params)
      hostView = view
    } catch (_: Exception) {
      // Widget not bound or provider unavailable
    }
  }
}
