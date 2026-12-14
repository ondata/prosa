package io.github.aborruso.prosa

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.ByteArrayInputStream
import java.io.ByteArrayOutputStream

class ImagesTest {
    @Test
    fun onlyHttpAndHttpsImagesGetTheirItems() {
        assertEquals("https://example.org/a.jpg", imageAddress("https://example.org/a.jpg"))
        assertEquals("HTTP://example.org/a.png", imageAddress("HTTP://example.org/a.png"))
        assertNull(imageAddress("data:image/png;base64,iVBORw0KGgo="))
        assertNull(imageAddress("blob:https://example.org/6c1f"))
        assertNull(imageAddress("javascript:alert(1)"))
        assertNull(imageAddress("file:///data/data/io.github.aborruso.prosa/x.png"))
        assertNull(imageAddress("content://io.github.aborruso.prosa.fileprovider/cartoline/x.png"))
        assertNull(imageAddress(""))
        assertNull(imageAddress(null))
    }

    @Test
    fun aRedirectLeadsOnlyToHttpOrHttps() {
        assertEquals("https://example.org/b.jpg", redirectTarget("https://example.org/a/x.jpg", "/b.jpg"))
        assertEquals("https://example.org/a/c.png", redirectTarget("https://example.org/a/x.jpg", "c.png"))
        assertEquals("https://cdn.example.net/x.webp", redirectTarget("https://example.org/x.jpg", " https://cdn.example.net/x.webp "))
        assertNull(redirectTarget("https://example.org/x.jpg", "javascript:alert(1)"))
        assertNull(redirectTarget("https://example.org/x.jpg", "file:///sdcard/x.jpg"))
        assertNull(redirectTarget("https://example.org/x.jpg", null))
    }

    @Test
    fun onlyAnImageNotTooLargeIsShared() {
        assertTrue(shareableImage("image/jpeg", 1_000))
        assertTrue(shareableImage("IMAGE/PNG; charset=binary", -1)) // length unknown: counted while reading
        assertTrue(shareableImage("image/webp", SHARED_IMAGE_MAX))
        assertFalse(shareableImage("image/webp", SHARED_IMAGE_MAX + 1))
        assertFalse(shareableImage("text/html", 1_000))
        assertFalse(shareableImage(null, 1_000))
    }

    @Test
    fun copyingStopsPastTheLimit() {
        val fits = ByteArrayOutputStream()
        assertTrue(copyAtMost(ByteArrayInputStream(ByteArray(10)), fits, 10))
        assertEquals(10, fits.size())
        assertFalse(copyAtMost(ByteArrayInputStream(ByteArray(11)), ByteArrayOutputStream(), 10))
    }
}
