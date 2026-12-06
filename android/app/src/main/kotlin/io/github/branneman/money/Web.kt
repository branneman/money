package io.github.branneman.money

import android.annotation.SuppressLint
import android.graphics.Bitmap
import android.net.Uri
import android.webkit.CookieManager
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import java.net.URI
import java.net.URISyntaxException

/**
 * Whether [url] is on the same origin as [baseUrl]: the same scheme, host and port, compared
 * as a browser does. A URL with userinfo never is, nor is any scheme that has no host.
 */
fun isOwnOrigin(baseUrl: String, url: String): Boolean {
    val base = parse(baseUrl) ?: return false
    val target = parse(url) ?: return false
    if (target.rawUserInfo != null) return false
    val scheme = target.scheme?.lowercase() ?: return false
    val host = target.host?.lowercase() ?: return false
    return scheme == base.scheme.lowercase() && host == base.host.lowercase() && port(target) == port(base)
}

private fun parse(url: String): URI? = try {
    URI(url)
} catch (_: URISyntaxException) {
    null
}

private fun port(uri: URI): Int = when {
    uri.port != -1 -> uri.port
    uri.scheme.equals("https", ignoreCase = true) -> 443
    uri.scheme.equals("http", ignoreCase = true) -> 80
    else -> -1
}

/**
 * The WebView's settings: what the client needs, and no more. No file or content access, no
 * new windows, no bridge from the page to native code (no JavaScript interface is added,
 * anywhere), and the page can be inspected from a computer in a debug build only.
 *
 * JavaScript is on because the client is a JavaScript app. Lint warns about that call in any
 * app; here the page is only ever our own origin, served with a strict Content Security Policy.
 */
@SuppressLint("SetJavaScriptEnabled")
fun configure(webView: WebView, debug: Boolean) {
    WebView.setWebContentsDebuggingEnabled(debug)
    webView.settings.apply {
        javaScriptEnabled = true
        domStorageEnabled = true // off by default; the client keeps its theme there
        cacheMode = WebSettings.LOAD_DEFAULT // the server's Cache-Control decides
        allowFileAccess = false
        allowContentAccess = false
        javaScriptCanOpenWindowsAutomatically = false
        setSupportMultipleWindows(false)
        setGeolocationEnabled(false)
    }
    CookieManager.getInstance().setAcceptThirdPartyCookies(webView, false)
}

/**
 * Keeps the WebView on the app's own origin, and tells the activity what happened: a link
 * elsewhere, a page that failed or finished, and a change in history (for back).
 */
class ShellClient(
    private val baseUrl: String,
    private val onExternal: (Uri) -> Unit,
    private val onMainFrameError: () -> Unit,
    private val onPageLoaded: () -> Unit,
    private val onHistoryChanged: () -> Unit,
) : WebViewClient() {
    private var failed = false

    // Also called for redirects, so a redirect away from our origin leaves the WebView too.
    override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
        if (!request.isForMainFrame || isOwnOrigin(baseUrl, request.url.toString())) return false
        onExternal(request.url)
        return true
    }

    override fun onPageStarted(view: WebView, url: String?, favicon: Bitmap?) {
        failed = false
    }

    override fun onReceivedError(view: WebView, request: WebResourceRequest, error: WebResourceError) {
        if (request.isForMainFrame) fail()
    }

    override fun onReceivedHttpError(view: WebView, request: WebResourceRequest, response: WebResourceResponse) {
        if (request.isForMainFrame && response.statusCode >= 500) fail()
    }

    override fun onPageFinished(view: WebView, url: String?) {
        if (!failed) onPageLoaded()
    }

    override fun doUpdateVisitedHistory(view: WebView, url: String?, isReload: Boolean) {
        onHistoryChanged()
    }

    private fun fail() {
        failed = true
        onMainFrameError()
    }
}
