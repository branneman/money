package io.github.branneman.money.update

import android.app.Activity
import android.app.AlertDialog
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageInstaller
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Handler
import android.os.Looper
import android.provider.Settings
import android.util.Log
import android.widget.Toast
import io.github.branneman.money.BuildConfig
import io.github.branneman.money.R
import java.io.File
import java.io.IOException
import java.io.InputStream
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.Executors

// Self-updating, around the decisions in UpdatePolicy.kt: check the manifest at launch and
// at a resume once the interval has passed, download a newer APK and check its hash and its
// signer, and install it when the app goes to the background, never while it is in use.
// Installing replaces the app and ends its process; the next launch is the new version.

private const val TAG = "money-update"
private const val LAST_CHECK = "lastCheckMillis"
private const val MAX_MANIFEST_BYTES = 64 * 1024

private class Ready(val file: File, val versionCode: Int)

/** A step of an update that failed, named for the message; its cause goes to the log by class only. */
private class StepFailed(val step: String, val versionCode: Int, cause: Throwable?) : Exception(step, cause) {
    init {
        Log.w(TAG, "$step failed for $versionCode" + (cause?.let { ": ${it.javaClass.simpleName}" } ?: ""))
    }
}

/**
 * Process-wide, so it outlives an activity but not the process. Read and written on the main
 * thread only; the worker hands its results over with [main].
 */
private object UpdateState {
    val worker = Executors.newSingleThreadExecutor()
    val main = Handler(Looper.getMainLooper())
    var checking = false
    var stopped = false
    var ready: Ready? = null
    // From commit until the installer's final answer, including while it waits for a tap.
    var installing = false
    var pendingConfirmation: Intent? = null
    var askedForUnknownSources = false
    val reported = mutableSetOf<String>()
}

class Updates(private val activity: Activity) {
    // Made in the activity's onCreate, so its first resume that gets as far as checking is the
    // launch, when a check always runs.
    private var launching = true

    private val context: Context = activity.applicationContext

    fun onResume() {
        UpdateState.stopped = false
        if (!BuildConfig.UPDATES_ENABLED) return

        UpdateState.pendingConfirmation?.let {
            UpdateState.pendingConfirmation = null
            activity.startActivity(it)
            return
        }
        askForUnknownSources()

        val prefs = context.getSharedPreferences("updates", Context.MODE_PRIVATE)
        val now = System.currentTimeMillis()
        val last = if (prefs.contains(LAST_CHECK)) prefs.getLong(LAST_CHECK, 0) else null
        val atLaunch = launching
        launching = false
        if (UpdateState.checking || !isCheckDue(atLaunch, last, now)) return
        prefs.edit().putLong(LAST_CHECK, now).apply()
        UpdateState.checking = true
        UpdateState.worker.execute { check() }
    }

    fun onStop() {
        UpdateState.stopped = true
        if (BuildConfig.UPDATES_ENABLED) install(context)
    }

    // On the worker thread. Whatever happens, the main thread hears of it.
    private fun check() {
        var found: Ready? = null
        var failure: StepFailed? = null
        try {
            found = findUpdate()
        } catch (error: StepFailed) {
            failure = error
        } finally {
            UpdateState.main.post {
                UpdateState.checking = false
                failure?.let { report(context, it.step, it.versionCode) }
                if (found != null) {
                    UpdateState.ready = found
                    askForUnknownSources()
                    if (UpdateState.stopped) install(context)
                }
            }
        }
    }

    // On the worker thread: null when there is nothing newer.
    private fun findUpdate(): Ready? {
        val dir = File(context.cacheDir, "updates")
        val manifest = try {
            parseManifest(fetchManifest())
        } catch (error: Exception) {
            throw StepFailed("manifest", 0, error)
        }
        if (!isUpdate(manifest, BuildConfig.VERSION_CODE)) {
            dir.listFiles()?.forEach { it.delete() } // an installed update's APK, if any
            return null
        }
        val already = UpdateState.ready
        if (already != null && already.versionCode == manifest.versionCode) return already

        // The APK, its hash checked as it is written, then its signer.
        dir.mkdirs()
        val file = try {
            open(manifest.apkUrl).use { downloadVerified(it, dir, "money-${manifest.versionName}.apk", manifest.sha256) }
        } catch (error: ChecksumMismatch) {
            throw StepFailed("checksum", manifest.versionCode, error)
        } catch (error: Exception) {
            throw StepFailed("download", manifest.versionCode, error)
        }
        if (!isSignedLikeThisApp(file)) {
            file.delete()
            throw StepFailed("signer", manifest.versionCode, null)
        }
        dir.listFiles()?.filter { it != file }?.forEach { it.delete() }
        return Ready(file, manifest.versionCode)
    }

    private fun fetchManifest(): String = open(MANIFEST_URL).use { input ->
        val bytes = input.readNBytes(MAX_MANIFEST_BYTES + 1)
        if (bytes.size > MAX_MANIFEST_BYTES) throw IOException("the manifest is too large")
        String(bytes, Charsets.UTF_8)
    }

