package com.omniverselogix.app.workers

import android.content.Context
import androidx.work.CoroutineWorker
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import com.omniverselogix.app.data.LeadSyncManager
import com.omniverselogix.app.data.OmniverseApi
import com.omniverselogix.app.data.SecurePrefs
import com.omniverselogix.app.notifications.NotificationHelper
import com.omniverselogix.app.widgets.WidgetSyncHelper
import java.text.NumberFormat
import java.util.Calendar
import java.util.Locale
import java.util.concurrent.TimeUnit

class SyncWorker(
    appContext: Context,
    params: WorkerParameters
) : CoroutineWorker(appContext, params) {

    override suspend fun doWork(): Result {
        val prefs = SecurePrefs(applicationContext)
        if (prefs.token.isNullOrBlank()) {
            return Result.success()
        }

        // Auto-upload any offline shop lead drafts first
        try {
            LeadSyncManager(applicationContext).syncAllPendingDrafts(showNotifications = true)
        } catch (_: Exception) {}

        val api = OmniverseApi(prefs)
        val dash = api.getDashboard()
        if (dash != null) {
            val kpis = dash.optJSONObject("kpis")
            if (kpis != null) {
                val fmt = NumberFormat.getNumberInstance(Locale("en", "IN"))
                val cash = kpis.optDouble("totalRevenue", 0.0)
                val out = kpis.optDouble("totalOutstandingPayments", 0.0)
                val leads = kpis.optInt("totalLeads", 0)
                val projects = kpis.optInt("activeProjects", 0)

                prefs.cachedCashCollected = "₹${fmt.format(cash.toLong())}"
                prefs.cachedOutstanding = "₹${fmt.format(out.toLong())}"
                prefs.cachedFooter = "Leads: $leads • Active Projects: $projects"
            }
        }

        val notifs = api.getNotifications()
        prefs.cachedAlertsCount = notifs.length()
        if (notifs.length() == 0) {
            prefs.cachedAlertsSummary = "All operations healthy. No overdue alerts."
        } else {
            val lines = mutableListOf<String>()
            for (i in 0 until minOf(3, notifs.length())) {
                val n = notifs.getJSONObject(i)
                val cat = n.optString("category", "SYSTEM")
                val title = n.optString("title", "Alert")
                val msg = n.optString("message", "")
                val link = n.optString("link", "/")
                lines.add("• $title: $msg")

                val shouldFire = when (cat) {
                    "PAYMENT" -> prefs.notifyOverdue
                    "FOLLOW_UP" -> prefs.notifyFollowUps
                    "LICENSE" -> prefs.notifyLicenses
                    else -> true
                }
                if (shouldFire) {
                    val ch = when (cat) {
                        "PAYMENT" -> NotificationHelper.CH_OVERDUE
                        "FOLLOW_UP" -> NotificationHelper.CH_FOLLOWUPS
                        "LICENSE" -> NotificationHelper.CH_LICENSES
                        else -> NotificationHelper.CH_GENERAL
                    }
                    NotificationHelper.showNotification(
                        applicationContext,
                        1000 + i,
                        ch,
                        title,
                        msg,
                        link
                    )
                }
            }
            prefs.cachedAlertsSummary = lines.joinToString("\n")
        }

        WidgetSyncHelper.refreshAllWidgets(applicationContext)
        return Result.success()
    }

    companion object {
        private const val WORK_NAME = "omniverse_periodic_sync"

        fun scheduleFromPrefs(context: Context, prefs: SecurePrefs) {
            if (prefs.notifyScheduleMode == "daily") {
                scheduleDailyAt(context, prefs.notifyDailyHour, prefs.notifyDailyMinute)
            } else {
                schedule(context, prefs.notifyIntervalMinutes)
            }
        }

        fun schedule(context: Context, intervalMinutes: Long = 30L) {
            val safeMin = intervalMinutes.coerceAtLeast(15L)
            val req = PeriodicWorkRequestBuilder<SyncWorker>(safeMin, TimeUnit.MINUTES).build()
            WorkManager.getInstance(context).enqueueUniquePeriodicWork(
                WORK_NAME,
                ExistingPeriodicWorkPolicy.UPDATE,
                req
            )
        }

        fun scheduleDailyAt(context: Context, hour: Int, minute: Int) {
            val now = Calendar.getInstance()
            val target = Calendar.getInstance().apply {
                set(Calendar.HOUR_OF_DAY, hour.coerceIn(0, 23))
                set(Calendar.MINUTE, minute.coerceIn(0, 59))
                set(Calendar.SECOND, 0)
                set(Calendar.MILLISECOND, 0)
                if (!after(now)) add(Calendar.DAY_OF_YEAR, 1)
            }
            val delayMs = (target.timeInMillis - now.timeInMillis).coerceAtLeast(1000L)
            val req = PeriodicWorkRequestBuilder<SyncWorker>(24L, TimeUnit.HOURS)
                .setInitialDelay(delayMs, TimeUnit.MILLISECONDS)
                .build()
            WorkManager.getInstance(context).enqueueUniquePeriodicWork(
                WORK_NAME,
                ExistingPeriodicWorkPolicy.UPDATE,
                req
            )
        }
    }
}
