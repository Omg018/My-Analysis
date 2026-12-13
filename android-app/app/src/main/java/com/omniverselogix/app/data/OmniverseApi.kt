package com.omniverselogix.app.data

import com.omniverselogix.app.BuildConfig
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.MultipartBody
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.asRequestBody
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.util.concurrent.TimeUnit

data class ApiResult(val ok: Boolean, val statusCode: Int, val body: String, val error: String? = null)

class OmniverseApi(private val prefs: SecurePrefs) {
    private val client = OkHttpClient.Builder()
        .connectTimeout(25, TimeUnit.SECONDS)
        .readTimeout(35, TimeUnit.SECONDS)
        .writeTimeout(35, TimeUnit.SECONDS)
        .build()

    private val jsonMedia = "application/json; charset=utf-8".toMediaType()

    suspend fun request(
        method: String,
        path: String,
        jsonBody: JSONObject? = null
    ): ApiResult = withContext(Dispatchers.IO) {
        val url = "${BuildConfig.API_BASE_URL}$path"
        val body = jsonBody?.toString()?.toRequestBody(jsonMedia)
        val reqBuilder = Request.Builder()
            .url(url)
            .method(method, if (method == "GET" || method == "DELETE") null else (body ?: "{}".toRequestBody(jsonMedia)))

        prefs.token?.takeIf { it.isNotBlank() }?.let {
            reqBuilder.addHeader("Authorization", "Bearer $it")
        }

        try {
            client.newCall(reqBuilder.build()).execute().use { resp ->
                val raw = resp.body?.string() ?: ""
                if (resp.isSuccessful) {
                    ApiResult(true, resp.code, raw)
                } else {
                    val errMsg = try {
                        JSONObject(raw).optString("error", "HTTP ${resp.code}")
                    } catch (_: Exception) {
                        "HTTP ${resp.code}: $raw"
                    }
                    ApiResult(false, resp.code, raw, errMsg)
                }
            }
        } catch (e: Exception) {
            ApiResult(false, 0, "", e.message ?: "Network error")
        }
    }

    suspend fun login(email: String, password: String): ApiResult {
        val payload = JSONObject().put("email", email).put("password", password)
        val res = request("POST", "/auth/login", payload)
        if (res.ok) {
            val json = JSONObject(res.body)
            prefs.token = json.getString("token")
            prefs.userJson = json.getJSONObject("user").toString()
            prefs.savedEmail = email
            prefs.savedPassword = password
        }
        return res
    }

    suspend fun getDashboard(): JSONObject? {
        val res = request("GET", "/analytics/dashboard")
        return if (res.ok) JSONObject(res.body) else null
    }

    suspend fun getClients(search: String? = null): JSONArray {
        val q = if (!search.isNullOrBlank()) "?search=${java.net.URLEncoder.encode(search, "UTF-8")}" else ""
        val res = request("GET", "/clients$q")
        return if (res.ok) JSONObject(res.body).optJSONArray("items") ?: JSONArray() else JSONArray()
    }

    suspend fun getInvoices(): JSONArray {
        val res = request("GET", "/invoices")
        return if (res.ok) JSONArray(res.body) else JSONArray()
    }

    suspend fun getProjects(): JSONArray {
        val res = request("GET", "/projects")
        return if (res.ok) JSONArray(res.body) else JSONArray()
    }

    suspend fun getNotifications(): JSONArray {
        val res = request("GET", "/system/notifications")
        return if (res.ok) JSONArray(res.body) else JSONArray()
    }

    suspend fun uploadClientDocument(clientId: String, title: String, file: File, mimeType: String): ApiResult =
        withContext(Dispatchers.IO) {
            val multipart = MultipartBody.Builder()
                .setType(MultipartBody.FORM)
                .addFormDataPart("title", title)
                .addFormDataPart("file", file.name, file.asRequestBody(mimeType.toMediaType()))
                .build()

            val reqBuilder = Request.Builder()
                .url("${BuildConfig.API_BASE_URL}/clients/$clientId/documents")
                .post(multipart)

            prefs.token?.takeIf { it.isNotBlank() }?.let {
                reqBuilder.addHeader("Authorization", "Bearer $it")
            }

            try {
                client.newCall(reqBuilder.build()).execute().use { resp ->
                    val raw = resp.body?.string() ?: ""
                    if (resp.isSuccessful) ApiResult(true, resp.code, raw)
                    else ApiResult(false, resp.code, raw, "Upload failed (${resp.code})")
                }
            } catch (e: Exception) {
                ApiResult(false, 0, "", e.message ?: "Upload error")
            }
        }
}

