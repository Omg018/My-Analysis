package com.omniverselogix.app.ui

import android.Manifest
import android.annotation.SuppressLint
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.location.Geocoder
import android.location.LocationManager
import android.net.Uri
import android.webkit.JavascriptInterface
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.camera.core.CameraSelector
import androidx.camera.core.ImageAnalysis
import androidx.camera.core.Preview
import androidx.camera.lifecycle.ProcessCameraProvider
import androidx.camera.view.PreviewView
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalLifecycleOwner
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.core.content.ContextCompat
import androidx.core.content.FileProvider
import com.google.mlkit.vision.barcode.BarcodeScanning
import com.google.mlkit.vision.common.InputImage
import com.omniverselogix.app.OmniverseApp
import com.omniverselogix.app.data.CurrentLocationHelper
import com.omniverselogix.app.data.LeadDraft
import com.omniverselogix.app.data.OmniverseApi
import com.omniverselogix.app.data.ParsedSharedMap
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.io.File
import java.net.URLEncoder
import java.util.Locale
import java.util.concurrent.Executors

@Composable
fun NativeToolsScreen(
    api: OmniverseApi,
    initialTool: String = "map",
    onClientSaved: () -> Unit,
    modifier: Modifier = Modifier
) {
    val context = LocalContext.current
    val leadSyncManager = remember { (context.applicationContext as OmniverseApp).leadSyncManager }
    val drafts by leadSyncManager.draftStore.drafts.collectAsState()
    var selectedTool by remember(initialTool) { mutableStateOf(initialTool) }
    var showQuickLead by remember { mutableStateOf(false) }
    var quickLeadCustomMap by remember { mutableStateOf<ParsedSharedMap?>(null) }
    var quickLeadAutoDetect by remember { mutableStateOf(true) }
    var showDrafts by remember { mutableStateOf(false) }
    var editingDraft by remember { mutableStateOf<LeadDraft?>(null) }

    Column(modifier = modifier.fillMaxSize().padding(12.dp)) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically
        ) {
            Text("Field & Quick Tools", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold)
            Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                if (drafts.isNotEmpty()) {
                    OutlinedButton(onClick = { showDrafts = true }, contentPadding = PaddingValues(horizontal = 10.dp, vertical = 4.dp)) {
                        Text("Drafts (${drafts.size})", fontSize = 11.sp)
                    }
                }
                Button(
                    onClick = {
                        quickLeadCustomMap = null
                        quickLeadAutoDetect = true
                        showQuickLead = true
                    },
                    contentPadding = PaddingValues(horizontal = 10.dp, vertical = 4.dp)
                ) {
                    Icon(Icons.Default.MyLocation, contentDescription = null, modifier = Modifier.size(15.dp))
                    Spacer(Modifier.width(4.dp))
                    Text("Lead Here", fontSize = 11.sp)
                }
            }
        }
        Spacer(Modifier.height(8.dp))

        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(6.dp)
        ) {
            listOf(
                "map" to "Map Pin",
                "photo" to "Photos",
                "scan" to "Scanner",
                "whatsapp" to "WhatsApp"
            ).forEach { (key, label) ->
                FilterChip(
                    selected = selectedTool == key,
                    onClick = { selectedTool = key },
                    label = { Text(label, fontSize = 12.sp) }
                )
            }
        }

        Spacer(Modifier.height(10.dp))

        when (selectedTool) {
            "map" -> MapFastPinTool(
                api = api,
                onSaved = onClientSaved,
                onQuickLeadFromPin = { lat, lng, addr ->
                    quickLeadCustomMap = ParsedSharedMap(
                        mapUrl = "https://maps.google.com/?q=$lat,$lng",
                        latitude = lat,
                        longitude = lng,
                        addressHint = addr
                    )
                    quickLeadAutoDetect = false
                    showQuickLead = true
                }
            )
            "photo" -> PhotoUploadTool(api = api)
            "scan" -> QrBarcodeScannerTool(api = api, onSaved = onClientSaved)
            "whatsapp" -> WhatsAppSenderTool(api = api)
        }
    }

    if (showQuickLead || editingDraft != null) {
        QuickShopLeadDialog(
            syncManager = leadSyncManager,
            initialSharedMap = if (editingDraft == null) quickLeadCustomMap else null,
            existingDraft = editingDraft,
            autoDetectLocation = if (editingDraft == null) quickLeadAutoDetect else false,
            onDismiss = {
                showQuickLead = false
                editingDraft = null
            },
            onSavedToWebsite = { onClientSaved() }
        )
    }

    if (showDrafts) {
        LeadDraftsListDialog(
            syncManager = leadSyncManager,
            drafts = drafts,
            onEditDraft = { d ->
                showDrafts = false
                editingDraft = d
            },
            onSyncedAny = { onClientSaved() },
            onDismiss = { showDrafts = false }
        )
    }
}

