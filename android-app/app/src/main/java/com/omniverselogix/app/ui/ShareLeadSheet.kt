package com.omniverselogix.app.ui

import android.Manifest
import android.app.Activity
import android.content.Intent
import android.speech.RecognizerIntent
import android.widget.Toast
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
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
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import com.omniverselogix.app.data.CurrentLocationHelper
import com.omniverselogix.app.data.LeadDraft
import com.omniverselogix.app.data.LeadSyncManager
import com.omniverselogix.app.data.ParsedSharedMap
import kotlinx.coroutines.launch

private val SHOP_CATEGORIES = listOf(
    "RETAIL_SHOP" to "Retail Shop",
    "JEWELLERY_SHOP" to "Jewellery Shop",
    "MEDICAL_STORE" to "Medical Store / Pharmacy",
    "HOTEL_RESTAURANT" to "Hotel / Restaurant",
    "CONSTRUCTION_COMPANY" to "Construction Company",
    "ELECTRICAL_SHOP" to "Electrical Shop",
    "FOOTWEAR_SHOP" to "Footwear Shop",
    "GRAPHICS_PRINTING_SHOP" to "Graphics / Printing Shop",
    "SUPERMARKET_GROCERY" to "Supermarket / Grocery",
    "MANUFACTURING" to "Manufacturing",
    "WHOLESALER_DISTRIBUTOR" to "Wholesaler / Distributor",
    "EDUCATIONAL_INSTITUTION" to "Educational Institution",
    "INDIVIDUAL_CUSTOMER" to "Individual Customer",
    "OTHER" to "Other / Custom",
)

