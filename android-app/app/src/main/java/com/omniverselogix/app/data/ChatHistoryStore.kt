package com.omniverselogix.app.data

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.util.UUID

data class SavedChatBubble(
    val isUser: Boolean,
    val text: String,
    val actions: List<String> = emptyList(),
    val links: List<String> = emptyList(),
    val timestampMs: Long = System.currentTimeMillis()
)

data class SavedChatSession(
    val id: String,
    val title: String,
    val updatedAtMs: Long,
    val messages: List<SavedChatBubble>,
    val memoryTurnsJson: String = "[]"
)

class ChatHistoryStore(context: Context) {
    private val file = File(context.filesDir, "omniverse_ai_chats.json")
    private val prefs = context.getSharedPreferences("omniverse_chat_meta", Context.MODE_PRIVATE)

    var activeSessionId: String?
        get() = prefs.getString("active_session_id", null)
        set(value) = prefs.edit().putString("active_session_id", value).apply()

    fun loadAllSessions(): MutableList<SavedChatSession> {
        if (!file.exists()) return mutableListOf()
        return try {
            val arr = JSONArray(file.readText())
            val list = mutableListOf<SavedChatSession>()
            for (i in 0 until arr.length()) {
                val obj = arr.getJSONObject(i)
                val msgArr = obj.optJSONArray("messages") ?: JSONArray()
                val msgs = mutableListOf<SavedChatBubble>()
                for (j in 0 until msgArr.length()) {
                    val m = msgArr.getJSONObject(j)
                    val actArr = m.optJSONArray("actions") ?: JSONArray()
                    val acts = (0 until actArr.length()).map { actArr.getString(it) }
                    val linkArr = m.optJSONArray("links") ?: JSONArray()
                    val links = (0 until linkArr.length()).map { linkArr.getString(it) }
                    msgs.add(
                        SavedChatBubble(
                            isUser = m.optBoolean("isUser", false),
                            text = m.optString("text", ""),
                            actions = acts,
                            links = links,
                            timestampMs = m.optLong("timestampMs", 0L)
                        )
                    )
                }
                list.add(
                    SavedChatSession(
                        id = obj.getString("id"),
                        title = obj.optString("title", "Chat"),
                        updatedAtMs = obj.optLong("updatedAtMs", System.currentTimeMillis()),
                        messages = msgs,
                        memoryTurnsJson = obj.optString("memoryTurnsJson", "[]")
                    )
                )
            }
            list.sortedByDescending { it.updatedAtMs }.toMutableList()
        } catch (_: Exception) {
            mutableListOf()
        }
    }

    fun saveAllSessions(sessions: List<SavedChatSession>) {
        val arr = JSONArray()
        sessions.sortedByDescending { it.updatedAtMs }.forEach { s ->
            val msgArr = JSONArray()
            s.messages.forEach { m ->
                msgArr.put(
                    JSONObject()
                        .put("isUser", m.isUser)
                        .put("text", m.text)
                        .put("actions", JSONArray(m.actions))
                        .put("links", JSONArray(m.links))
                        .put("timestampMs", m.timestampMs)
                )
            }
            arr.put(
                JSONObject()
                    .put("id", s.id)
                    .put("title", s.title)
                    .put("updatedAtMs", s.updatedAtMs)
                    .put("messages", msgArr)
                    .put("memoryTurnsJson", s.memoryTurnsJson)
            )
        }
        file.writeText(arr.toString())
    }

    fun createNewSession(): SavedChatSession {
        val welcome = SavedChatBubble(
            isUser = false,
            text = "Omniverse Gemini AI Copilot ready.\nAsk about analytics or tell me to create, edit, or delete clients, quotes, invoices, payments, expenses, employees, projects, campaigns, or settings."
        )
        return SavedChatSession(
            id = UUID.randomUUID().toString(),
            title = "New Conversation",
            updatedAtMs = System.currentTimeMillis(),
            messages = listOf(welcome),
            memoryTurnsJson = "[]"
        )
    }

    fun upsertSession(session: SavedChatSession): List<SavedChatSession> {
        val all = loadAllSessions().filter { it.id != session.id }.toMutableList()
        all.add(0, session)
        saveAllSessions(all)
        activeSessionId = session.id
        return all
    }

    fun deleteSession(sessionId: String): List<SavedChatSession> {
        val remaining = loadAllSessions().filter { it.id != sessionId }
        saveAllSessions(remaining)
        if (activeSessionId == sessionId) {
            activeSessionId = remaining.firstOrNull()?.id
        }
        return remaining
    }
}