@SuppressLint("SetJavaScriptEnabled", "MissingPermission")
@Composable
fun MapFastPinTool(
    api: OmniverseApi,
    onSaved: () -> Unit,
    onQuickLeadFromPin: (Double, Double, String) -> Unit = { _, _, _ -> }
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var lat by remember { mutableDoubleStateOf(12.9716) } // Bengaluru HQ default
    var lng by remember { mutableDoubleStateOf(77.5946) }
    var addressText by remember { mutableStateOf("Tap map or press GPS Lock to pin location") }
    var cityText by remember { mutableStateOf("Bengaluru") }
    var stateText by remember { mutableStateOf("Karnataka") }
    var shopName by remember { mutableStateOf("") }
    var mobile by remember { mutableStateOf("") }
    var placeSearch by remember { mutableStateOf("") }
    var statusMsg by remember { mutableStateOf<String?>(null) }
    var mapWebView by remember { mutableStateOf<WebView?>(null) }

    fun syncMapPin(newLat: Double, newLng: Double) {
        mapWebView?.post {
            mapWebView?.evaluateJavascript("if(window.setPin){window.setPin($newLat, $newLng);}", null)
        }
    }

    fun reverseGeocode(latitude: Double, longitude: Double) {
        scope.launch(Dispatchers.IO) {
            try {
                @Suppress("DEPRECATION")
                val list = Geocoder(context, Locale.getDefault()).getFromLocation(latitude, longitude, 1)
                if (!list.isNullOrEmpty()) {
                    val addr = list[0]
                    withContext(Dispatchers.Main) {
                        addressText = addr.getAddressLine(0) ?: "$latitude, $longitude"
                        cityText = addr.locality ?: addr.subAdminArea ?: cityText
                        stateText = addr.adminArea ?: stateText
                    }
                }
            } catch (_: Exception) {}
        }
    }

    fun searchPlace(query: String) {
        if (query.isBlank()) return
        scope.launch(Dispatchers.IO) {
            try {
                @Suppress("DEPRECATION")
                val list = Geocoder(context, Locale.getDefault()).getFromLocationName(query, 1)
                withContext(Dispatchers.Main) {
                    if (!list.isNullOrEmpty()) {
                        val addr = list[0]
                        lat = addr.latitude
                        lng = addr.longitude
                        addressText = addr.getAddressLine(0) ?: query
                        cityText = addr.locality ?: addr.subAdminArea ?: cityText
                        stateText = addr.adminArea ?: stateText
                        syncMapPin(lat, lng)
                        statusMsg = "Pinned: $addressText"
                    } else {
                        statusMsg = "Location not found: $query"
                    }
                }
            } catch (e: Exception) {
                withContext(Dispatchers.Main) { statusMsg = "Search failed: ${e.message}" }
            }
        }
    }

    fun lockGps() {
        if (!CurrentLocationHelper.hasPermission(context)) return
        scope.launch {
            statusMsg = "Detecting live GPS location..."
            val loc = CurrentLocationHelper.detectCurrentLocation(context)
            if (loc != null) {
                lat = loc.latitude
                lng = loc.longitude
                syncMapPin(lat, lng)
                reverseGeocode(lat, lng)
                statusMsg = "Location detected: ${"%.5f".format(lat)}, ${"%.5f".format(lng)}"
            } else {
                statusMsg = "Could not detect GPS — enable Location Services or tap map manually."
            }
        }
    }

    val permLauncher = rememberLauncherForActivityResult(ActivityResultContracts.RequestMultiplePermissions()) {
        lockGps()
    }

    // Automatically detect current location when opening the Map Pin tool
    LaunchedEffect(Unit) {
        if (CurrentLocationHelper.hasPermission(context)) {
            lockGps()
        }
    }

    Column(modifier = Modifier.fillMaxSize().verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(10.dp)) {
        Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
            Button(onClick = {
                permLauncher.launch(arrayOf(Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION))
            }) {
                Icon(Icons.Default.MyLocation, contentDescription = null, modifier = Modifier.size(16.dp))
                Spacer(Modifier.width(4.dp))
                Text("My GPS", fontSize = 11.sp)
            }
            Button(
                onClick = {
                    val hint = if (addressText.startsWith("Tap map")) "" else addressText
                    onQuickLeadFromPin(lat, lng, hint)
                },
                colors = ButtonDefaults.buttonColors(containerColor = Color(0xFF059669))
            ) {
                Icon(Icons.Default.Storefront, contentDescription = null, modifier = Modifier.size(16.dp))
                Spacer(Modifier.width(4.dp))
                Text("Add Lead Here", fontSize = 11.sp)
            }
            OutlinedButton(onClick = {
                val uri = Uri.parse("geo:$lat,$lng?q=$lat,$lng(${Uri.encode(shopName.ifBlank { "Pinned Client" })})")
                context.startActivity(Intent(Intent.ACTION_VIEW, uri))
            }) {
                Icon(Icons.Default.Map, contentDescription = null, modifier = Modifier.size(16.dp))
                Spacer(Modifier.width(4.dp))
                Text("Maps", fontSize = 11.sp)
            }
        }

        Row(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.CenterVertically) {
            OutlinedTextField(
                value = placeSearch,
                onValueChange = { placeSearch = it },
                placeholder = { Text("Search city, area or shop...", fontSize = 12.sp) },
                modifier = Modifier.weight(1f),
                singleLine = true
            )
            Button(onClick = { searchPlace(placeSearch) }) { Text("Find", fontSize = 12.sp) }
        }

        // Interactive Pin-Point Map (Google Road Tiles + Leaflet with touch intercept & GPS sync)
        Card(shape = RoundedCornerShape(12.dp), modifier = Modifier.fillMaxWidth().height(230.dp)) {
            AndroidView(
                modifier = Modifier.fillMaxSize(),
                factory = { ctx ->
                    WebView(ctx).apply {
                        layoutParams = android.view.ViewGroup.LayoutParams(
                            android.view.ViewGroup.LayoutParams.MATCH_PARENT,
                            android.view.ViewGroup.LayoutParams.MATCH_PARENT
                        )
                        setBackgroundColor(android.graphics.Color.parseColor("#0B1426"))
                        settings.javaScriptEnabled = true
                        settings.domStorageEnabled = true
                        settings.loadsImagesAutomatically = true
                        settings.mixedContentMode = android.webkit.WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE
                        settings.userAgentString = "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Mobile Safari/537.36"
                        setOnTouchListener { v, _ ->
                            v.parent?.requestDisallowInterceptTouchEvent(true)
                            false
                        }
                        webViewClient = WebViewClient()
                        addJavascriptInterface(object {
                            @JavascriptInterface
                            fun onPinSelected(newLat: Double, newLng: Double) {
                                scope.launch(Dispatchers.Main) {
                                    lat = newLat
                                    lng = newLng
                                    reverseGeocode(newLat, newLng)
                                }
                            }
                        }, "MapBridge")
                        val html = """
                            <!DOCTYPE html><html><head>
                            <meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no"/>
                            <link rel="stylesheet" href="https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.css"/>
                            <script src="https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.js"></script>
                            <style>
                              html,body,#map{height:100%;width:100%;margin:0;padding:0;background:#0B1426;color:#E2E8F0;font-family:sans-serif;}
                              #fallback{display:none;padding:20px;text-align:center;font-size:13px;}
                            </style></head><body>
                            <div id="map"></div>
                            <div id="fallback">Map tiles unavailable offline. Use GPS Lock or Find above.</div>
                            <script>
                              (function(){
                                if (typeof L === 'undefined') {
                                  document.getElementById('map').style.display='none';
                                  document.getElementById('fallback').style.display='block';
                                  return;
                                }
                                var map = L.map('map', { zoomControl: true }).setView([$lat, $lng], 15);
                                L.tileLayer('https://mt1.google.com/vt/lyrs=m&x={x}&y={y}&z={z}', {
                                  maxZoom: 20,
                                  attribution: 'Map'
                                }).addTo(map);
                                var marker = L.marker([$lat, $lng]).addTo(map);
                                window.setPin = function(la, ln) {
                                  marker.setLatLng([la, ln]);
                                  map.setView([la, ln], 15);
                                };
                                map.on('click', function(e){
                                  marker.setLatLng(e.latlng);
                                  MapBridge.onPinSelected(e.latlng.lat, e.latlng.lng);
                                });
                              })();
                            </script></body></html>
                        """.trimIndent()
                        loadDataWithBaseURL("https://cdnjs.cloudflare.com", html, "text/html", "UTF-8", null)
                        mapWebView = this
                    }
                }
            )
        }

        Text("Pin: ${"%.5f".format(lat)}, ${"%.5f".format(lng)} • $addressText", fontSize = 11.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)

        OutlinedTextField(value = shopName, onValueChange = { shopName = it }, label = { Text("Shop / Client Name *") }, modifier = Modifier.fillMaxWidth(), singleLine = true)
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            OutlinedTextField(value = mobile, onValueChange = { mobile = it }, label = { Text("Mobile *") }, modifier = Modifier.weight(1f), singleLine = true)
            OutlinedTextField(value = cityText, onValueChange = { cityText = it }, label = { Text("City") }, modifier = Modifier.weight(1f), singleLine = true)
        }

        Button(
            onClick = {
                if (shopName.isBlank() || mobile.isBlank()) {
                    statusMsg = "Enter Shop Name and Mobile Number."
                    return@Button
                }
                scope.launch {
                    val payload = JSONObject()
                        .put("companyName", shopName)
                        .put("primaryMobile", mobile)
                        .put("fullAddress", addressText)
                        .put("city", cityText)
                        .put("state", stateText)
                        .put("latitude", lat)
                        .put("longitude", lng)
                        .put("googleMapsUrl", "https://maps.google.com/?q=$lat,$lng")
                        .put("leadSource", "DIRECT_VISIT")
                        .put("isLead", true)
                    val res = api.request("POST", "/clients", payload)
                    if (res.ok) {
                        statusMsg = "Saved pinned lead '$shopName'!"
                        shopName = ""
                        mobile = ""
                        onSaved()
                    } else {
                        statusMsg = "Error: ${res.error}"
                    }
                }
            },
            modifier = Modifier.fillMaxWidth()
        ) {
            Text("Save Pin-Pointed Client / Lead")
        }

        statusMsg?.let { Text(it, fontSize = 12.sp, color = Color(0xFF10B981), fontWeight = FontWeight.Medium) }
    }
}

