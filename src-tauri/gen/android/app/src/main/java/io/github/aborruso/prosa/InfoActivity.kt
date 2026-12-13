package io.github.aborruso.prosa

import android.app.DownloadManager
import android.content.ActivityNotFoundException
import android.content.BroadcastReceiver
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.res.ColorStateList
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Environment
import android.text.SpannableString
import android.text.Spanned
import android.text.format.Formatter
import android.text.style.ForegroundColorSpan
import android.text.style.TypefaceSpan
import android.util.TypedValue
import android.view.Gravity
import android.view.View
import android.view.ViewGroup.LayoutParams.MATCH_PARENT
import android.view.ViewGroup.LayoutParams.WRAP_CONTENT
import android.widget.ImageButton
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import androidx.activity.enableEdgeToEdge
import androidx.appcompat.app.AppCompatActivity
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import com.google.android.material.dialog.MaterialAlertDialogBuilder
import com.google.android.material.snackbar.Snackbar
import org.json.JSONArray
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.Executors

private const val EXTRA_LIST = "list" // "fonts" or "all": a list of licences
private const val EXTRA_FILE = "file" // one licence text, from assets/licenses
private const val EXTRA_TITLE = "title"
private const val STATE_UPDATE = "update" // the download of a new version, kept when the screen is made again

