package com.omniverselogix.app

import android.app.Application
import com.omniverselogix.app.ai.AiCopilotController
import com.omniverselogix.app.data.SecurePrefs
import com.omniverselogix.app.notifications.NotificationHelper
import com.omniverselogix.app.workers.SyncWorker

class OmniverseApp : Application() {
    val copilot: AiCopilotController by lazy { AiCopilotController(this) }

    override fun onCreate() {
        super.onCreate()
        NotificationHelper.ensureChannels(this)
        val prefs = SecurePrefs(this)
        SyncWorker.scheduleFromPrefs(this, prefs)
    }
}
