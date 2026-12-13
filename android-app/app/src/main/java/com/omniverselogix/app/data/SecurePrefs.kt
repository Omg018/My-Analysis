package com.omniverselogix.app.data

import android.content.Context
import android.content.SharedPreferences
import androidx.security.crypto.EncryptedSharedPreferences
import androidx.security.crypto.MasterKey

class SecurePrefs(context: Context) {
    private val prefs: SharedPreferences

    init {
        val masterKey = MasterKey.Builder(context)
            .setKeyScheme(MasterKey.KeyScheme.AES256_GCM)
            .build()
        prefs = EncryptedSharedPreferences.create(
            context,
            "omniverse_secure_prefs",
            masterKey,
            EncryptedSharedPreferences.PrefKeyEncryptionScheme.AES256_SIV,
            EncryptedSharedPreferences.PrefValueEncryptionScheme.AES256_GCM
        )
    }

    var token: String?
        get() = prefs.getString("ol_token", null)
        set(value) = prefs.edit().putString("ol_token", value).apply()

    var userJson: String?
        get() = prefs.getString("ol_user", null)
        set(value) = prefs.edit().putString("ol_user", value).apply()

    var savedEmail: String?
        get() = prefs.getString("saved_email", null)
        set(value) = prefs.edit().putString("saved_email", value).apply()

    var savedPassword: String?
        get() = prefs.getString("saved_password", null)
        set(value) = prefs.edit().putString("saved_password", value).apply()

    var biometricEnabled: Boolean
        get() = prefs.getBoolean("biometric_enabled", true)
        set(value) = prefs.edit().putBoolean("biometric_enabled", value).apply()

    var geminiApiKey: String
        get() = prefs.getString("gemini_api_key", "") ?: ""
        set(value) = prefs.edit().putString("gemini_api_key", value.trim()).apply()

    // Granular AI Copilot Permissions
    var aiAllowRead: Boolean
        get() = prefs.getBoolean("ai_perm_read", true)
        set(value) = prefs.edit().putBoolean("ai_perm_read", value).apply()

    var aiAllowCreate: Boolean
        get() = prefs.getBoolean("ai_perm_create", true)
        set(value) = prefs.edit().putBoolean("ai_perm_create", value).apply()

    var aiAllowEdit: Boolean
        get() = prefs.getBoolean("ai_perm_edit", true)
        set(value) = prefs.edit().putBoolean("ai_perm_edit", value).apply()

    var aiAllowFinance: Boolean
        get() = prefs.getBoolean("ai_perm_finance", true)
        set(value) = prefs.edit().putBoolean("ai_perm_finance", value).apply()

    var aiAllowDelete: Boolean
        get() = prefs.getBoolean("ai_perm_delete", false)
        set(value) = prefs.edit().putBoolean("ai_perm_delete", value).apply()

    // Notification preferences
    var notifyOverdue: Boolean
        get() = prefs.getBoolean("notify_overdue", true)
        set(value) = prefs.edit().putBoolean("notify_overdue", value).apply()

    var notifyFollowUps: Boolean
        get() = prefs.getBoolean("notify_followups", true)
        set(value) = prefs.edit().putBoolean("notify_followups", value).apply()

    var notifyLicenses: Boolean
        get() = prefs.getBoolean("notify_licenses", true)
        set(value) = prefs.edit().putBoolean("notify_licenses", value).apply()

    var notifySoundVibrate: Boolean
        get() = prefs.getBoolean("notify_sound", true)
        set(value) = prefs.edit().putBoolean("notify_sound", value).apply()

    var notifyScheduleMode: String // "interval" or "daily"
        get() = prefs.getString("notify_schedule_mode", "interval") ?: "interval"
        set(value) = prefs.edit().putString("notify_schedule_mode", value).apply()

    var notifyIntervalMinutes: Long
        get() = prefs.getLong("notify_interval_min", 30L)
        set(value) = prefs.edit().putLong("notify_interval_min", value).apply()

    var notifyDailyHour: Int
        get() = prefs.getInt("notify_daily_hour", 9)
        set(value) = prefs.edit().putInt("notify_daily_hour", value).apply()

    var notifyDailyMinute: Int
        get() = prefs.getInt("notify_daily_minute", 0)
        set(value) = prefs.edit().putInt("notify_daily_minute", value).apply()

    // Cached widget snapshot
    var cachedCashCollected: String
        get() = prefs.getString("w_cash", "₹0") ?: "₹0"
        set(value) = prefs.edit().putString("w_cash", value).apply()

    var cachedOutstanding: String
        get() = prefs.getString("w_out", "₹0") ?: "₹0"
        set(value) = prefs.edit().putString("w_out", value).apply()

    var cachedFooter: String
        get() = prefs.getString("w_footer", "Tap to open Dashboard") ?: "Tap to open Dashboard"
        set(value) = prefs.edit().putString("w_footer", value).apply()

    var cachedAlertsSummary: String
        get() = prefs.getString("w_alerts", "No urgent alerts.") ?: "No urgent alerts."
        set(value) = prefs.edit().putString("w_alerts", value).apply()

    var cachedAlertsCount: Int
        get() = prefs.getInt("w_alerts_count", 0)
        set(value) = prefs.edit().putInt("w_alerts_count", value).apply()
}
