package com.omniverselogix.app.widgets

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.widget.RemoteViews
import com.omniverselogix.app.MainActivity
import com.omniverselogix.app.R
import com.omniverselogix.app.data.SecurePrefs
import com.omniverselogix.app.workers.SyncWorker
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.WorkManager

object WidgetSyncHelper {
    const val ACTION_REFRESH = "com.omniverselogix.app.ACTION_REFRESH_WIDGETS"

    fun refreshAllWidgets(context: Context) {
        val mgr = AppWidgetManager.getInstance(context)
        val kpiIds = mgr.getAppWidgetIds(ComponentName(context, KpiSummaryWidgetProvider::class.java))
        if (kpiIds.isNotEmpty()) {
            KpiSummaryWidgetProvider.updateWidgets(context, mgr, kpiIds)
        }
        val alertIds = mgr.getAppWidgetIds(ComponentName(context, AlertsWidgetProvider::class.java))
        if (alertIds.isNotEmpty()) {
            AlertsWidgetProvider.updateWidgets(context, mgr, alertIds)
        }
    }

    fun launchIntent(context: Context, reqCode: Int, tab: String, tool: String? = null, route: String = "/"): PendingIntent {
        val intent = Intent(context, MainActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP
            putExtra("target_tab", tab)
            if (tool != null) putExtra("target_tool", tool)
            putExtra("target_route", route)
        }
        return PendingIntent.getActivity(
            context,
            reqCode,
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
    }
}

class KpiSummaryWidgetProvider : AppWidgetProvider() {
    override fun onUpdate(context: Context, appWidgetManager: AppWidgetManager, appWidgetIds: IntArray) {
        updateWidgets(context, appWidgetManager, appWidgetIds)
    }

    override fun onReceive(context: Context, intent: Intent) {
        super.onReceive(context, intent)
        if (intent.action == WidgetSyncHelper.ACTION_REFRESH) {
            WorkManager.getInstance(context).enqueue(OneTimeWorkRequestBuilder<SyncWorker>().build())
        }
    }

    companion object {
        fun updateWidgets(context: Context, mgr: AppWidgetManager, ids: IntArray) {
            val prefs = SecurePrefs(context)
            val refreshIntent = Intent(context, KpiSummaryWidgetProvider::class.java).apply {
                action = WidgetSyncHelper.ACTION_REFRESH
            }
            val refreshPi = PendingIntent.getBroadcast(
                context, 901, refreshIntent, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
            )
            val openPi = WidgetSyncHelper.launchIntent(context, 902, "web", route = "/")

            for (id in ids) {
                val views = RemoteViews(context.packageName, R.layout.widget_kpi)
                views.setTextViewText(R.id.tv_kpi_revenue, prefs.cachedCashCollected)
                views.setTextViewText(R.id.tv_kpi_outstanding, prefs.cachedOutstanding)
                views.setTextViewText(R.id.tv_kpi_footer, prefs.cachedFooter)
                views.setOnClickPendingIntent(R.id.btn_widget_refresh, refreshPi)
                views.setOnClickPendingIntent(R.id.widget_kpi_root, openPi)
                mgr.updateAppWidget(id, views)
            }
        }
    }
}

class QuickActionsWidgetProvider : AppWidgetProvider() {
    override fun onUpdate(context: Context, appWidgetManager: AppWidgetManager, appWidgetIds: IntArray) {
        for (id in appWidgetIds) {
            val views = RemoteViews(context.packageName, R.layout.widget_actions)
            views.setOnClickPendingIntent(R.id.btn_qa_ai, WidgetSyncHelper.launchIntent(context, 910, "ai"))
            views.setOnClickPendingIntent(R.id.btn_qa_map, WidgetSyncHelper.launchIntent(context, 911, "tools", "map"))
            views.setOnClickPendingIntent(R.id.btn_qa_scan, WidgetSyncHelper.launchIntent(context, 912, "tools", "scan"))
            views.setOnClickPendingIntent(R.id.btn_qa_voice, WidgetSyncHelper.launchIntent(context, 913, "ai", "voice"))
            views.setOnClickPendingIntent(R.id.btn_qa_photo, WidgetSyncHelper.launchIntent(context, 914, "tools", "photo"))
            views.setOnClickPendingIntent(R.id.btn_qa_whatsapp, WidgetSyncHelper.launchIntent(context, 915, "tools", "whatsapp"))
            appWidgetManager.updateAppWidget(id, views)
        }
    }
}

class AlertsWidgetProvider : AppWidgetProvider() {
    override fun onUpdate(context: Context, appWidgetManager: AppWidgetManager, appWidgetIds: IntArray) {
        updateWidgets(context, appWidgetManager, appWidgetIds)
    }

    companion object {
        fun updateWidgets(context: Context, mgr: AppWidgetManager, ids: IntArray) {
            val prefs = SecurePrefs(context)
            val openPi = WidgetSyncHelper.launchIntent(context, 920, "alerts")
            for (id in ids) {
                val views = RemoteViews(context.packageName, R.layout.widget_alerts)
                views.setTextViewText(R.id.tv_alerts_count, prefs.cachedAlertsCount.toString())
                views.setTextViewText(R.id.tv_alerts_body, prefs.cachedAlertsSummary)
                views.setOnClickPendingIntent(R.id.widget_alerts_root, openPi)
                mgr.updateAppWidget(id, views)
            }
        }
    }
}

