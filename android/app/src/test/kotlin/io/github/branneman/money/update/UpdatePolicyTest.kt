package io.github.branneman.money.update

import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Assert.fail
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import java.io.ByteArrayInputStream
import java.io.File
import java.io.IOException
import java.io.InputStream

class UpdatePolicyTest {
    @get:Rule
    val temp = TemporaryFolder()

    private val hash = "a".repeat(64)
    private val apkUrl = "https://github.com/branneman/money/releases/download/android-v1.2.3/money-1.2.3.apk"

    private fun manifest(vararg overrides: Pair<String, Any?>): String {
        val json = JSONObject()
            .put("versionCode", 10203)
            .put("versionName", "1.2.3")
            .put("apkUrl", apkUrl)
            .put("sha256", hash)
        for ((key, value) in overrides) {
            if (value == null) json.remove(key) else json.put(key, value)
        }
        return json.toString()
    }

    private fun refused(text: String, naming: String) {
        try {
            parseManifest(text)
            fail("accepted: $text")
        } catch (error: ManifestError) {
            assertTrue("\"${error.message}\" does not name $naming", error.message!!.contains(naming))
        }
    }

    @Test
    fun `a valid manifest is read`() {
        assertEquals(Manifest(10203, "1.2.3", apkUrl, hash), parseManifest(manifest()))
    }

    @Test
    fun `each missing field is refused by name`() {
        for (field in listOf("versionCode", "versionName", "apkUrl", "sha256")) {
            refused(manifest(field to null), field)
        }
    }

    @Test
    fun `an extra field is refused by name`() {
        refused(manifest("x" to 1), "x")
    }

    @Test
    fun `a versionCode that is not a positive integer is refused`() {
        for (value in listOf<Any>(0, -1, 1.5, "10203", 10_000_000_000L)) {
            refused(manifest("versionCode" to value), "versionCode")
        }
    }

    @Test
    fun `a versionName that is not X Y Z is refused`() {
        for (value in listOf("1.2", "1.2.3-rc1", "01.2.3", "")) {
            refused(manifest("versionName" to value), "versionName")
        }
    }

    @Test
    fun `an apkUrl anywhere but this repository's releases is refused`() {
        val path = "/branneman/money/releases/download/android-v1.2.3/money-1.2.3.apk"
        for (value in listOf(
            "http://github.com$path",
            "https://example.org$path",
            "https://github.com.example.org$path",
            "https://user@github.com$path",
            "https://github.com:8443$path",
            "https://github.com$path?x=1",
            "https://github.com/someone/money/releases/download/android-v1.2.3/money-1.2.3.apk",
            "https://github.com/branneman/money/raw/android-v1.2.3/money-1.2.3.apk",
            "not a url",
        )) {
            refused(manifest("apkUrl" to value), "apkUrl")
        }
    }

    @Test
    fun `an apkUrl for another version than versionName is refused`() {
        refused(
            manifest("apkUrl" to "https://github.com/branneman/money/releases/download/android-v1.2.4/money-1.2.3.apk"),
            "apkUrl",
        )
        refused(
            manifest("apkUrl" to "https://github.com/branneman/money/releases/download/android-v1.2.3/money-1.2.4.apk"),
            "apkUrl",
        )
    }

    @Test
    fun `a sha256 that is not 64 lowercase hex digits is refused`() {
        for (value in listOf("a".repeat(63), "A".repeat(64), "g".repeat(64), "a".repeat(65))) {
            refused(manifest("sha256" to value), "sha256")
        }
    }

    @Test
    fun `text that is not a JSON object is refused`() {
        for (text in listOf("[]", "", "{", "null", "\"x\"")) {
            refused(text, "JSON object")
        }
    }

    @Test
    fun `only a higher versionCode is an update`() {
        val published = Manifest(10203, "1.2.3", apkUrl, hash)
        assertTrue(isUpdate(published, installedVersionCode = 10202))
        assertFalse(isUpdate(published, installedVersionCode = 10203))
        assertFalse(isUpdate(published, installedVersionCode = 10204))
    }

    @Test
    fun `at a resume a check is due after four hours, never before, and always when the clock went back`() {
        val now = 1_000_000_000_000L
        assertTrue(isCheckDue(atLaunch = false, lastCheckMillis = null, nowMillis = now))
        assertFalse(isCheckDue(atLaunch = false, lastCheckMillis = now - CHECK_INTERVAL_MILLIS + 1, nowMillis = now))
        assertTrue(isCheckDue(atLaunch = false, lastCheckMillis = now - CHECK_INTERVAL_MILLIS, nowMillis = now))
        assertTrue(isCheckDue(atLaunch = false, lastCheckMillis = now + 60_000, nowMillis = now))
    }

    @Test
    fun `at a launch a check is always due, however recent the last one`() {
        val now = 1_000_000_000_000L
        assertTrue(isCheckDue(atLaunch = true, lastCheckMillis = now - 60_000, nowMillis = now))
        assertTrue(isCheckDue(atLaunch = true, lastCheckMillis = now, nowMillis = now))
        assertTrue(isCheckDue(atLaunch = true, lastCheckMillis = null, nowMillis = now))
    }

    @Test
    fun `sha256Hex is the lowercase hex digest`() {
        assertEquals(
            "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
            sha256Hex(ByteArrayInputStream("abc".toByteArray())),
        )
    }

    private val abcHash = "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"

    @Test
    fun `a download with the right hash is kept, and nothing else is left`() {
        val dir = temp.newFolder()
        val file = downloadVerified(ByteArrayInputStream("abc".toByteArray()), dir, "money-1.2.3.apk", abcHash)
        assertEquals(File(dir, "money-1.2.3.apk"), file)
        assertEquals("abc", file.readText())
        assertEquals(listOf("money-1.2.3.apk"), dir.list()!!.toList())
    }

    @Test
    fun `a download with the wrong hash leaves nothing`() {
        val dir = temp.newFolder()
        try {
            downloadVerified(ByteArrayInputStream("abd".toByteArray()), dir, "money-1.2.3.apk", abcHash)
            fail("kept a file with the wrong hash")
        } catch (_: ChecksumMismatch) {
        }
        assertEquals(emptyList<String>(), dir.list()!!.toList())
    }

    @Test
    fun `a download that breaks off leaves nothing, and its error goes on`() {
        val dir = temp.newFolder()
        val breaking = object : InputStream() {
            var sent = 0
            override fun read(): Int {
                if (sent == 10) throw IOException("connection reset")
                sent++
                return 'x'.code
            }
        }
        try {
            downloadVerified(breaking, dir, "money-1.2.3.apk", abcHash)
            fail("a broken download returned")
        } catch (error: IOException) {
            assertEquals("connection reset", error.message)
        }
        assertEquals(emptyList<String>(), dir.list()!!.toList())
    }

    @Test
    fun `a download replaces an older file of the same name`() {
        val dir = temp.newFolder()
        File(dir, "money-1.2.3.apk").writeText("old")
        val file = downloadVerified(ByteArrayInputStream("abc".toByteArray()), dir, "money-1.2.3.apk", abcHash)
        assertEquals("abc", file.readText())
    }
}
