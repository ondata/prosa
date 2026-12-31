package io.github.aborruso.prosa

import android.animation.ObjectAnimator
import android.animation.ValueAnimator
import android.app.DownloadManager
import android.app.SearchManager
import android.app.assist.AssistContent
import android.content.ActivityNotFoundException
import android.content.BroadcastReceiver
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.ActivityInfo
import android.Manifest
import android.content.pm.PackageManager
import android.content.pm.verify.domain.DomainVerificationManager
import android.content.pm.verify.domain.DomainVerificationUserState
import android.content.res.ColorStateList
import android.content.res.Configuration
import android.graphics.Bitmap
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.graphics.drawable.InsetDrawable
import android.graphics.drawable.LayerDrawable
import android.graphics.Rect
import android.net.ConnectivityManager
import android.net.Network
import android.net.Uri
import android.print.PrintManager
import android.provider.DocumentsContract
import android.provider.MediaStore
import android.provider.Settings
import android.os.Build
import android.os.Bundle
import android.os.Environment
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.text.Html
import android.text.SpannableString
import android.text.Spanned
import android.text.style.ForegroundColorSpan
import android.text.style.TypefaceSpan
import android.util.TypedValue
import android.view.ActionMode
import android.view.Gravity
import android.view.HapticFeedbackConstants
import android.view.KeyEvent
import android.view.MotionEvent
import android.view.Menu
import android.view.MenuItem
import android.view.accessibility.AccessibilityEvent
import android.view.View
import android.view.ViewGroup.LayoutParams.MATCH_PARENT
import android.view.ViewGroup.LayoutParams.WRAP_CONTENT
import android.view.autofill.AutofillManager
import android.view.inputmethod.EditorInfo
import android.view.inputmethod.InputConnection
import android.view.inputmethod.InputMethodManager
import android.webkit.CookieManager
import android.webkit.GeolocationPermissions
import android.webkit.JsPromptResult
import android.webkit.JsResult
import android.webkit.MimeTypeMap
import android.webkit.PermissionRequest
import android.webkit.URLUtil
import android.webkit.ValueCallback
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.ServiceWorkerClient
import android.webkit.ServiceWorkerController
import android.webkit.WebChromeClient
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.EditText
import android.widget.FrameLayout
import android.text.TextUtils
import android.widget.ImageButton
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.TextView
import androidx.activity.OnBackPressedCallback
import androidx.activity.SystemBarStyle
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.core.animation.doOnEnd
import androidx.core.content.FileProvider
import androidx.core.view.ViewCompat
import androidx.core.view.doOnLayout
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import androidx.core.widget.NestedScrollView
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature
import com.google.android.material.bottomsheet.BottomSheetBehavior
import com.google.android.material.bottomsheet.BottomSheetDialog
import com.google.android.material.dialog.MaterialAlertDialogBuilder
import com.google.android.material.snackbar.Snackbar
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.Executors
import kotlin.concurrent.thread

private val GUIDE_PAGES = setOf("https://ondata.github.io/prosa/guide.html", "https://ondata.github.io/prosa/it/guida.html")
private const val EXTRACTION_TIMEOUT_MS = 10_000L
private const val LOADING_RETRY_MS = 500L // the document was still loading when the page reported itself finished
private const val WALL_CHECKS = 10 // one a second after the article is shown
private const val ANSWER_CHECKS = 120 // one a second while a consent wall waits for an answer
private const val EXPLAIN_MS = 5_750 // why reading is unavailable: a long Snackbar (2.75s) plus 3s, time to read two sentences
private const val EMPTY_PAGE_DELAY_MS = 3_000L // pages that build themselves with scripts need a moment
// A page that animates the passage to the next one (@view-transition) is hidden behind the reading view: nobody would
// see it, and the WebView waits 4 seconds for a picture of the page that never comes (issue #460).
private const val SKIP_TRANSITION_SCRIPT = "addEventListener('pageswap', (e) => e.viewTransition?.skipTransition(), { once: true })"
// Nothing to read or look at: no text, no picture, video, drawing or frame.
private const val EMPTY_PAGE_SCRIPT =
    "(function(){var b=document.body;return !b||(!b.innerText.trim()&&!b.querySelector('img,picture,svg,video,canvas,iframe,embed,object'));})()"
private const val READER_ORIGIN = "http://tauri.localhost"
private const val PAGE_TEXT_SCRIPT =
    "({title: document.title, text: document.body ? document.body.innerText : '', lang: document.documentElement.lang})"
// An image opened on its own fits the window, as in Chrome; pinch to zoom stays (#354). Not for SVG, which has no head.
private const val FIT_IMAGE_SCRIPT =
    "(function(){if((document.contentType||'').indexOf('image/')!==0||!document.head||document.getElementById('prosa-fit'))return;" +
    "var s=document.createElement('style');s.id='prosa-fit';" +
    "s.textContent='html,body{height:100%;margin:0}body{display:flex;align-items:center;justify-content:center}" +
    "img{max-width:100%!important;max-height:100%!important;width:auto!important;height:auto!important;object-fit:contain}';" +
    "document.head.appendChild(s);})()"

/** Only http(s) URLs without credentials may reach the site view. */
private fun webUrl(value: String?): String? {
    val uri = Uri.parse(value ?: return null)
    val web = uri.scheme == "http" || uri.scheme == "https"
    return if (web && !uri.host.isNullOrEmpty() && uri.userInfo == null) uri.toString() else null
}

/** Schemes that never leave Prosa: page code, local files, inline data and the browser's own pages. */
private val UNSAFE_SCHEMES = setOf("javascript", "file", "content", "data", "about", "blob")

/** Plain http goes over https, as current browsers do: the app allows no cleartext traffic. */
private fun secure(url: String) = if (url.startsWith("http://", ignoreCase = true)) "https://" + url.substring(7) else url

/** The app Android verified as the owner of this link's site (App Links, Android 12 and later), if any. */
fun Context.verifiedApp(url: String): ActivityInfo? {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) return null
    val host = Uri.parse(url).host ?: return null
    val domains = getSystemService(DomainVerificationManager::class.java)
    val view = Intent(Intent.ACTION_VIEW, Uri.parse(url)).addCategory(Intent.CATEGORY_BROWSABLE)
    return packageManager.queryIntentActivities(view, PackageManager.MATCH_ALL).map { it.activityInfo }.firstOrNull { app ->
        val state = app.packageName.takeIf { it != packageName }?.let { domains.getDomainVerificationUserState(it) }
        state != null && state.isLinkHandlingAllowed && state.hostToStateMap.any { (domain, verified) ->
            verified == DomainVerificationUserState.DOMAIN_STATE_VERIFIED &&
                (domain == host || domain.startsWith("*.") && host.endsWith(domain.substring(1)))
        }
    }
}

private const val STATE_APKS = "apks" // APK downloads not yet told, kept when Android makes the screen again

class MainActivity : TauriActivity() {
    companion object {
        // Outlives the activity, which finishes when it was opened only to pass a link on.
        private val handoff = Handoff(SystemClock::elapsedRealtime)
    }

    private val prefs by lazy { Prefs(this) }
    // The guide's reading view loses its contents list: it opens as the original page, unless the person chose (issue #135).
    private val nav = Navigation { prefs.preferredView(it) ?: (if (it.substringBefore('#') in GUIDE_PAGES) Mode.ORIGINAL else null) }
    private val history by lazy { HistoryDb(this) }
    private val io = Executors.newSingleThreadExecutor() // history reads and writes, never on the main thread
    // An entry tapped in the history opens like a link from another app; a search is redone in the current theme.
    private val historyScreen = registerForActivityResult(ActivityResultContracts.StartActivityForResult()) { result ->
        val url = result.data?.getStringExtra(EXTRA_URL) ?: return@registerForActivityResult
        webUrl(searchQuery(url)?.let { searchUrl(it) } ?: url)?.let { open(it, Origin.EXTERNAL) }
    }
    // A form's "Choose file": the files picked, or the photo or video just taken, go back to the page.
    private var fileChosen: ValueCallback<Array<Uri>>? = null
    private var fullView: View? = null // what a page shows full screen, a photo or a video (issue #232)
    private var fullClosed: WebChromeClient.CustomViewCallback? = null
    private var photo: java.io.File? = null
    /** A site allowed in Prosa waits here while Android asks for Prosa's own location permission. */
    private var locationWaiting: Pair<String, GeolocationPermissions.Callback>? = null
    private val locationPermission = registerForActivityResult(ActivityResultContracts.RequestMultiplePermissions()) { granted ->
        val (origin, callback) = locationWaiting ?: return@registerForActivityResult
        locationWaiting = null
        callback.invoke(origin, granted.values.any { it }, false)
    }

    private val filePicker = registerForActivityResult(ActivityResultContracts.StartActivityForResult()) { result ->
        val data = result.data
        val taken = photo?.takeIf { it.length() > 0 }?.let { FileProvider.getUriForFile(this, "$packageName.fileprovider", it) }
        val picked = if (result.resultCode != RESULT_OK) null
            else data?.clipData?.let { clip -> Array(clip.itemCount) { clip.getItemAt(it).uri } }
                ?: data?.data?.let { arrayOf(it) }
                ?: taken?.let { arrayOf(it) }
        val allowed = picked?.let { uris -> chosenFiles(uris.map { it.toString() }, "$packageName.fileprovider", taken?.toString()) }
        fileChosen?.onReceiveValue(allowed?.takeIf { it.isNotEmpty() }?.map(Uri::parse)?.toTypedArray())
        fileChosen = null
        photo = null
    }
    // "Save as Markdown" (#221): a folder chosen once with the system's picker, which needs no permission and can be a
    // notes vault. Prosa keeps the right to write there across restarts; a note made before the choice waits here.
    // If Android closes Prosa while the picker is open (low memory), the folder is still kept but this note is lost:
    // rare, and saving again writes it.
    private var noteWaiting: Pair<String, String>? = null
    private val folderPicker = registerForActivityResult(ActivityResultContracts.OpenDocumentTree()) { tree ->
        val note = noteWaiting
        noteWaiting = null
        if (tree == null) return@registerForActivityResult
        val flags = Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_GRANT_WRITE_URI_PERMISSION
        if (runCatching { contentResolver.takePersistableUriPermission(tree, flags) }.isFailure) {
            note?.let { Snackbar.make(bar, getString(R.string.save_failed, it.second), EXPLAIN_MS).setAnchorView(bar).show() }
            return@registerForActivityResult
        }
        // One folder at a time: the right to the previous one is given back.
        prefs.markdownFolder?.takeIf { it != tree.toString() }?.let { old -> runCatching { contentResolver.releasePersistableUriPermission(Uri.parse(old), flags) } }
        prefs.markdownFolder = tree.toString()
        note?.let { writeNote(it, tree) }
    }
    private val handler = Handler(Looper.getMainLooper())
    private val downloads = mutableSetOf<Long>() // started from Prosa, not yet complete
    private val apks = mutableSetOf<Long>() // of those, the app files: no notification when complete (#329)
    private val downloadDone = object : BroadcastReceiver() {
        override fun onReceive(context: Context, intent: Intent) {
            val id = intent.getLongExtra(DownloadManager.EXTRA_DOWNLOAD_ID, -1)
            if (downloads.remove(id)) downloadComplete(id)
        }
    }
    private lateinit var site: WebView
    private var autofillWaiting = false
    private lateinit var urlBar: EditText
    private lateinit var toggle: ImageButton
    private lateinit var imagesButton: ImageButton // images on or off in the reading view (issue #189)
    private lateinit var clearButton: ImageButton // × inside the address while typing
    private lateinit var cancelButton: TextView // "Cancel" beside the address while typing
    private lateinit var menu: ImageButton
    private lateinit var findRow: LinearLayout
    private lateinit var findField: EditText
    private lateinit var findCount: TextView
    private val findButtons = mutableListOf<ImageButton>()
    /** The view being searched with Find in page, or null when the find bar is closed. */
    private var finding: WebView? = null
    private lateinit var bar: LinearLayout
    private lateinit var player: LinearLayout // "Read aloud", above the bar while it reads (issue #358)
    private lateinit var playButton: ImageButton
    private lateinit var speedButton: TextView
    private var spokenRevision = -1 // the page being read aloud
    private var spokenAt = -1 // the paragraph marked in the page
    private var toSpoken = false // the page goes back to that paragraph, even if the person scrolled away
    private lateinit var toTop: ImageButton
    private lateinit var progress: View
    private lateinit var line: View
    private var night = 0 // the UI_MODE_NIGHT_* the views are coloured for
    private var sheet: BottomSheetDialog? = null // the ⋮ panel, while open
    private var sheetAppearance = false // it shows "Text appearance"
    private val extractBundle by lazy { assets.open("extract.js").bufferedReader().use { it.readText() } }
    private val extractScript by lazy { "(function(){$extractBundle\nreturn LetturaExtract.extract();})()" }
    private val extractAmpScript by lazy { "(function(){$extractBundle\nreturn LetturaExtract.extract(true);})()" }
    private val wallScript by lazy { "(function(){$extractBundle\nreturn LetturaExtract.wall();})()" }
    private val paywallScript by lazy { "(function(){$extractBundle\nreturn LetturaExtract.paywall();})()" }

    private var reader: WebView? = null
    private var readerReady = false
    private var article: String? = null // JSON of the article extracted for the current revision
    private var pageLoaded = false
    private var awaitingStart = false // a load was requested but its page has not started yet
    private val ampLeft = mutableSetOf<String>() // AMP pages left once for their regular page (issue #283)
    private var extractingRevision = -1
    @Volatile private var loadingPage: String? = null // the site page whose requests are being checked for blocking
    private val blockedTrackers = java.util.concurrent.atomic.AtomicInteger() // Blocked requests of this page (issue #192)
    private val blockedAds = java.util.concurrent.atomic.AtomicInteger()
    private var failedRevision = -1 // the page of this revision did not load: nothing to extract from it
    private var failedBox: androidx.appcompat.app.AlertDialog? = null
    private val readerScroll = HashMap<String, Int>() // reader position (CSS px) of the pages left while reading
    private var goingBack = false // the next page start comes from the Back key
    private var articleScroll = 0 // where the reader view opens the current article
    private var newHistory = false // a link from another app: Back goes through its pages only, then to that app
    private var focusedUrl: String? = null // the article already given the focus, until its page is left (#442)
    private var shownView: PageView? = null // last reader/original view announced to accessibility services
    private var scrollKey = "" // revision and view the back-to-top state belongs to
    private var scrollRun = 0 // px scrolled in the current direction: + down, - up
    private var toTopShown = false
    private var scrollingToTop = false // our own scroll to the top must not bring the button back
    private lateinit var thumb: View // fast scroll handle in reading, on the right edge
    private var thumbShown = false
    private var thumbGrab = -1f // where the finger holds the handle while dragging; -1 when not dragging