/** "About Prosa", the list of licences and each licence text, all in one screen with the bar's theme. */
class InfoActivity : AppCompatActivity() {
    private lateinit var content: LinearLayout
    private lateinit var footer: LinearLayout // below the scrolling content, always visible
    private val io = Executors.newSingleThreadExecutor()
    private var update = -1L // the download of a new version of Prosa, while it runs
    private var updateStatus: TextView? = null
    private val downloadDone = object : BroadcastReceiver() {
        override fun onReceive(context: Context, intent: Intent) {
            if (intent.getLongExtra(DownloadManager.EXTRA_DOWNLOAD_ID, -1) == update) downloadEnded()
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        enableEdgeToEdge()
        super.onCreate(savedInstanceState)
        content = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(20), 0, dp(20), dp(24))
        }
        val scroll = ScrollView(this).apply { addView(content, MATCH_PARENT, WRAP_CONTENT) }
        footer = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(20), 0, dp(20), 0)
        }
        val screen = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setBackgroundColor(getColor(R.color.bar))
            addView(scroll, LinearLayout.LayoutParams(MATCH_PARENT, 0, 1f))
            addView(footer, MATCH_PARENT, WRAP_CONTENT)
        }
        ViewCompat.setOnApplyWindowInsetsListener(screen) { v, insets ->
            val bars = insets.getInsets(WindowInsetsCompat.Type.systemBars())
            v.setPadding(bars.left, bars.top, bars.right, bars.bottom)
            WindowInsetsCompat.CONSUMED
        }
        setContentView(screen)
        update = savedInstanceState?.getLong(STATE_UPDATE, -1L) ?: -1L

        val file = intent.getStringExtra(EXTRA_FILE)
        val list = intent.getStringExtra(EXTRA_LIST)
        when {
            file != null -> showLicence(intent.getStringExtra(EXTRA_TITLE) ?: "", file)
            list != null -> showList(list)
            else -> showAbout()
        }
    }

    private fun dp(value: Int) = (value * resources.displayMetrics.density).toInt()

    private fun literata(weight: Int, opsz: Int): Typeface =
        Typeface.Builder(assets, "fonts/Literata.ttf").setFontVariationSettings("'wght' $weight, 'opsz' $opsz").build()

    private fun atkinson(weight: Int): Typeface =
        Typeface.Builder(assets, "fonts/AtkinsonHyperlegibleNext.ttf").setFontVariationSettings("'wght' $weight").build()

    private fun header(label: String) {
        val back = ImageButton(this).apply {
            setImageResource(R.drawable.ic_arrow_back)
            imageTintList = ColorStateList.valueOf(getColor(R.color.text))
            val ripple = TypedValue()
            theme.resolveAttribute(android.R.attr.selectableItemBackgroundBorderless, ripple, true)
            setBackgroundResource(ripple.resourceId)
            contentDescription = getString(R.string.back)
            setOnClickListener { finish() }
        }
        val title = TextView(this).apply {
            text = label
            textSize = 16f
            setTextColor(getColor(R.color.textMuted))
            setPaddingRelative(dp(4), 0, 0, 0)
            ViewCompat.setAccessibilityHeading(this, true)
        }
        content.addView(LinearLayout(this).apply {
            gravity = Gravity.CENTER_VERTICAL
            setPaddingRelative(0, dp(8), 0, dp(8))
            addView(back, dp(48), dp(48))
            addView(title, WRAP_CONTENT, WRAP_CONTENT)
        }, LinearLayout.LayoutParams(MATCH_PARENT, WRAP_CONTENT).apply { marginStart = -dp(12) })
    }

    private fun showAbout() {
        header(getString(R.string.about_label))
        // The wordmark: a high quote in the accent colour, then "Prosa" in Literata 600. Text, not an image.
        val mark = SpannableString("“Prosa")
        mark.setSpan(ForegroundColorSpan(getColor(R.color.accent)), 0, 1, Spanned.SPAN_EXCLUSIVE_EXCLUSIVE)
        content.addView(TextView(this).apply {
            text = mark
            contentDescription = "Prosa"
            typeface = literata(600, 72)
            textSize = 44f
            letterSpacing = -0.02f
            includeFontPadding = false
            setTextColor(getColor(R.color.text))
            setPadding(0, dp(16), 0, dp(8))
            ViewCompat.setAccessibilityHeading(this, true)
        })
        val version = packageManager.getPackageInfo(packageName, 0).versionName ?: ""
        val tagline = TextView(this).apply {
            text = getString(R.string.tagline_version, version)
            textSize = 15f
            setTextColor(getColor(R.color.textMuted))
        }
        content.addView(tagline)
        // Below the version, a row as the signature: "Check for updates" on the left, a round button with the circular
        // arrow on the right; the whole row is the target. Only on request, and not where a store does the updates
        // (issue #325). The answer goes in a line below.
        if (installer() !in STORES) {
            val status = TextView(this).apply {
                textSize = 14f
                setTextColor(getColor(R.color.textMuted))
                accessibilityLiveRegion = View.ACCESSIBILITY_LIVE_REGION_POLITE
                visibility = View.GONE
            }
            val icon = ImageView(this).apply {
                setImageResource(R.drawable.ic_refresh)
                imageTintList = ColorStateList.valueOf(getColor(R.color.text))
                scaleType = ImageView.ScaleType.CENTER
                background = GradientDrawable().apply { shape = GradientDrawable.OVAL; setColor(getColor(R.color.pill)) }
                importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO
            }
            val ripple = TypedValue()
            theme.resolveAttribute(android.R.attr.selectableItemBackground, ripple, true)
            val check = LinearLayout(this).apply {
                gravity = Gravity.CENTER_VERTICAL
                setPadding(0, dp(12), 0, dp(4))
                setBackgroundResource(ripple.resourceId)
                addView(TextView(this@InfoActivity).apply {
                    setText(R.string.about_updates)
                    textSize = 16f
                    setTextColor(getColor(R.color.text))
                }, LinearLayout.LayoutParams(0, WRAP_CONTENT, 1f))
                addView(icon, dp(48), dp(48))
            }
            check.setOnClickListener { checkForUpdates(check, status, version) }
            content.addView(check)
            content.addView(status)
            if (update != -1L) updateStatus = status.apply { setText(R.string.update_downloading); visibility = View.VISIBLE }
        }
        val body = literata(400, 18)
        for (paragraph in listOf(R.string.about_reading, R.string.about_original, R.string.about_limits, R.string.about_private)) {
            content.addView(TextView(this).apply {
                setText(paragraph)
                typeface = body
                textSize = 18f
                lineHeight = TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_SP, 18f * 1.55f, resources.displayMetrics).toInt()
                setTextColor(getColor(R.color.text))
            }, LinearLayout.LayoutParams(MATCH_PARENT, WRAP_CONTENT).apply { topMargin = dp(20) })
        }
        content.addView(View(this), LinearLayout.LayoutParams(MATCH_PARENT, dp(16)))
        // The user guide, in Prosa itself (issue #135).
        row(getString(R.string.about_guide), null) {
            startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(getString(R.string.guide_url)), this, MainActivity::class.java))
        }
        row(getString(R.string.about_privacy), null) {
            startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(getString(R.string.privacy_url)), this, MainActivity::class.java))
        }
        row(getString(R.string.about_fonts), null) { startActivity(Intent(this, InfoActivity::class.java).putExtra(EXTRA_LIST, "fonts")) }
        row(getString(R.string.about_licenses), null) { startActivity(Intent(this, InfoActivity::class.java).putExtra(EXTRA_LIST, "all")) }
        signature(version)
    }

    override fun onStart() {
        super.onStart()
        registerReceiver(downloadDone, IntentFilter(DownloadManager.ACTION_DOWNLOAD_COMPLETE), RECEIVER_EXPORTED)
        downloadEnded() // it may have ended while the screen was away
    }

    override fun onSaveInstanceState(outState: Bundle) {
        super.onSaveInstanceState(outState)
        outState.putLong(STATE_UPDATE, update)
    }

    /** Complete or failed, as the download manager says; still running, nothing to say yet. */
    private fun downloadEnded() {
        if (update == -1L) return
        val manager = getSystemService(DOWNLOAD_SERVICE) as DownloadManager
        val status = manager.query(DownloadManager.Query().setFilterById(update)).use { row ->
            if (row.moveToFirst()) row.getInt(row.getColumnIndexOrThrow(DownloadManager.COLUMN_STATUS)) else null
        }
        val done = downloadResult(status) ?: return
        update = -1L
        if (done) updateDownloaded() else updateStatus?.setText(R.string.update_download_failed)
    }

    override fun onStop() {
        unregisterReceiver(downloadDone)
        super.onStop()
    }

    override fun onDestroy() {
        io.shutdownNow()
        super.onDestroy()
    }

    /**
     * Opened from the download's notification, the APK would not install on Android 10-13: the installer checks a
     * permission Prosa does not ask for on the app that downloaded it (#328). So no notification when it is complete:
     * Downloads, in the Files app, opens it, and Android asks there to confirm the installation.
     */
    private fun updateDownloaded() {
        val status = updateStatus ?: return
        status.setText(R.string.update_downloaded)
        Snackbar.make(status, R.string.update_downloaded, Snackbar.LENGTH_INDEFINITE)
            .setBackgroundTint(getColor(R.color.text)).setTextColor(getColor(R.color.bar)).setActionTextColor(getColor(R.color.bar))
            .setAction(R.string.downloads_folder) {
                try {
                    startActivity(Intent(DownloadManager.ACTION_VIEW_DOWNLOADS))
                } catch (e: ActivityNotFoundException) {
                    status.setText(R.string.no_app_for_file)
                }
            }.show()
    }

    private fun installer(): String? = runCatching {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) packageManager.getInstallSourceInfo(packageName).installingPackageName
        else @Suppress("DEPRECATION") packageManager.getInstallerPackageName(packageName)
    }.getOrNull()

    private class Release(val tag: String, val apk: String?, val size: Long, val notes: String?)

    /** Asks GitHub for the latest release; any failure, or an answer not as expected, throws. */
    private fun latestRelease(): Release {
        val connection = URL(LATEST_RELEASE).openConnection() as HttpURLConnection
        connection.connectTimeout = 15_000
        connection.readTimeout = 15_000
        connection.setRequestProperty("Accept", "application/vnd.github+json")
        connection.setRequestProperty("User-Agent", "Prosa") // not Android's default, which names the phone's model
        val json = try {
            check(connection.responseCode == 200)
            JSONObject(connection.inputStream.bufferedReader().use { it.readText() })
        } finally {
            connection.disconnect()
        }
        check(!json.optBoolean("draft") && !json.optBoolean("prerelease"))
        val assets = json.getJSONArray("assets")
        val apk = (0 until assets.length()).map { assets.getJSONObject(it) }
            .firstOrNull { isReleaseApk(it.optString("browser_download_url")) }
        val notes = json.optString("html_url").takeIf { it.startsWith("https://github.com/ondata/prosa/releases/") }
        return Release(json.getString("tag_name"), apk?.getString("browser_download_url"), apk?.optLong("size") ?: 0, notes)
    }

    /** The answer goes in the line below the version: up to date, failed, or a new version, which is offered. */
    private fun checkForUpdates(button: View, status: TextView, installed: String) {
        status.visibility = View.VISIBLE
        status.setText(R.string.update_checking)
        button.isEnabled = false
        io.execute {
            val release = runCatching { latestRelease() }.getOrNull()
            runOnUiThread {
                if (isDestroyed) return@runOnUiThread
                button.isEnabled = true
                val newer = release?.let { isNewer(it.tag, installed) }
                when {
                    release == null || newer == null -> status.setText(R.string.update_failed)
                    !newer -> status.text = getString(R.string.update_none, installed)
                    release.apk == null -> status.setText(R.string.update_failed)
                    else -> {
                        // isNewer read the tag as numbers only: it is safe in a file name.
                        val version = release.tag.removePrefix("v")
                        status.text = getString(R.string.update_found, version)
                        offer(version, release.apk, release.size, release.notes, status)
                    }
                }
            }
        }
    }

    private fun offer(version: String, apk: String, size: Long, notes: String?, status: TextView) {
        MaterialAlertDialogBuilder(this)
            .setTitle(getString(R.string.update_title, version))
            .setMessage(getString(R.string.update_message, Formatter.formatShortFileSize(this, size)))
            .setPositiveButton(R.string.download) { _, _ ->
                val name = "Prosa-$version.apk"
                val request = DownloadManager.Request(Uri.parse(apk))
                    .setMimeType("application/vnd.android.package-archive")
                    .setTitle(name)
                    .setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE)
                    .setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, name)
                update = (getSystemService(DOWNLOAD_SERVICE) as DownloadManager).enqueue(request)
                updateStatus = status
                status.setText(R.string.update_downloading)
            }
            .setNegativeButton(R.string.not_now, null)
            .apply {
                if (notes != null) setNeutralButton(R.string.update_whats_new) { _, _ ->
                    startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(notes), this@InfoActivity, MainActivity::class.java))
                }
            }
            .show()
    }

    /** "An idea by Andrea Borruso", with a round button that writes to the author: a footer that stays while the rest scrolls. */
    private fun signature(version: String) {
        val by = getString(R.string.signature_by)
        val line = SpannableString("$by Andrea Borruso")
        line.setSpan(ForegroundColorSpan(getColor(R.color.textMuted)), 0, by.length, Spanned.SPAN_EXCLUSIVE_EXCLUSIVE)
        line.setSpan(TypefaceSpan(atkinson(600)), by.length + 1, line.length, Spanned.SPAN_EXCLUSIVE_EXCLUSIVE)
        val text = TextView(this).apply {
            this.text = line
            typeface = atkinson(400)
            textSize = 15f
            setTextColor(getColor(R.color.text))
        }
        val mail = ImageButton(this).apply {
            setImageResource(R.drawable.ic_mail)
            imageTintList = ColorStateList.valueOf(getColor(R.color.text))
            background = GradientDrawable().apply { shape = GradientDrawable.OVAL; setColor(getColor(R.color.pill)) }
            contentDescription = getString(R.string.write_to)
            setOnClickListener { writeToAuthor(this, version) }
        }
        footer.addView(View(this).apply { setBackgroundColor(getColor(R.color.border)) }, LinearLayout.LayoutParams(MATCH_PARENT, dp(1)))
        footer.addView(LinearLayout(this).apply {
            gravity = Gravity.CENTER_VERTICAL
            setPadding(dp(8), dp(16), dp(8), dp(16))
            addView(text, LinearLayout.LayoutParams(0, WRAP_CONTENT, 1f))
            addView(mail, dp(48), dp(48))
        })
    }

    private fun writeToAuthor(anchor: View, version: String) {
        val address = "aborruso+prosa@gmail.com"
        // "+" is valid in a mailto: URI and stays as it is.
        val mail = Intent(Intent.ACTION_SENDTO, Uri.parse("mailto:$address")).putExtra(Intent.EXTRA_SUBJECT, "Prosa $version")
        try {
            startActivity(Intent.createChooser(mail, null))
        } catch (e: ActivityNotFoundException) {
            Snackbar.make(anchor, address, Snackbar.LENGTH_LONG)
                .setBackgroundTint(getColor(R.color.text)).setTextColor(getColor(R.color.bar)).setActionTextColor(getColor(R.color.bar))
                .setAction(R.string.copy) {
                (getSystemService(CLIPBOARD_SERVICE) as ClipboardManager).setPrimaryClip(ClipData.newPlainText("email", address))
            }.show()
        }
    }

    /** Licences as listed in assets/licenses/index.json, written at build time from each component's files. */
    private fun showList(which: String) {
        header(getString(if (which == "fonts") R.string.about_fonts else R.string.about_licenses))
        val entries = JSONArray(assets.open("licenses/index.json").bufferedReader().use { it.readText() })
        for (i in 0 until entries.length()) {
            val entry = entries.getJSONObject(i)
            val license = entry.getString("license")
            if (which == "fonts" && !license.startsWith("OFL")) continue
            val name = entry.getString("name")
            row(name, license) {
                startActivity(Intent(this, InfoActivity::class.java).putExtra(EXTRA_FILE, entry.getString("file")).putExtra(EXTRA_TITLE, name))
            }
        }
        divider()
    }

    private fun showLicence(title: String, file: String) {
        header(title)
        content.addView(TextView(this).apply {
            text = assets.open("licenses/$file").bufferedReader().use { it.readText() }
            textSize = 13f
            typeface = Typeface.MONOSPACE
            setTextColor(getColor(R.color.text))
            setTextIsSelectable(true)
        })
    }

    private fun divider() {
        content.addView(View(this).apply { setBackgroundColor(getColor(R.color.border)) }, LinearLayout.LayoutParams(MATCH_PARENT, dp(1)))
    }

    /** A 52dp row (taller when it has a second line), with a line above it. */
    private fun row(label: String, detail: String?, onClick: () -> Unit) {
        divider()
        val ripple = TypedValue()
        theme.resolveAttribute(android.R.attr.selectableItemBackground, ripple, true)
        content.addView(LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER_VERTICAL
            minimumHeight = dp(52)
            setPadding(0, dp(8), 0, dp(8))
            setBackgroundResource(ripple.resourceId)
            isClickable = true
            setOnClickListener { onClick() }
            addView(TextView(this@InfoActivity).apply {
                text = label
                textSize = 16f
                setTextColor(getColor(R.color.text))
            })
            if (detail != null) addView(TextView(this@InfoActivity).apply {
                text = detail
                textSize = 14f
                setTextColor(getColor(R.color.textMuted))
            })
        }, LinearLayout.LayoutParams(MATCH_PARENT, WRAP_CONTENT))
    }
}
