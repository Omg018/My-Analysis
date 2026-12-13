package com.omniverselogix.app

import android.app.Application
import com.omniverselogix.app.data.SecurePrefs
import com.omniverselogix.app.notifications.NotificationHelper
import com.omniverselogix.app.workers.SyncWorker

class OmniverseApp : Application() {
    override fun onCreate() {
        super.onCreate()
        NotificationHelper.ensureChannels(this)
        val prefs = SecurePrefs(this)
        SyncWorker.scheduleFromPrefs(this, prefs)
    }
}