@Composable
fun PhotoUploadTool(api: OmniverseApi) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var clients by remember { mutableStateOf<List<Pair<String, String>>>(emptyList()) }
    var selectedClientId by remember { mutableStateOf("") }
    var selectedClientName by remember { mutableStateOf("Choose Client / Project Owner") }
    var docTitle by remember { mutableStateOf("Project / Site Photo") }
    var capturedFile by remember { mutableStateOf<File?>(null) }
    var statusMsg by remember { mutableStateOf<String?>(null) }
    var dropdownOpen by remember { mutableStateOf(false) }

    LaunchedEffect(Unit) {
        val arr = api.getClients()
        val list = mutableListOf<Pair<String, String>>()
        for (i in 0 until arr.length()) {
            val c = arr.getJSONObject(i)
            list.add(c.getString("id") to "${c.getString("companyName")} (${c.getString("clientCode")})")
        }
        clients = list
        if (list.isNotEmpty()) {
            selectedClientId = list[0].first
            selectedClientName = list[0].second
        }
    }

    var tempFile by remember { mutableStateOf<File?>(null) }
    val cameraLauncher = rememberLauncherForActivityResult(ActivityResultContracts.TakePicture()) { ok ->
        if (ok && tempFile != null) {
            capturedFile = tempFile
            statusMsg = "Photo captured (${(tempFile!!.length() / 1024)} KB)"
        }
    }

    val camPermLauncher = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
        if (granted) {
            val f = File(context.cacheDir, "ol_photo_${System.currentTimeMillis()}.jpg")
            tempFile = f
            val uri = FileProvider.getUriForFile(context, "${context.packageName}.fileprovider", f)
            cameraLauncher.launch(uri)
        }
    }

    val galleryLauncher = rememberLauncherForActivityResult(ActivityResultContracts.GetContent()) { uri ->
        uri ?: return@rememberLauncherForActivityResult
        val f = File(context.cacheDir, "ol_gallery_${System.currentTimeMillis()}.jpg")
        context.contentResolver.openInputStream(uri)?.use { input ->
            f.outputStream().use { out -> input.copyTo(out) }
        }
        capturedFile = f
        statusMsg = "Image selected (${f.length() / 1024} KB)"
    }

    Column(modifier = Modifier.fillMaxSize().verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Box {
            OutlinedButton(onClick = { dropdownOpen = true }, modifier = Modifier.fillMaxWidth()) {
                Text(selectedClientName, maxLines = 1)
            }
            DropdownMenu(expanded = dropdownOpen, onDismissRequest = { dropdownOpen = false }) {
                clients.forEach { (id, name) ->
                    DropdownMenuItem(text = { Text(name) }, onClick = {
                        selectedClientId = id
                        selectedClientName = name
                        dropdownOpen = false
                    })
                }
            }
        }

        OutlinedTextField(value = docTitle, onValueChange = { docTitle = it }, label = { Text("Image / Project Label") }, modifier = Modifier.fillMaxWidth())

        Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            Button(onClick = { camPermLauncher.launch(Manifest.permission.CAMERA) }, modifier = Modifier.weight(1f)) {
                Icon(Icons.Default.CameraAlt, contentDescription = null, modifier = Modifier.size(18.dp))
                Spacer(Modifier.width(6.dp))
                Text("Take Photo")
            }
            OutlinedButton(onClick = { galleryLauncher.launch("image/*") }, modifier = Modifier.weight(1f)) {
                Icon(Icons.Default.PhotoLibrary, contentDescription = null, modifier = Modifier.size(18.dp))
                Spacer(Modifier.width(6.dp))
                Text("Gallery")
            }
        }

        if (capturedFile != null) {
            Button(
                onClick = {
                    if (selectedClientId.isBlank()) {
                        statusMsg = "Select a client first."
                        return@Button
                    }
                    scope.launch {
                        val res = api.uploadClientDocument(selectedClientId, docTitle, capturedFile!!, "image/jpeg")
                        statusMsg = if (res.ok) "Uploaded '$docTitle' to cloud!" else "Upload failed: ${res.error}"
                    }
                },
                modifier = Modifier.fillMaxWidth(),
                colors = ButtonDefaults.buttonColors(containerColor = Color(0xFF10B981))
            ) {
                Icon(Icons.Default.CloudUpload, contentDescription = null)
                Spacer(Modifier.width(8.dp))
                Text("Upload Image to Omniverse Cloud")
            }
        }

        statusMsg?.let { Text(it, fontSize = 12.sp, fontWeight = FontWeight.Medium) }
    }
}

