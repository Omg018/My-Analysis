package com.omniverselogix.app.data

import android.content.Context
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.util.UUID
import kotlin.math.asin
import kotlin.math.cos
import kotlin.math.sin
import kotlin.math.sqrt

data class LeadDraft(
    val id: String = UUID.randomUUID().toString(),
    val companyName: String = "",
    val ownerName: String = "",
    val businessCategory: String = "RETAIL_SHOP",
    val customCategory: String = "",
    val primaryMobile: String = "",
    val sameAsWhatsapp: Boolean = true,
    val whatsappNumber: String = "",
    val notes: String = "",
    val status: String = "INTERESTED",
    val leadSource: String = "DIRECT_VISIT",
    val rawMapShareText: String = "",
    val googleMapsUrl: String = "",
    val latitude: Double? = null,
    val longitude: Double? = null,
    val fullAddress: String = "",
    val city: String = "",
    val state: String = "",
    val country: String = "India",
    val pinCode: String = "",
    val createdAtMs: Long = System.currentTimeMillis(),
    val lastError: String = ""
)

data class ParsedSharedMap(
    val suggestedName: String = "",
    val rawText: String = "",
    val mapUrl: String = "",
    val latitude: Double? = null,
    val longitude: Double? = null,
    val addressHint: String = ""
)

object MapShareParser {
    private fun haversineKm(lat1: Double, lng1: Double, lat2: Double, lng2: Double): Double {
        val r = 6371.0
        val dLat = Math.toRadians(lat2 - lat1)
        val dLng = Math.toRadians(lng2 - lng1)
        val h = sin(dLat / 2) * sin(dLat / 2) +
            cos(Math.toRadians(lat1)) * cos(Math.toRadians(lat2)) *
            sin(dLng / 2) * sin(dLng / 2)
        return 2 * r * asin(sqrt(h))
    }

    fun extractLatLng(text: String): Pair<Double, Double>? {
        if (text.isBlank()) return null

        val geoMatch = Regex("geo:(-?\\d{1,3}\\.\\d+),(-?\\d{1,3}\\.\\d+)", RegexOption.IGNORE_CASE).find(text)
        val atMatch = Regex("@(-?\\d{1,3}\\.\\d+),(-?\\d{1,3}\\.\\d+)").find(text)
        val atPoint = atMatch?.let {
            it.groupValues[1].toDoubleOrNull() to it.groupValues[2].toDoubleOrNull()
        }?.let { (a, b) -> if (a != null && b != null) a to b else null }

        val placeMatches = Regex("!3d(-?\\d{1,3}\\.\\d+)[^!]*!4d(-?\\d{1,3}\\.\\d+)")
            .findAll(text)
            .mapNotNull { m ->
                val a = m.groupValues[1].toDoubleOrNull()
                val b = m.groupValues[2].toDoubleOrNull()
                if (a != null && b != null) a to b else null
            }
            .toList()

        if (placeMatches.isNotEmpty()) {
            if (atPoint != null) {
                var best = placeMatches.last()
                var bestDist = haversineKm(atPoint.first, atPoint.second, best.first, best.second)
                for (cand in placeMatches) {
                    val d = haversineKm(atPoint.first, atPoint.second, cand.first, cand.second)
                    if (d < bestDist) {
                        bestDist = d
                        best = cand
                    }
                }
                return if (bestDist <= 25.0) best else atPoint
            }
            return placeMatches.last()
        }

        val param = Regex(
            "[?&](?:q|ll|destination|center|query|daddr)=(-?\\d{1,3}\\.\\d+)(?:,|%2C)\\s*(-?\\d{1,3}\\.\\d+)",
            RegexOption.IGNORE_CASE
        ).find(text)
        if (param != null) {
            val a = param.groupValues[1].toDoubleOrNull()
            val b = param.groupValues[2].toDoubleOrNull()
            if (a != null && b != null) return a to b
        }

        if (atPoint != null) return atPoint
        if (geoMatch != null) {
            val a = geoMatch.groupValues[1].toDoubleOrNull()
            val b = geoMatch.groupValues[2].toDoubleOrNull()
            if (a != null && b != null) return a to b
        }

        val plain = Regex("(-?\\d{1,3}\\.\\d{2,})\\s*,\\s*(-?\\d{1,3}\\.\\d{2,})").find(text)
        if (plain != null) {
            val a = plain.groupValues[1].toDoubleOrNull()
            val b = plain.groupValues[2].toDoubleOrNull()
            if (a != null && b != null) return a to b
        }

        return null
    }

