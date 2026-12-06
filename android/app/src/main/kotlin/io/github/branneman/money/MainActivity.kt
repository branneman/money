package io.github.branneman.money

import android.app.Activity
import android.content.ActivityNotFoundException
import android.content.Intent
import android.content.res.Configuration
import android.graphics.drawable.ColorDrawable
import android.net.Uri
import android.os.Bundle
import android.view.View
import android.view.WindowInsets
import android.view.WindowInsetsController
import android.webkit.CookieManager
import android.webkit.WebView
import android.widget.Button
import android.widget.Toast
import android.window.OnBackInvokedCallback
import android.window.OnBackInvokedDispatcher
import io.github.branneman.money.update.Updates

/**
 * The one screen: the client, loaded from BuildConfig.BASE_URL, edge to edge, with the
 * system bars' insets as padding. Back steps through the client's own history and, once
 * there is none, is the system's again, so predictive back keeps working.
 */
class MainActivity : Activity() {
    private lateinit var root: View
    private lateinit var webView: WebView
    private lateinit var errorView: View

    private lateinit var updates: Updates
    private val back = OnBackInvokedCallback { webView.goBack() }
    private var backRegistered = false

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.activity_main)
        updates = Updates(this)
        root = findViewById(R.id.root)
        webView = findViewById(R.id.web)
        errorView = findViewById(R.id.error)

        root.setOnApplyWindowInsetsListener { view, insets ->
            val types = WindowInsets.Type.systemBars() or WindowInsets.Type.displayCutout() or WindowInsets.Type.ime()
            val bars = insets.getInsets(types)
            view.setPadding(bars.left, bars.top, bars.right, bars.bottom)
            WindowInsets.CONSUMED
        }
        applyTheme()

        configure(webView, BuildConfig.DEBUG)
        webView.webViewClient = ShellClient(
            baseUrl = BuildConfig.BASE_URL,
            onExternal = ::openElsewhere,
            onMainFrameError = { errorView.visibility = View.VISIBLE },
            onPageLoaded = { errorView.visibility = View.GONE },
            onHistoryChanged = ::syncBack,
        )
        findViewById<Button>(R.id.retry).setOnClickListener { retry() }

        val saved = savedInstanceState?.getBundle(WEB_STATE)
        if (saved == null || webView.restoreState(saved) == null) webView.loadUrl(BuildConfig.BASE_URL)
    }

    // The activity is never recreated for these (configChanges in the manifest), so the page
    // keeps its state; only the native colours follow the system's theme.
    override fun onConfigurationChanged(newConfig: Configuration) {
        super.onConfigurationChanged(newConfig)
        applyTheme()
    }

    // Also runs after onCreate, so this covers launch: the update check is due then, unless
    // one ran in the last few hours.
    override fun onResume() {
        super.onResume()
        webView.onResume()
        updates.onResume()
    }

    // In the background: the moment an update may be installed.
    override fun onStop() {
        updates.onStop()
        super.onStop()
    }

    override fun onPause() {
        // The session cookie is written to disk now, not whenever the WebView gets round to it.
        CookieManager.getInstance().flush()
        webView.onPause()
        super.onPause()
    }

    override fun onSaveInstanceState(outState: Bundle) {
        super.onSaveInstanceState(outState)
        val state = Bundle()
        webView.saveState(state)
        outState.putBundle(WEB_STATE, state)
    }

    override fun onDestroy() {
        webView.destroy()
        super.onDestroy()
    }

    private fun applyTheme() {
        // The window's background shows in the padding under the system bars.
        val surface = getColor(R.color.surface)
        window.setBackgroundDrawable(ColorDrawable(surface))
        webView.setBackgroundColor(surface)
        errorView.setBackgroundColor(surface)
        val light = WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS or
            WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS
        val dark = resources.configuration.isNightModeActive
        window.insetsController?.setSystemBarsAppearance(if (dark) 0 else light, light)
    }

    private fun syncBack() {
        val canGoBack = webView.canGoBack()
        if (canGoBack && !backRegistered) {
            onBackInvokedDispatcher.registerOnBackInvokedCallback(OnBackInvokedDispatcher.PRIORITY_DEFAULT, back)
            backRegistered = true
        } else if (!canGoBack && backRegistered) {
            onBackInvokedDispatcher.unregisterOnBackInvokedCallback(back)
            backRegistered = false
        }
    }

    // Anything not on our origin opens in another app, as a plain link: an intent: URL is
    // never turned into an intent.
    private fun openElsewhere(uri: Uri) {
        try {
            startActivity(Intent(Intent.ACTION_VIEW, uri).addCategory(Intent.CATEGORY_BROWSABLE))
        } catch (_: ActivityNotFoundException) {
            Toast.makeText(this, R.string.no_app_for_link, Toast.LENGTH_SHORT).show()
        }
    }

    private fun retry() {
        errorView.visibility = View.GONE
        if (webView.url == null) webView.loadUrl(BuildConfig.BASE_URL) else webView.reload()
    }

    private companion object {
        const val WEB_STATE = "web"
    }
}