    // GitHub answers with a redirect to its download host. HttpURLConnection follows a
    // redirect only to the same protocol, and the final address is checked to be https.
    private fun open(url: String): InputStream {
        val connection = URL(url).openConnection() as HttpURLConnection
        connection.instanceFollowRedirects = true
        connection.connectTimeout = 15_000
        connection.readTimeout = 60_000
        val status = connection.responseCode
        if (connection.url.protocol != "https") throw IOException("left https")
        if (status != HttpURLConnection.HTTP_OK) throw IOException("status $status")
        return connection.inputStream
    }

    // The checksum shows the file is the one the manifest names; this shows it comes from
    // whoever signed the running app. Android would refuse another signer too, but only after
    // a session was opened.
    private fun isSignedLikeThisApp(apk: File): Boolean {
        val flags = PackageManager.PackageInfoFlags.of(PackageManager.GET_SIGNING_CERTIFICATES.toLong())
        val pm = context.packageManager
        val archive = pm.getPackageArchiveInfo(apk.path, flags) ?: return false
        if (archive.packageName != context.packageName) return false
        val theirs = archive.signingInfo?.apkContentsSigners ?: return false
        val ours = pm.getPackageInfo(context.packageName, flags).signingInfo?.apkContentsSigners ?: return false
        return theirs.map { it.toCharsString() }.toSet() == ours.map { it.toCharsString() }.toSet()
    }

    // Once per process: Android lets an app install packages only once the person allows it,
    // in a setting of its own.
    private fun askForUnknownSources() {
        if (UpdateState.ready == null || UpdateState.askedForUnknownSources) return
        if (context.packageManager.canRequestPackageInstalls()) return
        if (activity.isFinishing || UpdateState.stopped) return
        UpdateState.askedForUnknownSources = true
        AlertDialog.Builder(activity)
            .setTitle(R.string.unknown_sources_title)
            .setMessage(R.string.unknown_sources_body)
            .setPositiveButton(R.string.open_settings) { _, _ ->
                activity.startActivity(
                    Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:${context.packageName}")),
                )
            }
            .setNegativeButton(R.string.not_now, null)
            .create()
            .apply {
                window?.setWindowAnimations(0) // no fade: the shell draws no animation
                show()
            }
    }

    internal companion object {
        /** On the main thread: commits the ready APK in an installer session, once. */
        fun install(context: Context) {
            val ready = UpdateState.ready ?: return
            if (UpdateState.installing || !context.packageManager.canRequestPackageInstalls()) return
            UpdateState.installing = true
            UpdateState.worker.execute { commit(context, ready) }
        }

        // On the worker thread.
        private fun commit(context: Context, ready: Ready) {
            val installer = context.packageManager.packageInstaller
            val params = PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL).apply {
                setAppPackageName(context.packageName)
                setRequireUserAction(PackageInstaller.SessionParams.USER_ACTION_NOT_REQUIRED)
                setSize(ready.file.length())
            }
            var sessionId = -1
            try {
                sessionId = installer.createSession(params)
                installer.openSession(sessionId).use { session ->
                    session.openWrite("money.apk", 0, ready.file.length()).use { out ->
                        ready.file.inputStream().use { it.copyTo(out) }
                        session.fsync(out)
                    }
                    val result = Intent(context, InstallReceiver::class.java)
                    // Mutable, so the installer can add its status; explicit, so only ours gets it.
                    val pending = PendingIntent.getBroadcast(
                        context,
                        sessionId,
                        result,
                        PendingIntent.FLAG_MUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
                    )
                    session.commit(pending.intentSender)
                }
            } catch (error: Exception) {
                Log.w(TAG, "install failed for ${ready.versionCode}: ${error.javaClass.simpleName}")
                if (sessionId != -1) installer.abandonSession(sessionId)
                UpdateState.main.post {
                    UpdateState.installing = false
                    report(context, "install", ready.versionCode)
                }
            }
        }

        /** On the main thread: the installer's answer, from [InstallReceiver]. */
        fun onInstallResult(context: Context, status: Int, confirmation: Intent?) {
            when (status) {
                PackageInstaller.STATUS_PENDING_USER_ACTION -> {
                    // Asked the next time the app is in front, never over another app.
                    UpdateState.pendingConfirmation = confirmation
                }
                PackageInstaller.STATUS_SUCCESS -> Unit // the process is about to be replaced
                else -> {
                    val ready = UpdateState.ready
                    UpdateState.installing = false
                    UpdateState.ready = null
                    ready?.file?.delete()
                    // Declining the prompt is a choice, not a failure; the next check asks again.
                    Log.w(TAG, "install ended for ${ready?.versionCode ?: 0}: status $status")
                    if (status != PackageInstaller.STATUS_FAILURE_ABORTED) {
                        report(context, "install", ready?.versionCode ?: 0)
                    }
                }
            }
        }

        /** On the main thread: a short message, once per step and version in a process. */
        fun report(context: Context, step: String, versionCode: Int) {
            if (!UpdateState.reported.add("$step:$versionCode")) return
            Toast.makeText(context, context.getString(R.string.update_failed, step), Toast.LENGTH_LONG).show()
        }
    }
}
