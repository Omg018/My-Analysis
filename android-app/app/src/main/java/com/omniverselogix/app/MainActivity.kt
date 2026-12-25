package com.omniverselogix.app

import android.content.Intent
import android.os.Bundle
import android.widget.Toast
import androidx.activity.compose.BackHandler
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.fragment.app.FragmentActivity
import com.omniverselogix.app.ai.AiCopilotController
import com.omniverselogix.app.data.LeadDraft
import com.omniverselogix.app.data.LeadSyncManager
import com.omniverselogix.app.data.MapShareParser
import com.omniverselogix.app.data.OmniverseApi
import com.omniverselogix.app.data.ParsedSharedMap
import com.omniverselogix.app.data.SecurePrefs
import com.omniverselogix.app.ui.*
import kotlinx.coroutines.launch

class MainActivity : FragmentActivity() {
    private var targetTabState by mutableStateOf("web")
    private var targetToolState by mutableStateOf("map")
    private var targetRouteState by mutableStateOf("/reports")
    private var startVoiceState by mutableStateOf(false)
    private var sharedLeadState by mutableStateOf<ParsedSharedMap?>(null)

    override fun onCreate(savedInstanceState: Bundle?) {
        enableEdgeToEdge()
        super.onCreate(savedInstanceState)
        handleIntent(intent)

        val app = application as OmniverseApp
        val copilot = app.copilot
        val leadSyncManager = app.leadSyncManager
        val prefs = copilot.prefs
        val api = copilot.api

        setContent {
            OmniverseRootApp(
                activity = this,
                prefs = prefs,
                api = api,
                copilot = copilot,
                leadSyncManager = leadSyncManager,
                selectedTab = targetTabState,
                onTabChange = { targetTabState = it; startVoiceState = false },
                initialTool = targetToolState,
                initialRoute = targetRouteState,
                startVoice = startVoiceState,
                sharedLead = sharedLeadState,
                onClearSharedLead = { sharedLeadState = null }
            )
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        handleIntent(intent)
    }

    private fun handleIntent(intent: Intent?) {
        intent ?: return
        val action = intent.action
        if (action == Intent.ACTION_SEND && intent.type == "text/plain") {
            val sharedText = intent.getStringExtra(Intent.EXTRA_TEXT)
            val sharedSubject = intent.getStringExtra(Intent.EXTRA_SUBJECT)
            if (!sharedText.isNullOrBlank()) {
                sharedLeadState = MapShareParser.parseSharedText(sharedText, sharedSubject, null)
                intent.action = null
            }
            return
        }
        if (action == Intent.ACTION_VIEW && intent.data?.scheme == "geo") {
            sharedLeadState = MapShareParser.parseSharedText(null, null, intent.dataString)
            intent.action = null
            return
        }
        intent.getStringExtra("target_tab")?.let { targetTabState = it }
        intent.getStringExtra("target_tool")?.let {
            if (it == "voice") {
                startVoiceState = true
            } else {
                targetToolState = it
            }
        }
        intent.getStringExtra("target_route")?.let { targetRouteState = it }
    }
}

@Composable
fun OmniverseRootApp(
    activity: FragmentActivity,
    prefs: SecurePrefs,
    api: OmniverseApi,
    copilot: AiCopilotController,
    leadSyncManager: LeadSyncManager,
    selectedTab: String,
    onTabChange: (String) -> Unit,
    initialTool: String,
    initialRoute: String,
    startVoice: Boolean,
    sharedLead: ParsedSharedMap?,
    onClearSharedLead: () -> Unit
) {
    val webHolder = remember { WebViewHolder() }
    val scope = rememberCoroutineScope()
    val config = LocalConfiguration.current
    val isTabletOrLandscape = config.screenWidthDp >= 600
    val webRefreshTick by copilot.webRefreshTick.collectAsState()
    val pendingDrafts by leadSyncManager.draftStore.drafts.collectAsState()
    var showDraftsDialog by remember { mutableStateOf(false) }
    var editingDraft by remember { mutableStateOf<LeadDraft?>(null) }

    LaunchedEffect(webRefreshTick) {
        if (webRefreshTick > 0) {
            webHolder.reload()
        }
    }

    var isUnlocked by remember {
        mutableStateOf(!(prefs.biometricEnabled && !prefs.token.isNullOrBlank() && BiometricHelper.isAvailable(activity)))
    }
    var lockError by remember { mutableStateOf<String?>(null) }
    var lastBackPressMs by remember { mutableLongStateOf(0L) }

    // Trigger Biometric Prompt automatically when locked & auto-sync pending lead drafts once unlocked
    LaunchedEffect(isUnlocked) {
        if (!isUnlocked) {
            BiometricHelper.authenticate(
                activity,
                onSuccess = {
                    isUnlocked = true
                    scope.launch {
                        // Silently refresh token using saved encrypted credentials if needed
                        if (!prefs.savedEmail.isNullOrBlank() && !prefs.savedPassword.isNullOrBlank()) {
                            api.login(prefs.savedEmail!!, prefs.savedPassword!!)
                            webHolder.syncTokenIntoWeb(prefs.token, prefs.userJson)
                        }
                    }
                },
                onError = { lockError = it }
            )
        } else {
            val synced = leadSyncManager.syncAllPendingDrafts(showNotifications = false)
            if (synced > 0) {
                Toast.makeText(activity, "Auto-added $synced saved shop lead(s) to website!", Toast.LENGTH_LONG).show()
                webHolder.reload()
            }
        }
    }

    // Back button behavior: navigate back in WebView or return to Portal tab; NEVER close directly on 1st press
    BackHandler(enabled = true) {
        if (!isUnlocked) return@BackHandler
        if (selectedTab == "web" && webHolder.canGoBack()) {
            webHolder.goBack()
        } else if (selectedTab != "web") {
            onTabChange("web")
        } else {
            val now = System.currentTimeMillis()
            if (now - lastBackPressMs < 2000L) {
                activity.finish()
            } else {
                lastBackPressMs = now
                Toast.makeText(activity, "Press back again to exit Omniverse Logix", Toast.LENGTH_SHORT).show()
            }
        }
    }

    val colorScheme = darkColorScheme(
        primary = Color(0xFF2563EB),
        secondary = Color(0xFF0EA5E9),
        background = Color(0xFF070D19),
        surface = Color(0xFF0B1426),
        surfaceVariant = Color(0xFF13223D),
        onBackground = Color(0xFFF8FAFC),
        onSurface = Color(0xFFF8FAFC)
    )

    MaterialTheme(colorScheme = colorScheme) {
        Surface(
            modifier = Modifier
                .fillMaxSize()
                .windowInsetsPadding(WindowInsets.safeDrawing),
            color = MaterialTheme.colorScheme.background
        ) {
            if (!isUnlocked) {
                // Instant Fingerprint Lock Screen
                Column(
                    modifier = Modifier.fillMaxSize().padding(28.dp),
                    verticalArrangement = Arrangement.Center,
                    horizontalAlignment = Alignment.CenterHorizontally
                ) {
                    Icon(Icons.Default.Fingerprint, contentDescription = null, tint = Color(0xFF3B82F6), modifier = Modifier.size(72.dp))
                    Spacer(Modifier.height(16.dp))
                    Text("Omniverse Logix Locked", fontSize = 20.sp, fontWeight = FontWeight.Bold)
                    Text("Tap below to unlock instantly with Fingerprint", fontSize = 13.sp, color = Color(0xFF94A3B8))
                    Spacer(Modifier.height(20.dp))
                    Button(onClick = {
                        BiometricHelper.authenticate(
                            activity,
                            onSuccess = { isUnlocked = true },
                            onError = { lockError = it }
                        )
                    }) {
                        Text("Unlock with Fingerprint")
                    }
                    lockError?.let {
                        Spacer(Modifier.height(10.dp))
                        Text(it, fontSize = 12.sp, color = Color(0xFFF87171))
                    }
                    TextButton(onClick = { isUnlocked = true }) {
                        Text("Continue with Password")
                    }
                }
            } else {
                val navItems = listOf(
                    Triple("web", "Portal", Icons.Default.Dashboard),
                    Triple("ai", "AI Edit", Icons.Default.AutoAwesome),
                    Triple("tools", "Tools", Icons.Default.Handyman),
                    Triple("alerts", "Alerts", Icons.Default.Notifications),
                    Triple("settings", "Settings", Icons.Default.Settings)
                )

                val contentBox: @Composable (Modifier) -> Unit = { mod ->
                    Box(modifier = mod.fillMaxSize().background(MaterialTheme.colorScheme.background)) {
                        // Keep WebView mounted & toggle actual View.GONE so it never bleeds behind native tabs
                        PortalWebViewScreen(
                            holder = webHolder,
                            prefs = prefs,
                            initialRoute = initialRoute,
                            isVisible = selectedTab == "web",
                            modifier = if (selectedTab == "web") Modifier.fillMaxSize() else Modifier.size(0.dp)
                        )

                        if (selectedTab != "web") {
                            Surface(
                                modifier = Modifier.fillMaxSize(),
                                color = MaterialTheme.colorScheme.background
                            ) {
                                when (selectedTab) {
                                    "ai" -> AiCopilotScreen(
                                        copilot = copilot,
                                        startVoiceImmediately = startVoice,
                                        onOpenRoute = { route ->
                                            onTabChange("web")
                                            webHolder.navigateRoute(route)
                                        }
                                    )
                                    "tools" -> NativeToolsScreen(
                                        api = api,
                                        initialTool = initialTool,
                                        onClientSaved = { webHolder.reload() }
                                    )
                                    "alerts" -> AlertsScreen(
                                        api = api,
                                        prefs = prefs,
                                        onOpenRoute = { route ->
                                            onTabChange("web")
                                            webHolder.navigateRoute(route)
                                        }
                                    )
                                    "settings" -> MobileSettingsScreen(
                                        activity = activity,
                                        api = api,
                                        prefs = prefs,
                                        onAuthenticated = { webHolder.syncTokenIntoWeb(prefs.token, prefs.userJson); webHolder.reload() },
                                        onOpenRoute = { route ->
                                            onTabChange("web")
                                            webHolder.navigateRoute(route)
                                        }
                                    )
                                }
                            }
                        }
                    }
                }

                Column(modifier = Modifier.fillMaxSize()) {
                    if (pendingDrafts.isNotEmpty()) {
                        Surface(
                            color = Color(0xFF92400E),
                            modifier = Modifier.fillMaxWidth().clickable { showDraftsDialog = true }
                        ) {
                            Row(
                                modifier = Modifier.padding(horizontal = 12.dp, vertical = 6.dp),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                Text(
                                    text = "${pendingDrafts.size} shop lead draft(s) queued — tap to view or sync",
                                    color = Color(0xFFFEF3C7),
                                    fontSize = 11.sp,
                                    fontWeight = FontWeight.SemiBold,
                                    modifier = Modifier.weight(1f)
                                )
                                Text("Drafts", color = Color.White, fontSize = 11.sp, fontWeight = FontWeight.Bold)
                            }
                        }
                    }

                    Box(modifier = Modifier.weight(1f).fillMaxWidth()) {
                        if (isTabletOrLandscape) {
                            // Tablet / Landscape Adaptive NavigationRail
                            Row(modifier = Modifier.fillMaxSize()) {
                                NavigationRail(containerColor = Color(0xFF0B1426)) {
                                    Spacer(Modifier.height(8.dp))
                                    navItems.forEach { (key, label, icon) ->
                                        NavigationRailItem(
                                            selected = selectedTab == key,
                                            onClick = { onTabChange(key) },
                                            icon = { Icon(icon, contentDescription = label) },
                                            label = { Text(label, fontSize = 10.sp) }
                                        )
                                    }
                                }
                                contentBox(Modifier.weight(1f))
                            }
                        } else {
                            // Phone Portrait Bottom NavigationBar
                            Scaffold(
                                bottomBar = {
                                    NavigationBar(containerColor = Color(0xFF0B1426)) {
                                        navItems.forEach { (key, label, icon) ->
                                            NavigationBarItem(
                                                selected = selectedTab == key,
                                                onClick = { onTabChange(key) },
                                                icon = { Icon(icon, contentDescription = label) },
                                                label = { Text(label, fontSize = 10.sp) }
                                            )
                                        }
                                    }
                                }
                            ) { innerPadding ->
                                contentBox(Modifier.padding(innerPadding))
                            }
                        }
                    }
                }

                // Quick Shop Lead modal shown immediately when a location is shared from Google Maps (or editing a draft)
                if (sharedLead != null || editingDraft != null) {
                    QuickShopLeadDialog(
                        syncManager = leadSyncManager,
                        initialSharedMap = if (editingDraft == null) sharedLead else null,
                        existingDraft = editingDraft,
                        onDismiss = {
                            if (editingDraft != null) editingDraft = null else onClearSharedLead()
                        },
                        onSavedToWebsite = { createdId ->
                            webHolder.reload()
                            if (!createdId.isNullOrBlank()) {
                                onTabChange("web")
                                webHolder.navigateRoute("/clients/$createdId")
                            }
                        }
                    )
                }

                if (showDraftsDialog) {
                    LeadDraftsListDialog(
                        syncManager = leadSyncManager,
                        drafts = pendingDrafts,
                        onEditDraft = { d ->
                            showDraftsDialog = false
                            editingDraft = d
                        },
                        onSyncedAny = { webHolder.reload() },
                        onDismiss = { showDraftsDialog = false }
                    )
                }
            }
        }
    }
}