private val QUICK_LEAD_STATUSES = listOf(
    "INTERESTED" to "Interested",
    "NEW_LEAD" to "New Lead",
    "DEMO_GIVEN" to "Demo Given",
    "FOLLOW_UP_REQUIRED" to "Follow-up Required",
    "QUOTATION_SENT" to "Quotation Sent",
)

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun QuickShopLeadDialog(
    syncManager: LeadSyncManager,
    initialSharedMap: ParsedSharedMap? = null,
    existingDraft: LeadDraft? = null,
    autoDetectLocation: Boolean = false,
    onDismiss: () -> Unit,
    onSavedToWebsite: (createdClientId: String?) -> Unit
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()

    val baseDraft = remember(initialSharedMap, existingDraft) {
        existingDraft ?: LeadDraft(
            companyName = initialSharedMap?.suggestedName ?: "",
            googleMapsUrl = initialSharedMap?.mapUrl ?: "",
            rawMapShareText = initialSharedMap?.rawText ?: "",
            latitude = initialSharedMap?.latitude,
            longitude = initialSharedMap?.longitude,
            fullAddress = initialSharedMap?.addressHint ?: "",
            status = "INTERESTED",
            leadSource = "DIRECT_VISIT",
        )
    }

    var companyName by remember(baseDraft.id) { mutableStateOf(baseDraft.companyName) }
    var ownerName by remember(baseDraft.id) { mutableStateOf(baseDraft.ownerName) }
    var businessCategory by remember(baseDraft.id) { mutableStateOf(baseDraft.businessCategory) }
    var customCategory by remember(baseDraft.id) { mutableStateOf(baseDraft.customCategory) }
    var primaryMobile by remember(baseDraft.id) { mutableStateOf(baseDraft.primaryMobile) }
    var sameAsWhatsapp by remember(baseDraft.id) { mutableStateOf(baseDraft.sameAsWhatsapp) }
    var whatsappNumber by remember(baseDraft.id) { mutableStateOf(baseDraft.whatsappNumber) }
    var notes by remember(baseDraft.id) { mutableStateOf(baseDraft.notes) }
    var status by remember(baseDraft.id) { mutableStateOf(baseDraft.status) }

    var resolvedMapUrl by remember(baseDraft.id) { mutableStateOf(baseDraft.googleMapsUrl) }
    var resolvedLat by remember(baseDraft.id) { mutableStateOf(baseDraft.latitude) }
    var resolvedLng by remember(baseDraft.id) { mutableStateOf(baseDraft.longitude) }
    var resolvedAddress by remember(baseDraft.id) { mutableStateOf(baseDraft.fullAddress) }
    var resolvedCity by remember(baseDraft.id) { mutableStateOf(baseDraft.city) }
    var resolvedState by remember(baseDraft.id) { mutableStateOf(baseDraft.state) }
    var resolvedCountry by remember(baseDraft.id) { mutableStateOf(baseDraft.country) }
    var resolvedPin by remember(baseDraft.id) { mutableStateOf(baseDraft.pinCode) }

    var resolvingLocation by remember(baseDraft.id) { mutableStateOf(false) }
    var locationStatusNote by remember(baseDraft.id) { mutableStateOf("") }
    var catMenuOpen by remember { mutableStateOf(false) }
    var catSearch by remember { mutableStateOf("") }
    var statusMenuOpen by remember { mutableStateOf(false) }
    var submitting by remember { mutableStateOf(false) }

    fun detectLivePosition() {
        scope.launch {
            resolvingLocation = true
            locationStatusNote = "Detecting where you are via GPS..."
            val loc = CurrentLocationHelper.detectCurrentLocation(context)
            if (loc != null) {
                val url = "https://maps.google.com/?q=${loc.latitude},${loc.longitude}"
                resolvedLat = loc.latitude
                resolvedLng = loc.longitude
                resolvedMapUrl = url
                val enriched = syncManager.enrichDraftLocation(
                    baseDraft.copy(
                        googleMapsUrl = url,
                        latitude = loc.latitude,
                        longitude = loc.longitude,
                        fullAddress = "",
                        city = "",
                        state = "",
                        pinCode = ""
                    )
                )
                resolvedAddress = enriched.fullAddress
                resolvedCity = enriched.city
                resolvedState = enriched.state
                resolvedCountry = enriched.country
                resolvedPin = enriched.pinCode
                locationStatusNote = ""
            } else {
                locationStatusNote = "Could not detect GPS (turn on Location or tap Retry)"
            }
            resolvingLocation = false
        }
    }

    val locationPermLauncher = rememberLauncherForActivityResult(
        ActivityResultContracts.RequestMultiplePermissions()
    ) { perms ->
        val granted = perms[Manifest.permission.ACCESS_FINE_LOCATION] == true ||
            perms[Manifest.permission.ACCESS_COARSE_LOCATION] == true
        if (granted) {
            detectLivePosition()
        } else {
            locationStatusNote = "Location permission denied — you can still type details or save draft."
        }
    }

    // Auto-resolve shortened Google Maps link OR auto-detect current GPS position when opened from Tools
    LaunchedEffect(baseDraft.id, autoDetectLocation) {
        if (resolvedMapUrl.isNotBlank() || (resolvedLat != null && resolvedLng != null)) {
            resolvingLocation = true
            val enriched = syncManager.enrichDraftLocation(baseDraft)
            resolvedMapUrl = enriched.googleMapsUrl
            resolvedLat = enriched.latitude
            resolvedLng = enriched.longitude
            if (enriched.fullAddress.isNotBlank()) resolvedAddress = enriched.fullAddress
            if (enriched.city.isNotBlank()) resolvedCity = enriched.city
            if (enriched.state.isNotBlank()) resolvedState = enriched.state
            if (enriched.country.isNotBlank()) resolvedCountry = enriched.country
            if (enriched.pinCode.isNotBlank()) resolvedPin = enriched.pinCode
            resolvingLocation = false
        } else if (autoDetectLocation) {
            if (CurrentLocationHelper.hasPermission(context)) {
                detectLivePosition()
            } else {
                locationPermLauncher.launch(
                    arrayOf(
                        Manifest.permission.ACCESS_FINE_LOCATION,
                        Manifest.permission.ACCESS_COARSE_LOCATION
                    )
                )
            }
        }
    }

    val voiceLauncher = rememberLauncherForActivityResult(
        ActivityResultContracts.StartActivityForResult()
    ) { result ->
        if (result.resultCode == Activity.RESULT_OK) {
            val spoken = result.data?.getStringArrayListExtra(RecognizerIntent.EXTRA_RESULTS)?.firstOrNull()
            if (!spoken.isNullOrBlank()) {
                notes = if (notes.isBlank()) spoken else "${notes.trimEnd()} $spoken"
            }
        }
    }

    fun buildCurrentDraft(): LeadDraft = baseDraft.copy(
        companyName = companyName.trim(),
        ownerName = ownerName.trim(),
        businessCategory = businessCategory,
        customCategory = customCategory.trim(),
        primaryMobile = primaryMobile.trim(),
        sameAsWhatsapp = sameAsWhatsapp,
        whatsappNumber = if (sameAsWhatsapp) primaryMobile.trim() else whatsappNumber.trim(),
        notes = notes.trim(),
        status = status,
        googleMapsUrl = resolvedMapUrl.trim(),
        latitude = resolvedLat,
        longitude = resolvedLng,
        fullAddress = resolvedAddress.trim(),
        city = resolvedCity.trim(),
        state = resolvedState.trim(),
        country = resolvedCountry.ifBlank { "India" },
        pinCode = resolvedPin.trim(),
    )

    Dialog(
        onDismissRequest = { if (!submitting) onDismiss() },
        properties = DialogProperties(usePlatformDefaultWidth = false)
    ) {
        Surface(
            modifier = Modifier
                .fillMaxWidth(0.95f)
                .heightIn(max = 680.dp),
            shape = RoundedCornerShape(18.dp),
            color = MaterialTheme.colorScheme.surface
        ) {
            Column(modifier = Modifier.fillMaxWidth().padding(16.dp)) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        Icon(Icons.Default.Storefront, contentDescription = null, tint = Color(0xFF3B82F6))
                        Column {
                            Text("Quick Shop Lead Capture", fontSize = 16.sp, fontWeight = FontWeight.Bold)
                            Text("Shared from Maps • Auto-drafts if offline", fontSize = 11.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
                        }
                    }
                    IconButton(onClick = { if (!submitting) onDismiss() }) {
                        Icon(Icons.Default.Close, contentDescription = "Close")
                    }
                }

                Spacer(Modifier.height(8.dp))

                Column(
                    modifier = Modifier
                        .weight(1f, fill = false)
                        .verticalScroll(rememberScrollState()),
                    verticalArrangement = Arrangement.spacedBy(10.dp)
                ) {
                    // Shared / Detected Map Location Card
                    Surface(
                        color = Color(0xFF13223D),
                        shape = RoundedCornerShape(10.dp),
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        Row(
                            modifier = Modifier.padding(10.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(8.dp)
                        ) {
                            Icon(Icons.Default.LocationOn, contentDescription = null, tint = Color(0xFF34D399), modifier = Modifier.size(20.dp))
                            Column(modifier = Modifier.weight(1f)) {
                                if (resolvingLocation) {
                                    Text(
                                        locationStatusNote.ifBlank { "Resolving exact map coordinates & address..." },
                                        fontSize = 11.sp,
                                        color = Color(0xFF93C5FD)
                                    )
                                } else if (resolvedLat != null && resolvedLng != null) {
                                    Text(
                                        text = "Pin: ${"%.5f".format(resolvedLat)}, ${"%.5f".format(resolvedLng)}${if (resolvedCity.isNotBlank()) " • $resolvedCity" else ""}",
                                        fontSize = 11.sp,
                                        fontWeight = FontWeight.SemiBold,
                                        color = Color(0xFF34D399)
                                    )
                                } else {
                                    Text(
                                        text = locationStatusNote.ifBlank {
                                            resolvedMapUrl.ifBlank { "Tap GPS button on right to detect where you are" }
                                        },
                                        fontSize = 11.sp,
                                        maxLines = 2,
                                        overflow = TextOverflow.Ellipsis,
                                        color = Color(0xFFBFDBFE)
                                    )
                                }
                                if (resolvedAddress.isNotBlank()) {
                                    Text(resolvedAddress, fontSize = 10.sp, maxLines = 2, overflow = TextOverflow.Ellipsis, color = Color(0xFFCBD5E1))
                                }
                            }
                            IconButton(
                                enabled = !resolvingLocation,
                                onClick = {
                                    if (CurrentLocationHelper.hasPermission(context)) {
                                        detectLivePosition()
                                    } else {
                                        locationPermLauncher.launch(
                                            arrayOf(
                                                Manifest.permission.ACCESS_FINE_LOCATION,
                                                Manifest.permission.ACCESS_COARSE_LOCATION
                                            )
                                        )
                                    }
                                }
                            ) {
                                Icon(Icons.Default.MyLocation, contentDescription = "Detect Current Location", tint = Color(0xFF60A5FA))
                            }
                        }
                    }

                    // Shop / Client Name
                    OutlinedTextField(
                        value = companyName,
                        onValueChange = { companyName = it },
                        label = { Text("Client / Shop Name *") },
                        placeholder = { Text("e.g. Shri Vardhaman Associate") },
                        modifier = Modifier.fillMaxWidth(),
                        singleLine = true
                    )

                    // Business Category Searchable Dropdown
                    Box(modifier = Modifier.fillMaxWidth()) {
                        val selectedLabel = SHOP_CATEGORIES.find { it.first == businessCategory }?.second ?: businessCategory
                        OutlinedTextField(
                            value = selectedLabel,
                            onValueChange = {},
                            readOnly = true,
                            label = { Text("Business Category *") },
                            trailingIcon = {
                                IconButton(onClick = { catMenuOpen = true }) {
                                    Icon(Icons.Default.ArrowDropDown, contentDescription = "Select Category")
                                }
                            },
                            modifier = Modifier.fillMaxWidth().clickable { catMenuOpen = true }
                        )
                        // Transparent click overlay so tapping anywhere opens dropdown
                        Spacer(modifier = Modifier.matchParentSize().clickable { catMenuOpen = true })

                        DropdownMenu(
                            expanded = catMenuOpen,
                            onDismissRequest = { catMenuOpen = false },
                            modifier = Modifier.fillMaxWidth(0.85f).heightIn(max = 320.dp)
                        ) {
                            OutlinedTextField(
                                value = catSearch,
                                onValueChange = { catSearch = it },
                                placeholder = { Text("Search category...", fontSize = 12.sp) },
                                modifier = Modifier.fillMaxWidth().padding(horizontal = 8.dp, vertical = 4.dp),
                                singleLine = true
                            )
                            val filtered = SHOP_CATEGORIES.filter {
                                catSearch.isBlank() || it.second.contains(catSearch, ignoreCase = true)
                            }
                            filtered.forEach { (code, label) ->
                                DropdownMenuItem(
                                    text = { Text(label, fontSize = 13.sp) },
                                    onClick = {
                                        businessCategory = code
                                        catMenuOpen = false
                                        catSearch = ""
                                    }
                                )
                            }
                        }
                    }

                    if (businessCategory == "OTHER") {
                        OutlinedTextField(
                            value = customCategory,
                            onValueChange = { customCategory = it },
                            label = { Text("Custom Business Category") },
                            modifier = Modifier.fillMaxWidth(),
                            singleLine = true
                        )
                    }

                    // Primary Mobile Number
                    OutlinedTextField(
                        value = primaryMobile,
                        onValueChange = { primaryMobile = it },
                        label = { Text("Mobile Number *") },
                        placeholder = { Text("e.g. 9876543210") },
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Phone),
                        modifier = Modifier.fillMaxWidth(),
                        singleLine = true
                    )

                    // Same Number for WhatsApp Checkbox
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clickable { sameAsWhatsapp = !sameAsWhatsapp }
                            .padding(vertical = 2.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Checkbox(
                            checked = sameAsWhatsapp,
                            onCheckedChange = { sameAsWhatsapp = it }
                        )
                        Text("Same number for WhatsApp too", fontSize = 13.sp)
                    }

                    if (!sameAsWhatsapp) {
                        OutlinedTextField(
                            value = whatsappNumber,
                            onValueChange = { whatsappNumber = it },
                            label = { Text("WhatsApp Number") },
                            placeholder = { Text("Enter separate WhatsApp number") },
                            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Phone),
                            modifier = Modifier.fillMaxWidth(),
                            singleLine = true
                        )
                    }

                    // What they want / Visit Notes + Voice Mic button
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(6.dp)
                    ) {
                        OutlinedTextField(
                            value = notes,
                            onValueChange = { notes = it },
                            label = { Text("What do they want? (Requirements / Notes)") },
                            placeholder = { Text("e.g. Wants Billing + Inventory ERP for 2 systems, asked for demo") },
                            modifier = Modifier.weight(1f),
                            singleLine = false,
                            minLines = 2,
                            maxLines = 4
                        )
                        IconButton(
                            onClick = {
                                val intent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
                                    putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
                                    putExtra(RecognizerIntent.EXTRA_LANGUAGE, "en-IN")
                                    putExtra(RecognizerIntent.EXTRA_PROMPT, "Describe what client wants...")
                                }
                                try {
                                    voiceLauncher.launch(intent)
                                } catch (_: Exception) {
                                    Toast.makeText(context, "Voice dictation unavailable", Toast.LENGTH_SHORT).show()
                                }
                            }
                        ) {
                            Icon(Icons.Default.Mic, contentDescription = "Dictate Notes", tint = Color(0xFF3B82F6))
                        }
                    }

                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.fillMaxWidth()) {
                        OutlinedTextField(
                            value = ownerName,
                            onValueChange = { ownerName = it },
                            label = { Text("Owner Name (Opt.)") },
                            modifier = Modifier.weight(1f),
                            singleLine = true
                        )
                        Box(modifier = Modifier.weight(1f)) {
                            val stLabel = QUICK_LEAD_STATUSES.find { it.first == status }?.second ?: status
                            OutlinedTextField(
                                value = stLabel,
                                onValueChange = {},
                                readOnly = true,
                                label = { Text("Lead Status") },
                                trailingIcon = { Icon(Icons.Default.ArrowDropDown, contentDescription = null) },
                                modifier = Modifier.fillMaxWidth()
                            )
                            Spacer(modifier = Modifier.matchParentSize().clickable { statusMenuOpen = true })
                            DropdownMenu(expanded = statusMenuOpen, onDismissRequest = { statusMenuOpen = false }) {
                                QUICK_LEAD_STATUSES.forEach { (code, label) ->
                                    DropdownMenuItem(
                                        text = { Text(label, fontSize = 13.sp) },
                                        onClick = {
                                            status = code
                                            statusMenuOpen = false
                                        }
                                    )
                                }
                            }
                        }
                    }
                }

                Spacer(Modifier.height(12.dp))

                // Action Buttons
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    OutlinedButton(
                        enabled = !submitting,
                        onClick = {
                            if (companyName.isBlank() && primaryMobile.isBlank()) {
                                Toast.makeText(context, "Enter shop name or mobile first", Toast.LENGTH_SHORT).show()
                                return@OutlinedButton
                            }
                            syncManager.saveDraftOnly(buildCurrentDraft(), "Saved manually — queued to auto-sync")
                            Toast.makeText(context, "Saved in Drafts — will sync automatically!", Toast.LENGTH_LONG).show()
                            onDismiss()
                        },
                        modifier = Modifier.weight(1f)
                    ) {
                        Text("Save Draft", fontSize = 12.sp)
                    }

                    Button(
                        enabled = !submitting,
                        onClick = {
                            if (companyName.isBlank() || primaryMobile.isBlank()) {
                                Toast.makeText(context, "Shop Name and Mobile Number are required", Toast.LENGTH_SHORT).show()
                                return@Button
                            }
                            submitting = true
                            scope.launch {
                                val outcome = syncManager.submitOrSaveDraft(buildCurrentDraft())
                                submitting = false
                                Toast.makeText(context, outcome.message, Toast.LENGTH_LONG).show()
                                if (outcome.synced) {
                                    onSavedToWebsite(outcome.createdClientId)
                                }
                                onDismiss()
                            }
                        },
                        modifier = Modifier.weight(1.4f)
                    ) {
                        if (submitting) {
                            CircularProgressIndicator(modifier = Modifier.size(16.dp), strokeWidth = 2.dp, color = Color.White)
                            Spacer(Modifier.width(6.dp))
                        }
                        Text(if (submitting) "Adding..." else "Add to Website", fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
                    }
                }
            }
        }
    }
}

