package io.github.branneman.money.update

import org.json.JSONException
import org.json.JSONObject
import java.io.File
import java.io.IOException
import java.io.InputStream
import java.net.URI
import java.net.URISyntaxException
import java.security.MessageDigest

// What self-updating decides, as pure functions over plain values, so the JVM tests can hold
// them to it. Updates.kt does the I/O around them. Nothing here imports Android but org.json,
// which the tests replace with the reference implementation of the same API.

/** The newest release's manifest, a release asset of every release (docs/android.md). */
const val MANIFEST_URL = "https://github.com/branneman/money/releases/latest/download/android-manifest.json"

/** How long after a check the next one is due, at a resume; at a launch one always is. */
const val CHECK_INTERVAL_MILLIS: Long = 4 * 60 * 60 * 1000L

private const val RELEASES_PATH = "/branneman/money/releases/download/"
private val VERSION_NAME = Regex("""[1-9][0-9]*\.(0|[1-9][0-9]?)\.(0|[1-9][0-9]?)""")
private val SHA256 = Regex("""[0-9a-f]{64}""")
private val FIELDS = setOf("versionCode", "versionName", "apkUrl", "sha256")

data class Manifest(val versionCode: Int, val versionName: String, val apkUrl: String, val sha256: String)

class ManifestError(message: String) : Exception(message)

class ChecksumMismatch : Exception("the downloaded APK does not match the manifest's sha256")

/** Reads a manifest, or refuses it as a whole, naming the field that is wrong. */
fun parseManifest(text: String): Manifest {
    val json = try {
        JSONObject(text)
    } catch (_: JSONException) {
        throw ManifestError("the manifest is not a JSON object")
    }
    for (key in json.keys()) {
        if (key !in FIELDS) throw ManifestError("the manifest has an unknown field $key")
    }
    for (field in FIELDS) {
        if (!json.has(field)) throw ManifestError("the manifest has no $field")
    }

    val versionCode = json.get("versionCode")
    if (versionCode !is Int || versionCode <= 0) throw ManifestError("versionCode is not a positive integer")
    val versionName = json.get("versionName")
    if (versionName !is String || !VERSION_NAME.matches(versionName)) throw ManifestError("versionName is not X.Y.Z")
    val apkUrl = json.get("apkUrl")
    if (apkUrl !is String || !isReleaseAsset(apkUrl, versionName)) {
        throw ManifestError("apkUrl is not this repository's APK for version $versionName")
    }
    val sha256 = json.get("sha256")
    if (sha256 !is String || !SHA256.matches(sha256)) throw ManifestError("sha256 is not 64 lowercase hex digits")

    return Manifest(versionCode, versionName, apkUrl, sha256)
}

// https://github.com/branneman/money/releases/download/android-v<name>/money-<name>.apk, exactly.
private fun isReleaseAsset(url: String, versionName: String): Boolean {
    val uri = try {
        URI(url)
    } catch (_: URISyntaxException) {
        return false
    }
    return uri.scheme == "https" && uri.host == "github.com" && uri.rawUserInfo == null && uri.port == -1 &&
        uri.rawQuery == null && uri.rawFragment == null &&
        uri.rawPath == "${RELEASES_PATH}android-v$versionName/money-$versionName.apk"
}

/** Whether the published version is newer than the one running. Equal or lower never is. */
fun isUpdate(manifest: Manifest, installedVersionCode: Int): Boolean = manifest.versionCode > installedVersionCode

/**
 * Whether a check is due: always at a launch, and at a resume once [CHECK_INTERVAL_MILLIS] have
 * passed since the last one. A last check in the future means the clock went back: due.
 */
fun isCheckDue(atLaunch: Boolean, lastCheckMillis: Long?, nowMillis: Long): Boolean =
    atLaunch || lastCheckMillis == null || lastCheckMillis > nowMillis ||
        nowMillis - lastCheckMillis >= CHECK_INTERVAL_MILLIS

/** The SHA-256 of everything the stream holds, in lowercase hex. */
fun sha256Hex(input: InputStream): String {
    val digest = MessageDigest.getInstance("SHA-256")
    val buffer = ByteArray(64 * 1024)
    while (true) {
        val read = input.read(buffer)
        if (read == -1) break
        digest.update(buffer, 0, read)
    }
    return hex(digest.digest())
}

private fun hex(bytes: ByteArray): String = bytes.joinToString("") { "%02x".format(it) }

/**
 * Writes the stream to [dir]/[fileName] only if its SHA-256 is [expectedSha256]. It is
 * written to a `.part` file first and renamed when it matches, so a download that breaks
 * off or does not match leaves nothing behind, and nothing half-written is ever installed.
 */
fun downloadVerified(input: InputStream, dir: File, fileName: String, expectedSha256: String): File {
    val part = File(dir, "$fileName.part")
    val target = File(dir, fileName)
    try {
        val digest = MessageDigest.getInstance("SHA-256")
        part.outputStream().use { out ->
            val buffer = ByteArray(64 * 1024)
            while (true) {
                val read = input.read(buffer)
                if (read == -1) break
                digest.update(buffer, 0, read)
                out.write(buffer, 0, read)
            }
            out.fd.sync()
        }
        if (hex(digest.digest()) != expectedSha256) throw ChecksumMismatch()
        if (!part.renameTo(target)) throw IOException("could not move the download into place")
        return target
    } finally {
        part.delete()
    }
}