    fun parseSharedText(sharedText: String?, subject: String?, geoUri: String?): ParsedSharedMap {
        val raw = (sharedText ?: geoUri ?: "").trim()
        val urlMatch = Regex("https?://\\S+", RegexOption.IGNORE_CASE).find(raw)?.value ?: ""

        val coords = extractLatLng(urlMatch.ifBlank { raw })
        val resolvedUrl = urlMatch.ifBlank {
            if (coords != null) "https://maps.google.com/?q=${coords.first},${coords.second}"
            else geoUri ?: ""
        }

        // Extract clean shop/place name from shared lines (Google Maps puts Shop Name on line 1, Address on line 2, URL last)
        val nonUrlLines = raw
            .replace("\r\n", "\n")
            .split("\n")
            .map { it.trim() }
            .filter { line ->
                line.isNotBlank() &&
                    !line.startsWith("http", ignoreCase = true) &&
                    !line.startsWith("geo:", ignoreCase = true) &&
                    !line.equals("Dropped pin", ignoreCase = true) &&
                    !line.equals("Shared location", ignoreCase = true) &&
                    !Regex("^-?\\d{1,3}\\.\\d+\\s*,\\s*-?\\d{1,3}\\.\\d+$").matches(line)
            }

        val geoQueryLabel = if (!geoUri.isNullOrBlank()) {
            Regex("[?&]q=([^&]+)").find(geoUri)?.groupValues?.get(1)?.let {
                try {
                    val dec = java.net.URLDecoder.decode(it, "UTF-8")
                    val paren = Regex("\\(([^)]+)\\)").find(dec)?.groupValues?.get(1)
                    paren ?: if (Regex("^-?\\d").containsMatchIn(dec)) "" else dec
                } catch (_: Exception) {
                    ""
                }
            } ?: ""
        } else ""

        val suggested = (subject?.trim().takeIf {
            !it.isNullOrBlank() &&
                !it.equals("Dropped pin", ignoreCase = true) &&
                !it.equals("Shared location", ignoreCase = true)
        } ?: nonUrlLines.firstOrNull() ?: geoQueryLabel).trim()

        val addressHint = nonUrlLines.drop(1).joinToString(", ")

        return ParsedSharedMap(
            suggestedName = suggested,
            rawText = raw,
            mapUrl = resolvedUrl,
            latitude = coords?.first,
            longitude = coords?.second,
            addressHint = addressHint
        )
    }
}

class LeadDraftStore(context: Context) {
    private val file = File(context.applicationContext.filesDir, "omniverse_lead_drafts.json")

    private val _drafts = MutableStateFlow<List<LeadDraft>>(readFromDisk())
    val drafts: StateFlow<List<LeadDraft>> = _drafts.asStateFlow()

    @Synchronized
    private fun readFromDisk(): List<LeadDraft> {
        if (!file.exists()) return emptyList()
        return try {
            val arr = JSONArray(file.readText())
            (0 until arr.length()).map { idx ->
                val o = arr.getJSONObject(idx)
                LeadDraft(
                    id = o.optString("id", UUID.randomUUID().toString()),
                    companyName = o.optString("companyName", ""),
                    ownerName = o.optString("ownerName", ""),
                    businessCategory = o.optString("businessCategory", "RETAIL_SHOP"),
                    customCategory = o.optString("customCategory", ""),
                    primaryMobile = o.optString("primaryMobile", ""),
                    sameAsWhatsapp = o.optBoolean("sameAsWhatsapp", true),
                    whatsappNumber = o.optString("whatsappNumber", ""),
                    notes = o.optString("notes", ""),
                    status = o.optString("status", "INTERESTED"),
                    leadSource = o.optString("leadSource", "DIRECT_VISIT"),
                    rawMapShareText = o.optString("rawMapShareText", ""),
                    googleMapsUrl = o.optString("googleMapsUrl", ""),
                    latitude = if (o.has("latitude") && !o.isNull("latitude")) o.optDouble("latitude") else null,
                    longitude = if (o.has("longitude") && !o.isNull("longitude")) o.optDouble("longitude") else null,
                    fullAddress = o.optString("fullAddress", ""),
                    city = o.optString("city", ""),
                    state = o.optString("state", ""),
                    country = o.optString("country", "India"),
                    pinCode = o.optString("pinCode", ""),
                    createdAtMs = o.optLong("createdAtMs", System.currentTimeMillis()),
                    lastError = o.optString("lastError", "")
                )
            }.sortedByDescending { it.createdAtMs }
        } catch (_: Exception) {
            emptyList()
        }
    }

    @Synchronized
    private fun writeToDisk(list: List<LeadDraft>) {
        val arr = JSONArray()
        list.forEach { d ->
            arr.put(
                JSONObject()
                    .put("id", d.id)
                    .put("companyName", d.companyName)
                    .put("ownerName", d.ownerName)
                    .put("businessCategory", d.businessCategory)
                    .put("customCategory", d.customCategory)
                    .put("primaryMobile", d.primaryMobile)
                    .put("sameAsWhatsapp", d.sameAsWhatsapp)
                    .put("whatsappNumber", d.whatsappNumber)
                    .put("notes", d.notes)
                    .put("status", d.status)
                    .put("leadSource", d.leadSource)
                    .put("rawMapShareText", d.rawMapShareText)
                    .put("googleMapsUrl", d.googleMapsUrl)
                    .put("latitude", d.latitude ?: JSONObject.NULL)
                    .put("longitude", d.longitude ?: JSONObject.NULL)
                    .put("fullAddress", d.fullAddress)
                    .put("city", d.city)
                    .put("state", d.state)
                    .put("country", d.country)
                    .put("pinCode", d.pinCode)
                    .put("createdAtMs", d.createdAtMs)
                    .put("lastError", d.lastError)
            )
        }
        file.writeText(arr.toString())
        _drafts.value = list
    }

    @Synchronized
    fun upsert(draft: LeadDraft) {
        val current = readFromDisk().filter { it.id != draft.id }.toMutableList()
        current.add(0, draft)
        writeToDisk(current)
    }

    @Synchronized
    fun remove(draftId: String) {
        val remaining = readFromDisk().filter { it.id != draftId }
        writeToDisk(remaining)
    }

    fun getAll(): List<LeadDraft> = readFromDisk()
}