    override val handleBackNavigation = false

    // The forced theme must be set before AppCompat fixes the activity's configuration, which happens here.
    override fun attachBaseContext(newBase: Context) {
        Prefs(newBase).applyTheme()
        super.attachBaseContext(newBase)
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        enableEdgeToEdge()
        super.onCreate(savedInstanceState)
        // APKs still downloading when Android closed Prosa: their result is told in onStart (#329).
        savedInstanceState?.getLongArray(STATE_APKS)?.forEach { downloads += it; apks += it }
        night = resources.configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK
        io.execute { history.prune(System.currentTimeMillis()) }

        site = object : WebView(this) {
            override fun onCreateInputConnection(outAttrs: EditorInfo): InputConnection? =
                super.onCreateInputConnection(outAttrs).also {
                    val variation = outAttrs.inputType and android.text.InputType.TYPE_MASK_VARIATION
                    if (variation == android.text.InputType.TYPE_TEXT_VARIATION_WEB_PASSWORD) post { suggestAutofill() }
                }
        }.apply {
            settings.javaScriptEnabled = true
            settings.domStorageEnabled = true
            webViewClient = SiteClient()
            webChromeClient = SiteChrome()
            setDownloadListener { url, agent, disposition, type, _ -> fileReached(url, agent, disposition, type) }
            setOnScrollChangeListener { v, _, y, _, oldY -> onScroll(v, y, oldY) }
            setOnLongClickListener { linkMenu(this) }
        }
        allowZoom(site)
        urlBar = object : EditText(this) {
            // Back while typing gives up the typing, as Cancel does; the keyboard would otherwise take it.
            override fun onKeyPreIme(keyCode: Int, event: KeyEvent): Boolean {
                if (keyCode != KeyEvent.KEYCODE_BACK || !hasFocus()) return super.onKeyPreIme(keyCode, event)
                if (event.action == KeyEvent.ACTION_UP) cancelTyping()
                return true
            }
        }.apply {
            hint = getString(R.string.address_hint)
            isSingleLine = true
            imeOptions = EditorInfo.IME_ACTION_GO
            inputType = android.text.InputType.TYPE_TEXT_VARIATION_URI
            textSize = 16f
            setPaddingRelative(dp(16).toInt(), 0, dp(16).toInt(), 0)
            compoundDrawablePadding = dp(8).toInt()
            setOnEditorActionListener { _, actionId, event ->
                val go = actionId == EditorInfo.IME_ACTION_GO || event?.keyCode == KeyEvent.KEYCODE_ENTER
                if (go) openTyped(text.toString())
                go
            }
            // Full URL, all selected, while editing; the short form otherwise.
            setOnFocusChangeListener { _, hasFocus ->
                background = addressBackground(hasFocus)
                typing(hasFocus)
                if (hasFocus) {
                    // On search results the searched text comes back, ready to be corrected.
                    setCompoundDrawablesRelativeWithIntrinsicBounds(getDrawable(R.drawable.ic_search), null, null, null)
                    setText(searchQuery(nav.url) ?: nav.url ?: "")
                    selectAll()
                    // The new padding of typing() drops the text's layout, and with it the keyboard the tap would open (#332).
                    post { (getSystemService(INPUT_METHOD_SERVICE) as InputMethodManager).showSoftInput(this, 0) }
                } else {
                    showAddress()
                }
            }
        }
        toggle = ImageButton(this).apply {
            setImageResource(R.drawable.ic_reader)
            setOnClickListener {
                // Reading already failed on this page: look again, since its text may have arrived since, and say why if not.
                if (nav.view == PageView.ORIGINAL && nav.mode == Mode.READER) readAgainOrExplain()
                else {
                    // Back in reading, the article is drawn again: at the same paragraph. The original page stays as it is.
                    if (nav.view == PageView.READER) reader?.evaluateJavascript("lettura.keep()", null)
                    nav.switchMode(if (nav.view == PageView.ORIGINAL) Mode.READER else Mode.ORIGINAL)
                    update()
                }
            }
            setOnLongClickListener { togglePreferredView() }
        }

        imagesButton = ImageButton(this).apply {
            setOnClickListener {
                prefs.showImages = !prefs.showImages
                styleImages()
                pushPrefs()
                Snackbar.make(bar, if (prefs.showImages) R.string.images_toast_shown else R.string.images_toast_hidden, Snackbar.LENGTH_SHORT).setAnchorView(bar).show()
            }
        }
        clearButton = ImageButton(this).apply {
            setImageResource(R.drawable.ic_close)
            val ripple = TypedValue()
            theme.resolveAttribute(android.R.attr.selectableItemBackgroundBorderless, ripple, true)
            setBackgroundResource(ripple.resourceId)
            setPadding(dp(14).toInt(), dp(14).toInt(), dp(14).toInt(), dp(14).toInt()) // a 20dp icon in a 48dp target
            scaleType = ImageView.ScaleType.FIT_CENTER
            contentDescription = getString(R.string.clear_text)
            visibility = View.GONE
            setOnClickListener { urlBar.setText("") }
        }
        cancelButton = TextView(this).apply {
            text = getString(R.string.cancel)
            textSize = 16f
            typeface = Typeface.create(Typeface.DEFAULT, 600, false)
            gravity = Gravity.CENTER
            setPadding(dp(8).toInt(), 0, dp(8).toInt(), 0)
            val ripple = TypedValue()
            theme.resolveAttribute(android.R.attr.selectableItemBackground, ripple, true)
            setBackgroundResource(ripple.resourceId)
            visibility = View.GONE
            setOnClickListener { cancelTyping() }
        }

        menu = ImageButton(this).apply {
            setImageResource(R.drawable.ic_more_vert)
            val ripple = TypedValue()
            theme.resolveAttribute(android.R.attr.selectableItemBackgroundBorderless, ripple, true)
            setBackgroundResource(ripple.resourceId)
            contentDescription = getString(R.string.more_options)
            setOnClickListener { showMenu() }
        }

        findField = EditText(this).apply {
            hint = getString(R.string.find_in_page)
            isSingleLine = true
            imeOptions = EditorInfo.IME_ACTION_SEARCH
            textSize = 16f
            setPaddingRelative(dp(16).toInt(), 0, dp(16).toInt(), 0)
            addTextChangedListener(object : android.text.TextWatcher {
                override fun beforeTextChanged(s: CharSequence?, start: Int, count: Int, after: Int) {}
                override fun onTextChanged(s: CharSequence?, start: Int, before: Int, count: Int) {}
                override fun afterTextChanged(s: android.text.Editable?) = find(s.toString())
            })
            // A hardware Enter arrives twice, on press and on release: move only once.
            setOnEditorActionListener { _, actionId, event ->
                (actionId == EditorInfo.IME_ACTION_SEARCH).also { if (it && event?.action != KeyEvent.ACTION_UP) finding?.findNext(true) }
            }
        }
        findCount = TextView(this).apply {
            textSize = 14f
            accessibilityLiveRegion = View.ACCESSIBILITY_LIVE_REGION_POLITE
            setPaddingRelative(dp(8).toInt(), 0, 0, 0)
        }

        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                if (fullView != null) leaveFullScreen()
                else if (urlBar.hasFocus()) cancelTyping()
                else if (finding != null) closeFind()
                else if (site.canGoBack()) {
                    goingBack = true
                    if (site.visibility != View.VISIBLE) site.evaluateJavascript(SKIP_TRANSITION_SCRIPT, null)
                    site.goBack()
                } else {
                    // Finishing would destroy the activity in a live process, which crashes Tauri.
                    moveTaskToBack(true)
                }
            }
        })

        Adblock.load(assets)
        // Service workers fetch outside the WebViewClient: their requests are checked the same way.
        ServiceWorkerController.getInstance().setServiceWorkerClient(object : ServiceWorkerClient() {
            override fun shouldInterceptRequest(request: WebResourceRequest): WebResourceResponse? = blocked(request)
        })

        // The connection is back: the page that did not load, if still on screen, loads again by itself (issue #147).
        getSystemService(ConnectivityManager::class.java).registerDefaultNetworkCallback(object : ConnectivityManager.NetworkCallback() {
            override fun onAvailable(network: Network) {
                runOnUiThread { if (failedRevision == nav.revision) tryAgain() }
            }
        })

        handleIntent(intent)
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        // The ⋮ panel was filled for the page before: a link from another app closes it, as it replaces that page.
        sheet?.dismiss()
        handleIntent(intent)
    }

    // The page on screen, for sharing from the recent apps screen; unanswered, Android picks an old link by itself.
    override fun onProvideAssistContent(outContent: AssistContent) {
        super.onProvideAssistContent(outContent)
        nav.url?.let { outContent.webUri = Uri.parse(it) }
    }

    // Quote card is a system text action, so Android files it under the three dots, often last. In Prosa's own
    // selection menu it moves to the first row: same intent, so the WebView still fills in the selected text.
    // The WebView's Web search moves there too: same id, so the WebView still handles it, and startActivity below
    // keeps the search in Prosa (issue #205). In the reading view, Copy as Markdown comes after them.
    override fun onActionModeStarted(mode: ActionMode) {
        super.onActionModeStarted(mode)
        val menu = mode.menu
        val items = (0 until menu.size()).map { menu.getItem(it) }
        val card = items.firstOrNull { it.intent?.component?.className == CartolinaActivity::class.java.name }
        val search = items.firstOrNull { entryName(it.itemId) == "select_action_menu_web_search" }
        // Not for text selected in the address bar or in Find in page, which open the same kind of menu.
        val reading = nav.view == PageView.READER && visibleView() == reader && !urlBar.hasFocus() && !findField.hasFocus()
        if (card == null && search == null && !reading) return
        val order = if (menu.size() > 1) menu.getItem(1).order else 0
        for (item in listOfNotNull(card, search)) {
            item.isVisible = false
            menu.add(item.groupId, item.itemId, order, item.title).apply {
                intent = item.intent
                setShowAsAction(MenuItem.SHOW_AS_ACTION_ALWAYS)
            }
        }
        if (reading) menu.add(Menu.NONE, Menu.NONE, order, R.string.copy_markdown).setOnMenuItemClickListener {
            copySelection(mode)
            true
        }
        mode.invalidateContentRect()
    }

    /** The selected text of the article as Markdown, on the clipboard. Closing the menu clears the selection: only after. */
    private fun copySelection(mode: ActionMode) {
        val url = nav.url ?: return
        val revision = nav.revision
        reader?.evaluateJavascript("(function(){$extractBundle\nreturn LetturaExtract.selection(${JSONObject.quote(url)});})()") { result ->
            if (nav.revision != revision) return@evaluateJavascript
            copyMarkdown(pageTitle(), jsString(result), R.string.copied_selection, R.string.copy_selection_failed)
            mode.finish()
        }
    }

    /** The name of a resource id, or null: the WebView's menu ids are its own, known only by name. */
    private fun entryName(id: Int) = runCatching { resources.getResourceEntryName(id) }.getOrNull()

    // The WebView's Web search would open the phone's search app: Prosa searches the selected text itself, as from
    // the address bar, in place of the page (issue #205).
    override fun startActivity(intent: Intent, options: Bundle?) {
        if (intent.action == Intent.ACTION_WEB_SEARCH) {
            val url = intent.getStringExtra(SearchManager.QUERY)?.let { searchUrl(it) }?.let { webUrl(it) }
            if (url != null) return open(url, Origin.INTERNAL)
        }
        super.startActivity(intent, options)
    }

    // Tauri creates its WebView (the reader view) before loading the local page.
    override fun onWebViewCreate(webView: WebView) {
        reader = webView
        webView.isVerticalScrollBarEnabled = false // the handle takes its place
        allowZoom(webView)
        webView.setOnScrollChangeListener { v, _, y, _, oldY -> onScroll(v, y, oldY) }
        webView.setOnLongClickListener { linkMenu(webView) }
        if (!WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) return
        WebViewCompat.addWebMessageListener(webView, "letturaNative", setOf(READER_ORIGIN)) { _, message, _, isMainFrame, _ ->
            val data = message.data
            if (!isMainFrame || data == null) return@addWebMessageListener
            if (data == "ready") {
                readerReady = true
                pushPrefs() // also for the start screen, which has no article
                syncReader()
            } else {
                webUrl(data)?.let { open(it, Origin.INTERNAL) } ?: openApp(data)
            }
        }
    }

    /** Pinch zoom everywhere, without the on-screen zoom buttons. */
    private fun allowZoom(view: WebView) {
        view.settings.builtInZoomControls = true
        view.settings.displayZoomControls = false
    }

    // The manifest keeps the activity alive on a font size change (recreating it would lose the page): apply it here.
    override fun onConfigurationChanged(newConfig: Configuration) {
        super.onConfigurationChanged(newConfig)
        val zoom = (newConfig.fontScale * 100).toInt()
        site.settings.textZoom = zoom
        reader?.settings?.textZoom = zoom
        urlBar.textSize = 16f
        // The theme changed (system, or forced from the menu): the activity stays, so its views are recoloured. The theme
        // is read from the resources, not from newConfig: newConfig carries the system's, which a theme forced from the
        // menu overrides, so a rotation looked like a theme change and turned the status bar icons white (#234).
        val mode = resources.configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK
        if (mode != night) {
            night = mode
            recolor()
            sheet?.let { open ->
                val appearance = sheetAppearance
                open.dismiss()
                showMenu(appearance)
            }
        }
    }

    // Tauri hands over its WebView here: wrap it with the URL bar, the toggle and the site view.
    override fun setContentView(view: View?) {
        val control = dp(48).toInt()
        val gap = dp(8).toInt()
        bar = LinearLayout(this).apply {
            gravity = Gravity.CENTER_VERTICAL
            addView(urlBar, LinearLayout.LayoutParams(0, control, 1f))
            addView(clearButton, LinearLayout.LayoutParams(control, control).apply { marginStart = -control })
            addView(cancelButton, LinearLayout.LayoutParams(WRAP_CONTENT, control).apply { marginStart = gap })
            addView(imagesButton, LinearLayout.LayoutParams(control, control).apply { marginStart = gap })
            addView(toggle, LinearLayout.LayoutParams(control, control).apply { marginStart = gap })
            addView(menu, LinearLayout.LayoutParams(control, control).apply { marginStart = gap })
        }
        findRow = LinearLayout(this).apply {
            gravity = Gravity.CENTER_VERTICAL
            visibility = View.GONE
            addView(findField, LinearLayout.LayoutParams(0, control, 1f))
            addView(findCount, LinearLayout.LayoutParams(WRAP_CONTENT, WRAP_CONTENT))
            addView(findButton(R.drawable.ic_keyboard_arrow_up, R.string.previous_result) { finding?.findNext(false) }, LinearLayout.LayoutParams(control, control))
            addView(findButton(R.drawable.ic_keyboard_arrow_down, R.string.next_result) { finding?.findNext(true) }, LinearLayout.LayoutParams(control, control))
            addView(findButton(R.drawable.ic_close, R.string.close_find) { closeFind() }, LinearLayout.LayoutParams(control, control))
        }
        bar.addView(findRow, LinearLayout.LayoutParams(0, control, 1f))
        playButton = findButton(R.drawable.ic_pause, R.string.pause) { ReadAloudService.running?.toggle() }
        speedButton = TextView(this).apply {
            textSize = 16f
            typeface = Typeface.create(Typeface.DEFAULT, 600, false)
            gravity = Gravity.CENTER
            minWidth = control
            setPadding(gap, 0, gap, 0)
            val ripple = TypedValue()
            theme.resolveAttribute(android.R.attr.selectableItemBackground, ripple, true)
            setBackgroundResource(ripple.resourceId)
            setOnClickListener { ReadAloudService.running?.changeSpeed() }
        }
        player = LinearLayout(this).apply {
            gravity = Gravity.CENTER_VERTICAL
            visibility = View.GONE
            setPadding(dp(12).toInt(), dp(4).toInt(), dp(12).toInt(), 0)
            addView(findButton(R.drawable.ic_skip_previous, R.string.previous_paragraph) { toSpoken = true; ReadAloudService.running?.previous() }, LinearLayout.LayoutParams(control, control))
            addView(playButton, LinearLayout.LayoutParams(control, control))
            addView(findButton(R.drawable.ic_skip_next, R.string.next_paragraph) { toSpoken = true; ReadAloudService.running?.next() }, LinearLayout.LayoutParams(control, control))
            addView(View(context), LinearLayout.LayoutParams(0, 0, 1f))
            addView(speedButton, LinearLayout.LayoutParams(WRAP_CONTENT, control))
            addView(findButton(R.drawable.ic_close, R.string.stop_reading) { ReadAloudService.stop() }, LinearLayout.LayoutParams(control, control))
        }
        toTop = ImageButton(this).apply {
            setImageResource(R.drawable.ic_arrow_up)
            elevation = dp(4)
            contentDescription = getString(R.string.back_to_top)
            visibility = View.GONE
            setOnClickListener { scrollToTop() }
        }
        // Reading progress: a 2dp line on the top edge of the bar, scaled from the left.
        progress = View(this).apply {
            pivotX = 0f
            scaleX = 0f
            importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO
        }
        thumb = View(this).apply {
            visibility = View.GONE
            importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO
            setOnTouchListener { _, event -> dragThumb(event) }
            // The right edge is also the system back gesture: the handle keeps its touches.
            addOnLayoutChangeListener { v, _, _, _, _, _, _, _, _ -> v.systemGestureExclusionRects = listOf(Rect(0, 0, v.width, v.height)) }
        }
        val views = FrameLayout(this).apply {
            addView(view, FrameLayout.LayoutParams(MATCH_PARENT, MATCH_PARENT))
            addView(site, FrameLayout.LayoutParams(MATCH_PARENT, MATCH_PARENT))
            addView(toTop, FrameLayout.LayoutParams(control, control, Gravity.BOTTOM or Gravity.END).apply { setMargins(0, 0, dp(16).toInt(), dp(16).toInt()) })
            addView(progress, FrameLayout.LayoutParams(MATCH_PARENT, dp(2).toInt(), Gravity.BOTTOM))
            addView(thumb, FrameLayout.LayoutParams(dp(40).toInt(), dp(64).toInt(), Gravity.TOP or Gravity.END))
            // The article changes height without a scroll too: a new one, images, text size, rotation. The WebView does
            // not say so, but it draws; its height is right after the draw.
            viewTreeObserver.addOnDrawListener { handler.post(::showReadingPlace) }
        }
        line = View(this)
        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            addView(views, LinearLayout.LayoutParams(MATCH_PARENT, 0, 1f))
            addView(line, LinearLayout.LayoutParams(MATCH_PARENT, dp(1).toInt()))
            addView(player, LinearLayout.LayoutParams(MATCH_PARENT, WRAP_CONTENT))
            addView(bar, LinearLayout.LayoutParams(MATCH_PARENT, WRAP_CONTENT))
        }
        // The bottom inset (gesture bar, or keyboard while typing) goes inside the bar, so its colour fills it.
        ViewCompat.setOnApplyWindowInsetsListener(root) { v, insets ->
            val bars = insets.getInsets(WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.ime())
            v.setPadding(bars.left, bars.top, bars.right, 0)
            bar.setPadding(dp(12).toInt(), dp(10).toInt(), dp(12).toInt(), dp(10).toInt() + bars.bottom)
            if (autofillWaiting && insets.isVisible(WindowInsetsCompat.Type.ime())) bar.post { suggestAutofill() }
            WindowInsetsCompat.CONSUMED
        }
        super.setContentView(root)
        recolor()
        update()
    }

    /** Every colour of the bar and its buttons, from the current theme. */
    private fun recolor() {
        // Status bar icons and the strip behind them follow the app's theme, which may differ from the system's.
        val style = SystemBarStyle.auto(Color.TRANSPARENT, Color.TRANSPARENT) { night == Configuration.UI_MODE_NIGHT_YES }
        enableEdgeToEdge(style, style)
        window.decorView.setBackgroundColor(getColor(R.color.bar))
        bar.setBackgroundColor(getColor(R.color.bar))
        line.setBackgroundColor(getColor(R.color.border))
        urlBar.setTextColor(getColor(R.color.text))
        urlBar.setHintTextColor(getColor(R.color.textMuted))
        urlBar.background = addressBackground(urlBar.hasFocus())
        urlBar.compoundDrawableTintList = ColorStateList.valueOf(getColor(R.color.textMuted))
        menu.imageTintList = ColorStateList.valueOf(getColor(R.color.text))
        findField.setTextColor(getColor(R.color.text))
        findField.setHintTextColor(getColor(R.color.textMuted))
        findField.background = addressBackground(true)
        findCount.setTextColor(getColor(R.color.textMuted))
        findButtons.forEach { it.imageTintList = ColorStateList.valueOf(getColor(R.color.text)) }
        clearButton.imageTintList = ColorStateList.valueOf(getColor(R.color.textMuted))
        cancelButton.setTextColor(getColor(R.color.accent))
        player.setBackgroundColor(getColor(R.color.bar))
        speedButton.setTextColor(getColor(R.color.text))
        toTop.imageTintList = ColorStateList.valueOf(getColor(R.color.text))
        toTop.background = GradientDrawable().apply {
            shape = GradientDrawable.OVAL
            setColor(getColor(R.color.pill))
            setStroke(dp(1).toInt(), getColor(R.color.border))
        }
        progress.setBackgroundColor(getColor(R.color.accent))
        // A 8dp pill at the right of a 40dp wide handle: easy to grab, light on the text.
        val pill = GradientDrawable().apply {
            cornerRadius = dp(4)
            setColor(getColor(R.color.textMuted))
        }
        thumb.background = InsetDrawable(pill, dp(28).toInt(), 0, dp(4).toInt(), 0)
        styleToggle()
        if (!urlBar.hasFocus()) showAddress()
    }

    private fun findButton(icon: Int, label: Int, onClick: () -> Unit) = ImageButton(this).apply {
        setImageResource(icon)
        val ripple = TypedValue()
        theme.resolveAttribute(android.R.attr.selectableItemBackgroundBorderless, ripple, true)
        setBackgroundResource(ripple.resourceId)
        contentDescription = getString(label)
        setOnClickListener { onClick() }
    }.also { findButtons += it }

    /** Find in page (issue #162): the bar turns into a search field, with the count and arrows to move between results. */
    private fun openFind() {
        val view = visibleView() ?: return
        finding = view
        view.setFindListener { active, total, _ ->
            if (view == finding && findField.text.isNotEmpty())
                findCount.text = getString(R.string.find_count, if (total == 0) 0 else active + 1, total)
        }
        listOf(urlBar, imagesButton, toggle, menu).forEach { it.visibility = View.GONE }
        findRow.visibility = View.VISIBLE
        findField.requestFocus()
        (getSystemService(INPUT_METHOD_SERVICE) as InputMethodManager).showSoftInput(findField, 0)
    }

    private fun find(text: String) {
        val view = finding ?: return
        if (text.isEmpty()) {
            view.clearMatches()
            findCount.text = ""
        } else view.findAllAsync(text)
    }

    private fun closeFind() {
        val view = finding ?: return
        finding = null
        view.clearMatches()
        view.setFindListener(null)
        findField.setText("")
        findCount.text = ""
        (getSystemService(INPUT_METHOD_SERVICE) as InputMethodManager).hideSoftInputFromWindow(findField.windowToken, 0)
        findRow.visibility = View.GONE
        listOf(urlBar, imagesButton, toggle, menu).forEach { it.visibility = View.VISIBLE }
    }

    /** While typing an address only the field, its × and Cancel stay in the bar (design 8.5). */
    private fun typing(on: Boolean) {
        if (!::bar.isInitialized || finding != null) return
        android.transition.TransitionManager.beginDelayedTransition(bar, android.transition.AutoTransition().setDuration(150))
        listOf(imagesButton, toggle, menu).forEach { it.visibility = if (on) View.GONE else View.VISIBLE }
        listOf(clearButton, cancelButton).forEach { it.visibility = if (on) View.VISIBLE else View.GONE }
        urlBar.setPaddingRelative(px(16), 0, px(if (on) 48 else 16), 0) // room for the ×
    }

    /** Cancel, Back or leaving the field: the previous address and the buttons come back, the keyboard goes. */
    private fun cancelTyping() {
        (getSystemService(INPUT_METHOD_SERVICE) as InputMethodManager).hideSoftInputFromWindow(urlBar.windowToken, 0)
        urlBar.clearFocus()
    }

    /** Pill behind the address; a 2dp accent ring while typing. */
    private fun addressBackground(focused: Boolean) = GradientDrawable().apply {
        cornerRadius = dp(24)
        setColor(getColor(R.color.pill))
        if (focused) setStroke(dp(2).toInt(), getColor(R.color.accent))
    }

    private fun px(value: Int) = dp(value).toInt()

    /** The ⋮ panel from the bottom: the basic menu, or "Text appearance" in its place (never a second panel). */
    private fun showMenu(appearance: Boolean = false) {
        val dialog = BottomSheetDialog(this)
        val box = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(px(20), 0, px(20), px(8))
        }
        // Back on "Text appearance" goes to the basic menu; on the basic menu it closes the panel.
        val back = object : OnBackPressedCallback(false) {
            override fun handleOnBackPressed() = fillMenu(dialog, box, this)
        }
        dialog.onBackPressedDispatcher.addCallback(back)
        if (appearance) fillAppearance(dialog, box, back) else fillMenu(dialog, box, back)
        // On a low screen the actions are taller than the panel: they scroll, with a bar that says so.
        dialog.setContentView((layoutInflater.inflate(R.layout.sheet_scroll, null) as NestedScrollView).apply { addView(box) })
        // Open in full: half open, it hid the last actions. Dragged down, it closes.
        dialog.behavior.state = BottomSheetBehavior.STATE_EXPANDED
        dialog.behavior.skipCollapsed = true
        dialog.setOnDismissListener { if (sheet == dialog) sheet = null }
        sheet = dialog
        dialog.show()
        // On the sheet itself, so the colour also fills the space it leaves for the gesture bar;
        // after its first layout, where the bottom sheet behaviour sets its own background.
        val r = dp(20)
        dialog.findViewById<View>(com.google.android.material.R.id.design_bottom_sheet)?.doOnLayout {
            it.background = GradientDrawable().apply {
                setColor(getColor(R.color.bar))
                cornerRadii = floatArrayOf(r, r, r, r, 0f, 0f, 0f, 0f)
            }
        }
    }

    private fun startPanel(box: LinearLayout, back: OnBackPressedCallback, appearance: Boolean) {
        back.isEnabled = appearance
        sheetAppearance = appearance
        box.removeAllViews()
        val handle = View(this).apply {
            background = GradientDrawable().apply { cornerRadius = dp(2); setColor(getColor(R.color.textMuted)) }
        }
        box.addView(handle, LinearLayout.LayoutParams(px(36), px(4)).apply {
            gravity = Gravity.CENTER_HORIZONTAL
            setMargins(0, px(10), 0, px(10))
        })
    }

    private fun fillMenu(dialog: BottomSheetDialog, box: LinearLayout, back: OnBackPressedCallback) {
        startPanel(box, back, false)
        val url = nav.url
        if (url != null) {
            val domain = siteOf(url) ?: url
            val initial = TextView(this).apply {
                text = domain.take(1).uppercase()
                gravity = Gravity.CENTER
                textSize = 16f
                typeface = Typeface.create(Typeface.DEFAULT, 600, false)
                setTextColor(getColor(R.color.text))
                background = GradientDrawable().apply { shape = GradientDrawable.OVAL; setColor(getColor(R.color.pill)) }
                importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO
            }
            val texts = LinearLayout(this).apply {
                orientation = LinearLayout.VERTICAL
                addView(label(pageTitle(), 16f, R.color.text, 600).apply { maxLines = 1; ellipsize = TextUtils.TruncateAt.END })
                addView(label(domain, 14f, R.color.textMuted))
                addView(label(blockedLine(url), 14f, R.color.textMuted))
            }
            box.addView(LinearLayout(this).apply {
                gravity = Gravity.CENTER_VERTICAL
                setPadding(0, px(4), 0, px(12))
                addView(initial, px(40), px(40))
                addView(texts, LinearLayout.LayoutParams(0, WRAP_CONTENT, 1f).apply { marginStart = px(12) })
            })
            adsSwitch(dialog, box, url)
            divider(box)
        }
        val page = url ?: ""
        action(box, R.drawable.ic_refresh, R.string.reload, url != null) {
            dialog.dismiss()
            nav.reload()
            pageLoaded = false
            awaitingStart = true
            site.reload()
            update()
        }
        action(box, R.drawable.ic_history, R.string.history, true) {
            dialog.dismiss()
            historyScreen.launch(Intent(this, HistoryActivity::class.java))
        }
        action(box, R.drawable.ic_search, R.string.find_in_page, url != null && nav.view != PageView.LOADING) {
            dialog.dismiss()
            openFind()
        }
        action(box, R.drawable.ic_share, R.string.share, url != null) {
            dialog.dismiss()
            startActivity(Intent.createChooser(Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, page), null))
        }
        action(box, R.drawable.ic_volume_up, R.string.read_aloud, nav.view == PageView.READER && article != null) {
            dialog.dismiss()
            readAloud()
        }
        action(box, R.drawable.ic_notes, R.string.share_text, nav.view == PageView.READER && article != null) {
            dialog.dismiss()
            shareText()
        }
        action(box, R.drawable.ic_save, R.string.save_markdown, nav.view == PageView.READER && article != null) {
            dialog.dismiss()
            saveMarkdown()
        }
        action(box, R.drawable.ic_copy, R.string.copy_markdown, nav.view == PageView.READER && article != null) {
            dialog.dismiss()
            articleText { title, text -> copyMarkdown(title, text, R.string.copied_markdown, R.string.copy_failed) }
        }
        action(box, R.drawable.ic_link, R.string.copy_link, url != null) {
            dialog.dismiss()
            (getSystemService(CLIPBOARD_SERVICE) as ClipboardManager).setPrimaryClip(ClipData.newPlainText("link", page))
        }
        action(box, R.drawable.ic_open_in_new, R.string.open_elsewhere, url != null) {
            dialog.dismiss()
            openElsewhere(page)
        }
        action(box, R.drawable.ic_print, R.string.print, url != null && nav.view != PageView.LOADING) {
            dialog.dismiss()
            print()
        }
        divider(box)
        action(box, R.drawable.ic_text_size, R.string.text_appearance, true, R.drawable.ic_chevron_right) {
            fillAppearance(dialog, box, back)
        }
        action(box, R.drawable.ic_info, R.string.about, true) {
            dialog.dismiss()
            startActivity(Intent(this, InfoActivity::class.java))
        }
    }

    /** "Blocked: 12 trackers, 3 ads" for the page on screen; trackers only where ads are allowed. */
    private fun blockedLine(url: String): String {
        val trackers = resources.getQuantityString(R.plurals.blocked_trackers, blockedTrackers.get(), blockedTrackers.get())
        if (prefs.adsAllowed(url)) return getString(R.string.blocked_count_trackers, trackers)
        return getString(R.string.blocked_count, trackers, resources.getQuantityString(R.plurals.blocked_ads, blockedAds.get(), blockedAds.get()))
    }

    /** "Block ads on <site>", on unless the person allowed ads there; a change is saved for the site and reloads the page. */
    private fun adsSwitch(dialog: BottomSheetDialog, box: LinearLayout, url: String) {
        val name = siteOf(url)
        if (name == null || searchQuery(url) != null) return
        box.addView(com.google.android.material.materialswitch.MaterialSwitch(this).apply {
            text = getString(R.string.block_ads_on, name)
            textSize = 16f
            setTextColor(getColor(R.color.text))
            isChecked = !prefs.adsAllowed(url)
            val states = arrayOf(intArrayOf(android.R.attr.state_checked), intArrayOf())
            trackTintList = ColorStateList(states, intArrayOf(getColor(R.color.accent), getColor(R.color.pill)))
            thumbTintList = ColorStateList(states, intArrayOf(getColor(R.color.onAccent), getColor(R.color.textMuted)))
            trackDecorationTintList = ColorStateList(states, intArrayOf(getColor(R.color.accent), getColor(R.color.textMuted)))
            setOnCheckedChangeListener { _, checked ->
                prefs.setAdsAllowed(url, !checked)
                dialog.dismiss()
                site.reload()
            }
        }, LinearLayout.LayoutParams(MATCH_PARENT, px(56)).apply { bottomMargin = px(4) })
    }

    /** Title for the panel header: the article's when reading, else the page's. */
    private fun pageTitle(): String {
        val fromArticle = article?.takeIf { nav.view == PageView.READER }?.let { JSONObject(it).optString("title") }
        return fromArticle?.takeIf { it.isNotBlank() } ?: site.title?.takeIf { it.isNotBlank() } ?: nav.url ?: ""
    }

    private fun fillAppearance(dialog: BottomSheetDialog, box: LinearLayout, back: OnBackPressedCallback) {
        startPanel(box, back, true)
        val arrow = ImageButton(this).apply {
            setImageResource(R.drawable.ic_arrow_back)
            imageTintList = ColorStateList.valueOf(getColor(R.color.text))
            val ripple = TypedValue()
            theme.resolveAttribute(android.R.attr.selectableItemBackgroundBorderless, ripple, true)
            setBackgroundResource(ripple.resourceId)
            contentDescription = getString(R.string.back)
            setOnClickListener { fillMenu(dialog, box, back) }
        }
        val title = label(getString(R.string.text_appearance), 16f, R.color.text, 600)
        ViewCompat.setAccessibilityHeading(title, true)
        box.addView(LinearLayout(this).apply {
            gravity = Gravity.CENTER_VERTICAL
            addView(arrow, px(48), px(48))
            addView(title, LinearLayout.LayoutParams(WRAP_CONTENT, WRAP_CONTENT).apply { marginStart = px(4) })
        }, LinearLayout.LayoutParams(MATCH_PARENT, WRAP_CONTENT).apply { marginStart = -px(12) })

        section(box, R.string.text_size)
        val value = label("${prefs.size}", 16f, R.color.text, 600).apply { gravity = Gravity.CENTER }
        val smaller = pill("A−", false)
        val larger = pill("A+", false)
        smaller.contentDescription = getString(R.string.text_smaller)
        larger.contentDescription = getString(R.string.text_larger)
        fun refresh() {
            value.text = "${prefs.size}"
            smaller.isEnabled = prefs.size > SIZE_MIN
            larger.isEnabled = prefs.size < SIZE_MAX
            smaller.alpha = if (smaller.isEnabled) 1f else 0.4f
            larger.alpha = if (larger.isEnabled) 1f else 0.4f
        }
        smaller.setOnClickListener { prefs.size -= 1; refresh(); pushPrefs() }
        larger.setOnClickListener { prefs.size += 1; refresh(); pushPrefs() }
        refresh()
        box.addView(LinearLayout(this).apply {
            gravity = Gravity.CENTER_VERTICAL
            addView(smaller, LinearLayout.LayoutParams(0, px(48), 1f))
            addView(value, LinearLayout.LayoutParams(px(64), WRAP_CONTENT))
            addView(larger, LinearLayout.LayoutParams(0, px(48), 1f))
        })

        section(box, R.string.typeface)
        choices(box, listOf("literata" to "Literata", "atkinson" to "Atkinson"), prefs.font) { prefs.font = it; pushPrefs() }

        section(box, R.string.theme)
        val themes = listOf("system" to getString(R.string.theme_system), "light" to getString(R.string.theme_light), "dark" to getString(R.string.theme_dark))
        choices(box, themes, prefs.theme) { prefs.theme = it; pushPrefs() }

        section(box, R.string.images_in_article)
        val pictures = listOf(R.string.images_hidden, R.string.images_shown).map { getString(it).replaceFirstChar(Char::uppercase) }
        choices(box, listOf("false" to pictures[0], "true" to pictures[1]), "${prefs.showImages}") {
            prefs.showImages = it == "true"
            styleImages()
            pushPrefs()
        }
        box.addView(label(getString(R.string.images_note), 14f, R.color.textMuted).apply { setPadding(0, px(8), 0, 0) })

        // Per site, so not for search results, nor without a page.
        val url = nav.url
        val site = url?.let { siteOf(it) }
        if (url != null && site != null && searchQuery(url) == null) {
            box.addView(View(this), LinearLayout.LayoutParams(MATCH_PARENT, px(12)))
            divider(box)
            box.addView(label(getString(R.string.preferred_view_for, site), 14f, R.color.textMuted).apply { setPadding(0, px(16), 0, px(8)) })
            val views = listOf("" to getString(R.string.view_none), Mode.READER.name to getString(R.string.view_reader), Mode.ORIGINAL.name to getString(R.string.view_original))
            choices(box, views, prefs.preferredView(url)?.name ?: "") { picked ->
                prefs.setPreferredView(url, Mode.entries.find { it.name == picked })
                styleToggle()
            }
        }
    }

    private fun label(text: String, size: Float, color: Int, weight: Int = 400) = TextView(this).apply {
        this.text = text
        textSize = size
        setTextColor(getColor(color))
        if (weight != 400) typeface = Typeface.create(Typeface.DEFAULT, weight, false)
    }

    private fun section(box: LinearLayout, text: Int) {
        box.addView(label(getString(text), 14f, R.color.textMuted).apply { setPadding(0, px(16), 0, px(8)) })
    }

    private fun divider(box: LinearLayout) {
        box.addView(View(this).apply { setBackgroundColor(getColor(R.color.border)) }, LinearLayout.LayoutParams(MATCH_PARENT, px(1)))
    }

    /** A 56dp row: 24dp muted icon, 16sp label, an optional icon at the end. Greyed out when not enabled. */
    private fun action(box: LinearLayout, icon: Int, text: Int, enabled: Boolean, end: Int? = null, onClick: () -> Unit) {
        val ripple = TypedValue()
        theme.resolveAttribute(android.R.attr.selectableItemBackground, ripple, true)
        val muted = ColorStateList.valueOf(getColor(R.color.textMuted))
        box.addView(LinearLayout(this).apply {
            gravity = Gravity.CENTER_VERTICAL
            setBackgroundResource(ripple.resourceId)
            setOnClickListener { onClick() }
            isEnabled = enabled
            alpha = if (enabled) 1f else 0.4f
            addView(ImageView(context).apply { setImageResource(icon); imageTintList = muted }, px(24), px(24))
            addView(label(getString(text), 16f, R.color.text), LinearLayout.LayoutParams(0, WRAP_CONTENT, 1f).apply { marginStart = px(16) })
            if (end != null) addView(ImageView(context).apply { setImageResource(end); imageTintList = muted }, px(24), px(24))
        }, LinearLayout.LayoutParams(MATCH_PARENT, px(56)))
    }

    /** A 48dp rounded button; the selected one is filled with the accent. */
    private fun pill(text: String, selected: Boolean) = label(text, 16f, R.color.text).apply {
        gravity = Gravity.CENTER
        stylePill(this, selected)
    }

    private fun stylePill(view: TextView, selected: Boolean) {
        view.isSelected = selected
        view.setTextColor(getColor(if (selected) R.color.onAccent else R.color.text))
        view.background = GradientDrawable().apply { cornerRadius = dp(24); setColor(getColor(if (selected) R.color.accent else R.color.pill)) }
    }

    /** One choice among a few, as a row of pills. */
    private fun choices(box: LinearLayout, options: List<Pair<String, String>>, current: String, onPick: (String) -> Unit) {
        val row = LinearLayout(this)
        val pills = options.map { (key, text) -> pill(text, key == current).also { it.tag = key } }
        for (p in pills) {
            p.setOnClickListener {
                for (other in pills) stylePill(other, other == p)
                onPick(p.tag as String)
            }
            row.addView(p, LinearLayout.LayoutParams(0, px(48), 1f).apply { if (p != pills.first()) marginStart = px(8) })
        }
        box.addView(row)
    }

    /** Applies size, typeface and theme to the reader view without re-rendering it. */
    private fun pushPrefs() {
        if (readerReady) reader?.evaluateJavascript("lettura.style(${prefs.json()})", null)
    }

    /** An empty answer, which the page sees as a missing file, for a tracker, or an ad unless allowed on the site. */
    private fun blocked(request: WebResourceRequest): WebResourceResponse? {
        val page = loadingPage
        val ads = page == null || !prefs.adsAllowed(page)
        when (Adblock.verdict(request, page, ads)) {
            Adblock.TRACKER -> blockedTrackers.incrementAndGet()
            Adblock.AD -> blockedAds.incrementAndGet()
            else -> return null
        }
        return WebResourceResponse("text/plain", "utf-8", null)
    }

    private fun handleIntent(intent: Intent?) {
        val link = when (intent?.action) {
            Intent.ACTION_VIEW -> intent.dataString
            Intent.ACTION_SEND -> intent.getStringExtra(Intent.EXTRA_TEXT)?.let { Regex("https?://\\S+").find(it)?.value }
            else -> null
        }
        webUrl(link)?.let { open(it, Origin.EXTERNAL) }
    }

    private fun openTyped(text: String) {
        val url = webUrl(typedAddress(text) ?: searchUrl(text) ?: return) ?: return
        urlBar.clearFocus()
        (getSystemService(INPUT_METHOD_SERVICE) as InputMethodManager).hideSoftInputFromWindow(urlBar.windowToken, 0)
        open(url, Origin.INTERNAL)
    }

    private fun open(link: String, origin: Origin) {
        val url = secure(link)
        if (!toApp(url) { load(url, origin) }) load(url, origin)
    }

    /**
     * A link to an app (tel:, mailto:, geo:, intent:...) goes to Android as a browser would send it:
     * browsable, with no component chosen by the page. Android asks which app when several can open it.
     * An intent: link that no app opens falls back to its web address, read here.
     */
    private fun openApp(link: String) {
        val uri = Uri.parse(link)
        if (uri.scheme.isNullOrEmpty() || uri.scheme!!.lowercase() in UNSAFE_SCHEMES) return
        var fallback: String? = null
        val intent = if (uri.scheme.equals("intent", ignoreCase = true)) {
            runCatching { Intent.parseUri(link, Intent.URI_INTENT_SCHEME) }.getOrNull()?.apply {
                fallback = webUrl(getStringExtra("browser_fallback_url"))
                component = null
                selector = null
                addCategory(Intent.CATEGORY_BROWSABLE)
            }
        } else {
            Intent(Intent.ACTION_VIEW, uri).addCategory(Intent.CATEGORY_BROWSABLE)
        }
        try {
            startActivity(intent ?: throw ActivityNotFoundException())
        } catch (_: ActivityNotFoundException) {
            fallback?.let { open(it, Origin.INTERNAL) }
                ?: Snackbar.make(bar, R.string.no_app_for_link, Snackbar.LENGTH_SHORT).setAnchorView(bar).show()
        }
    }

    /** The site is allowed: give the location if Android lets Prosa have it, asking Android the first time. */
    private fun giveLocation(origin: String, callback: GeolocationPermissions.Callback) {
        val permissions = arrayOf(Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION)
        if (permissions.any { checkSelfPermission(it) == PackageManager.PERMISSION_GRANTED }) return callback.invoke(origin, true, false)
        locationWaiting?.let { (waitingOrigin, waiting) -> waiting.invoke(waitingOrigin, false, false) }
        locationWaiting = origin to callback
        locationPermission.launch(permissions)
    }

    /**
     * A long press on a link or an image opens a menu, as in Chrome (issues #161, #352); on anything else the WebView
     * does as before. A linked image has both the link's items and the image's.
     */
    private fun linkMenu(view: WebView): Boolean {
        val hit = view.hitTestResult
        when (hit.type) {
            // A linked image: the hit gives the image's address, the link comes from the focused node.
            WebView.HitTestResult.SRC_IMAGE_ANCHOR_TYPE -> {
                val image = imageAddress(hit.extra)
                view.requestFocusNodeHref(
                    Handler(Looper.getMainLooper()) { message -> showLinkMenu(view, message.data.getString("url"), image); true }.obtainMessage()
                )
            }
            WebView.HitTestResult.SRC_ANCHOR_TYPE -> showLinkMenu(view, hit.extra ?: return false, null)
            WebView.HitTestResult.IMAGE_TYPE -> showLinkMenu(view, null, imageAddress(hit.extra) ?: return false)
            else -> return false
        }
        return true
    }

    private fun showLinkMenu(view: WebView, pressed: String?, image: String?) {
        val link = pressed?.takeUnless { Uri.parse(it).scheme?.lowercase().let { scheme -> scheme == null || scheme in UNSAFE_SCHEMES } }
        val web = link?.let { webUrl(it) }
        val actions = listOfNotNull(
            link?.let { R.string.open_link to { web?.let { open(it, Origin.INTERNAL) } ?: openApp(link) } },
            link?.let { R.string.copy_link to { copyText(link) } },
            link?.let { R.string.share_link to { shareLink(link) } },
            web?.let { R.string.open_elsewhere to { openElsewhere(it) } },
            image?.let { R.string.download_image to { downloadImage(image, view.settings.userAgentString) } },
            image?.let { R.string.share_image to { shareImage(image, view.settings.userAgentString) } },
            image?.let { R.string.copy_image_link to { copyText(image) } },
            // Not open(): a site's choice to open in its app must not take an image out of Prosa.
            image?.let { R.string.open_image to { load(secure(image), Origin.INTERNAL) } },
        )
        if (actions.isEmpty()) return
        MaterialAlertDialogBuilder(this)
            .setTitle(link ?: image)
            .setItems(actions.map { getString(it.first) }.toTypedArray()) { _, which -> actions[which].second() }
            .show()
    }

    private fun copyText(text: String) =
        (getSystemService(CLIPBOARD_SERVICE) as ClipboardManager).setPrimaryClip(ClipData.newPlainText("link", text))

    private fun shareLink(link: String) =
        startActivity(Intent.createChooser(Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, link), null))

    /**
     * Asks a site for an image the person downloads or shares, with Prosa's user agent and no Referer, as the reading
     * view loads images. Redirects are followed here, up to five, each to http(s) only and with only the cookies of the
     * address it reaches, so a site's cookies never go to another (#352). The connection that answered 200, or null.
     */
    private fun requestImage(image: String, agent: String, method: String): HttpURLConnection? {
        var address = image
        repeat(5) {
            val connection = URL(address).openConnection() as HttpURLConnection
            connection.instanceFollowRedirects = false
            connection.requestMethod = method
            connection.connectTimeout = 15_000
            connection.readTimeout = 15_000
            connection.setRequestProperty("User-Agent", agent)
            CookieManager.getInstance().getCookie(address)?.let { connection.setRequestProperty("Cookie", it) }
            val code = connection.responseCode
            if (code == HttpURLConnection.HTTP_OK) return connection
            val next = if (code in 300..399) redirectTarget(address, connection.getHeaderField("Location")) else null
            connection.disconnect()
            address = next ?: return null
        }
        return null
    }

    /**
     * Into Downloads, as any other download, with Open when complete; the person chose it, so no notice first.
     * The site is asked first where the image is and what it is: the download manager gets that address, which needs
     * no redirect, with only its cookies, and the file a name that opens (image.webp, not image.bin for
     * /_next/image?url=…). With no answer, even to GET, the image's own address and name, without cookies.
     */
    private fun downloadImage(image: String, agent: String) {
        thread {
            val found = runCatching {
                // A server that refuses HEAD is asked with GET, of which only the headers are read.
                (requestImage(image, agent, "HEAD") ?: requestImage(image, agent, "GET"))?.let { connection ->
                    try {
                        val type = connection.contentType?.substringBefore(';')?.trim()?.lowercase()?.takeIf { it.startsWith("image/") }
                        Triple(connection.url.toString(), type, connection.getHeaderField("Content-Disposition"))
                    } finally {
                        connection.disconnect()
                    }
                }
            }.getOrNull()
            val address = found?.first ?: image
            val cookie = found?.let { CookieManager.getInstance().getCookie(address) }
            val name = URLUtil.guessFileName(image, found?.third, found?.second)
            handler.post {
                val request = DownloadManager.Request(Uri.parse(address))
                    .addRequestHeader("User-Agent", agent)
                    .apply { cookie?.let { addRequestHeader("Cookie", it) } }
                    .setTitle(name)
                    .setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED)
                    .setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, name)
                downloads += (getSystemService(DOWNLOAD_SERVICE) as DownloadManager).enqueue(request)
            }
        }
    }

    /**
     * The image itself to another app: fetched into Prosa's cache, only if the site answers with an image of at most
     * 20 MB, then given through the FileProvider. Each share has its own file; files older than a day are removed, so
     * an earlier share still running, or an app still reading one, keeps its file.
     */
    private fun shareImage(image: String, agent: String) {
        val revision = nav.revision
        thread { // its own thread: a slow site must not hold up the history, which uses io
            val shared = runCatching {
                val folder = File(cacheDir, "immagini").apply { mkdirs() }
                val old = System.currentTimeMillis() - SHARED_IMAGE_KEEP_MS
                folder.listFiles()?.filter { it.lastModified() < old }?.forEach { it.delete() }
                val connection = requestImage(image, agent, "GET") ?: return@runCatching null
                try {
                    val type = connection.contentType
                    if (!shareableImage(type, connection.contentLengthLong)) return@runCatching null
                    val mime = type.substringBefore(';').trim().lowercase()
                    val extension = MimeTypeMap.getSingleton().getExtensionFromMimeType(mime)?.let { ".$it" } ?: ""
                    val file = File.createTempFile("image-", extension, folder)
                    val complete = connection.inputStream.use { input -> file.outputStream().use { copyAtMost(input, it) } }
                    if (complete) file to mime else null.also { file.delete() }
                } finally {
                    connection.disconnect()
                }
            }.getOrNull()
            handler.post {
                // Only for the page still on screen: no share sheet for a page left meanwhile, nor after Prosa closed.
                if (isDestroyed || nav.revision != revision) return@post
                if (shared == null) {
                    Snackbar.make(bar, R.string.share_image_failed, Snackbar.LENGTH_LONG).setAnchorView(bar).show()
                    return@post
                }
                val uri = FileProvider.getUriForFile(this, "$packageName.fileprovider", shared.first)
                val send = Intent(Intent.ACTION_SEND).setType(shared.second).putExtra(Intent.EXTRA_STREAM, uri)
                    .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                send.clipData = ClipData.newRawUri(null, uri)
                startActivity(Intent.createChooser(send, null))
            }
        }
    }

    private fun load(url: String, origin: Origin) {
        if (origin == Origin.EXTERNAL) {
            newHistory = true
            readerScroll.clear()
            ampLeft.clear() // opened anew, not come back to: its article is read again (issue #436)
        }
        urlBar.clearFocus() // the focus given on an empty start must not stay once a page opens
        leavePage(url)
        nav.navigate(url, origin)
        pageLoaded = false
        awaitingStart = true
        site.loadUrl(url)
        update()
    }

    /** Android printing, Save as PDF included: the article as Prosa shows it in the reading view, else the page. */
    private fun print() {
        val view = visibleView() ?: return
        val name = site.title?.takeIf { it.isNotBlank() } ?: getString(R.string.app_name)
        (getSystemService(PRINT_SERVICE) as PrintManager).print(name, view.createPrintDocumentAdapter(name), null)
    }

    /**
     * The article being read as plain text, for an AI app or any other: title, link, and the text in Markdown; null when
     * it could not be made. In the reading view first, as [saveMarkdown]: a site's rules cannot stop it there.
     */
    private fun articleText(then: (title: String, text: String?) -> Unit) {
        val extracted = JSONObject(article ?: return)
        val url = nav.url ?: return
        val title = extracted.optString("title")
        val script = "(function(){$extractBundle\nreturn LetturaExtract.markdown(${JSONObject.quote(extracted.optString("content"))}, ${JSONObject.quote(url)});})()"
        fun read(result: String?) = jsString(result)?.let { "# $title\n\n$url\n\n$it" }
        val inReader = reader?.takeIf { readerReady }
        (inReader ?: site).evaluateJavascript(script) { first ->
            val text = read(first)
            if (text == null && inReader != null) site.evaluateJavascript(script) { then(title, read(it)) }
            else then(title, text)
        }
    }

    /** The string a script returned, or null when it returned none or failed. */
    private fun jsString(result: String?) = result?.takeIf { it != "null" }?.let { runCatching { JSONArray("[$it]").getString(0) }.getOrNull() }

    /** "Read aloud" (#358): the article on screen, from the paragraph at the top of it. */
    private fun readAloud() {
        val extracted = JSONObject(article ?: return)
        val site = siteOf(nav.url ?: return) ?: return
        val revision = nav.revision
        reader?.evaluateJavascript("lettura.speech()") { result ->
            if (nav.revision != revision || nav.view != PageView.READER || result == null || result == "null") return@evaluateJavascript
            val spoken = JSONObject(result)
            val blocks = spoken.getJSONArray("blocks")
            spokenRevision = revision
            spokenAt = -1
            ReadAloudService.start(this, SpokenArticle(extracted.optString("title"), site, extracted.optString("lang"),
                List(blocks.length()) { blocks.getString(it) }, spoken.getInt("at")))
        }
    }

    /** The player and the marked paragraph, as the reading aloud is now. */
    private fun showReading(failed: Boolean = false) {
        if (!::player.isInitialized) return
        val reading = ReadAloudService.running
        player.visibility = if (reading == null) View.GONE else View.VISIBLE
        if (failed) Snackbar.make(bar, R.string.no_voice, EXPLAIN_MS).setAnchorView(bar).setAction(R.string.voice_settings) {
            runCatching { startActivity(Intent("com.android.settings.TTS_SETTINGS")) }
        }.show()
        if (reading != null) {
            playButton.setImageResource(if (reading.playing) R.drawable.ic_pause else R.drawable.ic_play)
            playButton.contentDescription = getString(if (reading.playing) R.string.pause else R.string.play)
            val speed = java.text.NumberFormat.getInstance().format(prefs.voiceSpeed)
            speedButton.text = "$speed×"
            speedButton.contentDescription = getString(R.string.voice_speed, speed)
        }
        val at = reading?.at ?: -1
        if (at == spokenAt || spokenRevision != nav.revision) return
        spokenAt = at
        reader?.evaluateJavascript(if (toSpoken) "lettura.mark($at, true)" else "lettura.mark($at)", null)
        toSpoken = false
    }

    private fun shareText() = articleText { title, text ->
        if (text != null) startActivity(Intent.createChooser(Intent(Intent.ACTION_SEND).setType("text/plain")
            .putExtra(Intent.EXTRA_SUBJECT, title).putExtra(Intent.EXTRA_TEXT, text), null))
    }

    /** "Copy as Markdown": the text of "Share text", or of the selection, on the clipboard. Android 13 and later show what was copied. */
    private fun copyMarkdown(title: String, text: String?, done: Int, failed: Int) {
        // A text too long for Android to pass between apps makes setPrimaryClip throw.
        val copied = text != null && runCatching {
            (getSystemService(CLIPBOARD_SERVICE) as ClipboardManager).setPrimaryClip(ClipData.newPlainText(title, text))
        }.isSuccess
        if (!copied) Snackbar.make(bar, failed, EXPLAIN_MS).setAnchorView(bar).show()
        else if (Build.VERSION.SDK_INT < 33) Snackbar.make(bar, done, Snackbar.LENGTH_SHORT).setAnchorView(bar).show()
    }

    /**
     * "Save as Markdown" (#221): the article being read as a Markdown note (YAML frontmatter, title, text) in the folder
     * chosen once; the first time, or when Prosa may no longer write there, the system's folder picker opens first.
     */
    private fun saveMarkdown() {
        val extracted = JSONObject(article ?: return)
        val url = nav.url ?: return
        val input = JSONObject()
            .put("title", extracted.optString("title"))
            .put("url", url)
            .put("content", extracted.optString("content"))
            .put("byline", extracted.optString("byline"))
            .put("published", extracted.optString("published"))
            .put("lang", extracted.optString("lang"))
            .put("siteName", extracted.optString("siteName"))
            .put("description", extracted.optString("description"))
            .put("tags", extracted.optJSONArray("tags") ?: JSONArray())
            .put("created", java.time.LocalDate.now().toString())
        val script = "(function(){$extractBundle\nreturn LetturaExtract.note($input);})()"
        fun read(result: String?): Pair<String, String>? = runCatching {
            val note = JSONObject(result ?: return null)
            note.getString("text") to note.getString("name")
        }.getOrNull()
        // The note is made from what was read when the person tapped, passed in whole: whichever page is on screen
        // when the answer comes, it is the article they asked to save. In the reading view, a page of Prosa's own, so
        // that a site's rules (Trusted Types) cannot stop it; in the site's page only if the reading view is not ready.
        val inReader = reader?.takeIf { readerReady }
        (inReader ?: site).evaluateJavascript(script) { first ->
            val note = read(first)
            if (note == null && inReader != null) site.evaluateJavascript(script) { keep(read(it), extracted.optString("title")) }
            else keep(note, extracted.optString("title"))
        }
    }

    private fun keep(note: Pair<String, String>?, title: String) {
        if (note == null) return Snackbar.make(bar, getString(R.string.save_failed, title), EXPLAIN_MS).setAnchorView(bar).show()
        val folder = prefs.markdownFolder?.let { Uri.parse(it) }
            ?.takeIf { tree -> contentResolver.persistedUriPermissions.any { it.uri == tree && it.isWritePermission } }
        if (folder != null) return writeNote(note, folder)
        noteWaiting = note
        folderPicker.launch(null)
    }

    /**
     * Writes the note in the chosen folder, off the main thread; then its name and folder, and Change folder. The name is
     * the one the folder gave the file, which adds " (1)" when a file with that name is already there.
     */
    private fun writeNote(note: Pair<String, String>, tree: Uri) {
        val (text, name) = note
        io.execute {
            val saved = runCatching {
                val root = DocumentsContract.buildDocumentUriUsingTree(tree, DocumentsContract.getTreeDocumentId(tree))
                val file = DocumentsContract.createDocument(contentResolver, root, "text/markdown", name) ?: error("not created")
                try {
                    contentResolver.openOutputStream(file)!!.use { it.write(text.toByteArray(Charsets.UTF_8)) }
                } catch (e: Exception) {
                    runCatching { DocumentsContract.deleteDocument(contentResolver, file) }
                    throw e
                }
                val displayName = { uri: Uri ->
                    contentResolver.query(uri, arrayOf(DocumentsContract.Document.COLUMN_DISPLAY_NAME), null, null, null)
                        ?.use { if (it.moveToFirst()) it.getString(0) else null }
                }
                (displayName(file) ?: name) to (displayName(root) ?: "")
            }.getOrNull()
            runOnUiThread {
                if (saved == null) Snackbar.make(bar, getString(R.string.save_failed, name), EXPLAIN_MS).setAnchorView(bar).show()
                else Snackbar.make(bar, getString(R.string.saved_markdown, saved.first, saved.second), EXPLAIN_MS).setAnchorView(bar)
                    .setAction(R.string.change_folder) { folderPicker.launch(tree) }.show()
            }
        }
    }

    /**
     * A link whose site has a verified app: open it there, or read it here, as chosen for the site;
     * the first time, ask. Returns false when the link is simply read here; [readHere] is called if the
     * person chooses to read it here after being asked.
     */
    private fun toApp(url: String, readHere: () -> Unit): Boolean {
        if (prefs.appChoice(url) == "read" || handoff.isBounce(url)) return false
        val app = verifiedApp(url) ?: return false
        val launch = {
            handoff.sent(url)
            startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url)).addCategory(Intent.CATEGORY_BROWSABLE).setPackage(app.packageName))
            if (nav.url == null) finish() // opened only to pass the link on
        }
        if (prefs.appChoice(url) == "app") {
            launch()
            return true
        }
        val name = app.applicationInfo.loadLabel(packageManager)
        MaterialAlertDialogBuilder(this)
            .setMessage(getString(R.string.open_in_app, name))
            .setPositiveButton(R.string.open_in_app_always) { _, _ -> prefs.setAppChoice(url, "app"); launch() }
            .setNeutralButton(R.string.open_in_app_once) { _, _ -> launch() }
            .setNegativeButton(R.string.read_here) { _, _ -> prefs.setAppChoice(url, "read"); readHere() }
            .setOnCancelListener { readHere() }
            .show()
        return true
    }

    /** Applies the navigation state to the views; call after every change of `nav`. */
    private fun update() {
        if (nav.view == PageView.LOADING) {
            article = null
            val revision = nav.revision
            handler.postDelayed({ if (nav.finishExtraction(revision, false)) update() }, EXTRACTION_TIMEOUT_MS)
            maybeExtract()
        }
        val showSite = nav.view == PageView.ORIGINAL && nav.url != null
        site.visibility = if (showSite) View.VISIBLE else View.INVISIBLE
        reader?.visibility = if (showSite) View.INVISIBLE else View.VISIBLE
        styleToggle()
        announceView()
        resetScrollState()
        if (!urlBar.hasFocus()) showAddress()
        syncReader()
        if (nav.revision != spokenRevision || nav.view != PageView.READER) ReadAloudService.stop() // the page read aloud was left
    }

    private fun dp(value: Int) = value * resources.displayMetrics.density

    // While Prosa is on screen, a download it started says when it is complete (issue #137); otherwise the notification does.
    override fun onStart() {
        super.onStart()
        registerReceiver(downloadDone, IntentFilter(DownloadManager.ACTION_DOWNLOAD_COMPLETE), RECEIVER_EXPORTED)
        ReadAloudService.onChange = ::showReading
        spokenAt = -2 // it may have gone on, or ended, meanwhile: mark again, or no more
        showReading()
        // An APK that ended while Prosa was away has no notification: say it now (#329).
        val manager = getSystemService(DOWNLOAD_SERVICE) as DownloadManager
        for (id in apks.toList()) {
            val status = manager.query(DownloadManager.Query().setFilterById(id)).use { row ->
                if (row.moveToFirst()) row.getInt(row.getColumnIndexOrThrow(DownloadManager.COLUMN_STATUS)) else null
            }
            if (downloadResult(status) != null && downloads.remove(id)) downloadComplete(id)
        }
    }

    override fun onStop() {
        unregisterReceiver(downloadDone)
        ReadAloudService.onChange = null
        super.onStop()
    }

    override fun onSaveInstanceState(outState: Bundle) {
        super.onSaveInstanceState(outState)
        outState.putLongArray(STATE_APKS, apks.toLongArray())
    }

    override fun onResume() {
        super.onResume()
        if (::toggle.isInitialized) styleToggle() // a preferred view may have been removed in History
    }

    /**
     * Long press on the book: with no preferred view for the site, keep the view on screen as its preferred view;
     * with one, remove it. Not while loading, without a page, or on search results.
     */
    private fun togglePreferredView(): Boolean {
        val url = nav.url ?: return false
        val site = siteOf(url) ?: return false
        if (nav.view == PageView.LOADING || searchQuery(url) != null) return false
        val message = if (prefs.preferredView(url) != null) {
            prefs.setPreferredView(url, null)
            getString(R.string.preferred_view_removed, site)
        } else if (nav.view == PageView.READER) {
            prefs.setPreferredView(url, Mode.READER)
            getString(R.string.preferred_view_reader, site)
        } else {
            prefs.setPreferredView(url, Mode.ORIGINAL)
            getString(R.string.preferred_view_original, site)
        }
        toggle.performHapticFeedback(HapticFeedbackConstants.LONG_PRESS)
        styleToggle()
        Snackbar.make(bar, message, Snackbar.LENGTH_SHORT).setAnchorView(bar).show()
        return true
    }

    /** A small accent check at the book's top end: the page's site has a preferred view. */
    private fun preferredMark(): LayerDrawable {
        val size = dp(16).toInt()
        val dot = GradientDrawable().apply {
            shape = GradientDrawable.OVAL
            setColor(getColor(R.color.accent))
            setStroke(dp(2).toInt(), getColor(R.color.bar))
        }
        val check = getDrawable(R.drawable.ic_check)!!.mutate().apply { setTint(getColor(R.color.onAccent)) }
        return LayerDrawable(arrayOf(dot, check)).apply {
            for (layer in 0..1) {
                setLayerGravity(layer, Gravity.TOP or Gravity.END)
                setLayerSize(layer, size, size)
            }
            val inset = dp(3).toInt()
            setLayerSize(1, size - 2 * inset, size - 2 * inset)
            setLayerInsetTop(1, inset)
            setLayerInsetEnd(1, inset)
        }
    }

    /** Reader/original button: filled while reading, outlined on the original page, grey when reading is unavailable. */
    /** Hidden: no background and a diagonal line; shown: a solid circle. Disabled where there is no article (design 8.2). */
    private fun styleImages() {
        val on = prefs.showImages
        val available = nav.view == PageView.READER
        imagesButton.setImageResource(if (on) R.drawable.ic_images else R.drawable.ic_images_off)
        imagesButton.background = if (on) GradientDrawable().apply { shape = GradientDrawable.OVAL; setColor(getColor(R.color.accent)) } else null
        imagesButton.imageTintList = ColorStateList.valueOf(getColor(if (on) R.color.onAccent else R.color.text))
        imagesButton.isEnabled = available // still focusable, so the state is spoken
        imagesButton.isFocusable = true
        imagesButton.alpha = if (available) 1f else 0.4f
        imagesButton.isSelected = on
        imagesButton.contentDescription = getString(R.string.images)
        ViewCompat.setStateDescription(imagesButton, getString(when {
            !available -> R.string.images_unavailable
            on -> R.string.images_shown
            else -> R.string.images_hidden
        }))
    }

    private fun styleToggle() {
        styleImages()
        val accent = getColor(R.color.accent)
        val reading = nav.view != PageView.ORIGINAL
        val unavailable = nav.view == PageView.ORIGINAL && nav.mode == Mode.READER
        val circle = GradientDrawable().apply { shape = GradientDrawable.OVAL }
        val stroke = (1.5f * resources.displayMetrics.density).toInt()
        val icon: Int
        when {
            reading -> { circle.setColor(accent); icon = getColor(R.color.onAccent) }
            unavailable -> { circle.setColor(Color.TRANSPARENT); circle.setStroke(stroke, getColor(R.color.border)); icon = getColor(R.color.textMuted) }
            else -> { circle.setColor(Color.TRANSPARENT); circle.setStroke(stroke, accent); icon = accent }
        }
        toggle.background = circle
        toggle.imageTintList = ColorStateList.valueOf(icon)
        toggle.imageAlpha = if (nav.view == PageView.LOADING) 153 else 255
        toggle.isEnabled = nav.url != null
        toggle.alpha = if (nav.url != null) 1f else 0.4f
        toggle.isSelected = reading
        toggle.isActivated = reading
        val preferred = nav.url?.let { prefs.preferredView(it) } != null
        toggle.foreground = if (preferred) preferredMark() else null
        val state = when {
            nav.url == null -> getString(R.string.reader_mode)
            nav.view == PageView.READER -> getString(R.string.reader_active)
            nav.view == PageView.LOADING -> getString(R.string.reader_preparing)
            unavailable -> getString(R.string.reader_unavailable)
            else -> getString(R.string.original_page)
        }
        toggle.contentDescription = if (preferred) getString(R.string.preferred_view_chosen, state) else state
    }

    private fun openElsewhere(page: String) {
        // Asked plainly, Android answers a web link with the default browser only, which is this app:
        // list every browser (MATCH_ALL), leave this app out and offer the others by name.
        // The system chooser shows at most three of them.
        val view = Intent(Intent.ACTION_VIEW, Uri.parse(page)).addCategory(Intent.CATEGORY_BROWSABLE)
        val browsers = packageManager.queryIntentActivities(view, PackageManager.MATCH_ALL)
            .map { it.activityInfo }.filter { it.packageName != packageName }
            .map { Intent(view).setClassName(it.packageName, it.name) }
        if (browsers.isEmpty()) Snackbar.make(bar, R.string.no_other_browser, Snackbar.LENGTH_LONG).setAnchorView(bar).show()
        else startActivity(Intent.createChooser(browsers.first(), null)
            .putExtra(Intent.EXTRA_INITIAL_INTENTS, browsers.drop(1).toTypedArray()))
    }

    /**
     * A link led to a file (a PDF, an APK), which the site view cannot show: say so and offer to download it.
     * Android's download manager saves it in Downloads; its notification opens it. An APK has a notification only while
     * it downloads, and installs from Downloads (#329).
     * Then back to the page before, still loaded; with none (opened from another app), back to that app.
     */
    private fun fileReached(url: String, agent: String, disposition: String?, type: String) {
        val previous = site.url?.takeIf { webUrl(it) != null && it != url }
        val kind = MimeTypeMap.getSingleton().getExtensionFromMimeType(type)?.uppercase() ?: type
        var apkStarted = false
        MaterialAlertDialogBuilder(this)
            .setMessage(getString(R.string.file_not_page, kind))
            .setPositiveButton(R.string.download) { _, _ ->
                val name = URLUtil.guessFileName(url, disposition, type)
                val apk = isApk(type, name)
                val request = DownloadManager.Request(Uri.parse(url))
                    .setMimeType(type)
                    .addRequestHeader("User-Agent", agent)
                    .apply { CookieManager.getInstance().getCookie(url)?.let { addRequestHeader("Cookie", it) } }
                    .setTitle(name)
                    .setNotificationVisibility(if (apk) DownloadManager.Request.VISIBILITY_VISIBLE else DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED)
                    .setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, name)
                val id = (getSystemService(DOWNLOAD_SERVICE) as DownloadManager).enqueue(request)
                downloads += id
                if (apk) apks += id
                apkStarted = apk
            }
            .setNegativeButton(R.string.cancel, null)
            .setOnDismissListener {
                when {
                    // An APK has no notification when complete: Prosa stays, to say so (#329).
                    previous == null -> if (!apkStarted) finish() else {
                        nav.home()
                        readerReady = false
                        reader?.reload() // the start screen is the reader view's own page
                        update()
                    }
                    nav.url != previous -> {
                        newHistory = false
                        awaitingStart = false
                        pageLoaded = true
                        nav.navigate(previous, Origin.INTERNAL)
                        update()
                    }
                }
            }
            .show()
    }

    /** The file is in Downloads: its name, and Open, with the app Android picks for its type; an APK, Downloads. */
    private fun downloadComplete(id: Long) {
        val manager = getSystemService(DOWNLOAD_SERVICE) as DownloadManager
        val apk = apks.remove(id)
        val file = manager.getUriForDownloadedFile(id) ?: run {
            // Failed: the notification says so, but an APK has none once it ends.
            if (apk) Snackbar.make(bar, R.string.update_download_failed, EXPLAIN_MS).setAnchorView(bar).show()
            return
        }
        val name = manager.query(DownloadManager.Query().setFilterById(id)).use { row ->
            if (row.moveToFirst()) row.getString(row.getColumnIndexOrThrow(DownloadManager.COLUMN_TITLE)) else null
        } ?: return
        if (apk) {
            Snackbar.make(bar, getString(R.string.apk_downloaded, name), Snackbar.LENGTH_INDEFINITE).setAnchorView(bar)
                .setAction(R.string.downloads_folder) { startActivity(Intent(DownloadManager.ACTION_VIEW_DOWNLOADS)) }.show()
            return
        }
        Snackbar.make(bar, getString(R.string.download_done, name), EXPLAIN_MS).setAnchorView(bar).setAction(R.string.open_file) {
            try {
                startActivity(Intent(Intent.ACTION_VIEW).setDataAndType(file, manager.getMimeTypeForDownloadedFile(id)).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION))
            } catch (e: ActivityNotFoundException) {
                Snackbar.make(bar, R.string.no_app_for_file, EXPLAIN_MS).setAnchorView(bar)
                    .setAction(R.string.downloads_folder) { startActivity(Intent(DownloadManager.ACTION_VIEW_DOWNLOADS)) }.show()
            }
        }.show()
    }

    /** A while after loading, the original page on screen still shows nothing: say so, and offer another browser. */
    private fun watchForEmptyPage(revision: Int) {
        handler.postDelayed({
            val page = nav.url
            if (nav.revision != revision || nav.view != PageView.ORIGINAL || page == null || site.url != page) return@postDelayed
            if (failedRevision == revision) return@postDelayed
            site.evaluateJavascript(EMPTY_PAGE_SCRIPT) { result ->
                if (result != "true" || nav.revision != revision || nav.view != PageView.ORIGINAL) return@evaluateJavascript
                offerElsewhere(R.string.page_empty, page)
            }
        }, EMPTY_PAGE_DELAY_MS)
    }

    private fun offerElsewhere(message: Int, page: String, retry: Boolean = false) {
        val box = MaterialAlertDialogBuilder(this).setMessage(message).setNegativeButton(R.string.cancel, null)
        if (retry) box.setPositiveButton(R.string.try_again) { _, _ -> tryAgain() }
            .setNeutralButton(R.string.open_elsewhere) { _, _ -> openElsewhere(page) }
        else box.setPositiveButton(R.string.open_elsewhere) { _, _ -> openElsewhere(page) }
        failedBox = box.show()
    }

    /** The page that did not load, once more: from Try again, or by itself when the connection comes back. */
    private fun tryAgain() {
        failedRevision = -1
        failedBox?.dismiss()
        site.reload()
    }

    /**
     * Reading failed when the page reported itself loaded, but some pages add their text later (issue #206): extract
     * again from the page already loaded, without reloading it, and explain why only if there is still no article.
     */
    private fun readAgainOrExplain() {
        site.evaluateJavascript(extractScript) { json ->
            if (nav.view != PageView.ORIGINAL || nav.mode != Mode.READER) return@evaluateJavascript
            if (json == null || !json.startsWith("{")) return@evaluateJavascript explainUnavailable()
            nav.reloaded()
            update()
            maybeExtract()
        }
    }

    /** Why this page has no reading view: a consent wall to answer, an article for subscribers only, a free one that shows only its start, or a page that is not an article. */
    private fun explainUnavailable() {
        site.evaluateJavascript(wallScript) { wall ->
            if (wall == "true") return@evaluateJavascript explain(R.string.reader_consent_wall)
            site.evaluateJavascript(paywallScript) { result ->
                explain(when (result) {
                    "true" -> R.string.reader_paywalled
                    "\"start\"" -> R.string.reader_free_start
                    else -> R.string.reader_not_article
                })
            }
        }
    }

    /** Once: with no autofill service, the WebView has nowhere to get saved passwords from (issue #156). */
    private fun suggestAutofill() {
        if (prefs.autofillSuggested || getSystemService(AutofillManager::class.java)?.isEnabled != false) return
        // Above the keyboard: shown before it opens, the message would stay behind it.
        autofillWaiting = ViewCompat.getRootWindowInsets(bar)?.isVisible(WindowInsetsCompat.Type.ime()) != true
        if (autofillWaiting) return
        prefs.autofillSuggested = true
        Snackbar.make(bar, R.string.choose_autofill, EXPLAIN_MS).setAnchorView(bar).setAction(R.string.choose) {
            val setting = if (Build.VERSION.SDK_INT >= 34)
                Intent(Settings.ACTION_CREDENTIAL_PROVIDER, Uri.parse("package:$packageName")) else Intent(Settings.ACTION_SETTINGS)
            try { startActivity(setting) } catch (_: ActivityNotFoundException) { startActivity(Intent(Settings.ACTION_SETTINGS)) }
        }.apply {
            view.findViewById<TextView>(com.google.android.material.R.id.snackbar_text).maxLines = 4
        }.show()
    }

    private fun explain(message: Int) {
        Snackbar.make(bar, message, EXPLAIN_MS).setAnchorView(bar).apply {
            view.findViewById<TextView>(com.google.android.material.R.id.snackbar_text).maxLines = 4
        }.show()
    }

    /** Tells TalkBack when the page switches between reading and original (also when the app switches by itself). */
    private fun announceView() {
        val view = nav.view
        if (view == PageView.LOADING || view == shownView) return
        val first = shownView == null
        shownView = view
        if (first) return
        val text = when {
            view == PageView.READER -> getString(R.string.announce_reader)
            nav.mode == Mode.READER -> getString(R.string.announce_unavailable)
            else -> getString(R.string.announce_original)
        }
        toggle.announceForAccessibility(text)
    }

    private fun visibleView(): WebView? = if (site.visibility == View.VISIBLE) site else reader

    /** A new page, a mode switch or loading: the button goes away and counting starts again. */
    private fun resetScrollState() {
        if (!::toTop.isInitialized) return
        val key = "${nav.revision}/${nav.view}"
        if (key == scrollKey) return
        scrollKey = key
        scrollRun = 0
        showToTop(false)
        showThumb(false)
        progress.scaleX = 0f
    }

    /** Back-to-top shows after 1.5 screens when scrolling up by 24dp, hides when scrolling down by 24dp. */
    private fun onScroll(view: View, y: Int, oldY: Int) {
        if (view != visibleView() || !::toTop.isInitialized || nav.view == PageView.LOADING || scrollingToTop) return
        val delta = y - oldY
        if (delta != 0 && (delta > 0) != (scrollRun > 0)) scrollRun = 0
        scrollRun += delta
        val height = view.height
        when {
            y < height / 2 || thumbGrab >= 0 -> showToTop(false)
            scrollRun >= dp(24) -> showToTop(false)
            scrollRun <= -dp(24) && y > height * 3 / 2 -> showToTop(true)
        }
        showReadingPlace()
    }

    /**
     * The progress line and the fast scroll handle, which stays on screen whenever there is something to scroll.
     * Only in reading: on original pages the user can zoom, and contentHeight no longer matches.
     */
    private fun showReadingPlace() {
        val view = reader ?: return
        if (view != visibleView() || nav.view == PageView.LOADING) return
        val fraction = (view.scrollY / maxOf(1f, readingRange(view))).coerceIn(0f, 1f)
        progress.scaleX = fraction
        thumb.translationY = fraction * (view.height - thumb.layoutParams.height)
        showThumb(view.canScrollVertically(1) || view.canScrollVertically(-1))
    }

    private fun readingRange(web: WebView) = web.contentHeight * resources.displayMetrics.density - web.height

    private fun showThumb(show: Boolean) {
        if (show == thumbShown) return
        thumbShown = show
        thumb.animate().cancel()
        val animate = ValueAnimator.areAnimatorsEnabled()
        if (show) {
            thumb.visibility = View.VISIBLE
            thumb.alpha = if (animate) 0f else 1f
            thumb.animate().alpha(1f).setDuration(150).start()
        } else if (animate) {
            thumb.animate().alpha(0f).setDuration(150).withEndAction { thumb.visibility = View.GONE }.start()
        } else {
            thumb.visibility = View.GONE
        }
    }

    /** Dragging the handle moves the article in proportion: the top of the track is the start, the bottom the end. */
    private fun dragThumb(event: MotionEvent): Boolean {
        val web = reader ?: return false
        when (event.actionMasked) {
            MotionEvent.ACTION_DOWN -> thumbGrab = event.y
            MotionEvent.ACTION_MOVE -> {
                val track = web.height - thumb.height
                val top = thumb.translationY + event.y - thumbGrab
                web.scrollTo(0, ((top / maxOf(1, track)).coerceIn(0f, 1f) * readingRange(web)).toInt())
            }
            MotionEvent.ACTION_UP, MotionEvent.ACTION_CANCEL -> thumbGrab = -1f
        }
        return true
    }

    private fun showToTop(show: Boolean) {
        if (show == toTopShown) return
        toTopShown = show
        toTop.animate().cancel()
        if (!ValueAnimator.areAnimatorsEnabled()) {
            toTop.alpha = 1f
            toTop.translationY = 0f
            toTop.visibility = if (show) View.VISIBLE else View.GONE
            return
        }
        if (show) {
            toTop.visibility = View.VISIBLE
            toTop.alpha = 0f
            toTop.translationY = dp(8)
            toTop.animate().alpha(1f).translationY(0f).setDuration(150).start()
        } else {
            toTop.animate().alpha(0f).translationY(dp(8)).setDuration(150).withEndAction { toTop.visibility = View.GONE }.start()
        }
    }

    private fun scrollToTop() {
        val view = visibleView() ?: return
        if (ValueAnimator.areAnimatorsEnabled()) {
            scrollingToTop = true
            ObjectAnimator.ofInt(view, "scrollY", 0).setDuration(300).apply {
                doOnEnd { scrollingToTop = false; scrollRun = 0 }
                start()
            }
        } else {
            view.scrollTo(0, 0)
        }
        showToTop(false)
        view.sendAccessibilityEvent(AccessibilityEvent.TYPE_VIEW_FOCUSED)
    }

    /**
     * DuckDuckGo results for the text, coloured like Prosa through DuckDuckGo's documented URL parameters
     * for the app's current theme. Never k1 (ads) or ko (header): their documentation asks apps to keep them.
     */
    private fun searchUrl(text: String): String? {
        val query = text.trim().ifEmpty { return null }
        val dark = night == Configuration.UI_MODE_NIGHT_YES
        val look = if (dark) {
            listOf("kae" to "d", "k7" to "141417", "kj" to "141417", "k8" to "E7E4DD", "k9" to "8FD0C5", "kx" to "A29E95", "kaa" to "A29E95")
        } else {
            listOf("kae" to "-1", "k7" to "FAF8F4", "kj" to "FAF8F4", "k8" to "22201C", "k9" to "1E6A61", "kx" to "6B665D", "kaa" to "6B665D")
        }
        val builder = Uri.Builder().scheme("https").authority("duckduckgo.com").path("/").appendQueryParameter("q", query)
        for ((key, value) in look + listOf("kt" to "g", "kaf" to "1", "kac" to "-1")) builder.appendQueryParameter(key, value)
        if (resources.configuration.locales[0].language == "it") builder.appendQueryParameter("kl", "it-it")
        return builder.build().toString()
    }

    /** Address without scheme: host in semibold, the rest muted; a lock only for https. Search results show the searched text. */
    private fun showAddress() {
        val url = nav.url
        val query = searchQuery(url)
        if (query != null) {
            urlBar.setCompoundDrawablesRelativeWithIntrinsicBounds(getDrawable(R.drawable.ic_search), null, null, null)
            urlBar.setText(query)
            return
        }
        val uri = url?.let { Uri.parse(it) }
        val lock = if (uri?.scheme == "https") getDrawable(R.drawable.ic_lock) else null
        urlBar.setCompoundDrawablesRelativeWithIntrinsicBounds(lock, null, null, null)
        val host = uri?.host
        if (url == null || host == null) {
            urlBar.setText(url ?: "")
            return
        }
        val rest = url.substringAfter(host).let { if (it == "/") "" else it }
        val text = SpannableString(host + rest)
        text.setSpan(TypefaceSpan(Typeface.create(Typeface.DEFAULT, 600, false)), 0, host.length, Spanned.SPAN_EXCLUSIVE_EXCLUSIVE)
        text.setSpan(ForegroundColorSpan(getColor(R.color.textMuted)), host.length, text.length, Spanned.SPAN_EXCLUSIVE_EXCLUSIVE)
        urlBar.setText(text)
    }

    /** Remembers how far the page being left was read; a page reached with Back opens there again. */
    private fun leavePage(next: String) {
        io.execute { CurrentArticle.clear() } // same thread as add(), so they stay in order
        val current = nav.url
        val view = reader
        if (current != null && view != null && nav.view == PageView.READER) {
            readerScroll[current] = (view.scrollY / resources.displayMetrics.density).toInt()
        }
        focusedUrl = null
        articleScroll = if (goingBack) readerScroll[next] ?: 0 else 0
        goingBack = false
    }

    private fun syncReader() {
        if (!readerReady || nav.url == null) return
        var focus = false
        val revision = nav.revision
        val script = when (nav.view) {
            PageView.READER -> article?.let {
                // A new article takes the focus. The same one, back with the book, leaves it on the book.
                focus = nav.url != focusedUrl && !urlBar.hasFocus()
                focusedUrl = nav.url
                "lettura.show($it, ${prefs.json()}, $articleScroll, $focus)"
            }
            PageView.LOADING -> "lettura.loading()"
            PageView.ORIGINAL -> null
        }
        script?.let {
            reader?.evaluateJavascript(it) {
                // A WebView ignores the page's own focus() while TalkBack is outside it, unless the view gains the focus:
                // given up first, or a view that has it already gains nothing.
                if (focus && nav.revision == revision && nav.view == PageView.READER) reader?.run { clearFocus(); requestFocus() }
            }
        }
    }

    /** Extracts from the page already loaded in the site view; it never reloads it. */
    private fun maybeExtract() {
        if (nav.view != PageView.LOADING || !pageLoaded || extractingRevision == nav.revision || failedRevision == nav.revision) return
        val revision = nav.revision
        extractingRevision = revision
        // An AMP page left once and come back to, by Back or because its regular page sent back here: read it as it is.
        site.evaluateJavascript(if (nav.url in ampLeft) extractAmpScript else extractScript) { json ->
            // The page had not really finished: try again shortly, since another onPageFinished may never come
            // (the timeout still applies).
            if (json == "\"loading\"") {
                if (extractingRevision == revision) extractingRevision = -1
                handler.postDelayed({ if (nav.revision == revision) maybeExtract() }, LOADING_RETRY_MS)
                return@evaluateJavascript
            }
            // An AMP page whose regular page is elsewhere (issue #283): read that one, once. Coming back to the AMP page,
            // it is read itself, or Back would always lead to the regular page again. The address comes from the page's own
            // scripts, which can fake the check in extract.js: only a web address is followed, as from any other source.
            val canonical = json?.takeIf { it.startsWith("{\"canonical\"") }?.let { JSONObject(it).optString("canonical") }
            val regular = webUrl(canonical)
            val amp = nav.url
            if (regular != null && nav.revision == revision && amp != null && ampLeft.add(amp)) {
                load(secure(regular), Origin.INTERNAL) // https, as for any address opened
                return@evaluateJavascript
            }
            val found = canonical == null && json != null && json.startsWith("{")
            if (nav.finishExtraction(revision, found)) {
                if (found) {
                    article = withAllowedImages(json)
                    val url = nav.url
                    val extracted = JSONObject(json)
                    val title = extracted.optString("title")
                    // The quote card's source: this article, its text and language. Off the main thread: a long article takes seconds.
                    if (url != null) io.execute {
                        val text = Html.fromHtml(extracted.optString("content"), Html.FROM_HTML_MODE_LEGACY).toString()
                        CurrentArticle.add(url, title, text, extracted.optString("lang"), extracted = true)
                    }
                    if (url != null && title.isNotBlank()) io.execute { history.retitle(historyUrl(url), title) }
                }
                update()
                if (found) watchForWall(revision, WALL_CHECKS)
                else site.evaluateJavascript(wallScript) { if (it == "true") watchForAnswer(revision, ANSWER_CHECKS) }
            }
        }
    }

    /** The extracted article with the image addresses the reading view may load, checked by blocking (issue #189). */
    private fun withAllowedImages(json: String): String {
        val extracted = JSONObject(json)
        val page = extracted.optString("url")
        val found = extracted.optJSONArray("images") ?: JSONArray()
        val urls = (0 until found.length()).map { found.getString(it) }
        extracted.remove("images")
        return extracted.put("allowedImages", JSONArray(Adblock.allowedImages(urls, page, !prefs.adsAllowed(page)))).toString()
    }

    /** Checks once a second, for a while, whether a consent wall appeared behind the article being read. */
    private fun watchForWall(revision: Int, checks: Int) {
        handler.postDelayed({
            if (nav.revision != revision || nav.view != PageView.READER) return@postDelayed
            site.evaluateJavascript(wallScript) { result ->
                if (result == "true") {
                    if (nav.consentWall(revision)) {
                        update()
                        watchForAnswer(revision, ANSWER_CHECKS)
                    }
                } else if (checks > 1) {
                    watchForWall(revision, checks - 1)
                }
            }
        }, 1_000L)
    }

    /**
     * The original page shows a consent wall: once the person answers it, the wall goes away, often without
     * a reload. Then read the page again, as it is now.
     */
    private fun watchForAnswer(revision: Int, checks: Int) {
        handler.postDelayed({
            if (nav.revision != revision || nav.view != PageView.ORIGINAL) return@postDelayed
            site.evaluateJavascript(wallScript) { result ->
                if (nav.revision != revision) return@evaluateJavascript
                if (result == "false") {
                    nav.reloaded()
                    update()
                    maybeExtract()
                } else if (checks > 1) {
                    watchForAnswer(revision, checks - 1)
                }
            }
        }, 1_000L)
    }

    /**
     * A page's alert(), confirm(), prompt() and "Leave site?" as Android dialogs titled with the site, as in Chrome.
     * Only while the original page is on screen: behind the reading view they close by themselves, as they did
     * with no WebChromeClient. From a page's second dialog the person can stop the rest, until the page changes.
     */
    /**
     * Camera, Video and Files, as in Chrome: the files the page accepts, several when it allows it.
     * Photos and videos go through the phone's camera app, so Prosa needs no camera permission.
     */
    private fun chooseFiles(params: WebChromeClient.FileChooserParams) {
        val types = params.acceptTypes.flatMap { it.split(',') }.map { it.trim().lowercase() }.filter { it.isNotEmpty() }
            .map { if (it.startsWith('.')) MimeTypeMap.getSingleton().getMimeTypeFromExtension(it.substring(1)) ?: "*/*" else it }
            .distinct()
        val any = types.isEmpty() || "*/*" in types
        val files = Intent(Intent.ACTION_GET_CONTENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*")
            .putExtra(Intent.EXTRA_ALLOW_MULTIPLE, params.mode == WebChromeClient.FileChooserParams.MODE_OPEN_MULTIPLE)
        if (!any) files.putExtra(Intent.EXTRA_MIME_TYPES, types.toTypedArray())
        val cameras = mutableListOf<Intent>()
        if (any || types.any { it.startsWith("image/") }) {
            val file = java.io.File(java.io.File(cacheDir, "camera").apply { mkdirs() }, "photo-${System.currentTimeMillis()}.jpg")
            val uri = FileProvider.getUriForFile(this, "$packageName.fileprovider", file)
            photo = file
            cameras += Intent(MediaStore.ACTION_IMAGE_CAPTURE).putExtra(MediaStore.EXTRA_OUTPUT, uri).apply {
                clipData = ClipData.newRawUri(null, uri) // carries the write grant through the chooser
                addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION or Intent.FLAG_GRANT_READ_URI_PERMISSION)
            }
        }
        if (any || types.any { it.startsWith("video/") }) cameras += Intent(MediaStore.ACTION_VIDEO_CAPTURE)
        try {
            filePicker.launch(Intent.createChooser(files, null).putExtra(Intent.EXTRA_INITIAL_INTENTS, cameras.toTypedArray()))
        } catch (_: ActivityNotFoundException) {
            fileChosen?.onReceiveValue(null)
            fileChosen = null
        }
    }

    /** Back from what a page showed full screen: Prosa's bar and the system bars return. */
    private fun leaveFullScreen() {
        val view = fullView ?: return
        fullView = null
        (window.decorView as FrameLayout).removeView(view)
        WindowCompat.getInsetsController(window, window.decorView).show(WindowInsetsCompat.Type.systemBars())
        fullClosed?.onCustomViewHidden()
        fullClosed = null
    }

    private inner class SiteChrome : WebChromeClient() {
        private var page: String? = null
        private var shown = 0
        private var stopped = false

        private fun show(url: String, closed: () -> Unit, build: MaterialAlertDialogBuilder.() -> Unit): Boolean {
            val key = "${nav.revision} $url" // a new load of the same address is a new page too
            if (key != page) {
                page = key
                shown = 0
                stopped = false
            }
            if (site.visibility != View.VISIBLE || stopped) {
                closed()
                return true
            }
            shown++
            MaterialAlertDialogBuilder(this@MainActivity)
                .setTitle(getString(R.string.site_says, siteOf(url) ?: url))
                .apply(build)
                .apply { if (shown > 1) setNeutralButton(R.string.stop_page_dialogs) { _, _ -> stopped = true; closed() } }
                .setOnCancelListener { closed() }
                .show()
            return true
        }

        override fun onJsAlert(view: WebView, url: String, message: String, result: JsResult) =
            show(url, { result.confirm() }) {
                setMessage(message).setPositiveButton(android.R.string.ok) { _, _ -> result.confirm() }
            }

        override fun onJsConfirm(view: WebView, url: String, message: String, result: JsResult) =
            show(url, { result.cancel() }) {
                setMessage(message)
                    .setPositiveButton(android.R.string.ok) { _, _ -> result.confirm() }
                    .setNegativeButton(android.R.string.cancel) { _, _ -> result.cancel() }
            }

        override fun onJsPrompt(view: WebView, url: String, message: String, defaultValue: String?, result: JsPromptResult): Boolean {
            val field = EditText(this@MainActivity).apply {
                setText(defaultValue)
                isSingleLine = true
            }
            val box = FrameLayout(this@MainActivity).apply {
                val side = dp(24).toInt()
                setPadding(side, 0, side, 0)
                addView(field)
            }
            return show(url, { result.cancel() }) {
                setMessage(message).setView(box)
                    .setPositiveButton(android.R.string.ok) { _, _ -> result.confirm(field.text.toString()) }
                    .setNegativeButton(android.R.string.cancel) { _, _ -> result.cancel() }
            }
        }

        // Location (issue #159): Prosa asks once per site and remembers the answer; the WebView remembers nothing.
        override fun onGeolocationPermissionsShowPrompt(origin: String, callback: GeolocationPermissions.Callback) {
            val site = siteOf(origin) ?: return callback.invoke(origin, false, false)
            when (prefs.locationAllowed(site)) {
                true -> giveLocation(origin, callback)
                false -> callback.invoke(origin, false, false)
                null -> MaterialAlertDialogBuilder(this@MainActivity)
                    .setMessage(getString(R.string.location_ask, site))
                    .setNegativeButton(R.string.block) { _, _ ->
                        prefs.setLocationAllowed(site, false)
                        callback.invoke(origin, false, false)
                    }
                    .setPositiveButton(R.string.allow) { _, _ ->
                        prefs.setLocationAllowed(site, true)
                        giveLocation(origin, callback)
                    }
                    .setOnCancelListener { callback.invoke(origin, false, false) } // Back: no answer, nothing remembered
                    .show()
            }
        }

        // A page asks for full screen (requestFullscreen): over everything, Prosa's bar and the system bars included.
        override fun onShowCustomView(view: View, callback: CustomViewCallback) {
            if (fullView != null) return callback.onCustomViewHidden()
            fullView = view
            fullClosed = callback
            (window.decorView as FrameLayout).addView(view, FrameLayout.LayoutParams(MATCH_PARENT, MATCH_PARENT))
            WindowCompat.getInsetsController(window, window.decorView).apply {
                systemBarsBehavior = WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
                hide(WindowInsetsCompat.Type.systemBars())
            }
        }

        override fun onHideCustomView() = leaveFullScreen()

        override fun onShowFileChooser(view: WebView, callback: ValueCallback<Array<Uri>>, params: FileChooserParams): Boolean {
            fileChosen?.onReceiveValue(null)
            fileChosen = callback
            chooseFiles(params)
            return true
        }

        // Prosa gives sites no camera and no microphone (issue #160): say so, once per page, and offer another browser.
        private var mediaRefused = -1

        override fun onPermissionRequest(request: PermissionRequest) {
            request.deny()
            val media = setOf(PermissionRequest.RESOURCE_VIDEO_CAPTURE, PermissionRequest.RESOURCE_AUDIO_CAPTURE)
            if (request.resources.none { it in media } || mediaRefused == nav.revision) return
            mediaRefused = nav.revision
            val page = nav.url ?: return
            Snackbar.make(bar, R.string.no_camera_microphone, EXPLAIN_MS).setAnchorView(bar)
                .setAction(R.string.open_elsewhere) { openElsewhere(page) }
                .apply { view.findViewById<TextView>(com.google.android.material.R.id.snackbar_text).maxLines = 4 }
                .show()
        }

        override fun onJsBeforeUnload(view: WebView, url: String, message: String, result: JsResult): Boolean {
            if (site.visibility != View.VISIBLE) {
                result.confirm()
                return true
            }
            MaterialAlertDialogBuilder(this@MainActivity)
                .setTitle(R.string.leave_site)
                .setMessage(R.string.leave_site_changes)
                .setPositiveButton(R.string.leave) { _, _ -> result.confirm() }
                .setNegativeButton(android.R.string.cancel) { _, _ -> result.cancel() }
                .setOnCancelListener { result.cancel() }
                .show()
            return true
        }
    }

    private inner class SiteClient : WebViewClient() {
        // Keep non-web schemes out of the site view: a tapped link to an app goes to Android,
        // the rest (javascript:, file:..., or a page that goes to an app by itself) stops here.
        override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
            val url = request.url.toString()
            if (webUrl(url) == null) {
                if (request.hasGesture()) openApp(url)
                return true
            }
            if (request.isForMainFrame && toApp(url) { view.loadUrl(url) }) return true
            if (request.isForMainFrame && request.url.scheme == "http") {
                view.loadUrl(secure(url))
                return true
            }
            return false
        }

        // The page itself did not load (no connection, no such site, no https): never leave earlier content
        // on screen as if it were this page. The original page shows the error, and another browser is offered.
        override fun onReceivedError(view: WebView, request: WebResourceRequest, error: WebResourceError) {
            if (!request.isForMainFrame || error.description == "net::ERR_ABORTED") return // aborted: a file, or another load
            failedRevision = nav.revision
            if (nav.finishExtraction(nav.revision, false)) update()
            offerElsewhere(R.string.page_failed, request.url.toString(), retry = true)
        }

        // Trackers always, ads unless allowed for the site (issue #191).
        override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse? = blocked(request)

        // Links, redirects and back/forward inside the site are internal navigation.
        override fun onPageStarted(view: WebView, url: String, favicon: Bitmap?) {
            loadingPage = url
            blockedTrackers.set(0)
            blockedAds.set(0)
            closeFind()
            pageLoaded = false
            awaitingStart = false
            if (url != nav.url) {
                leavePage(url)
                nav.navigate(url, Origin.INTERNAL)
                update()
            } else if (nav.view == PageView.ORIGINAL && nav.mode == Mode.READER) {
                nav.reloaded()
                update()
            }
            goingBack = false
        }

        // The external page is now the current entry: drop the pages visited before it.
        override fun doUpdateVisitedHistory(view: WebView, url: String, isReload: Boolean) {
            if (newHistory && !awaitingStart) {
                view.clearHistory()
                newHistory = false
            }
        }

        override fun onPageFinished(view: WebView, url: String) {
            if (!finishCounts(awaitingStart, url, nav.url)) return // the previous page finished after a new load was requested
            awaitingStart = false
            pageLoaded = true
            view.evaluateJavascript(FIT_IMAGE_SCRIPT, null) // the script checks itself that the page is an image
            // The page the user asked for (or a search), not the frames or redirects around it; before the extraction,
            // whose title replaces this one.
            val current = nav.url
            if (current != null && webUrl(url) != null && historyUrl(url) == historyUrl(current)) {
                val title = view.title?.takeIf { it.isNotBlank() } ?: current
                val now = System.currentTimeMillis()
                io.execute { history.record(historyUrl(current), title, now) }
                // The quote card's source: the original page's text counts as well as the extracted article's.
                view.evaluateJavascript(PAGE_TEXT_SCRIPT) { json ->
                    if (nav.url != current || json == null || !json.startsWith("{")) return@evaluateJavascript
                    io.execute {
                        val page = JSONObject(json)
                        CurrentArticle.add(current, page.optString("title"), page.optString("text"), page.optString("lang"), extracted = false)
                    }
                }
            }
            maybeExtract()
            watchForEmptyPage(nav.revision)
        }
    }
}
