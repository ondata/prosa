package io.github.aborruso.prosa

import android.content.Context
import android.net.Uri
import androidx.appcompat.app.AppCompatDelegate
import org.json.JSONObject

const val SIZE_MIN = 16
const val SIZE_MAX = 24

/** The site a URL belongs to, for its preferred view and app choices: its host without "www.". */
fun siteOf(url: String): String? = Uri.parse(url).host?.removePrefix("www.")

/** Text appearance and per-site reading choices, kept in SharedPreferences. */
class Prefs(context: Context) {
    private val store = context.getSharedPreferences("prosa", Context.MODE_PRIVATE)

    init {
        // "Always open in reading" (up to 0.3.0) became the preferred view "reading".
        store.getStringSet("alwaysReader", null)?.let { sites ->
            store.edit().apply { sites.forEach { putString("view:$it", Mode.READER.name) } }.remove("alwaysReader").apply()
        }
    }

    var size: Int
        get() = store.getInt("size", 19)
        set(value) = store.edit().putInt("size", value.coerceIn(SIZE_MIN, SIZE_MAX)).apply()

    /** "literata" or "atkinson". */
    var font: String
        get() = store.getString("font", "literata")!!
        set(value) = store.edit().putString("font", value).apply()

    /** "system", "light" or "dark", for the whole app. */
    var theme: String
        get() = store.getString("theme", "system")!!
        set(value) { store.edit().putString("theme", value).apply(); applyTheme() }

    /** The reading view shows the article's images: one choice for every site, off by default (issue #189). */
    var showImages: Boolean
        get() = store.getBoolean("images", false)
        set(value) = store.edit().putBoolean("images", value).apply()

    /** How fast "Read aloud" reads: one of [SPEEDS]. */
    var voiceSpeed: Float
        get() = store.getFloat("voiceSpeed", 1f)
        set(value) = store.edit().putFloat("voiceSpeed", value).apply()

    /** Where "Save as Markdown" writes: the folder chosen with the system's picker (a document tree URI), or null. */
    var markdownFolder: String?
        get() = store.getString("markdownFolder", null)
        set(value) = store.edit().apply { if (value == null) remove("markdownFolder") else putString("markdownFolder", value) }.apply()

    /** Last quote card format: "square", "post" or "story". */
    var cardFormat: String
        get() = store.getString("cardFormat", "square")!!
        set(value) = store.edit().putString("cardFormat", value).apply()

    /** The message about choosing an autofill service has been shown (issue #156). */
    var autofillSuggested: Boolean
        get() = store.getBoolean("autofillHint", false)
        set(value) = store.edit().putBoolean("autofillHint", value).apply()

    /** Last quote card theme: "dark", "light" or "accent"; null until one is chosen. */
    var cardTheme: String?
        get() = store.getString("cardTheme", null)
        set(value) = store.edit().putString("cardTheme", value).apply()

    fun applyTheme() = AppCompatDelegate.setDefaultNightMode(
        when (theme) {
            "light" -> AppCompatDelegate.MODE_NIGHT_NO
            "dark" -> AppCompatDelegate.MODE_NIGHT_YES
            else -> AppCompatDelegate.MODE_NIGHT_FOLLOW_SYSTEM
        }
    )

    /** The view the user chose for a URL's site, or null for none. */
    fun preferredView(url: String): Mode? =
        siteOf(url)?.let { store.getString("view:$it", null) }?.let { name -> Mode.entries.find { it.name == name } }

    fun setPreferredView(url: String, mode: Mode?) {
        val site = siteOf(url) ?: return
        store.edit().apply { if (mode == null) remove("view:$site") else putString("view:$site", mode.name) }.apply()
    }

    /** Every preferred view, site to view, sorted by site. */
    fun preferredViews(): List<Pair<String, Mode>> =
        store.all.mapNotNull { (key, value) ->
            val mode = Mode.entries.find { it.name == value }
            if (key.startsWith("view:") && mode != null) key.removePrefix("view:") to mode else null
        }.sortedBy { it.first }

    fun forgetPreferredView(site: String) = store.edit().remove("view:$site").apply()

    /** For links that have a verified app: "app" (always open it), "read" (always read here), or null (ask). */
    fun appChoice(url: String): String? = siteOf(url)?.let { store.getString("app:$it", null) }

    fun setAppChoice(url: String, choice: String) {
        val site = siteOf(url) ?: return
        store.edit().putString("app:$site", choice).apply()
    }

    /** Every saved choice, site to "app" or "read", sorted by site. */
    fun appChoices(): List<Pair<String, String>> =
        store.all.mapNotNull { (key, value) -> if (key.startsWith("app:") && value is String) key.removePrefix("app:") to value else null }
            .sortedBy { it.first }

    fun forgetAppChoice(site: String) = store.edit().remove("app:$site").apply()

    /** Whether the person allowed ads on a URL's site (issue #191); trackers are blocked anyway. */
    fun adsAllowed(url: String): Boolean = siteOf(url)?.let { store.getBoolean("ads:$it", false) } ?: false

    fun setAdsAllowed(url: String, allowed: Boolean) {
        val site = siteOf(url) ?: return
        store.edit().apply { if (allowed) putBoolean("ads:$site", true) else remove("ads:$site") }.apply()
    }

    /** Every site where ads are allowed, sorted. */
    fun adsAllowedSites(): List<String> = store.all.keys.filter { it.startsWith("ads:") }.map { it.removePrefix("ads:") }.sorted()

    fun forgetAdsAllowed(site: String) = store.edit().remove("ads:$site").apply()

    /** What the reader view needs: lettura.show(article, prefs) and lettura.style(prefs). */
    /** Whether a site may know the location: true or false as answered, null if never asked (issue #159). */
    fun locationAllowed(site: String): Boolean? = store.takeIf { it.contains("location:$site") }?.getBoolean("location:$site", false)

    fun setLocationAllowed(site: String, allowed: Boolean) = store.edit().putBoolean("location:$site", allowed).apply()

    /** Every answer given to sites, so that they ask again. */
    fun forgetSitePermissions() = store.edit().apply { store.all.keys.filter { it.startsWith("location:") }.forEach { remove(it) } }.apply()

    fun json(): String = JSONObject().put("size", size).put("font", font).put("theme", theme).put("images", showImages).toString()
}
