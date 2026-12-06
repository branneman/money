package io.github.branneman.money

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class WebTest {
    private val base = "https://app.example.org"

    @Test
    fun `the base URL's own origin is ours, whatever the path or hash`() {
        assertTrue(isOwnOrigin(base, "https://app.example.org/"))
        assertTrue(isOwnOrigin(base, "https://app.example.org/rules#rule-1"))
        assertTrue(isOwnOrigin(base, "https://app.example.org/transactions?x=1"))
    }

    @Test
    fun `the scheme and host are compared without case, and 443 is https's own port`() {
        assertTrue(isOwnOrigin(base, "HTTPS://APP.EXAMPLE.ORG/inbox"))
        assertTrue(isOwnOrigin(base, "https://app.example.org:443/"))
    }

    @Test
    fun `another scheme, port or host is not ours`() {
        for (url in listOf(
            "http://app.example.org/",
            "https://app.example.org:8443/",
            "https://other.example.org/",
            "https://example.org/",
            "https://app.example.org.evil.test/",
        )) {
            assertFalse(url, isOwnOrigin(base, url))
        }
    }

    @Test
    fun `a URL with userinfo is not ours, even on our host`() {
        assertFalse(isOwnOrigin(base, "https://user@app.example.org/"))
        assertFalse(isOwnOrigin(base, "https://user:secret@app.example.org/"))
    }

    @Test
    fun `schemes without our origin are not ours`() {
        for (url in listOf(
            "intent://x#Intent;end",
            "mailto:a@example.org",
            "javascript:alert(1)",
            "about:blank",
            "data:text/html,x",
            "file:///etc/hosts",
            "not a url",
            "",
        )) {
            assertFalse(url, isOwnOrigin(base, url))
        }
    }

    @Test
    fun `the debug origin is localhost on its port, and nothing else`() {
        val debug = "http://localhost:8080"
        assertTrue(isOwnOrigin(debug, "http://localhost:8080/rules"))
        assertFalse(isOwnOrigin(debug, "http://localhost:8081/"))
        assertFalse(isOwnOrigin(debug, "http://localhost/"))
        assertFalse(isOwnOrigin(debug, "http://127.0.0.1:8080/"))
        assertFalse(isOwnOrigin(debug, "https://localhost:8080/"))
    }
}
