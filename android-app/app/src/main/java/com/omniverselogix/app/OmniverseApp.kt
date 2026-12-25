package com.omniverselogix.app

import android.app.Application
import android.net.ConnectivityManager
import android.net.Network
import com.omniverselogix.app.ai.AiCopilotController
import com.omniverselogix.app.data.LeadSyncManager
import com.omniverselogix.app.data.SecurePrefs
import com.omniverselogix.app.notifications.NotificationHelper
import com.omniverselogix.app.workers.SyncWorker
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch

class OmniverseApp : Application() {
    val copilot: AiCopilotController by lazy { AiCopilotController(this) }
    val leadSyncManager: LeadSyncManager by lazy { LeadSyncManager(this) }
    private val appScope = CoroutineScope(SupervisorJob() + Dispatchers.IO)

    override fun onCreate() {
        super.onCreate()
        NotificationHelper.ensureChannels(this)
        val prefs = SecurePrefs(this)
        SyncWorker.scheduleFromPrefs(this, prefs)

        // Auto-sync saved shop lead drafts the instant internet connectivity returns
        try {
            val cm = getSystemService(ConnectivityManager::class.java)
            cm?.registerDefaultNetworkCallback(object : ConnectivityManager.NetworkCallback() {
                override fun onAvailable(network: Network) {
                    appScope.launch {
                        if (leadSyncManager.draftStore.getAll().isNotEmpty()) {
                            leadSyncManager.syncAllPendingDrafts(showNotifications = true)
                        }
                    }
                }
            })
        } catch (_: Exception) {}
    }
}
