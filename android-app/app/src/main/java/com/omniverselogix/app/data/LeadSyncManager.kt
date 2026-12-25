package com.omniverselogix.app.data

import android.content.Context
import android.location.Geocoder
import androidx.work.Constraints
import androidx.work.ExistingWorkPolicy
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.WorkManager
import com.omniverselogix.app.notifications.NotificationHelper
import com.omniverselogix.app.workers.SyncWorker
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import okhttp3.OkHttpClient
import okhttp3.Request
import org.json.JSONObject
import java.util.Locale
import java.util.concurrent.TimeUnit
import kotlin.math.asin
import kotlin.math.cos
import kotlin.math.roundToInt
import kotlin.math.sin
import kotlin.math.sqrt

data class SubmitLeadOutcome(
    val synced: Boolean,
    val savedAsDraft: Boolean,
    val message: String,
    val createdClientId: String? = null
)

class LeadSyncManager(
    context: Context,
    val draftStore: LeadDraftStore = LeadDraftStore(context)
) {
    private val appContext = context.applicationContext
    private val prefs = SecurePrefs(appContext)
    private val api = OmniverseApi(prefs)

    private val redirectHttp = OkHttpClient.Builder()
        .followRedirects(true)
        .connectTimeout(12, TimeUnit.SECONDS)
        .readTimeout(15, TimeUnit.SECONDS)
        .build()

    private fun haversineKm(lat1: Double, lng1: Double, lat2: Double, lng2: Double): Double {
        val r = 6371.0
        val dLat = Math.toRadians(lat2 - lat1)
        val dLng = Math.toRadians(lng2 - lng1)
        val h = sin(dLat / 2) * sin(dLat / 2) +
            cos(Math.toRadians(lat1)) * cos(Math.toRadians(lat2)) *
            sin(dLng / 2) * sin(dLng / 2)
        return 2 * r * asin(sqrt(h))
    }

    /**
     * Resolves shortened Google Maps links (maps.app.goo.gl / goo.gl/maps) via backend or HTTP redirect
     * and enriches missing address/city/state/pinCode using Android Geocoder.
     */
    suspend fun enrichDraftLocation(draft: LeadDraft): LeadDraft = withContext(Dispatchers.IO) {
        var resolvedUrl = draft.googleMapsUrl.trim()
        var lat = draft.latitude
        var lng = draft.longitude

        if (resolvedUrl.isNotBlank() && (lat == null || lng == null ||
                resolvedUrl.contains("maps.app.goo.gl", ignoreCase = true) ||
                resolvedUrl.contains("goo.gl/maps", ignoreCase = true))
        ) {
            // Try backend resolver first if logged in
            if (!prefs.token.isNullOrBlank()) {
                val res = api.request("POST", "/clients/resolve-map-url", JSONObject().put("url", resolvedUrl))
                if (res.ok) {
                    try {
                        val j = JSONObject(res.body)
                        val rUrl = j.optString("resolvedUrl", "")
                        if (rUrl.isNotBlank()) resolvedUrl = rUrl
                        val c = j.optJSONObject("coords")
                        if (c != null) {
                            lat = c.optDouble("lat")
                            lng = c.optDouble("lng")
                        }
                    } catch (_: Exception) {}
                }
            }
            // Direct OkHttp redirect fallback if still missing coordinates
            if ((lat == null || lng == null) && resolvedUrl.startsWith("http", ignoreCase = true)) {
                try {
                    val req = Request.Builder().url(resolvedUrl).get().build()
                    redirectHttp.newCall(req).execute().use { resp ->
                        val finalUrl = resp.request.url.toString()
                        if (finalUrl.isNotBlank()) resolvedUrl = finalUrl
                        MapShareParser.extractLatLng(finalUrl)?.let {
                            lat = it.first
                            lng = it.second
                        }
                    }
                } catch (_: Exception) {}
            }
        }

        var fullAddress = draft.fullAddress
        var city = draft.city
        var state = draft.state
        var country = draft.country.ifBlank { "India" }
        var pinCode = draft.pinCode

        if (lat != null && lng != null && (fullAddress.isBlank() || city.isBlank() || state.isBlank())) {
            try {
                @Suppress("DEPRECATION")
                val list = Geocoder(appContext, Locale.getDefault()).getFromLocation(lat!!, lng!!, 1)
                val addr = list?.firstOrNull()
                if (addr != null) {
                    if (fullAddress.isBlank()) fullAddress = addr.getAddressLine(0) ?: ""
                    if (city.isBlank()) city = addr.locality ?: addr.subAdminArea ?: ""
                    if (state.isBlank()) state = addr.adminArea ?: ""
                    if (!addr.countryName.isNullOrBlank()) country = addr.countryName
                    if (pinCode.isBlank()) pinCode = addr.postalCode ?: ""
                }
            } catch (_: Exception) {}
        }

        draft.copy(
            googleMapsUrl = resolvedUrl,
            latitude = lat,
            longitude = lng,
            fullAddress = fullAddress,
            city = city,
            state = state,
            country = country,
            pinCode = pinCode
        )
    }

    private suspend fun ensureAuth(): Boolean {
        if (!prefs.token.isNullOrBlank()) return true
        val email = prefs.savedEmail
        val pass = prefs.savedPassword
        if (!email.isNullOrBlank() && !pass.isNullOrBlank()) {
            return api.login(email, pass).ok
        }
        return false
    }

    fun scheduleAutoRetryWhenConnected() {
        val constraints = Constraints.Builder()
            .setRequiredNetworkType(NetworkType.CONNECTED)
            .build()
        val req = OneTimeWorkRequestBuilder<SyncWorker>()
            .setConstraints(constraints)
            .build()
        WorkManager.getInstance(appContext).enqueueUniqueWork(
            "omniverse_lead_draft_autosync",
            ExistingWorkPolicy.REPLACE,
            req
        )
    }

    fun saveDraftOnly(draft: LeadDraft, errorNote: String = "Saved as draft"): LeadDraft {
        val saved = draft.copy(lastError = errorNote)
        draftStore.upsert(saved)
        scheduleAutoRetryWhenConnected()
        return saved
    }

    suspend fun submitOrSaveDraft(rawDraft: LeadDraft): SubmitLeadOutcome = withContext(Dispatchers.IO) {
        val draft = enrichDraftLocation(rawDraft)

        if (!ensureAuth()) {
            saveDraftOnly(draft, "Waiting for login session")
            return@withContext SubmitLeadOutcome(
                synced = false,
                savedAsDraft = true,
                message = "Saved to Lead Drafts — sign in to auto-add to website."
            )
        }

        // Compute distance from HQ if company settings provide coordinates
        var distanceKm = 0.0
        if (draft.latitude != null && draft.longitude != null) {
            try {
                val sRes = api.request("GET", "/settings")
                if (sRes.ok) {
                    val s = JSONObject(sRes.body)
                    val hqLat = if (s.has("latitude") && !s.isNull("latitude")) s.optDouble("latitude", Double.NaN) else Double.NaN
                    val hqLng = if (s.has("longitude") && !s.isNull("longitude")) s.optDouble("longitude", Double.NaN) else Double.NaN
                    if (!hqLat.isNaN() && !hqLng.isNaN()) {
                        distanceKm = (haversineKm(hqLat, hqLng, draft.latitude, draft.longitude) * 10.0).roundToInt() / 10.0
                    }
                }
            } catch (_: Exception) {}
        }

        val whatsappFinal = if (draft.sameAsWhatsapp) {
            draft.primaryMobile.trim()
        } else {
            draft.whatsappNumber.trim().ifBlank { draft.primaryMobile.trim() }
        }

        val payload = JSONObject()
            .put("companyName", draft.companyName.trim())
            .put("ownerName", draft.ownerName.trim().ifBlank { JSONObject.NULL })
            .put("primaryMobile", draft.primaryMobile.trim())
            .put("whatsappNumber", whatsappFinal.ifBlank { JSONObject.NULL })
            .put("businessCategory", draft.businessCategory.ifBlank { "OTHER" })
            .put("customCategory", draft.customCategory.trim().ifBlank { JSONObject.NULL })
            .put("notes", draft.notes.trim().ifBlank { JSONObject.NULL })
            .put("isLead", true)
            .put("status", draft.status.ifBlank { "INTERESTED" })
            .put("leadSource", draft.leadSource.ifBlank { "DIRECT_VISIT" })
            .put("googleMapsUrl", draft.googleMapsUrl.trim().ifBlank { JSONObject.NULL })
            .put("latitude", draft.latitude ?: JSONObject.NULL)
            .put("longitude", draft.longitude ?: JSONObject.NULL)
            .put("distanceKm", distanceKm)
            .put("fullAddress", draft.fullAddress.trim().ifBlank { JSONObject.NULL })
            .put("city", draft.city.trim().ifBlank { JSONObject.NULL })
            .put("state", draft.state.trim().ifBlank { JSONObject.NULL })
            .put("country", draft.country.trim().ifBlank { "India" })
            .put("pinCode", draft.pinCode.trim().ifBlank { JSONObject.NULL })

        var res = api.request("POST", "/clients", payload)
        if (!res.ok && res.statusCode == 401 && ensureAuth()) {
            res = api.request("POST", "/clients", payload)
        }

        if (res.ok) {
            draftStore.remove(draft.id)
            val createdId = try {
                JSONObject(res.body).optString("id", "")
            } catch (_: Exception) {
                ""
            }
            SubmitLeadOutcome(
                synced = true,
                savedAsDraft = false,
                message = "Added \"${draft.companyName}\" to website!",
                createdClientId = createdId.ifBlank { null }
            )
        } else {
            val reason = res.error ?: "Server unreachable (HTTP ${res.statusCode})"
            saveDraftOnly(draft, reason)
            SubmitLeadOutcome(
                synced = false,
                savedAsDraft = true,
                message = "Saved to Drafts ($reason) — will auto-add automatically when online."
            )
        }
    }

    suspend fun syncAllPendingDrafts(showNotifications: Boolean = false): Int = withContext(Dispatchers.IO) {
        val all = draftStore.getAll()
        if (all.isEmpty()) return@withContext 0
        if (!ensureAuth()) return@withContext 0

        var syncedCount = 0
        for (draft in all) {
            val outcome = submitOrSaveDraft(draft)
            if (outcome.synced) {
                syncedCount++
                if (showNotifications) {
                    NotificationHelper.showNotification(
                        appContext,
                        4000 + syncedCount,
                        NotificationHelper.CH_GENERAL,
                        "Lead Synced to Website",
                        "${draft.companyName} (${draft.primaryMobile}) was added automatically.",
                        outcome.createdClientId?.let { "/clients/$it" } ?: "/leads"
                    )
                }
            }
        }
        syncedCount
    }
}

