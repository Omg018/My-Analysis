package com.omniverselogix.app.ai

import com.omniverselogix.app.data.OmniverseApi
import com.omniverselogix.app.data.SecurePrefs
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.withContext
import okhttp3.Call
import okhttp3.Callback
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import okhttp3.Response
import org.json.JSONArray
import org.json.JSONObject
import java.io.IOException
import java.util.concurrent.TimeUnit
import kotlin.coroutines.resume

data class AiChatResponse(
    val reply: String,
    val actionsExecuted: List<String> = emptyList(),
    val changedRoutes: List<String> = emptyList(),
    val requiresWebRefresh: Boolean = false
)

/**
 * Full-control Gemini 4 Hydrogen Business Copilot with granular permission enforcement,
 * multi-turn context, model fallback, and direct web-app location links for every change.
 */
class GeminiAgentService(
    private val prefs: SecurePrefs,
    private val api: OmniverseApi
) {
    private val http = OkHttpClient.Builder()
        .connectTimeout(15, TimeUnit.SECONDS)
        .readTimeout(25, TimeUnit.SECONDS)
        .writeTimeout(20, TimeUnit.SECONDS)
        .callTimeout(30, TimeUnit.SECONDS)
        .build()

    private val jsonMedia = "application/json; charset=utf-8".toMediaType()
    private val sessionTurns = mutableListOf<List<JSONObject>>()

    fun clearContext() {
        sessionTurns.clear()
    }

    fun exportTurnsJson(): String {
        val arr = JSONArray()
        sessionTurns.forEach { turn ->
            val tArr = JSONArray()
            turn.forEach { tArr.put(it) }
            arr.put(tArr)
        }
        return arr.toString()
    }

    fun importTurnsJson(raw: String) {
        sessionTurns.clear()
        if (raw.isBlank()) return
        try {
            val arr = JSONArray(raw)
            for (i in 0 until arr.length()) {
                val tArr = arr.getJSONArray(i)
                val turn = mutableListOf<JSONObject>()
                for (j in 0 until tArr.length()) {
                    turn.add(tArr.getJSONObject(j))
                }
                if (turn.isNotEmpty()) sessionTurns.add(turn)
            }
        } catch (_: Exception) {}
    }

    private fun buildTools(): JSONArray = JSONArray().apply {
        // Intelligence & Analytics
        put(tool("get_business_summary", "Fetch live dashboard KPIs, revenue, pending receivables, leads, and projects.", obj(mapOf())))
        put(tool("get_intelligence_report", "Fetch conversion rates by category/city/source, CLV, risk analysis, and BI insights.", obj(mapOf())))
        put(tool("get_financial_summary", "Fetch Profit & Loss, Cash Flow, GST Summary, Receivables, and Payables.", obj(mapOf())))
        put(tool("list_notifications", "Fetch overdue invoices, follow-ups, and expiring software alerts.", obj(mapOf())))

        // Clients & Leads
        put(tool("list_clients", "Search clients and leads by company name, city, or mobile.", obj(mapOf(
            "search" to prop("string", "Optional search keyword")
        ))))
        put(tool("create_client_or_lead", "Register a new client or prospective lead in CRM.", obj(mapOf(
            "companyName" to prop("string", "Company, shop, or customer name"),
            "primaryMobile" to prop("string", "Primary mobile phone number"),
            "city" to prop("string", "City name"),
            "state" to prop("string", "State name"),
            "businessCategory" to prop("string", "RETAIL_SHOP, MEDICAL_STORE, JEWELLERY_SHOP, HOTEL_RESTAURANT, CONSTRUCTION_COMPANY, OTHER"),
            "isLead" to prop("boolean", "true if lead, false if customer"),
            "leadSource" to prop("string", "GOOGLE_MAPS, DIRECT_VISIT, WEBSITE, REFERRAL, WHATSAPP, OTHER"),
            "creditLimit" to prop("number", "Credit limit in INR")
        ), listOf("companyName", "primaryMobile"))))
        put(tool("update_client", "Edit an existing client's details (name, mobile, city, creditLimit, notes, etc.).", obj(mapOf(
            "clientId" to prop("string", "Client ID"),
            "companyName" to prop("string", "Updated company name"),
            "primaryMobile" to prop("string", "Updated mobile"),
            "city" to prop("string", "Updated city"),
            "creditLimit" to prop("number", "Updated credit limit"),
            "notes" to prop("string", "Updated notes")
        ), listOf("clientId"))))
        put(tool("delete_client", "Soft-delete a client or lead (moves to trash).", obj(mapOf(
            "clientId" to prop("string", "Client ID")
        ), listOf("clientId"))))
        put(tool("update_client_status", "Update client/lead status (NEW_LEAD, CONTACTED, DEMO_GIVEN, QUOTATION_SENT, CONVERTED_CUSTOMER, LOST).", obj(mapOf(
            "clientId" to prop("string", "Client ID"),
            "status" to prop("string", "New status value"),
            "note" to prop("string", "Status note")
        ), listOf("clientId", "status"))))
        put(tool("schedule_follow_up", "Schedule a follow-up reminder for a client or lead.", obj(mapOf(
            "clientId" to prop("string", "Client ID"),
            "title" to prop("string", "Follow-up title"),
            "dueDate" to prop("string", "ISO date YYYY-MM-DD"),
            "priority" to prop("string", "LOW, MEDIUM, HIGH, URGENT")
        ), listOf("clientId", "title", "dueDate"))))

        // Products & Software
        put(tool("list_products", "List all software products and digital services.", obj(mapOf())))
        put(tool("create_product", "Create a new software product or digital service.", obj(mapOf(
            "name" to prop("string", "Product/service name"),
            "category" to prop("string", "SOFTWARE or DIGITAL_SERVICE"),
            "subCategory" to prop("string", "e.g. JEWELLERY_ERP, WEBSITE_DEVELOPMENT, CUSTOM_ERP"),
            "basePrice" to prop("number", "Base price"),
            "gstRate" to prop("number", "GST percentage (e.g. 18)")
        ), listOf("name", "category", "subCategory"))))

        // Quotations
        put(tool("list_quotations", "List quotations with IDs, numbers, clients, and statuses.", obj(mapOf())))
        put(tool("create_quotation", "Create a quotation for a client.", obj(mapOf(
            "clientId" to prop("string", "Client ID"),
            "expiryDate" to prop("string", "YYYY-MM-DD"),
            "itemName" to prop("string", "Product or service line item name"),
            "quantity" to prop("number", "Quantity"),
            "unitPrice" to prop("number", "Unit price"),
            "gstRate" to prop("number", "GST percentage")
        ), listOf("clientId", "expiryDate", "itemName", "unitPrice"))))
        put(tool("convert_quotation_to_invoice", "Convert an accepted quotation into a Tax Invoice.", obj(mapOf(
            "quotationId" to prop("string", "Quotation ID")
        ), listOf("quotationId"))))
        put(tool("delete_quotation", "Move a quotation to trash.", obj(mapOf(
            "quotationId" to prop("string", "Quotation ID")
        ), listOf("quotationId"))))

        // Invoices & Payments
        put(tool("list_invoices", "List invoices with IDs, numbers, clients, and balances.", obj(mapOf())))
        put(tool("create_invoice", "Issue a new invoice for a client.", obj(mapOf(
            "clientId" to prop("string", "Client ID"),
            "dueDate" to prop("string", "YYYY-MM-DD"),
            "itemName" to prop("string", "Item name"),
            "quantity" to prop("number", "Quantity"),
            "unitPrice" to prop("number", "Unit price"),
            "gstRate" to prop("number", "GST percentage"),
            "invoiceType" to prop("string", "TAX_INVOICE, PROFORMA, ADVANCE, FINAL")
        ), listOf("clientId", "dueDate", "itemName", "unitPrice"))))
        put(tool("cancel_invoice", "Cancel an invoice with an audit reason.", obj(mapOf(
            "invoiceId" to prop("string", "Invoice ID"),
            "reason" to prop("string", "Cancellation reason")
        ), listOf("invoiceId", "reason"))))
        put(tool("delete_invoice", "Move an invoice to trash.", obj(mapOf(
            "invoiceId" to prop("string", "Invoice ID")
        ), listOf("invoiceId"))))
        put(tool("record_payment", "Record a customer payment against an invoice.", obj(mapOf(
            "clientId" to prop("string", "Client ID"),
            "invoiceId" to prop("string", "Invoice ID"),
            "amount" to prop("number", "Payment amount"),
            "paymentMode" to prop("string", "UPI, CASH, BANK_TRANSFER, NEFT, IMPS, CHEQUE"),
            "referenceNumber" to prop("string", "UTR or reference number")
        ), listOf("clientId", "amount", "paymentMode"))))

        // Expenses
        put(tool("create_expense", "Log a business expense.", obj(mapOf(
            "title" to prop("string", "Expense title"),
            "category" to prop("string", "HOSTING, ADVERTISING, MARKETING, TRAVEL, OFFICE_EXPENSES, HARDWARE, MISCELLANEOUS"),
            "amount" to prop("number", "Amount before GST"),
            "vendorName" to prop("string", "Vendor name"),
            "paymentMode" to prop("string", "UPI, CASH, BANK_TRANSFER, NEFT")
        ), listOf("title", "category", "amount"))))
        put(tool("delete_expense", "Move an expense to trash.", obj(mapOf(
            "expenseId" to prop("string", "Expense ID")
        ), listOf("expenseId"))))

        // Employees & Projects
        put(tool("list_employees", "List team members, developers, and marketers.", obj(mapOf())))
        put(tool("create_employee", "Add a new employee or freelancer.", obj(mapOf(
            "fullName" to prop("string", "Full name"),
            "phone" to prop("string", "Phone number"),
            "email" to prop("string", "Email"),
            "roleTitle" to prop("string", "Role title"),
            "category" to prop("string", "FULL_STACK_DEVELOPER, SALES_EXECUTIVE, DIGITAL_MARKETER, ACCOUNTANT, PROJECT_MANAGER, OTHER"),
            "monthlySalary" to prop("number", "Monthly salary")
        ), listOf("fullName", "phone", "email", "roleTitle", "category"))))
        put(tool("list_projects", "List projects with IDs, names, completion percentage, and statuses.", obj(mapOf())))
        put(tool("create_project", "Create a new client project.", obj(mapOf(
            "name" to prop("string", "Project name"),
            "clientId" to prop("string", "Client ID"),
            "projectValue" to prop("number", "Project value in INR")
        ), listOf("name", "clientId"))))
        put(tool("update_project_status", "Update a project status or completion percentage.", obj(mapOf(
            "projectId" to prop("string", "Project ID"),
            "status" to prop("string", "PLANNING, DESIGN, DEVELOPMENT, TESTING, CLIENT_REVIEW, DEPLOYMENT, COMPLETED, ON_HOLD"),
            "completionPercentage" to prop("integer", "0 to 100")
        ), listOf("projectId"))))
        put(tool("create_project_task", "Add a task to an existing project.", obj(mapOf(
            "projectId" to prop("string", "Project ID"),
            "title" to prop("string", "Task title"),
            "priority" to prop("string", "LOW, MEDIUM, HIGH, URGENT")
        ), listOf("projectId", "title"))))
        put(tool("delete_project", "Move a project to trash.", obj(mapOf(
            "projectId" to prop("string", "Project ID")
        ), listOf("projectId"))))

        // Marketing & Settings
        put(tool("create_campaign", "Launch a marketing campaign.", obj(mapOf(
            "name" to prop("string", "Campaign name"),
            "leadSource" to prop("string", "GOOGLE_MAPS, INSTAGRAM, FACEBOOK, LINKEDIN, ADVERTISEMENT"),
            "budget" to prop("number", "Campaign budget"),
            "targetCity" to prop("string", "Target city")
        ), listOf("name", "leadSource"))))
        put(tool("update_business_settings", "Update company business settings (companyName, phone, email, address, defaultGstRate, upiId, latitude, longitude).", obj(mapOf(
            "companyName" to prop("string", "Company name"),
            "phone" to prop("string", "Phone"),
            "email" to prop("string", "Email"),
            "address" to prop("string", "Address"),
            "upiId" to prop("string", "UPI ID"),
            "defaultGstRate" to prop("number", "GST rate")
        ))))
    }

    private fun compactJson(raw: String, maxChars: Int = 3500): String {
        val trimmed = raw.trim()
        if (trimmed.length <= maxChars) return trimmed
        if (trimmed.startsWith("[")) {
            return try {
                val arr = JSONArray(trimmed)
                val out = JSONArray()
                var approxLen = 80
                for (i in 0 until arr.length()) {
                    val itemStr = arr.get(i).toString()
                    if (approxLen + itemStr.length > maxChars - 120) break
                    out.put(arr.get(i))
                    approxLen += itemStr.length + 1
                }
                JSONObject()
                    .put("truncated", true)
                    .put("shownCount", out.length())
                    .put("totalCount", arr.length())
                    .put("items", out)
                    .toString()
            } catch (_: Exception) {
                trimmed.take(maxChars) + "...(truncated)"
            }
        }
        return trimmed.take(maxChars) + "...(truncated)"
    }

    private fun compactTurnStepForMemory(step: JSONObject): JSONObject {
        if (step.optString("type") == "function_result") {
            val resultArr = step.optJSONArray("result")
            val text = resultArr?.optJSONObject(0)?.optString("text") ?: ""
            if (text.length > 900) {
                return JSONObject(step.toString()).put(
                    "result",
                    JSONArray().put(JSONObject().put("type", "text").put("text", compactJson(text, 900)))
                )
            }
        }
        return step
    }

    suspend fun chatAndExecute(
        userPrompt: String,
        imageBase64: String? = null,
        onProgress: (String) -> Unit = {}
    ): AiChatResponse = withContext(Dispatchers.IO) {
        val apiKey = prefs.geminiApiKey.trim()
        if (apiKey.isBlank()) {
            val res = api.request("POST", "/analytics/assistant", JSONObject().put("question", userPrompt))
            return@withContext if (res.ok) {
                val answer = JSONObject(res.body).optString("answer", "No response")
                AiChatResponse(
                    reply = "$answer\n\n(Add your Gemini API key in Settings to unlock full AI editing & context.)",
                    actionsExecuted = emptyList()
                )
            } else {
                AiChatResponse("Please sign in on the Settings tab and save your Gemini API key to use AI Copilot.")
            }
        }

        val actionsLog = mutableListOf<String>()
        val changedRoutes = linkedSetOf<String>()
        var mutated = false

        val contentArr = JSONArray().apply {
            put(JSONObject().put("type", "text").put("text", userPrompt))
            if (!imageBase64.isNullOrBlank()) {
                put(JSONObject().put("type", "image").put("data", imageBase64).put("mime_type", "image/jpeg"))
            }
        }

        val currentTurnSteps = mutableListOf<JSONObject>()
        val userStep = JSONObject().put("type", "user_input").put("content", contentArr)
        currentTurnSteps.add(userStep)

        val workingHistory = JSONArray()
        sessionTurns.takeLast(3).forEach { turn ->
            turn.forEach { workingHistory.put(it) }
        }
        workingHistory.put(userStep)

        val systemInstruction = "You are Omniverse Logix AI Operations Copilot with full access to read, analyze, create, edit, and manage the entire platform (CRM, Leads, Products, Quotations, Invoices, Payments, Finance, Intelligence, Employees, Projects, Marketing, Settings). Always respect user permissions enforced by tools. Search IDs first before editing or deleting. When you change anything, mention the exact change clearly and concisely in INR (₹)."

        for (round in 0 until 4) {
            currentCoroutineContext().ensureActive()
            onProgress(if (round == 0) "Thinking with Gemini..." else "Processing step ${round + 1}...")
            val (respJson, errMsg) = callGeminiWithFallback(apiKey, systemInstruction, workingHistory)
            if (respJson == null) {
                return@withContext AiChatResponse(errMsg ?: "Gemini request failed.", actionsLog, changedRoutes.toList(), mutated)
            }

            val steps = respJson.optJSONArray("steps") ?: JSONArray()
            val pendingCalls = mutableListOf<JSONObject>()
            val textOutputs = mutableListOf<String>()

            for (i in 0 until steps.length()) {
                val step = steps.getJSONObject(i)
                workingHistory.put(step)
                currentTurnSteps.add(step)
                when (step.optString("type")) {
                    "function_call" -> pendingCalls.add(step)
                    "model_output" -> {
                        val content = step.optJSONArray("content")
                        if (content != null) {
                            for (j in 0 until content.length()) {
                                val part = content.getJSONObject(j)
                                if (part.optString("type") == "text") {
                                    textOutputs.add(part.optString("text"))
                                }
                            }
                        }
                    }
                }
            }

            if (pendingCalls.isEmpty()) {
                val memoryTurn = currentTurnSteps.mapIndexed { idx, step ->
                    if (idx == 0 && !imageBase64.isNullOrBlank()) {
                        JSONObject().put("type", "user_input").put(
                            "content",
                            JSONArray().put(JSONObject().put("type", "text").put("text", "[Image attached] $userPrompt"))
                        )
                    } else {
                        compactTurnStepForMemory(step)
                    }
                }
                sessionTurns.add(memoryTurn)
                while (sessionTurns.size > 6) sessionTurns.removeAt(0)

                val finalMsg = textOutputs.joinToString("\n").ifBlank { "Done." }
                return@withContext AiChatResponse(finalMsg, actionsLog, changedRoutes.toList(), mutated)
            }

            for (call in pendingCalls) {
                currentCoroutineContext().ensureActive()
                val name = call.optString("name")
                val callId = call.optString("id")
                val args = call.optJSONObject("arguments") ?: JSONObject()
                onProgress("Executing: ${name.replace('_', ' ')}...")
                val outcome = executeTool(name, args)
                if (outcome.mutated) mutated = true
                if (outcome.summary.isNotBlank()) actionsLog.add(outcome.summary)
                outcome.route?.let { changedRoutes.add(it) }

                val compactedResult = compactJson(outcome.resultJson, 3500)
                val resultStep = JSONObject()
                    .put("type", "function_result")
                    .put("name", name)
                    .put("call_id", callId)
                    .put("result", JSONArray().put(JSONObject().put("type", "text").put("text", compactedResult)))
                workingHistory.put(resultStep)
                currentTurnSteps.add(resultStep)
            }
        }

        AiChatResponse("Completed requested operations.", actionsLog, changedRoutes.toList(), mutated)
    }

    private suspend fun callGeminiWithFallback(
        apiKey: String,
        systemInstruction: String,
        inputHistory: JSONArray
    ): Pair<JSONObject?, String?> {
        val candidates = listOf(
            "https://generativelanguage.googleapis.com/v1/interactions" to "gemini-4-hydrogen",
            "https://generativelanguage.googleapis.com/v1/interactions" to "gemini-3.5-flash-lite",
            "https://generativelanguage.googleapis.com/v1beta/interactions" to "gemini-3.5-flash-lite"
        )

        var lastError = "Unable to connect to Gemini API."
        for ((endpoint, model) in candidates) {
            currentCoroutineContext().ensureActive()
            val body = JSONObject()
                .put("model", model)
                .put("store", false)
                .put("system_instruction", systemInstruction)
                .put("tools", buildTools())
                .put("input", inputHistory)

            val req = Request.Builder()
                .url(endpoint)
                .addHeader("x-goog-api-key", apiKey)
                .addHeader("Content-Type", "application/json")
                .post(body.toString().toRequestBody(jsonMedia))
                .build()

            val (parsed, statusCode, errMsg) = executeCancellableCall(req, model)
            if (parsed != null) return parsed to null
            lastError = errMsg ?: lastError
            if (statusCode != null && statusCode !in listOf(429, 404, 500, 503)) {
                return null to lastError
            }
        }
        return null to lastError
    }

    private data class CallResult(
        val json: JSONObject?,
        val code: Int?,
        val error: String?
    )

    private suspend fun executeCancellableCall(req: Request, model: String): CallResult =
        suspendCancellableCoroutine { cont ->
            val call = http.newCall(req)
            cont.invokeOnCancellation { call.cancel() }
            call.enqueue(object : Callback {
                override fun onFailure(call: Call, e: IOException) {
                    if (cont.isActive) {
                        cont.resume(CallResult(null, null, "Network error reaching Gemini ($model): ${e.message}"))
                    }
                }

                override fun onResponse(call: Call, response: Response) {
                    response.use { resp ->
                        val raw = resp.body?.string() ?: ""
                        if (!cont.isActive) return
                        if (resp.isSuccessful) {
                            try {
                                cont.resume(CallResult(JSONObject(raw), resp.code, null))
                            } catch (e: Exception) {
                                cont.resume(CallResult(null, resp.code, "Invalid JSON from Gemini ($model): ${e.message}"))
                            }
                        } else {
                            val parsedMsg = try {
                                JSONObject(raw).optJSONObject("error")?.optString("message") ?: raw
                            } catch (_: Exception) {
                                raw
                            }
                            cont.resume(CallResult(null, resp.code, "Gemini error (HTTP ${resp.code}, $model): $parsedMsg"))
                        }
                    }
                }
            })
        }

    private data class ToolOutcome(
        val resultJson: String,
        val mutated: Boolean,
        val summary: String,
        val route: String? = null
    )

    private fun permDenied(permName: String): ToolOutcome = ToolOutcome(
        "{\"error\":\"Permission '$permName' is disabled in Settings -> AI Copilot Permissions.\"}",
        false,
        "Blocked: $permName permission off"
    )

    private suspend fun executeTool(name: String, args: JSONObject): ToolOutcome {
        return when (name) {
            "get_business_summary" -> {
                if (!prefs.aiAllowRead) return permDenied("Read / Analytics")
                val res = api.request("GET", "/analytics/dashboard")
                ToolOutcome(res.body.ifBlank { res.error ?: "error" }, false, "Fetched Dashboard KPIs", "/")
            }
            "get_intelligence_report" -> {
                if (!prefs.aiAllowRead) return permDenied("Read / Analytics")
                val res = api.request("GET", "/analytics/intelligence")
                ToolOutcome(res.body.ifBlank { res.error ?: "error" }, false, "Fetched BI & Conversion Report", "/analytics")
            }
            "get_financial_summary" -> {
                if (!prefs.aiAllowRead) return permDenied("Read / Analytics")
                val res = api.request("GET", "/finance/summary")
                ToolOutcome(res.body.ifBlank { res.error ?: "error" }, false, "Fetched Finance P&L & Cash Flow", "/finance")
            }
            "list_notifications" -> {
                if (!prefs.aiAllowRead) return permDenied("Read / Analytics")
                val arr = api.getNotifications()
                ToolOutcome(arr.toString(), false, "Checked Notifications (${arr.length()})", "/")
            }
            "list_clients" -> {
                if (!prefs.aiAllowRead) return permDenied("Read / Analytics")
                val arr = api.getClients(args.optString("search", ""))
                ToolOutcome(arr.toString(), false, "Searched Clients (${arr.length()})", "/clients")
            }
            "create_client_or_lead" -> {
                if (!prefs.aiAllowCreate) return permDenied("Create Records")
                val res = api.request("POST", "/clients", args)
                val id = if (res.ok) JSONObject(res.body).optString("id", "") else ""
                val route = if (id.isNotBlank()) "/clients/$id" else "/clients"
                ToolOutcome(res.body.ifBlank { res.error ?: "error" }, res.ok, if (res.ok) "Created ${args.optString("companyName")}" else "Create failed: ${res.error}", if (res.ok) route else null)
            }
            "update_client" -> {
                if (!prefs.aiAllowEdit) return permDenied("Edit / Update Records")
                val id = args.optString("clientId")
                val res = api.request("PUT", "/clients/$id", args)
                ToolOutcome(res.body.ifBlank { res.error ?: "error" }, res.ok, if (res.ok) "Updated Client" else "Update failed: ${res.error}", if (res.ok) "/clients/$id" else null)
            }
            "delete_client" -> {
                if (!prefs.aiAllowDelete) return permDenied("Delete Records")
                val id = args.optString("clientId")
                val res = api.request("DELETE", "/clients/$id")
                ToolOutcome(res.body.ifBlank { res.error ?: "error" }, res.ok, if (res.ok) "Deleted Client" else "Delete failed: ${res.error}", if (res.ok) "/clients" else null)
            }
            "update_client_status" -> {
                if (!prefs.aiAllowEdit) return permDenied("Edit / Update Records")
                val id = args.optString("clientId")
                val status = args.optString("status")
                val res = if (status == "CONVERTED_CUSTOMER") {
                    api.request("POST", "/clients/$id/convert", JSONObject().put("note", args.optString("note", "Converted via AI")))
                } else {
                    api.request("POST", "/clients/$id/status", JSONObject().put("status", status).put("note", args.optString("note", "Updated via AI")))
                }
                ToolOutcome(res.body.ifBlank { res.error ?: "error" }, res.ok, if (res.ok) "Status -> $status" else "Failed: ${res.error}", if (res.ok) "/clients/$id" else null)
            }
            "schedule_follow_up" -> {
                if (!prefs.aiAllowCreate) return permDenied("Create Records")
                val id = args.optString("clientId")
                val res = api.request("POST", "/clients/$id/follow-ups", args)
                ToolOutcome(res.body.ifBlank { res.error ?: "error" }, res.ok, if (res.ok) "Scheduled Follow-up" else "Failed: ${res.error}", if (res.ok) "/leads" else null)
            }
            "list_products" -> {
                if (!prefs.aiAllowRead) return permDenied("Read / Analytics")
                val res = api.request("GET", "/products")
                ToolOutcome(res.body.ifBlank { res.error ?: "error" }, false, "Listed Products", "/products")
            }
            "create_product" -> {
                if (!prefs.aiAllowCreate) return permDenied("Create Records")
                val res = api.request("POST", "/products", args)
                ToolOutcome(res.body.ifBlank { res.error ?: "error" }, res.ok, if (res.ok) "Created Product ${args.optString("name")}" else "Failed: ${res.error}", if (res.ok) "/products" else null)
            }
            "list_quotations" -> {
                if (!prefs.aiAllowRead) return permDenied("Read / Analytics")
                val res = api.request("GET", "/quotations")
                ToolOutcome(res.body.ifBlank { res.error ?: "error" }, false, "Listed Quotations", "/quotations")
            }
            "create_quotation" -> {
                if (!prefs.aiAllowCreate) return permDenied("Create Records")
                val payload = JSONObject()
                    .put("clientId", args.optString("clientId"))
                    .put("expiryDate", args.optString("expiryDate"))
                    .put("items", JSONArray().put(
                        JSONObject()
                            .put("itemName", args.optString("itemName"))
                            .put("quantity", args.optDouble("quantity", 1.0))
                            .put("unitPrice", args.optDouble("unitPrice"))
                            .put("gstRate", args.optDouble("gstRate", 18.0))
                    ))
                val res = api.request("POST", "/quotations", payload)
                ToolOutcome(res.body.ifBlank { res.error ?: "error" }, res.ok, if (res.ok) "Created Quotation" else "Failed: ${res.error}", if (res.ok) "/quotations" else null)
            }
            "convert_quotation_to_invoice" -> {
                if (!prefs.aiAllowFinance) return permDenied("Financial & Billing Edits")
                val id = args.optString("quotationId")
                val res = api.request("POST", "/quotations/$id/convert-to-invoice", JSONObject().put("invoiceType", "TAX_INVOICE"))
                ToolOutcome(res.body.ifBlank { res.error ?: "error" }, res.ok, if (res.ok) "Converted Quote to Invoice" else "Failed: ${res.error}", if (res.ok) "/invoices" else null)
            }
            "delete_quotation" -> {
                if (!prefs.aiAllowDelete) return permDenied("Delete Records")
                val id = args.optString("quotationId")
                val res = api.request("DELETE", "/quotations/$id")
                ToolOutcome(res.body.ifBlank { res.error ?: "error" }, res.ok, if (res.ok) "Deleted Quotation" else "Failed: ${res.error}", if (res.ok) "/quotations" else null)
            }
            "list_invoices" -> {
                if (!prefs.aiAllowRead) return permDenied("Read / Analytics")
                val arr = api.getInvoices()
                ToolOutcome(arr.toString(), false, "Listed Invoices (${arr.length()})", "/invoices")
            }
            "create_invoice" -> {
                if (!prefs.aiAllowFinance) return permDenied("Financial & Billing Edits")
                val payload = JSONObject()
                    .put("clientId", args.optString("clientId"))
                    .put("dueDate", args.optString("dueDate"))
                    .put("invoiceType", args.optString("invoiceType", "TAX_INVOICE"))
                    .put("allowCreditLimitOverride", true)
                    .put("items", JSONArray().put(
                        JSONObject()
                            .put("itemName", args.optString("itemName"))
                            .put("quantity", args.optDouble("quantity", 1.0))
                            .put("unitPrice", args.optDouble("unitPrice"))
                            .put("gstRate", args.optDouble("gstRate", 18.0))
                    ))
                val res = api.request("POST", "/invoices", payload)
                ToolOutcome(res.body.ifBlank { res.error ?: "error" }, res.ok, if (res.ok) "Issued Invoice" else "Failed: ${res.error}", if (res.ok) "/invoices" else null)
            }
            "cancel_invoice" -> {
                if (!prefs.aiAllowFinance) return permDenied("Financial & Billing Edits")
                val id = args.optString("invoiceId")
                val res = api.request("POST", "/invoices/$id/cancel", JSONObject().put("reason", args.optString("reason", "Cancelled via AI")))
                ToolOutcome(res.body.ifBlank { res.error ?: "error" }, res.ok, if (res.ok) "Cancelled Invoice" else "Failed: ${res.error}", if (res.ok) "/invoices" else null)
            }
            "delete_invoice" -> {
                if (!prefs.aiAllowDelete) return permDenied("Delete Records")
                val id = args.optString("invoiceId")
                val res = api.request("DELETE", "/invoices/$id")
                ToolOutcome(res.body.ifBlank { res.error ?: "error" }, res.ok, if (res.ok) "Deleted Invoice" else "Failed: ${res.error}", if (res.ok) "/invoices" else null)
            }
            "record_payment" -> {
                if (!prefs.aiAllowFinance) return permDenied("Financial & Billing Edits")
                val res = api.request("POST", "/payments", args)
                ToolOutcome(res.body.ifBlank { res.error ?: "error" }, res.ok, if (res.ok) "Recorded Payment ₹${args.optDouble("amount")}" else "Failed: ${res.error}", if (res.ok) "/payments" else null)
            }
            "create_expense" -> {
                if (!prefs.aiAllowFinance) return permDenied("Financial & Billing Edits")
                val res = api.request("POST", "/finance/expenses", args)
                ToolOutcome(res.body.ifBlank { res.error ?: "error" }, res.ok, if (res.ok) "Logged Expense ₹${args.optDouble("amount")}" else "Failed: ${res.error}", if (res.ok) "/finance" else null)
            }
            "delete_expense" -> {
                if (!prefs.aiAllowDelete) return permDenied("Delete Records")
                val id = args.optString("expenseId")
                val res = api.request("DELETE", "/finance/expenses/$id")
                ToolOutcome(res.body.ifBlank { res.error ?: "error" }, res.ok, if (res.ok) "Deleted Expense" else "Failed: ${res.error}", if (res.ok) "/finance" else null)
            }
            "list_employees" -> {
                if (!prefs.aiAllowRead) return permDenied("Read / Analytics")
                val res = api.request("GET", "/employees")
                ToolOutcome(res.body.ifBlank { res.error ?: "error" }, false, "Listed Employees", "/employees")
            }
            "create_employee" -> {
                if (!prefs.aiAllowCreate) return permDenied("Create Records")
                val res = api.request("POST", "/employees", args)
                ToolOutcome(res.body.ifBlank { res.error ?: "error" }, res.ok, if (res.ok) "Added Employee ${args.optString("fullName")}" else "Failed: ${res.error}", if (res.ok) "/employees" else null)
            }
            "list_projects" -> {
                if (!prefs.aiAllowRead) return permDenied("Read / Analytics")
                val arr = api.getProjects()
                ToolOutcome(arr.toString(), false, "Listed Projects (${arr.length()})", "/projects")
            }
            "create_project" -> {
                if (!prefs.aiAllowCreate) return permDenied("Create Records")
                val res = api.request("POST", "/projects", args)
                ToolOutcome(res.body.ifBlank { res.error ?: "error" }, res.ok, if (res.ok) "Created Project ${args.optString("name")}" else "Failed: ${res.error}", if (res.ok) "/projects" else null)
            }
            "update_project_status" -> {
                if (!prefs.aiAllowEdit) return permDenied("Edit / Update Records")
                val id = args.optString("projectId")
                val res = api.request("PATCH", "/projects/$id", args)
                ToolOutcome(res.body.ifBlank { res.error ?: "error" }, res.ok, if (res.ok) "Updated Project" else "Failed: ${res.error}", if (res.ok) "/projects" else null)
            }
            "create_project_task" -> {
                if (!prefs.aiAllowCreate) return permDenied("Create Records")
                val id = args.optString("projectId")
                val res = api.request("POST", "/projects/$id/tasks", args)
                ToolOutcome(res.body.ifBlank { res.error ?: "error" }, res.ok, if (res.ok) "Added Task: ${args.optString("title")}" else "Failed: ${res.error}", if (res.ok) "/projects" else null)
            }
            "delete_project" -> {
                if (!prefs.aiAllowDelete) return permDenied("Delete Records")
                val id = args.optString("projectId")
                val res = api.request("DELETE", "/projects/$id")
                ToolOutcome(res.body.ifBlank { res.error ?: "error" }, res.ok, if (res.ok) "Deleted Project" else "Failed: ${res.error}", if (res.ok) "/projects" else null)
            }
            "create_campaign" -> {
                if (!prefs.aiAllowCreate) return permDenied("Create Records")
                val res = api.request("POST", "/marketing/campaigns", args)
                ToolOutcome(res.body.ifBlank { res.error ?: "error" }, res.ok, if (res.ok) "Created Campaign ${args.optString("name")}" else "Failed: ${res.error}", if (res.ok) "/marketing" else null)
            }
            "update_business_settings" -> {
                if (!prefs.aiAllowEdit) return permDenied("Edit / Update Records")
                val res = api.request("PUT", "/settings", args)
                ToolOutcome(res.body.ifBlank { res.error ?: "error" }, res.ok, if (res.ok) "Updated Business Settings" else "Failed: ${res.error}", if (res.ok) "/settings" else null)
            }
            else -> ToolOutcome("{\"error\":\"Unknown tool\"}", false, "")
        }
    }

    private fun tool(name: String, description: String, parameters: JSONObject) = JSONObject()
        .put("type", "function")
        .put("name", name)
        .put("description", description)
        .put("parameters", parameters)

    private fun prop(type: String, description: String) = JSONObject()
        .put("type", type)
        .put("description", description)

    private fun obj(props: Map<String, JSONObject>, required: List<String> = emptyList()) = JSONObject().apply {
        put("type", "object")
        put("properties", JSONObject().apply { props.forEach { (k, v) -> put(k, v) } })
        if (required.isNotEmpty()) put("required", JSONArray(required))
    }
}
