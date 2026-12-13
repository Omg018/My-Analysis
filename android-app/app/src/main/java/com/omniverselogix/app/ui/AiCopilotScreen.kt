package com.omniverselogix.app.ui

import android.Manifest
import android.app.Activity
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.speech.RecognizerIntent
import android.speech.tts.TextToSpeech
import android.util.Base64
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.Send
import androidx.compose.material.icons.automirrored.filled.VolumeOff
import androidx.compose.material.icons.automirrored.filled.VolumeUp
import androidx.compose.material.icons.filled.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.core.content.FileProvider
import com.omniverselogix.app.ai.GeminiAgentService
import com.omniverselogix.app.data.ChatHistoryStore
import com.omniverselogix.app.data.SavedChatBubble
import com.omniverselogix.app.data.SavedChatSession
import kotlinx.coroutines.launch
import java.io.ByteArrayOutputStream
import java.io.File
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

@Composable
fun AiCopilotScreen(
    agent: GeminiAgentService,
    startVoiceImmediately: Boolean = false,
    onDataMutated: () -> Unit,
    onOpenRoute: (String) -> Unit = {},
    modifier: Modifier = Modifier
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val store = remember { ChatHistoryStore(context) }
    val listState = rememberLazyListState()

    // Load saved sessions and restore active conversation on open
    var savedSessions by remember { mutableStateOf<List<SavedChatSession>>(store.loadAllSessions()) }
    var currentSession by remember {
        val all = store.loadAllSessions()
        val activeId = store.activeSessionId
        val found = all.find { it.id == activeId } ?: all.firstOrNull()
        val initial = found ?: store.createNewSession().also {
            store.upsertSession(it)
            savedSessions = store.loadAllSessions()
        }
        agent.importTurnsJson(initial.memoryTurnsJson)
        mutableStateOf(initial)
    }

    var input by remember { mutableStateOf("") }
    var busy by remember { mutableStateOf(false) }
    var busyStatus by remember { mutableStateOf("Connecting to Gemini...") }
    var activeJob by remember { mutableStateOf<kotlinx.coroutines.Job?>(null) }
    // Voice closed by default; user activates via speaker icon anytime
    var speakReplies by remember { mutableStateOf(false) }
    var isSpeaking by remember { mutableStateOf(false) }
    var pendingImageB64 by remember { mutableStateOf<String?>(null) }
    var showSavedDialog by remember { mutableStateOf(false) }

    var tts by remember { mutableStateOf<TextToSpeech?>(null) }
    DisposableEffect(Unit) {
        val engine = TextToSpeech(context) { status ->
            if (status == TextToSpeech.SUCCESS) {
                tts?.language = Locale("en", "IN")
            }
        }
        tts = engine
        onDispose {
            engine.stop()
            engine.shutdown()
        }
    }

    fun stopVoice() {
        tts?.stop()
        isSpeaking = false
    }

    fun speakText(text: String) {
        val clean = text
            .replace(Regex("\\*\\*|\\*|`|#{1,6}\\s?"), "")
            .take(600)
        tts?.speak(clean, TextToSpeech.QUEUE_FLUSH, null, "ol_ai_${System.currentTimeMillis()}")
        isSpeaking = true
    }

    fun persistCurrent(updatedMessages: List<SavedChatBubble>, newTitle: String? = null) {
        val title = newTitle ?: currentSession.title
        val updated = currentSession.copy(
            title = title,
            updatedAtMs = System.currentTimeMillis(),
            messages = updatedMessages,
            memoryTurnsJson = agent.exportTurnsJson()
        )
        currentSession = updated
        savedSessions = store.upsertSession(updated)
    }

    fun switchToSession(session: SavedChatSession) {
        stopVoice()
        currentSession = session
        store.activeSessionId = session.id
        agent.importTurnsJson(session.memoryTurnsJson)
        showSavedDialog = false
    }

    fun startFreshChat() {
        stopVoice()
        agent.clearContext()
        val fresh = store.createNewSession()
        currentSession = fresh
        savedSessions = store.upsertSession(fresh)
        showSavedDialog = false
    }

    LaunchedEffect(currentSession.messages.size, busy) {
        val targetIdx = currentSession.messages.size - 1 + (if (busy) 1 else 0)
        if (targetIdx >= 0) {
            listState.animateScrollToItem(targetIdx)
        }
    }

    fun sendMessage(text: String) {
        val prompt = text.trim()
        if (prompt.isBlank() && pendingImageB64 == null) return
        val finalPrompt = prompt.ifBlank { "Extract details from this image and create or update the appropriate business record." }
        val img = pendingImageB64
        pendingImageB64 = null
        input = ""

        val userBubble = SavedChatBubble(
            isUser = true,
            text = if (img != null) "[Camera/Photo Attached]\n$finalPrompt" else finalPrompt
        )
        val newTitle = if (currentSession.title == "New Conversation") {
            finalPrompt.take(36) + if (finalPrompt.length > 36) "..." else ""
        } else null

        val withUser = currentSession.messages + userBubble
        persistCurrent(withUser, newTitle)

        busy = true
        busyStatus = "Connecting to Gemini..."
        activeJob?.cancel()
        activeJob = scope.launch {
            try {
                val res = agent.chatAndExecute(finalPrompt, img) { status ->
                    scope.launch { busyStatus = status }
                }
                val botBubble = SavedChatBubble(
                    isUser = false,
                    text = res.reply,
                    actions = res.actionsExecuted,
                    links = res.changedRoutes
                )
                persistCurrent(withUser + botBubble, newTitle)
                if (res.requiresWebRefresh) {
                    onDataMutated()
                }
                if (speakReplies) {
                    speakText(res.reply)
                }
            } catch (_: kotlinx.coroutines.CancellationException) {
                val cancelBubble = SavedChatBubble(isUser = false, text = "Stopped request.")
                persistCurrent(withUser + cancelBubble, newTitle)
            } catch (e: Throwable) {
                val errBubble = SavedChatBubble(
                    isUser = false,
                    text = "Error: ${e.message ?: "Request failed. Please check your internet or API key."}"
                )
                persistCurrent(withUser + errBubble, newTitle)
            } finally {
                busy = false
                activeJob = null
            }
        }
    }

    val voiceLauncher = rememberLauncherForActivityResult(
        ActivityResultContracts.StartActivityForResult()
    ) { result ->
        if (result.resultCode == Activity.RESULT_OK) {
            val spoken = result.data?.getStringArrayListExtra(RecognizerIntent.EXTRA_RESULTS)?.firstOrNull()
            if (!spoken.isNullOrBlank()) {
                // Insert into text box for review/editing instead of auto-sending
                input = if (input.isBlank()) spoken else "${input.trimEnd()} $spoken"
            }
        }
    }

    fun encodeBitmapToB64(bmp: Bitmap): String {
        val maxDim = 1280
        val scaled = if (bmp.width > maxDim || bmp.height > maxDim) {
            val ratio = minOf(maxDim.toFloat() / bmp.width, maxDim.toFloat() / bmp.height)
            Bitmap.createScaledBitmap(bmp, (bmp.width * ratio).toInt(), (bmp.height * ratio).toInt(), true)
        } else bmp
        val out = ByteArrayOutputStream()
        scaled.compress(Bitmap.CompressFormat.JPEG, 78, out)
        return Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP)
    }

    val galleryPicker = rememberLauncherForActivityResult(ActivityResultContracts.GetContent()) { uri ->
        uri ?: return@rememberLauncherForActivityResult
        context.contentResolver.openInputStream(uri)?.use { stream ->
            BitmapFactory.decodeStream(stream)?.let { bmp ->
                pendingImageB64 = encodeBitmapToB64(bmp)
            }
        }
    }

    var tempCamFile by remember { mutableStateOf<File?>(null) }
    val cameraLauncher = rememberLauncherForActivityResult(ActivityResultContracts.TakePicture()) { ok ->
        if (ok && tempCamFile != null && tempCamFile!!.exists()) {
            BitmapFactory.decodeFile(tempCamFile!!.absolutePath)?.let { bmp ->
                pendingImageB64 = encodeBitmapToB64(bmp)
            }
        }
    }

    val camPermLauncher = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
        if (granted) {
            val f = File(context.cacheDir, "ol_ai_cam_${System.currentTimeMillis()}.jpg")
            tempCamFile = f
            val uri = FileProvider.getUriForFile(context, "${context.packageName}.fileprovider", f)
            cameraLauncher.launch(uri)
        }
    }

    fun launchVoiceInput() {
        val intent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
            putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
            putExtra(RecognizerIntent.EXTRA_LANGUAGE, "en-IN")
            putExtra(RecognizerIntent.EXTRA_PROMPT, "Speak your Omniverse command...")
        }
        try {
            voiceLauncher.launch(intent)
        } catch (_: Exception) {
            val errBubble = SavedChatBubble(isUser = false, text = "Voice recognition unavailable on this device.")
            persistCurrent(currentSession.messages + errBubble)
        }
    }

    LaunchedEffect(startVoiceImmediately) {
        if (startVoiceImmediately) launchVoiceInput()
    }

    val quickPrompts = listOf(
        "How much did I earn this month?",
        "Show pending payments",
        "Add lead Metro Jewellers Pune mobile 9876543210",
        "Log expense ₹1500 for Hosting via UPI",
        "List active projects"
    )

    Column(modifier = modifier.fillMaxSize().padding(12.dp)) {
        // Header with Saved Chats, New Chat, and Speaker Toggle (starts OFF)
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically
        ) {
            Column(modifier = Modifier.weight(1f)) {
                Text(
                    text = currentSession.title,
                    style = MaterialTheme.typography.titleMedium,
                    fontWeight = FontWeight.Bold,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis
                )
                Text(
                    text = "Gemini 4 Hydrogen • Auto-Saved (${savedSessions.size} chats)",
                    fontSize = 11.sp,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
            }
            Row(verticalAlignment = Alignment.CenterVertically) {
                IconButton(onClick = { showSavedDialog = true }) {
                    Icon(Icons.Default.History, contentDescription = "Saved Chats")
                }
                IconButton(onClick = { startFreshChat() }) {
                    Icon(Icons.Default.AddComment, contentDescription = "New Chat")
                }
                IconButton(onClick = {
                    if (speakReplies || isSpeaking) {
                        speakReplies = false
                        stopVoice()
                    } else {
                        speakReplies = true
                        currentSession.messages.lastOrNull { !it.isUser }?.let {
                            speakText(it.text)
                        }
                    }
                }) {
                    Icon(
                        imageVector = if (speakReplies) Icons.AutoMirrored.Filled.VolumeUp else Icons.AutoMirrored.Filled.VolumeOff,
                        contentDescription = if (speakReplies) "Close Voice" else "Start Voice",
                        tint = if (speakReplies) Color(0xFF34D399) else MaterialTheme.colorScheme.onSurfaceVariant
                    )
                }
            }
        }

        // Quick Prompt Chips
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .horizontalScroll(rememberScrollState())
                .padding(vertical = 8.dp),
            horizontalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            quickPrompts.forEach { qp ->
                AssistChip(
                    onClick = { sendMessage(qp) },
                    label = { Text(qp, fontSize = 11.sp) }
                )
            }
        }

        // Messages List with Markdown rendering & per-bubble voice button
        LazyColumn(
            state = listState,
            modifier = Modifier.weight(1f).fillMaxWidth(),
            verticalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            items(currentSession.messages) { msg ->
                Column(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalAlignment = if (msg.isUser) Alignment.End else Alignment.Start
                ) {
                    Surface(
                        color = if (msg.isUser) Color(0xFF2563EB) else MaterialTheme.colorScheme.surfaceVariant,
                        shape = RoundedCornerShape(14.dp),
                        modifier = Modifier.widthIn(max = 335.dp)
                    ) {
                        Column(modifier = Modifier.padding(12.dp)) {
                            MarkdownText(
                                text = msg.text,
                                color = if (msg.isUser) Color.White else MaterialTheme.colorScheme.onSurfaceVariant,
                                fontSize = 13f
                            )
                            if (msg.actions.isNotEmpty()) {
                                Spacer(Modifier.height(6.dp))
                                msg.actions.forEach { act ->
                                    Text(
                                        text = "✓ $act",
                                        fontSize = 11.sp,
                                        fontWeight = FontWeight.SemiBold,
                                        color = Color(0xFF10B981)
                                    )
                                }
                            }
                            if (msg.links.isNotEmpty()) {
                                Spacer(Modifier.height(6.dp))
                                Row(
                                    modifier = Modifier.horizontalScroll(rememberScrollState()),
                                    horizontalArrangement = Arrangement.spacedBy(6.dp)
                                ) {
                                    msg.links.forEach { route ->
                                        AssistChip(
                                            onClick = { onOpenRoute(route) },
                                            label = {
                                                Text(
                                                    text = "📍 Open $route",
                                                    fontSize = 11.sp,
                                                    color = Color(0xFF93C5FD)
                                                )
                                            }
                                        )
                                    }
                                }
                            }
                            if (!msg.isUser) {
                                Row(
                                    modifier = Modifier.fillMaxWidth().padding(top = 4.dp),
                                    horizontalArrangement = Arrangement.End
                                ) {
                                    Text(
                                        text = "🔊 Read",
                                        fontSize = 10.sp,
                                        color = Color(0xFF93C5FD),
                                        modifier = Modifier
                                            .clickable {
                                                if (isSpeaking) stopVoice() else speakText(msg.text)
                                            }
                                            .padding(horizontal = 4.dp, vertical = 2.dp)
                                    )
                                }
                            }
                        }
                    }
                }
            }
            if (busy) {
                item {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.SpaceBetween,
                        modifier = Modifier.fillMaxWidth().padding(8.dp)
                    ) {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            CircularProgressIndicator(modifier = Modifier.size(18.dp), strokeWidth = 2.dp)
                            Spacer(Modifier.width(8.dp))
                            Text(busyStatus, fontSize = 12.sp)
                        }
                        TextButton(onClick = { activeJob?.cancel() }) {
                            Text("Stop", fontSize = 12.sp, color = Color(0xFFF87171))
                        }
                    }
                }
            }
        }

        if (pendingImageB64 != null) {
            Surface(
                color = MaterialTheme.colorScheme.primaryContainer,
                shape = RoundedCornerShape(8.dp),
                modifier = Modifier.fillMaxWidth().padding(vertical = 4.dp)
            ) {
                Row(
                    modifier = Modifier.padding(horizontal = 10.dp, vertical = 6.dp),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Text("📷 Photo ready to send with your message", fontSize = 12.sp)
                    TextButton(onClick = { pendingImageB64 = null }) { Text("Remove") }
                }
            }
        }

        // Input Bar: Direct Camera + Gallery + Mic + Text + Send
        Row(
            modifier = Modifier.fillMaxWidth().padding(top = 8.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(4.dp)
        ) {
            IconButton(
                onClick = { camPermLauncher.launch(Manifest.permission.CAMERA) },
                modifier = Modifier.size(38.dp)
            ) {
                Icon(Icons.Default.CameraAlt, contentDescription = "Direct Camera Photo")
            }
            IconButton(
                onClick = { galleryPicker.launch("image/*") },
                modifier = Modifier.size(38.dp)
            ) {
                Icon(Icons.Default.AddPhotoAlternate, contentDescription = "Gallery Upload")
            }
            IconButton(
                onClick = { launchVoiceInput() },
                modifier = Modifier.size(38.dp).background(Color(0xFF1E3A8A), RoundedCornerShape(50))
            ) {
                Icon(Icons.Default.Mic, contentDescription = "Voice Command", tint = Color.White, modifier = Modifier.size(18.dp))
            }
            OutlinedTextField(
                value = input,
                onValueChange = { input = it },
                placeholder = { Text("Ask, speak, or tell AI to edit...", fontSize = 13.sp) },
                modifier = Modifier.weight(1f),
                singleLine = false,
                minLines = 2,
                maxLines = 4
            )
            IconButton(
                onClick = { sendMessage(input) },
                enabled = !busy
            ) {
                Icon(Icons.AutoMirrored.Filled.Send, contentDescription = "Send", tint = Color(0xFF2563EB))
            }
        }
    }

    // Saved Chats Dialog (Load / Delete / New Chat)
    if (showSavedDialog) {
        val dateFmt = remember { SimpleDateFormat("dd MMM, hh:mm a", Locale.getDefault()) }
        AlertDialog(
            onDismissRequest = { showSavedDialog = false },
            title = { Text("Saved AI Chats (${savedSessions.size})", fontSize = 16.sp, fontWeight = FontWeight.Bold) },
            text = {
                Column(modifier = Modifier.fillMaxWidth().heightIn(max = 380.dp)) {
                    if (savedSessions.isEmpty()) {
                        Text("No saved chats yet.", fontSize = 13.sp)
                    } else {
                        LazyColumn(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                            items(savedSessions, key = { it.id }) { session ->
                                val isActive = session.id == currentSession.id
                                Card(
                                    colors = CardDefaults.cardColors(
                                        containerColor = if (isActive) Color(0xFF1E3A8A) else MaterialTheme.colorScheme.surfaceVariant
                                    ),
                                    modifier = Modifier.fillMaxWidth().clickable { switchToSession(session) }
                                ) {
                                    Row(
                                        modifier = Modifier.padding(10.dp),
                                        verticalAlignment = Alignment.CenterVertically
                                    ) {
                                        Column(modifier = Modifier.weight(1f)) {
                                            Text(
                                                text = session.title,
                                                fontWeight = FontWeight.SemiBold,
                                                fontSize = 13.sp,
                                                maxLines = 1,
                                                overflow = TextOverflow.Ellipsis,
                                                color = if (isActive) Color.White else MaterialTheme.colorScheme.onSurface
                                            )
                                            Text(
                                                text = "${session.messages.size} msgs • ${dateFmt.format(Date(session.updatedAtMs))}",
                                                fontSize = 10.sp,
                                                color = if (isActive) Color(0xFFBFDBFE) else MaterialTheme.colorScheme.onSurfaceVariant
                                            )
                                        }
                                        IconButton(onClick = {
                                            val updatedList = store.deleteSession(session.id)
                                            savedSessions = updatedList
                                            if (session.id == currentSession.id) {
                                                val fallback = updatedList.firstOrNull() ?: store.createNewSession().also {
                                                    savedSessions = store.upsertSession(it)
                                                }
                                                switchToSession(fallback)
                                            }
                                        }) {
                                            Icon(
                                                Icons.Default.Delete,
                                                contentDescription = "Delete Chat",
                                                tint = Color(0xFFF87171)
                                            )
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
            },
            confirmButton = {
                TextButton(onClick = { startFreshChat() }) { Text("+ New Chat") }
            },
            dismissButton = {
                TextButton(onClick = { showSavedDialog = false }) { Text("Close") }
            }
        )
    }
}

/**
 * Clean lightweight Markdown renderer for **bold**, *italic*, `code`, headings (#), and bullets.
 */
@Composable
fun MarkdownText(text: String, color: Color, fontSize: Float) {
    val formatted = remember(text) { parseMarkdownToAnnotatedString(text) }
    Text(
        text = formatted,
        color = color,
        fontSize = fontSize.sp,
        lineHeight = (fontSize + 5f).sp
    )
}

private fun parseMarkdownToAnnotatedString(raw: String): AnnotatedString {
    val lines = raw.replace("\r\n", "\n").split("\n")
    return buildAnnotatedString {
        lines.forEachIndexed { lineIdx, lineRaw ->
            var line = lineRaw
            var isHeading = false
            val headingMatch = Regex("^#{1,6}\\s+(.*)$").find(line)
            if (headingMatch != null) {
                line = headingMatch.groupValues[1]
                isHeading = true
            } else if (line.trimStart().startsWith("* ") || line.trimStart().startsWith("- ")) {
                val indent = line.takeWhile { it == ' ' }
                line = "$indent• ${line.trimStart().drop(2)}"
            }

            if (isHeading) {
                pushStyle(SpanStyle(fontWeight = FontWeight.Bold))
            }

            // Parse inline **bold**, *italic*, `code`
            var idx = 0
            while (idx < line.length) {
                when {
                    line.startsWith("**", idx) -> {
                        val end = line.indexOf("**", idx + 2)
                        if (end != -1) {
                            pushStyle(SpanStyle(fontWeight = FontWeight.Bold))
                            append(line.substring(idx + 2, end))
                            pop()
                            idx = end + 2
                        } else {
                            append("**")
                            idx += 2
                        }
                    }
                    line[idx] == '`' -> {
                        val end = line.indexOf('`', idx + 1)
                        if (end != -1) {
                            pushStyle(SpanStyle(fontFamily = FontFamily.Monospace, fontWeight = FontWeight.Medium, background = Color(0x33000000)))
                            append(line.substring(idx + 1, end))
                            pop()
                            idx = end + 1
                        } else {
                            append('`')
                            idx += 1
                        }
                    }
                    line[idx] == '*' && (idx == 0 || line[idx - 1] != '*') -> {
                        val end = line.indexOf('*', idx + 1)
                        if (end != -1 && end > idx + 1) {
                            pushStyle(SpanStyle(fontStyle = FontStyle.Italic))
                            append(line.substring(idx + 1, end))
                            pop()
                            idx = end + 1
                        } else {
                            append('*')
                            idx += 1
                        }
                    }
                    else -> {
                        append(line[idx])
                        idx += 1
                    }
                }
            }

            if (isHeading) pop()
            if (lineIdx < lines.lastIndex) append("\n")
        }
    }
}
