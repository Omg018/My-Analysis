package com.omniverselogix.app.ui

import android.Manifest
import android.app.TimePickerDialog
import android.os.Build
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.fragment.app.FragmentActivity
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.WorkManager
import com.omniverselogix.app.data.OmniverseApi
import com.omniverselogix.app.data.SecurePrefs
import com.omniverselogix.app.notifications.NotificationHelper
import com.omniverselogix.app.workers.SyncWorker
import kotlinx.coroutines.launch
import org.json.JSONArray

@Composable
fun AlertsScreen(
    api: OmniverseApi,
    prefs: SecurePrefs,
    onOpenRoute: (String) -> Unit,
    modifier: Modifier = Modifier
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var alerts by remember { mutableStateOf(JSONArray()) }
    var notifyOverdue by remember { mutableStateOf(prefs.notifyOverdue) }
    var notifyFollowUps by remember { mutableStateOf(prefs.notifyFollowUps) }
    var notifyLicenses by remember { mutableStateOf(prefs.notifyLicenses) }
    var notifySound by remember { mutableStateOf(prefs.notifySoundVibrate) }
    var scheduleMode by remember { mutableStateOf(prefs.notifyScheduleMode) }
    var intervalMin by remember { mutableLongStateOf(prefs.notifyIntervalMinutes) }
    var dailyHour by remember { mutableIntStateOf(prefs.notifyDailyHour) }
    var dailyMinute by remember { mutableIntStateOf(prefs.notifyDailyMinute) }
    var statusText by remember { mutableStateOf<String?>(null) }

    val notifPermLauncher = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
        statusText = if (granted) "Notification permission granted!" else "Permission denied; enable in Android Settings."
    }

    fun loadAlerts() {
        scope.launch {
            alerts = api.getNotifications()
        }
    }

    LaunchedEffect(Unit) { loadAlerts() }

    Column(
        modifier = modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(14.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically
        ) {
            Column {
                Text("Notifications & Alert Channels", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold)
                Text("Real-time overdue invoices, follow-ups & license alerts", fontSize = 11.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
            Button(onClick = {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                    notifPermLauncher.launch(Manifest.permission.POST_NOTIFICATIONS)
                }
                WorkManager.getInstance(context).enqueue(OneTimeWorkRequestBuilder<SyncWorker>().build())
                loadAlerts()
                statusText = "Background sync triggered!"
            }) {
                Icon(Icons.Default.Refresh, contentDescription = null, modifier = Modifier.size(16.dp))
                Spacer(Modifier.width(4.dp))
                Text("Sync", fontSize = 12.sp)
            }
        }

        // Multiple Notification Options Card
        Card(modifier = Modifier.fillMaxWidth()) {
            Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text("Notification Channels & Preferences", fontWeight = FontWeight.Bold, fontSize = 13.sp)

                SwitchRow("Overdue Payment & Credit Alerts", notifyOverdue) {
                    notifyOverdue = it; prefs.notifyOverdue = it
                }
                SwitchRow("CRM Follow-up & Demo Reminders", notifyFollowUps) {
                    notifyFollowUps = it; prefs.notifyFollowUps = it
                }
                SwitchRow("Software License Expiry Alerts", notifyLicenses) {
                    notifyLicenses = it; prefs.notifyLicenses = it
                }
                SwitchRow("Sound & Vibration (off = Silent)", notifySound) {
                    notifySound = it; prefs.notifySoundVibrate = it
                }

                Text("Background Check Frequency & Schedule", fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
                Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    listOf(15L to "15m", 30L to "30m", 60L to "1h", 360L to "6h").forEach { (m, lbl) ->
                        FilterChip(
                            selected = scheduleMode == "interval" && intervalMin == m,
                            onClick = {
                                scheduleMode = "interval"
                                intervalMin = m
                                prefs.notifyScheduleMode = "interval"
                                prefs.notifyIntervalMinutes = m
                                SyncWorker.scheduleFromPrefs(context, prefs)
                                statusText = "Checks scheduled every $lbl"
                            },
                            label = { Text(lbl, fontSize = 11.sp) }
                        )
                    }
                    FilterChip(
                        selected = scheduleMode == "daily",
                        onClick = {
                            TimePickerDialog(
                                context,
                                { _, h, min ->
                                    scheduleMode = "daily"
                                    dailyHour = h
                                    dailyMinute = min
                                    prefs.notifyScheduleMode = "daily"
                                    prefs.notifyDailyHour = h
                                    prefs.notifyDailyMinute = min
                                    SyncWorker.scheduleFromPrefs(context, prefs)
                                    statusText = "Daily alert scheduled for %02d:%02d".format(h, min)
                                },
                                dailyHour,
                                dailyMinute,
                                false
                            ).show()
                        },
                        label = {
                            Text(
                                if (scheduleMode == "daily") "Daily %02d:%02d".format(dailyHour, dailyMinute) else "Daily Time",
                                fontSize = 11.sp
                            )
                        }
                    )
                }

                OutlinedButton(
                    onClick = {
                        NotificationHelper.showNotification(
                            context,
                            777,
                            NotificationHelper.CH_GENERAL,
                            "Omniverse Logix Test Alert",
                            "Push alerts & deep-linking are active on this device.",
                            "/reports"
                        )
                    },
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Text("Send Test Notification")
                }

                statusText?.let { Text(it, fontSize = 11.sp, color = Color(0xFF10B981)) }
            }
        }

        // Live Notifications Feed
        Text("Active Business Alerts (${alerts.length()})", fontWeight = FontWeight.Bold, fontSize = 13.sp)
        if (alerts.length() == 0) {
            Card(modifier = Modifier.fillMaxWidth()) {
                Text("No active alerts or sign in via Settings tab to sync.", modifier = Modifier.padding(16.dp), fontSize = 12.sp)
            }
        } else {
            for (i in 0 until alerts.length()) {
                val a = alerts.getJSONObject(i)
                val link = a.optString("link", "/")
                Card(
                    modifier = Modifier.fillMaxWidth().clickable { onOpenRoute(link) }
                ) {
                    Row(modifier = Modifier.padding(12.dp), verticalAlignment = Alignment.CenterVertically) {
                        Icon(
                            Icons.Default.NotificationsActive,
                            contentDescription = null,
                            tint = if (a.optString("severity") == "danger") Color(0xFFEF4444) else Color(0xFFF59E0B)
                        )
                        Spacer(Modifier.width(10.dp))
                        Column(modifier = Modifier.weight(1f)) {
                            Text(a.optString("title"), fontWeight = FontWeight.Bold, fontSize = 13.sp)
                            Text(a.optString("message"), fontSize = 12.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
                        }
                        Icon(Icons.Default.ChevronRight, contentDescription = null)
                    }
                }
            }
        }
    }
}

