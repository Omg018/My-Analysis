package com.omniverselogix.app.ai

import android.content.Context
import com.omniverselogix.app.data.ChatHistoryStore
import com.omniverselogix.app.data.OmniverseApi
import com.omniverselogix.app.data.SavedChatBubble
import com.omniverselogix.app.data.SavedChatSession
import com.omniverselogix.app.data.SecurePrefs
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch

/**
 * Application-scoped controller for the AI Copilot so in-flight Gemini requests,
 * drafts, and chat persistence survive tab switches and screen recompositions.
 */
class AiCopilotController(context: Context) {
    private val appContext = context.applicationContext
    val prefs = SecurePrefs(appContext)
    val api = OmniverseApi(prefs)
    val agent = GeminiAgentService(prefs, api)
    private val store = ChatHistoryStore(appContext)
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)

    private var activeJob: Job? = null

    private val _savedSessions = MutableStateFlow<List<SavedChatSession>>(emptyList())
    val savedSessions: StateFlow<List<SavedChatSession>> = _savedSessions.asStateFlow()

    private val _currentSession = MutableStateFlow(loadInitialSession())
    val currentSession: StateFlow<SavedChatSession> = _currentSession.asStateFlow()

    private val _busy = MutableStateFlow(false)
    val busy: StateFlow<Boolean> = _busy.asStateFlow()

    private val _statusText = MutableStateFlow("")
    val statusText: StateFlow<String> = _statusText.asStateFlow()

    private val _draftInput = MutableStateFlow("")
    val draftInput: StateFlow<String> = _draftInput.asStateFlow()

    private val _pendingImageB64 = MutableStateFlow<String?>(null)
    val pendingImageB64: StateFlow<String?> = _pendingImageB64.asStateFlow()

    private val _webRefreshTick = MutableStateFlow(0)
    val webRefreshTick: StateFlow<Int> = _webRefreshTick.asStateFlow()

    private val _lastCompletedReply = MutableStateFlow<Pair<Long, String>?>(null)
    val lastCompletedReply: StateFlow<Pair<Long, String>?> = _lastCompletedReply.asStateFlow()

    private fun loadInitialSession(): SavedChatSession {
        val all = store.loadAllSessions()
        val activeId = store.activeSessionId
        val found = all.find { it.id == activeId } ?: all.firstOrNull()
        val initial = found ?: store.createNewSession().also { store.upsertSession(it) }
        _savedSessions.value = store.loadAllSessions()
        agent.importTurnsJson(initial.memoryTurnsJson)
        return initial
    }

    fun setDraftInput(value: String) {
        _draftInput.value = value
    }

    fun setPendingImage(base64: String?) {
        _pendingImageB64.value = base64
    }

    private fun persistSession(
        baseSession: SavedChatSession,
        updatedMessages: List<SavedChatBubble>,
        newTitle: String? = null
    ) {
        val updated = baseSession.copy(
            title = newTitle ?: baseSession.title,
            updatedAtMs = System.currentTimeMillis(),
            messages = updatedMessages,
            memoryTurnsJson = agent.exportTurnsJson()
        )
        if (_currentSession.value.id == updated.id) {
            _currentSession.value = updated
        }
        _savedSessions.value = store.upsertSession(updated)
    }

    fun appendLocalBubble(text: String) {
        val cur = _currentSession.value
        val updated = cur.messages + SavedChatBubble(isUser = false, text = text)
        persistSession(cur, updated)
    }

    fun switchToSession(session: SavedChatSession) {
        activeJob?.cancel()
        activeJob = null
        _busy.value = false
        _statusText.value = ""
        _currentSession.value = session
        store.activeSessionId = session.id
        agent.importTurnsJson(session.memoryTurnsJson)
    }

    fun startFreshChat() {
        activeJob?.cancel()
        activeJob = null
        _busy.value = false
        _statusText.value = ""
        agent.clearContext()
        val fresh = store.createNewSession()
        _currentSession.value = fresh
        _savedSessions.value = store.upsertSession(fresh)
    }

    fun deleteSession(sessionId: String) {
        if (sessionId == _currentSession.value.id) {
            activeJob?.cancel()
            activeJob = null
            _busy.value = false
            _statusText.value = ""
        }
        val remaining = store.deleteSession(sessionId)
        _savedSessions.value = remaining
        if (sessionId == _currentSession.value.id) {
            val fallback = remaining.firstOrNull() ?: store.createNewSession().also {
                _savedSessions.value = store.upsertSession(it)
            }
            switchToSession(fallback)
        }
    }

    fun stopRequest() {
        activeJob?.cancel()
    }

    fun sendMessage(rawText: String) {
        if (_busy.value) return
        val prompt = rawText.trim()
        val img = _pendingImageB64.value
        if (prompt.isBlank() && img == null) return

        val finalPrompt = prompt.ifBlank {
            "Extract details from this image and create or update the appropriate business record."
        }
        _pendingImageB64.value = null
        _draftInput.value = ""

        val sessionAtStart = _currentSession.value
        val userBubble = SavedChatBubble(
            isUser = true,
            text = if (img != null) "[Camera/Photo Attached]\n$finalPrompt" else finalPrompt
        )
        val newTitle = if (sessionAtStart.title == "New Conversation") {
            finalPrompt.take(36) + if (finalPrompt.length > 36) "..." else ""
        } else null

        val withUser = sessionAtStart.messages + userBubble
        persistSession(sessionAtStart.copy(title = newTitle ?: sessionAtStart.title), withUser, newTitle)

        _busy.value = true
        _statusText.value = "Connecting to Gemini..."
        activeJob = scope.launch {
            try {
                val res = agent.chatAndExecute(finalPrompt, img) { progress ->
                    _statusText.value = progress
                }
                val latestSession = _savedSessions.value.find { it.id == sessionAtStart.id } ?: sessionAtStart
                val botBubble = SavedChatBubble(
                    isUser = false,
                    text = res.reply,
                    actions = res.actionsExecuted,
                    links = res.changedRoutes
                )
                persistSession(latestSession, withUser + botBubble, newTitle)
                if (res.requiresWebRefresh) {
                    _webRefreshTick.value = _webRefreshTick.value + 1
                }
                _lastCompletedReply.value = System.currentTimeMillis() to res.reply
            } catch (_: CancellationException) {
                val latestSession = _savedSessions.value.find { it.id == sessionAtStart.id } ?: sessionAtStart
                val stoppedBubble = SavedChatBubble(
                    isUser = false,
                    text = "Stopped request."
                )
                persistSession(latestSession, withUser + stoppedBubble, newTitle)
            } catch (t: Throwable) {
                val latestSession = _savedSessions.value.find { it.id == sessionAtStart.id } ?: sessionAtStart
                val errBubble = SavedChatBubble(
                    isUser = false,
                    text = "Gemini execution error: ${t.message ?: "Request failed"}"
                )
                persistSession(latestSession, withUser + errBubble, newTitle)
            } finally {
                _busy.value = false
                _statusText.value = ""
                activeJob = null
            }
        }
    }
}