@Composable
fun QrBarcodeScannerTool(api: OmniverseApi, onSaved: () -> Unit) {
    val context = LocalContext.current
    val lifecycleOwner = LocalLifecycleOwner.current
    val scope = rememberCoroutineScope()
    var hasCamPerm by remember {
        mutableStateOf(ContextCompat.checkSelfPermission(context, Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED)
    }
    var scannedValue by remember { mutableStateOf<String?>(null) }
    var actionFeedback by remember { mutableStateOf<String?>(null) }

    val permLauncher = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) {
        hasCamPerm = it
    }

    Column(modifier = Modifier.fillMaxSize(), verticalArrangement = Arrangement.spacedBy(10.dp)) {
        if (!hasCamPerm) {
            Button(onClick = { permLauncher.launch(Manifest.permission.CAMERA) }) {
                Text("Grant Camera Permission for QR / Barcode Scanner")
            }
        } else {
            Card(shape = RoundedCornerShape(14.dp), modifier = Modifier.fillMaxWidth().height(260.dp)) {
                AndroidView(
                    modifier = Modifier.fillMaxSize(),
                    factory = { ctx ->
                        val previewView = PreviewView(ctx)
                        val cameraFuture = ProcessCameraProvider.getInstance(ctx)
                        val executor = Executors.newSingleThreadExecutor()
                        val scanner = BarcodeScanning.getClient()

                        cameraFuture.addListener({
                            val provider = cameraFuture.get()
                            val preview = Preview.Builder().build().also {
                                it.surfaceProvider = previewView.surfaceProvider
                            }
                            val analysis = ImageAnalysis.Builder()
                                .setBackpressureStrategy(ImageAnalysis.STRATEGY_KEEP_ONLY_LATEST)
                                .build()
                            analysis.setAnalyzer(executor) { imageProxy ->
                                @androidx.camera.core.ExperimentalGetImage
                                val mediaImage = imageProxy.image
                                if (mediaImage != null) {
                                    val img = InputImage.fromMediaImage(mediaImage, imageProxy.imageInfo.rotationDegrees)
                                    scanner.process(img)
                                        .addOnSuccessListener { barcodes ->
                                            val first = barcodes.firstOrNull()?.rawValue
                                            if (!first.isNullOrBlank()) {
                                                scannedValue = first
                                            }
                                        }
                                        .addOnCompleteListener { imageProxy.close() }
                                } else {
                                    imageProxy.close()
                                }
                            }
                            try {
                                provider.unbindAll()
                                provider.bindToLifecycle(lifecycleOwner, CameraSelector.DEFAULT_BACK_CAMERA, preview, analysis)
                            } catch (_: Exception) {}
                        }, ContextCompat.getMainExecutor(ctx))
                        previewView
                    }
                )
            }
        }

        Card(modifier = Modifier.fillMaxWidth()) {
            Column(modifier = Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                Text("Scanned UPI / GSTIN / vCard / Barcode:", fontSize = 11.sp, fontWeight = FontWeight.Bold)
                Text(scannedValue ?: "Point camera at a QR code or barcode...", fontSize = 13.sp)
                if (!scannedValue.isNullOrBlank()) {
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        if (scannedValue!!.startsWith("upi://", ignoreCase = true)) {
                            Button(onClick = {
                                try {
                                    context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(scannedValue)))
                                } catch (_: Exception) {
                                    actionFeedback = "No UPI app installed"
                                }
                            }) { Text("Open in UPI App") }
                        }
                        OutlinedButton(onClick = {
                            scope.launch {
                                val res = api.request("POST", "/clients", JSONObject()
                                    .put("companyName", "Scanned Contact")
                                    .put("primaryMobile", "9999999999")
                                    .put("notes", "Scanned QR: $scannedValue")
                                    .put("leadSource", "OTHER")
                                )
                                actionFeedback = if (res.ok) { onSaved(); "Saved scanned note as Lead!" } else "Error: ${res.error}"
                            }
                        }) { Text("Save as Lead Note") }
                    }
                }
                actionFeedback?.let { Text(it, fontSize = 12.sp, color = Color(0xFF10B981)) }
            }
        }
    }
}

