package io.github.branneman.money

import android.app.Activity
import android.content.ActivityNotFoundException
import android.content.Intent
import android.content.res.Configuration
import android.graphics.drawable.ColorDrawable
import android.graphics.drawable.LayerDrawable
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
 * system bars' insets as padding, and no title bar. Back steps through the client's own
 * history and, once there is none, puts the app in the background.
 *
 * The shell draws no animation of its own; the client draws any there are. Back is always
 * the app's, so the system never plays its predictive back animation over the page.
 */
class MainActivity : Activity() {
    private lateinit var root: View
    private lateinit var webView: WebView
    private lateinit var errorView: View
    private var statusBarHeight = 0

    private lateinit var updates: Updates
    private val back = OnBackInvokedCallback {
        // As the system's own back does for a launcher's app: to the background, not closed,
        // so the page is still there when the app is opened again.
        if (webView.canGoBack()) webView.goBack() else moveTaskToBack(true)
    }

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
            statusBarHeight = bars.top
            paintWindowBackground()
            WindowInsets.CONSUMED
        }
        applyTheme()

        configure(webView, BuildConfig.DEBUG)
        webView.webViewClient = ShellClient(
            baseUrl = BuildConfig.BASE_URL,
            onExternal = ::openElsewhere,
            onMainFrameError = { errorView.visibility = View.VISIBLE },
            onPageLoaded = { errorView.visibility = View.GONE },
        )
        findViewById<Button>(R.id.retry).setOnClickListener { retry() }
        onBackInvokedDispatcher.registerOnBackInvokedCallback(OnBackInvokedDispatcher.PRIORITY_DEFAULT, back)

        val saved = savedInstanceState?.getBundle(WEB_STATE)
        if (saved == null || webView.restoreState(saved) == null) webView.loadUrl(BuildConfig.BASE_URL)
    }

    // The activity is never recreated for these (configChanges in the manifest), so the page
    // keeps its state; only the native colours follow the system's theme.
    override fun onConfigurationChanged(newConfig: Configuration) {
        super.onConfigurationChanged(newConfig)
        applyTheme()
    }

    // Also runs after onCreate: at a launch an update check always runs, and at a later
    // resume once the last one is four hours old.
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
        val surface = getColor(R.color.surface)
        paintWindowBackground()
        webView.setBackgroundColor(surface)
        errorView.setBackgroundColor(surface)
        // Not re-inflated when the theme changes, so its colours are set again here.
        findViewById<Button>(R.id.retry).apply {
            background = getDrawable(R.drawable.retry_button)
            setTextColor(getColor(R.color.text))
        }
        // The status bar's strip is the bar's colour in both themes, so its icons are always
        // light; the navigation bar's strip is the surface, so its icons follow the theme.
        val lightNavigation = WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS
        val dark = resources.configuration.isNightModeActive
        window.insetsController?.setSystemBarsAppearance(
            if (dark) 0 else lightNavigation,
            lightNavigation or WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS,
        )
    }

    // The window's background shows in the padding under the system bars: the bar's colour
    // over the status bar's height, the surface everywhere else.
    private fun paintWindowBackground() {
        val background = LayerDrawable(
            arrayOf(ColorDrawable(getColor(R.color.bar)), ColorDrawable(getColor(R.color.surface))),
        )
        background.setLayerInset(1, 0, statusBarHeight, 0, 0)
        window.setBackgroundDrawable(background)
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
