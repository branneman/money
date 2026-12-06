package io.github.branneman.money.update

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.PackageInstaller

/**
 * The installer's answer to a committed session. Not exported: only the PendingIntent this
 * app hands the installer reaches it.
 */
class InstallReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val status = intent.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE)
        val confirmation = intent.getParcelableExtra(Intent.EXTRA_INTENT, Intent::class.java)
        Updates.onInstallResult(context.applicationContext, status, confirmation)
    }
}
