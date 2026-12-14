package io.github.aborruso.prosa

import java.io.InputStream
import java.io.OutputStream
import java.net.URI

/** The most Share image takes: a larger image is refused (#352). */
const val SHARED_IMAGE_MAX = 20L * 1024 * 1024

/** How long a shared image stays in the cache: the app it went to may still be reading it. */
const val SHARED_IMAGE_KEEP_MS = 24 * 60 * 60 * 1000L

/**
 * The address of a long-pressed image, if its items may use it: http or https only. The address comes from the page,
 * untrusted; a data: or blob: image gets no image items (#352).
 */
fun imageAddress(value: String?): String? =
    value?.takeIf { it.startsWith("https://", ignoreCase = true) || it.startsWith("http://", ignoreCase = true) }

/** Where a redirect from [from] leads, resolved against it: only to http(s), else nowhere. */
fun redirectTarget(from: String, location: String?): String? =
    location?.let { runCatching { URI(from).resolve(it.trim()).toString() }.getOrNull() }?.let(::imageAddress)

/** What a site answered may be shared as an image: its type is image/ and it is not said to be larger than the limit. */
fun shareableImage(type: String?, length: Long): Boolean =
    type?.trim()?.lowercase()?.startsWith("image/") == true && length <= SHARED_IMAGE_MAX

/** Copies [input] into [output], and stops as soon as it goes past [max] bytes: true only if all of it fitted. */
fun copyAtMost(input: InputStream, output: OutputStream, max: Long = SHARED_IMAGE_MAX): Boolean {
    val buffer = ByteArray(8192)
    var total = 0L
    while (true) {
        val read = input.read(buffer)
        if (read < 0) return true
        total += read
        if (total > max) return false
        output.write(buffer, 0, read)
    }
}
