package com.omniverselogix.app.ui

import android.annotation.SuppressLint
import android.content.Intent
import android.net.Uri
import android.view.ViewGroup
import android.webkit.CookieManager
import android.webkit.GeolocationPermissions
import android.webkit.JavascriptInterface
import android.webkit.PermissionRequest
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.viewinterop.AndroidView
import com.omniverselogix.app.BuildConfig
import com.omniverselogix.app.data.SecurePrefs

class WebViewHolder {
    var webView: WebView? = null

    fun canGoBack(): Boolean = webView?.canGoBack() == true
    fun goBack() {
        webView?.goBack()
    }
    fun reload() {
        webView?.reload()
    }
    fun navigateRoute(route: String) {
        val clean = if (route.startsWith("/")) route else "/$route"
        webView?.loadUrl("${BuildConfig.WEB_URL}$clean")
    }
    fun syncTokenIntoWeb(token: String?, userJson: String?) {
        if (token.isNullOrBlank()) return
        val safeToken = token.replace("'", "\\'")
        val safeUser = (userJson ?: "{}").replace("'", "\\'")
        webView?.evaluateJavascript(
            """
            (function(){
              try {
                if (!localStorage.getItem('ol_token')) {
                  localStorage.setItem('ol_token', '$safeToken');
                  localStorage.setItem('ol_user', '$safeUser');
                }
              } catch(e){}
            })();
            """.trimIndent(),
            null
        )
    }
}

@SuppressLint("SetJavaScriptEnabled")
@Composable
fun PortalWebViewScreen(
    holder: WebViewHolder,
    prefs: SecurePrefs,
    initialRoute: String = "/",
    isVisible: Boolean = true,
    modifier: Modifier = Modifier
) {
    val context = LocalContext.current
    var progress by remember { mutableIntStateOf(0) }
    var fileCallback by remember { mutableStateOf<ValueCallback<Array<Uri>>?>(null) }
    var loadedInitial by remember { mutableStateOf(false) }

    androidx.compose.runtime.LaunchedEffect(initialRoute) {
        if (loadedInitial) {
            holder.navigateRoute(initialRoute)
        }
        loadedInitial = true
    }

    val filePicker = rememberLauncherForActivityResult(
        ActivityResultContracts.OpenMultipleDocuments()
    ) { uris ->
        fileCallback?.onReceiveValue(uris.toTypedArray())
        fileCallback = null
    }

    Box(modifier = modifier.fillMaxSize()) {
        AndroidView(
            modifier = Modifier.fillMaxSize(),
            factory = { ctx ->
                (holder.webView ?: WebView(ctx).apply {
                    layoutParams = ViewGroup.LayoutParams(
                        ViewGroup.LayoutParams.MATCH_PARENT,
                        ViewGroup.LayoutParams.MATCH_PARENT
                    )
                    settings.apply {
                        javaScriptEnabled = true
                        domStorageEnabled = true
                        databaseEnabled = true
                        allowFileAccess = true
                        allowContentAccess = true
                        setGeolocationEnabled(true)
                        loadWithOverviewMode = true
                        useWideViewPort = true
                        builtInZoomControls = true
                        displayZoomControls = false
                        mixedContentMode = WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE
                        mediaPlaybackRequiresUserGesture = false
                    }
                    CookieManager.getInstance().setAcceptCookie(true)
                    CookieManager.getInstance().setAcceptThirdPartyCookies(this, true)

                    addJavascriptInterface(object {
                        @JavascriptInterface
                        fun syncAuth(token: String, userJson: String) {
                            if (token.isNotBlank()) {
                                prefs.token = token
                                prefs.userJson = userJson
                            }
                        }
                    }, "AndroidBridge")

                    webViewClient = object : WebViewClient() {
                        override fun shouldOverrideUrlLoading(view: WebView?, request: WebResourceRequest?): Boolean {
                            val url = request?.url?.toString() ?: return false
                            if (url.startsWith("tel:") || url.startsWith("mailto:") ||
                                url.startsWith("https://wa.me/") || url.startsWith("whatsapp://")
                            ) {
                                try {
                                    context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url)))
                                } catch (_: Exception) {}
                                return true
                            }
                            if (!url.startsWith(BuildConfig.WEB_URL)) {
                                try {
                                    context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url)))
                                } catch (_: Exception) {}
                                return true
                            }
                            return false
                        }

                        override fun onPageFinished(view: WebView?, url: String?) {
                            super.onPageFinished(view, url)
                            holder.syncTokenIntoWeb(prefs.token, prefs.userJson)
                            // Pull token from web into native SecurePrefs automatically if user logged in on WebView
                            view?.evaluateJavascript(
                                """
                                (function(){
                                  try {
                                    var t = localStorage.getItem('ol_token');
                                    var u = localStorage.getItem('ol_user');
                                    if (t && window.AndroidBridge) { window.AndroidBridge.syncAuth(t, u || '{}'); }
                                  } catch(e){}
                                })();
                                """.trimIndent(),
                                null
                            )
                        }
                    }

                    webChromeClient = object : WebChromeClient() {
                        override fun onProgressChanged(view: WebView?, newProgress: Int) {
                            progress = newProgress
                        }

                        override fun onGeolocationPermissionsShowPrompt(
                            origin: String?,
                            callback: GeolocationPermissions.Callback?
                        ) {
                            callback?.invoke(origin, true, false)
                        }

                        override fun onPermissionRequest(request: PermissionRequest?) {
                            request?.grant(request.resources)
                        }

                        override fun onShowFileChooser(
                            webView: WebView?,
                            filePathCallback: ValueCallback<Array<Uri>>?,
                            fileChooserParams: FileChooserParams?
                        ): Boolean {
                            fileCallback?.onReceiveValue(null)
                            fileCallback = filePathCallback
                            filePicker.launch(arrayOf("*/*"))
                            return true
                        }
                    }

                    val target = if (initialRoute.startsWith("/")) initialRoute else "/$initialRoute"
                    loadUrl("${BuildConfig.WEB_URL}$target")
                    holder.webView = this
                })
            },
            update = { webView ->
                webView.visibility = if (isVisible) android.view.View.VISIBLE else android.view.View.GONE
            }
        )

        if (progress in 1..99) {
            LinearProgressIndicator(
                progress = { progress / 100f },
                modifier = Modifier
                    .fillMaxWidth()
                    .align(Alignment.TopCenter)
            )
        }
    }
}
