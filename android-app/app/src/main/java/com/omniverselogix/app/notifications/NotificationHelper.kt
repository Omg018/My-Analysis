package com.omniverselogix.app.notifications

import android.Manifest
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.media.AudioAttributes
import android.media.RingtoneManager
import android.os.Build
import androidx.core.app.ActivityCompat
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import com.omniverselogix.app.MainActivity
import com.omniverselogix.app.R
import com.omniverselogix.app.data.SecurePrefs

object NotificationHelper {
    const val CH_OVERDUE = "ol_overdue_payments"
    const val CH_FOLLOWUPS = "ol_follow_ups"
    const val CH_LICENSES = "ol_license_expiries"
    const val CH_GENERAL = "ol_general_digest"

    // Dedicated sound-enabled vs silent channel IDs so Android O+ respects sound updates cleanly
    private const val SUFFIX_SOUND = "_sound_v2"
    private const val SUFFIX_SILENT = "_silent_v2"

    fun ensureChannels(context: Context) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val nm = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
            val soundUri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION)
            val audioAttr = AudioAttributes.Builder()
                .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                .setUsage(AudioAttributes.USAGE_NOTIFICATION)
                .build()

            val defs = listOf(
                CH_OVERDUE to "Overdue Payments & Credit",
                CH_FOLLOWUPS to "CRM Follow-ups & Demos",
                CH_LICENSES to "Software License Expiries",
                CH_GENERAL to "Business Digest & AI Alerts"
            )

            defs.forEach { (base, name) ->
                nm.createNotificationChannel(
                    NotificationChannel("$base$SUFFIX_SOUND", name, NotificationManager.IMPORTANCE_HIGH).apply {
                        description = "$name (Sound & Vibration)"
                        setSound(soundUri, audioAttr)
                        enableVibration(true)
                        vibrationPattern = longArrayOf(0, 250, 150, 250)
                    }
                )
                nm.createNotificationChannel(
                    NotificationChannel("$base$SUFFIX_SILENT", "$name (Silent)", NotificationManager.IMPORTANCE_LOW).apply {
                        description = "$name (Silent)"
                        setSound(null, null)
                        enableVibration(false)
                    }
                )
            }
        }
    }

    fun showNotification(
        context: Context,
        id: Int,
        channelBase: String,
        title: String,
        message: String,
        targetRoute: String = "/"
    ) {
        ensureChannels(context)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
            ActivityCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED
        ) {
            return
        }

        val prefs = SecurePrefs(context)
        val useSound = prefs.notifySoundVibrate
        val resolvedChannel = "$channelBase${if (useSound) SUFFIX_SOUND else SUFFIX_SILENT}"

        val intent = Intent(context, MainActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP
            putExtra("target_route", targetRoute)
            putExtra("target_tab", "web")
        }
        val pi = PendingIntent.getActivity(
            context,
            id,
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

        val builder = NotificationCompat.Builder(context, resolvedChannel)
            .setSmallIcon(R.drawable.ic_launcher_ol)
            .setContentTitle(title)
            .setContentText(message)
            .setStyle(NotificationCompat.BigTextStyle().bigText(message))
            .setPriority(if (useSound) NotificationCompat.PRIORITY_HIGH else NotificationCompat.PRIORITY_LOW)
            .setAutoCancel(true)
            .setContentIntent(pi)

        if (useSound) {
            builder.setSound(RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION))
            builder.setDefaults(Notification.DEFAULT_SOUND or Notification.DEFAULT_VIBRATE)
        } else {
            builder.setSilent(true)
        }

        NotificationManagerCompat.from(context).notify(id, builder.build())
    }
}