@Composable
fun LeadDraftsListDialog(
    syncManager: LeadSyncManager,
    drafts: List<LeadDraft>,
    onEditDraft: (LeadDraft) -> Unit,
    onSyncedAny: () -> Unit,
    onDismiss: () -> Unit
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var syncingAll by remember { mutableStateOf(false) }

    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text("Pending Lead Drafts (${drafts.size})", fontSize = 16.sp, fontWeight = FontWeight.Bold) },
        text = {
            Column(modifier = Modifier.fillMaxWidth().heightIn(max = 360.dp)) {
                Text(
                    "Drafts sync automatically when connected to internet. You can also edit or retry now.",
                    fontSize = 11.sp,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
                Spacer(Modifier.height(8.dp))
                if (drafts.isEmpty()) {
                    Text("All shop leads are synced with the website!", fontSize = 13.sp, color = Color(0xFF34D399))
                } else {
                    LazyColumn(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        items(drafts, key = { it.id }) { d ->
                            Card(
                                colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surfaceVariant),
                                modifier = Modifier.fillMaxWidth().clickable { onEditDraft(d) }
                            ) {
                                Row(
                                    modifier = Modifier.padding(10.dp),
                                    verticalAlignment = Alignment.CenterVertically
                                ) {
                                    Column(modifier = Modifier.weight(1f)) {
                                        Text(d.companyName.ifBlank { "(Unnamed Shop)" }, fontWeight = FontWeight.Bold, fontSize = 13.sp)
                                        Text("${d.primaryMobile} • ${d.businessCategory.replace('_', ' ')}", fontSize = 11.sp)
                                        if (d.notes.isNotBlank()) {
                                            Text(d.notes, fontSize = 10.sp, maxLines = 1, overflow = TextOverflow.Ellipsis, color = MaterialTheme.colorScheme.onSurfaceVariant)
                                        }
                                        if (d.lastError.isNotBlank()) {
                                            Text(d.lastError, fontSize = 10.sp, color = Color(0xFFFBBF24), maxLines = 1, overflow = TextOverflow.Ellipsis)
                                        }
                                    }
                                    IconButton(onClick = { onEditDraft(d) }) {
                                        Icon(Icons.Default.Edit, contentDescription = "Edit Draft", tint = Color(0xFF60A5FA))
                                    }
                                    IconButton(onClick = { syncManager.draftStore.remove(d.id) }) {
                                        Icon(Icons.Default.Delete, contentDescription = "Delete Draft", tint = Color(0xFFF87171))
                                    }
                                }
                            }
                        }
                    }
                }
            }
        },
        confirmButton = {
            Button(
                enabled = drafts.isNotEmpty() && !syncingAll,
                onClick = {
                    syncingAll = true
                    scope.launch {
                        val n = syncManager.syncAllPendingDrafts(showNotifications = false)
                        syncingAll = false
                        if (n > 0) {
                            Toast.makeText(context, "Synced $n lead(s) to website!", Toast.LENGTH_SHORT).show()
                            onSyncedAny()
                        } else {
                            Toast.makeText(context, "Could not reach server yet — keeping drafts queued.", Toast.LENGTH_SHORT).show()
                        }
                    }
                }
            ) {
                Text(if (syncingAll) "Syncing..." else "Sync All Now")
            }
        },
        dismissButton = {
            TextButton(onClick = onDismiss) { Text("Close") }
        }
    )
}