@Composable
fun WhatsAppSenderTool(api: OmniverseApi) {
    val context = LocalContext.current
    var clients by remember { mutableStateOf<List<Triple<String, String, String>>>(emptyList()) }
    var phone by remember { mutableStateOf("") }
    var message by remember { mutableStateOf("Hello from Omniverse Logix! Sharing an update regarding your account.") }
    var dropdownOpen by remember { mutableStateOf(false) }

    LaunchedEffect(Unit) {
        val arr = api.getClients()
        val list = mutableListOf<Triple<String, String, String>>()
        for (i in 0 until arr.length()) {
            val c = arr.getJSONObject(i)
            list.add(Triple(c.getString("id"), c.getString("companyName"), c.optString("whatsappNumber", c.optString("primaryMobile", ""))))
        }
        clients = list
    }

    Column(modifier = Modifier.fillMaxSize().verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(10.dp)) {
        Box {
            OutlinedButton(onClick = { dropdownOpen = true }, modifier = Modifier.fillMaxWidth()) {
                Text("Pick Client from CRM (${clients.size})")
            }
            DropdownMenu(expanded = dropdownOpen, onDismissRequest = { dropdownOpen = false }) {
                clients.forEach { (_, name, mob) ->
                    DropdownMenuItem(text = { Text("$name ($mob)") }, onClick = {
                        phone = mob
                        message = "Hello $name, greetings from Omniverse Logix!"
                        dropdownOpen = false
                    })
                }
            }
        }

        OutlinedTextField(value = phone, onValueChange = { phone = it }, label = { Text("WhatsApp / Mobile Number") }, modifier = Modifier.fillMaxWidth())

        Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
            AssistChip(onClick = { message = "Friendly reminder regarding your pending invoice with Omniverse Logix. Please let us know if you need the payment link." }, label = { Text("Payment Reminder", fontSize = 11.sp) })
            AssistChip(onClick = { message = "Following up on the quotation shared by Omniverse Logix. Happy to schedule a quick demo!" }, label = { Text("Quote Follow-up", fontSize = 11.sp) })
        }

        OutlinedTextField(value = message, onValueChange = { message = it }, label = { Text("Message") }, modifier = Modifier.fillMaxWidth(), minLines = 3)

        Button(
            onClick = {
                val digits = phone.replace(Regex("[^0-9]"), "")
                val url = "https://wa.me/$digits?text=${URLEncoder.encode(message, "UTF-8")}"
                context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url)))
            },
            modifier = Modifier.fillMaxWidth(),
            colors = ButtonDefaults.buttonColors(containerColor = Color(0xFF16A34A))
        ) {
            Icon(Icons.Default.Send, contentDescription = null)
            Spacer(Modifier.width(8.dp))
            Text("Send via WhatsApp")
        }
    }
}