@Composable
private fun SwitchRow(label: String, checked: Boolean, onChange: (Boolean) -> Unit) {
    Row(
        modifier = Modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.SpaceBetween,
        verticalAlignment = Alignment.CenterVertically
    ) {
        Text(label, fontSize = 12.sp, modifier = Modifier.weight(1f))
        Switch(checked = checked, onCheckedChange = onChange)
    }
}

@Composable
fun MobileSettingsScreen(
    activity: FragmentActivity,
    api: OmniverseApi,
    prefs: SecurePrefs,
    onAuthenticated: () -> Unit,
    onOpenRoute: (String) -> Unit,
    modifier: Modifier = Modifier
) {
    val scope = rememberCoroutineScope()
    var email by remember { mutableStateOf(prefs.savedEmail ?: "owner@omniverselogix.com") }
    var password by remember { mutableStateOf(prefs.savedPassword ?: "") }
    var geminiKey by remember { mutableStateOf(prefs.geminiApiKey) }
    var bioEnabled by remember { mutableStateOf(prefs.biometricEnabled) }
    var aiRead by remember { mutableStateOf(prefs.aiAllowRead) }
    var aiCreate by remember { mutableStateOf(prefs.aiAllowCreate) }
    var aiEdit by remember { mutableStateOf(prefs.aiAllowEdit) }
    var aiFinance by remember { mutableStateOf(prefs.aiAllowFinance) }
    var aiDelete by remember { mutableStateOf(prefs.aiAllowDelete) }
    var message by remember { mutableStateOf<String?>(null) }

    Column(
        modifier = modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(14.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        Text("Mobile Security, AI & Shortcuts", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold)

        // Native Login + Biometric Setup
        Card(modifier = Modifier.fillMaxWidth()) {
            Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Text("Account & Instant Fingerprint Login", fontWeight = FontWeight.Bold, fontSize = 13.sp)
                Text(
                    if (prefs.token.isNullOrBlank()) "Status: Not signed in natively" else "Status: Signed in & synced for Widgets & AI",
                    fontSize = 11.sp,
                    color = if (prefs.token.isNullOrBlank()) Color(0xFFF59E0B) else Color(0xFF10B981)
                )

                OutlinedTextField(value = email, onValueChange = { email = it }, label = { Text("Email") }, modifier = Modifier.fillMaxWidth(), singleLine = true)
                OutlinedTextField(
                    value = password,
                    onValueChange = { password = it },
                    label = { Text("Password") },
                    visualTransformation = PasswordVisualTransformation(),
                    modifier = Modifier.fillMaxWidth(),
                    singleLine = true
                )

                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    Button(
                        onClick = {
                            scope.launch {
                                val res = api.login(email, password)
                                if (res.ok) {
                                    message = "Signed in & encrypted for fingerprint login!"
                                    WorkManager.getInstance(activity).enqueue(OneTimeWorkRequestBuilder<SyncWorker>().build())
                                    onAuthenticated()
                                } else {
                                    message = "Login failed: ${res.error}"
                                }
                            }
                        },
                        modifier = Modifier.weight(1f)
                    ) { Text("Sign In & Sync") }

                    if (BiometricHelper.isAvailable(activity)) {
                        OutlinedButton(onClick = {
                            BiometricHelper.authenticate(
                                activity,
                                onSuccess = {
                                    message = "Fingerprint verified!"
                                    onAuthenticated()
                                },
                                onError = { message = it }
                            )
                        }) {
                            Icon(Icons.Default.Fingerprint, contentDescription = null, modifier = Modifier.size(18.dp))
                            Spacer(Modifier.width(4.dp))
                            Text("Test")
                        }
                    }
                }

                SwitchRow("Require Fingerprint on App Launch", bioEnabled) {
                    bioEnabled = it
                    prefs.biometricEnabled = it
                }
            }
        }

        // Gemini AI Key Setup
        Card(modifier = Modifier.fillMaxWidth()) {
            Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text("Gemini API Key (AI Editing Copilot)", fontWeight = FontWeight.Bold, fontSize = 13.sp)
                Text(
                    if (prefs.geminiApiKey.isBlank()) "No key saved yet. Paste your Google AI Studio key below."
                    else "Saved Key: ${prefs.geminiApiKey.take(6)}••••${prefs.geminiApiKey.takeLast(4)}",
                    fontSize = 11.sp,
                    color = if (prefs.geminiApiKey.isBlank()) Color(0xFFF59E0B) else Color(0xFF10B981)
                )
                OutlinedTextField(
                    value = geminiKey,
                    onValueChange = {
                        geminiKey = it.trim()
                        if (geminiKey.startsWith("AIza") && geminiKey.length >= 30) {
                            prefs.geminiApiKey = geminiKey
                        }
                    },
                    label = { Text("Gemini API Key (AIza...)") },
                    visualTransformation = PasswordVisualTransformation(),
                    modifier = Modifier.fillMaxWidth(),
                    singleLine = true
                )
                Button(onClick = {
                    prefs.geminiApiKey = geminiKey.trim()
                    message = "Gemini API key saved securely on device!"
                }) {
                    Text("Save Gemini Key")
                }
            }
        }

        // AI Copilot Permissions Control
        Card(modifier = Modifier.fillMaxWidth()) {
            Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                Text("AI Copilot Permissions", fontWeight = FontWeight.Bold, fontSize = 13.sp)
                Text("Control exactly what actions Gemini AI is allowed to perform in Omniverse Logix.", fontSize = 11.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
                SwitchRow("Read Data, KPIs & Intelligence Reports", aiRead) {
                    aiRead = it; prefs.aiAllowRead = it
                }
                SwitchRow("Create Records (Clients, Quotes, Projects, Tasks)", aiCreate) {
                    aiCreate = it; prefs.aiAllowCreate = it
                }
                SwitchRow("Edit / Update Records, Statuses & Settings", aiEdit) {
                    aiEdit = it; prefs.aiAllowEdit = it
                }
                SwitchRow("Billing & Finance (Invoices, Payments, Expenses)", aiFinance) {
                    aiFinance = it; prefs.aiAllowFinance = it
                }
                SwitchRow("Delete Records (Move Clients/Invoices/Expenses to Trash)", aiDelete) {
                    aiDelete = it; prefs.aiAllowDelete = it
                }
            }
        }

        // Quick Render Shortcuts + Home Screen Widgets Info
        Card(modifier = Modifier.fillMaxWidth()) {
            Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text("Quick Web Shortcuts & Home Widgets", fontWeight = FontWeight.Bold, fontSize = 13.sp)
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    OutlinedButton(onClick = { onOpenRoute("/") }, modifier = Modifier.weight(1f)) { Text("Dashboard") }
                    OutlinedButton(onClick = { onOpenRoute("/reports") }, modifier = Modifier.weight(1f)) { Text("Reports") }
                    OutlinedButton(onClick = { onOpenRoute("/invoices") }, modifier = Modifier.weight(1f)) { Text("Invoices") }
                }
                Text(
                    "Home Screen Widgets: Long-press your phone's Home Screen -> Widgets -> Omniverse Logix to add (1) KPI Summary, (2) Quick Actions, and (3) Alerts & Follow-ups.",
                    fontSize = 11.sp,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
            }
        }

        message?.let { Text(it, fontSize = 12.sp, fontWeight = FontWeight.SemiBold, color = Color(0xFF2563EB)) }
    }
}

