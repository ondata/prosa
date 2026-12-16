---
type: Reference
title: Opening a local HTML file - research
description: How file managers hand an HTML file to an app, how a WebView could show it safely, and what it would cost Prosa - the facts behind "not now".
tags: [research, local-file, webview, android, future-ideas]
timestamp: 2026-12-16
---

# How file managers hand a file to an app, and how a WebView can show it safely

Research for [#372](https://github.com/ondata/prosa/issues/372), a child of the map [#371](https://github.com/ondata/prosa/issues/371). It also feeds [#378](https://github.com/ondata/prosa/issues/378) (is it worth the cost?) through the last section. Written 2026-12-16. The decision was "not now": the idea waits in [Future ideas](future-ideas.md).

Every claim cites its source; numbers in brackets refer to [Sources](#sources). **Unverified** marks what I could not check against a primary source; nothing here was run on a phone. Prosa's code is cited at commit `193e7b5` (main).

## Short answers

1. **What senders send.** AOSP's file manager (DocumentsUI, the base of the "Files" app on Pixels) and Material Files both send `ACTION_VIEW` with a `content://` URI, an explicit MIME type and `FLAG_GRANT_READ_URI_PERMISSION`. For a share they send `ACTION_SEND` with the URI in `EXTRA_STREAM`. `file://` is out: a sender that targets API 24 or later is not supposed to expose one, and Prosa could not read it anyway. The MIME type is whatever the platform's extension table says: `.html` and `.htm` are `text/html`, `.mht` is `multipart/related`, and **`.mhtml` has no entry, so it becomes `application/octet-stream`** (read from AOSP's tables, not seen on a device). Chrome saves offline pages as MHTML in `Download/` with type `multipart/related`, set twice because MediaStore resets it to `application/octet-stream`. Files by Google and Samsung My Files are closed source: **unverified**.
2. **Intent filters.** A filter with `scheme="content"` plus `mimeType="text/html"` (and `application/xhtml+xml`) catches HTML from file managers without claiming every file; that is what Chrome does. For MHTML, add `multipart/related` and `message/rfc822`. A `.mhtml` sent as `application/octet-stream` can only be caught by claiming `*/*` or `application/octet-stream`, and `pathPattern` cannot narrow that for `content://`, because content URIs usually carry no file name. Chrome claims `*/*` + `.mhtml` path patterns only for `file://`.
3. **Loading the bytes.** Prosa reads the bytes itself through `ContentResolver`, and the WebView never sees a `content://` or `file://` URL. Then either:
   - serve the bytes from `shouldInterceptRequest` at a reserved virtual https address (the `WebViewAssetLoader` pattern), optionally with a `Content-Security-Policy: sandbox` header to give the page an opaque origin; or
   - use `loadDataWithBaseURL` with a null or virtual base.
   Either way `allowFileAccess` and `allowContentAccess` can be `false`. Prosa targets API 37, so `allowFileAccess` already defaults to `false`, but **`allowContentAccess` defaults to `true` and Prosa does not set it**. Never use the saved page's original URL as the base: the file would get that site's origin, cookies and storage. Through `shouldInterceptRequest`, Blink detects the character encoding. Through `loadDataWithBaseURL`, Prosa must decode the bytes into a String itself.
4. **MHTML from a stream: no, by reading Chromium's source.** Chromium renders MHTML only from `file:`, `content:` (Android) or, through the WebView's own loader, http(s). An http(s) MHTML response that has headers must be downloaded unless the embedder allows it. WebView keeps the default, which refuses, and every `shouldInterceptRequest` response has headers. So MHTML would need a `content://` or `file://` URL, that is `allowContentAccess` or `allowFileAccess`. MHTML is always loaded sandboxed with an opaque origin, and scripts run only behind a feature flag, so `evaluateJavascript` (the extraction) may not run: **unverified**.
5. **Other browsers.**
   - **Chrome and Kiwi** claim `content://` HTML and MHTML.
   - **Firefox for Android (Fenix) today** claims no local HTML at all, only `content://` PDF.
   - **Fennec** (the old Firefox) claimed `file`/`content` + `text/html`.
   - **Privacy Browser** claims `content://` `text/*`, `image/*` and MHTML types. It loads the `content://` URL straight into its WebView, and for MHTML copies the file to its cache and loads it as `file://` with `allowFileAccess = true`.

   No one in this sample reads the bytes and serves them from a virtual origin. That would be Prosa's own design.

## 1. What file managers and Chrome send

### AOSP DocumentsUI (Files on Pixel and stock Android)

- **Open.** `AbstractActionHandler.buildViewIntent` creates `ACTION_VIEW` with `setDataAndType(doc.getDocumentUri(), doc.mimeType)` and flags `FLAG_GRANT_READ_URI_PERMISSION | FLAG_ACTIVITY_SINGLE_TOP`, plus `FLAG_GRANT_WRITE_URI_PERMISSION` when the document is writable [1]. The URI is a `content://` document URI from the provider that owns the file, for example `com.android.externalstorage.documents`.
- **Share.** `ActionHandler.shareSelectedDocuments` (single file) creates `ACTION_SEND`, `setType(doc.mimeType)`, `EXTRA_STREAM` = document URI, `FLAG_GRANT_READ_URI_PERMISSION`, category `DEFAULT` [2].
- **MIME type.** For files on shared storage, `FileSystemProvider.getDocumentType` takes the extension, asks `MimeTypeMap`, and falls back to `ContentResolver.MIME_TYPE_DEFAULT` (`application/octet-stream`) [3]. The platform tables give:
  - `text/html html htm shtml` and `multipart/related`, with no extension, in `mime.types` [4];
  - `?multipart/related mht` in `android.mime.types` [5].

  So `.html` and `.htm` → `text/html`, `.mht` → `multipart/related`, `.mhtml` → `application/octet-stream`. This is read from the tables, not observed. Device makers can add a `vendor.mime.types`, so a particular phone may differ: **unverified**.
- The Pixel's "Files" is Google's build of DocumentsUI, not necessarily AOSP `main`: **unverified** that it behaves the same.

### Material Files (open source)

- **Open.** `OpenFileJob` sends `file.fileProviderUri.createViewIntent(mimeType)`, which is `ACTION_VIEW` + `setDataAndType` + `FLAG_GRANT_READ_URI_PERMISSION`, plus `FLAG_GRANT_WRITE_URI_PERMISSION` [6]. The URI is `content://` from Material Files' own `FileProvider`, or the `DocumentsContract` URI when the file came from one [7].
- **Display name.** That provider answers `OpenableColumns.DISPLAY_NAME` and `SIZE` [7].
- **MIME type.** `MimeType.guessFromExtension` uses a small override table, then the platform's `MimeTypeMap`, then `GENERIC` = `application/octet-stream` [8][9]. Neither table maps `mhtml`, so a `.mhtml` file goes out as `application/octet-stream`.
- **Share.** It uses `createSendStreamIntent` (`EXTRA_STREAM`, through `ShareCompat`) [6].

### Files by Google, Samsung My Files

Closed source. What they send for `.html`, `.htm` and `.mhtml` (MIME type, URI authority, display name) is **unverified**. It needs a phone test: a log of the incoming intent in a debug build, or `adb logcat` with ActivityManager's `START` lines.

### Not `file://`

`FileUriExposedException` is thrown when an app targeting API 24 (N) or later exposes a `file://` URI to another app. It is "not always thrown", so it is a diagnostic, not a guarantee [10]. Prosa holds no storage permission (AndroidManifest.xml), so a `file://` path into shared storage would not be readable anyway.

### The grant and how long it lasts

- `FLAG_GRANT_READ_URI_PERMISSION` grants the recipient read access to the URI in the data and in ClipData [11].
- Android's guide says grants "expire automatically when the receiving app's task stack is finished" [12].
- In AOSP, an intent grant is held by the receiving activity's `UriPermissionOwner`. `ActivityRecord.removeFromHistory` calls `removeUriPermissionsLocked()` [13].

**Consequence for Prosa.** `LinkActivity` is `noHistory`, lives in its own task and finishes at once. It forwards with `Intent(intent).setClass(…).setFlags(FLAG_ACTIVITY_NEW_TASK)`, and `setFlags` replaces all flags, so the grant flag is dropped (LinkActivity.kt:14). Either `LinkActivity` reads the bytes before finishing, or it forwards with `addFlags(FLAG_GRANT_READ_URI_PERMISSION)` so that `MainActivity` receives its own grant. That a caller holding a grant can pass it on matches the grant flow in `UriGrantsManagerService` [14], but forwarding to the same app was **not tested**. After process death the grant is gone either way, so a History entry cannot reopen the file.

### Display name and size

Query `OpenableColumns.DISPLAY_NAME` and `SIZE` with `ContentResolver.query`, and the type with `ContentResolver.getType` [15]. A provider may omit `SIZE`, so a size limit has to be enforced while reading.

### Chrome: how it saves pages offline, and how it opens them

- **Saving.** Chrome's "Download page" writes an MHTML archive. On Android Q and later, `OfflinePageArchivePublisherBridge.publishArchiveToDownloadsCollection` inserts it into `MediaStore.Downloads` under `Download/`, with `DISPLAY_NAME` = the page title and `MIME_TYPE` = `multipart/related`. It then sets the MIME type again, because "Android Q's MediaStore.Downloads has an issue that the custom mime type which is not supported by MimeTypeMap is overridden to `application/octet-stream`" (crbug.com/40101648) [16].
- **File extension.** Which extension the file gets on disk, `.mhtml` or `.mht`, depends on MediaProvider: **unverified**.
- **Opening.** Chrome's manifest declares these filters [17]:
  - `VIEW` + `content` + `text/html`, `text/plain`, `application/xhtml+xml`;
  - `VIEW` + `file` + `multipart/related`, and `VIEW` + `content` + `multipart/related`;
  - `VIEW` + `file`/`content` + `message/rfc822`;
  - for `file` only, `host="*"` with `pathPattern`s for `.mhtml` and `.mht` (up to ten dots), once without a MIME type and once with `mimeType="*/*"`, "Used for handling intent send by ShareIt".
- **Rendering.** Chromium lets content and file URLs render as MHTML (see §4).
- **Chrome as a sender.** How Chrome opens or shares a downloaded `.html` file, when the person taps it in Chrome's Downloads, was not examined: **unverified**.

## 2. Intent filters that catch HTML without claiming every file

The data test, from the intents guide [18]:

- A filter that lists only a MIME type is "presumed to support `content:` and `file:` data".
- For a `content:` URI the type is the explicit one, or else the one the provider resolves.
- MIME matching is case-sensitive, so types must be written in lower case [19].

Recommended shape (Chrome's, restricted to what Prosa needs):

```xml
<intent-filter>
    <action android:name="android.intent.action.VIEW" />
    <category android:name="android.intent.category.DEFAULT" />
    <data android:scheme="content" />
    <data android:mimeType="text/html" />
    <data android:mimeType="application/xhtml+xml" />
</intent-filter>
```

- **No `BROWSABLE`.** A web page cannot launch it then, because Chrome and Prosa's own `openApp` send browsable intents.
- **No `file` scheme.** See §1.
- **`text/plain` left out.** Chrome claims it, but Prosa would then appear for every `.txt`. That is out of scope (map #371).
- **MHTML, if kept.** Add `multipart/related` and `message/rfc822`. A `.mhtml` that arrives as `application/octet-stream` is not caught.
- **`pathPattern` on `content://`.** It only works with a scheme *and* a host [19]. Document URIs carry the name percent-encoded in a document ID (`primary%3ADownload%2Fx.html`), and MediaStore and FileProvider URIs often carry no name at all (`content://media/external/downloads/123`, Material Files' encoded path). So a path filter for `.mhtml` on `content://` would also need `host="*"`, and would still miss most senders.
- **The `*/*` alternative.** Claiming `*/*` (Chrome does it only for `file`) puts Prosa in the chooser for every file. That breaks "without claiming every file".
- **`pathSuffix`** and `pathAdvancedPattern` exist only from API 31 [19]. Prosa's minimum is 29.
- **`ACTION_SEND`.** Today Prosa's `SEND` filter is `text/plain`, read as a link from `EXTRA_TEXT` (MainActivity.kt:1035). A shared HTML file would need `SEND` + `mimeType="text/html"`, with the URI in `EXTRA_STREAM`.

## 3. Ways to put the bytes in the WebView

### Settings, defaults and Prosa today

| Setting | Default for Prosa (targetSdk 37) | Source | Set in Prosa? |
|---|---|---|---|
| `allowFileAccess` | `false` (true only when targeting Q/29 and below) | [20] | no |
| `allowContentAccess` | **`true`** (true when targeting `CINNAMON_BUN` = 37 and below, false above) | [20][21] | no |
| `allowFileAccessFromFileURLs`, `allowUniversalAccessFromFileURLs` | `false` (deprecated in API 30) | [20] | no |
| `defaultTextEncodingName` | `"UTF-8"` | [20] | no |

The defaults follow the app's `targetSdk`, not the device's API level. Two cases:

- **The site view.** It sets only `javaScriptEnabled` and `domStorageEnabled` (MainActivity.kt:305–306), so `allowContentAccess` is `true` there today. The doc's note: "Apps should not open `content://` URLs from any external source in WebView… you should explicitly set this value to `false`" [20].
- **The reader view.** Tauri creates it, in the untracked `generated/` folder, and its settings were not checked: **unverified**.

What a web page can do with `content://` today, per WebView's own design doc [22]:

- "Pages loaded with any scheme other than `content://` can't load `content://` page in iframes and they can not specify `content://` URLs for sub-resources."
- A page *loaded from* `content://` can load `content://` subresources, but its XHR to other `content://` URLs fails, because each one is an opaque origin.

So an https page in Prosa cannot reach `content://` today. A Local file loaded *as* `content://` could show any `content://` URI that Prosa's process can read: Prosa's own `FileProvider` (photos, quote cards and images in the cache, `file_paths.xml`), and URIs granted to Prosa earlier. **That is more than a web page can do.**

### Options

**A. `loadUrl(content://…)` directly** (Privacy Browser's way [23]).
- It needs `allowContentAccess = true`, and gives the page a `content:` origin.
- It breaks the rule (see above) and needs `content` out of `UNSAFE_SCHEMES`.
- It needs no byte handling, and it is the only way, with B, to render MHTML (§4).

**B. Copy to cache and `loadUrl(file://…)`** (Privacy Browser's way for MHTML [23]).
- It needs `allowFileAccess = true`, and the docs advise against it for files from external sources [20][24].
- It breaks the rule.

**C. `loadDataWithBaseURL(base, html, "text/html", null, history)`** [25][26].
- **Origin.** It comes from `base`, and so does the base for relative URLs. With a null or non-http base, `window.origin` is `"null"` (opaque) [25].
- **Local files.** Content "can access local device files (via 'file' scheme URLs) only if baseUrl specifies a scheme other than 'http', 'https', 'ftp', 'ftps', 'about' or 'javascript'" [25]. So the base must be http(s) or null, never `file:` or `content:`.
- **The base must not be the page's original URL**, from SingleFile's "saved from" comment or MHTML's `Snapshot-Content-Location`. The file would then run with that real site's origin, and the site view has DOM storage and cookies. A file could read or plant storage for any site it names.
- **The base must not be `http://tauri.localhost`.** That origin is the only one allowed to post to the native `letturaNative` listener (MainActivity.kt:514).
- **Encoding.** The `data` argument is a `String`, and `encoding` is "unused when baseUrl is an HTTP(S) URL" [26]. So Prosa must decode the bytes itself: BOM, `<meta charset>`, else UTF-8. The WebView cannot sniff, because it never sees bytes.
- **History.** `historyUrl` becomes the history entry [25]. Whether Back to that entry re-renders the data, and what `onPageStarted` and `onPageFinished` report as URL, is **unverified**. Prosa's page lifecycle compares that URL with `nav.url` and with `webUrl` (MainActivity.kt:2180, 2200, 2208).
- **Relative subresources** resolve against the base. With a null base they fail. With a virtual https base they go to the network unless intercepted.

**D. Serve the bytes from `shouldInterceptRequest` at a virtual https URL** (the `WebViewAssetLoader` pattern [27][28]).
- **The address.** Load something like `https://appassets.androidplatform.net/local/<random>/<name>.html`. The domain is "reserved for Android applications to intercept requests" [27]. In `shouldInterceptRequest`, return `WebResourceResponse("text/html", null, 200, "OK", headers, stream)` for that exact path [29].
- **Encoding.** With `encoding = null` the response is decoded by the engine as for any http response. The guidance is to pass `null` when the encoding is unknown and never a Content-Encoding value [29]. That Blink then runs the normal meta-charset prescan and falls back to `defaultTextEncodingName` matches the HTTP path, but it was **not tested** in WebView.
- **Origin.** It is `https://appassets.androidplatform.net`, the same for every Local file, so all of them would share localStorage. Two ways out:
  - a random subdomain per file;
  - **a `Content-Security-Policy: sandbox allow-scripts` response header** (no `allow-same-origin`). Chromium adds a CSP's sandbox flags to the committed sandbox flags [30], which gives the document an opaque origin like `loadData`, while scripts and the extraction keep running. That `evaluateJavascript` works in such a document is **unverified**.
- **Relative URLs.** For other paths on the virtual host the handler must answer 404, not `null`. `null` means "WebView will continue to load the resource as usual" [31], that is, to the network at the real domain.
- **Settings.** Both `allowFileAccess` and `allowContentAccess` can be `false`, as the asset loader sample sets them [27].
- **Reload and Back** re-request the URL, so they work for as long as Prosa keeps the bytes (in memory or in its cache).
- **Fit with Prosa.** Prosa's `SiteClient.shouldInterceptRequest` already exists, for blocking (MainActivity.kt:2170). The virtual URL passes `webUrl()`, so the rest of the navigation machinery runs unchanged. See §6 for what that costs.

**E. Parse without rendering** (`DOMParser` in a page). Not explored as a way to show the page. It would give the reading view without an original view. That is a product question, not answered here.

**Recommendation from the sources.** The Android docs recommend D (or C with an http(s) base), with file and content access off [24][27][28][32]. WebView's own design doc says the same for local resources [22].

## 4. Can Android's WebView load MHTML from a stream?

No. This is inferred from Chromium's source, not observed:

- Blink `MHTMLArchive::CanLoadArchive` allows local schemes (`file:`), http(s) and, on Android, `content:` [33]. The browser-side `CanLoadMhtmlArchiveFromURL` matches it [34].
- `download_utils::MustDownload`: a response *with headers* and an MHTML MIME type is rendered only for `file:` and (Android) `content:` URLs. Otherwise it is downloaded unless `ContentBrowserClient::AllowRenderingMhtmlOverHttp` returns true [35]. The default returns `false` [36], and WebView's `AwContentBrowserClient` does not mention MHTML (grep of [37]).
- Responses from `shouldInterceptRequest` are built by `AndroidStreamReaderURLLoader`, which always creates `HttpResponseHeaders` with an `HTTP/1.1 200` status line and the `Content-Type` [38][39]. So an intercepted `multipart/related` response would be a download, which goes to Prosa's `DownloadListener`.
- `loadDataWithBaseURL`/`loadData` use a `data:` URL internally [25]. `data:` is not in the allowed schemes.

So rendering MHTML requires a `content://` URL (`allowContentAccess`) or a `file://` copy (`allowFileAccess`), the two options the safety rule excludes. Two more facts:

- **The sandbox.** MHTML documents are always forced into a sandbox: an opaque origin, no `allow-same-origin`. Scripts are allowed only when the `MHTML_Improvements` feature is on [30]. Whether `evaluateJavascript`, and so Prosa's extraction, runs in a scriptless sandboxed MHTML document is **unverified**. It decides the MHTML question in #373.
- **The way out.** Parse MHTML in Kotlin: take the `text/html` part, decode quoted-printable and the charset, and serve it as option D, with no subresources or with images inlined. That is more code (see §6), and it loses what the archive keeps for the extraction to read (already noted as "poorer" in #371).

## 5. Other Android browsers

| Browser | Filter for local HTML | How it loads | Source |
|---|---|---|---|
| Chrome | `content` + `text/html`, `text/plain`, `application/xhtml+xml`; MHTML on `file`/`content`; `.mhtml`/`.mht` path patterns + `*/*` on `file` | Chromium loads `content:`, and MHTML from `file:`/`content:` [33][35] | [17] |
| Kiwi (archived, a Chromium fork) | as Chrome, plus path patterns on `content` too | as Chrome | [40] |
| Firefox for Android (Fenix) | **none** for HTML; only `content` + `application/pdf` | n/a | [41] |
| Fennec (Firefox ≤ 68) | `file`, `http`, `https`, `content` + `text/html`, `text/plain`, `application/xhtml+xml`, `image/svg+xml` | not examined: **unverified** | [42] |
| Privacy Browser | `content` + `text/*`, `image/*`, `multipart/related`, `message/rfc822` | `loadUrl` of the `content://` URL (default content access on); MHTML copied to cache and loaded as `file://` with `allowFileAccess = true` | [23][43] |

## 6. Maintenance cost for Prosa (for #378)

This section is about the leanest approach found: option D, with the bytes read natively and served at a virtual https URL. It gives no go/no-go.

The approach in brief (**estimate**):

1. Add a `content` + `text/html` filter.
2. `LinkActivity` keeps the grant.
3. `handleIntent` reads at most N bytes through `ContentResolver`, keeps them under a random path, and calls `open(virtualUrl)`.
4. `SiteClient.shouldInterceptRequest` serves that path, with a CSP sandbox header, and answers 404 for other paths on the virtual host.

Because the virtual URL passes `webUrl()`, navigation, extraction and blocking run unchanged. The special cases are where a page's address is *shown, kept or handed on*.

"Verified" means I read the line at `193e7b5`. "Estimate" means a judgement of what the change needs.

| Place | Code (verified) | Does D avoid the special case? |
|---|---|---|
| Intake | `LinkActivity.kt:14` (`setFlags` drops the grant); `MainActivity.handleIntent` 1032–1038 takes only `webUrl` links; manifest filters | **No.** New filter, grant kept, a content branch that reads bytes, size limit, display name (estimate ~40–60 lines) |
| `UNSAFE_SCHEMES` | `MainActivity.kt:138`, used in `openApp` 1060 and the link menu 1111 | **Yes.** `content`/`file` never reach the WebView; the set stays as it is |
| Serving | `SiteClient.shouldInterceptRequest` 2170 → `blocked()` | **No.** A branch before `blocked()`, 404 for other virtual paths, the store of bytes and when to free it (estimate ~20–30 lines) |
| Address bar | `showAddress` 1832–1850 shows host + path and a lock for https | **No.** It would show `appassets.androidplatform.net/local/…` with a lock. It needs a "file name, no lock" case (estimate ~5–10 lines) |
| History | `onPageFinished` records when `webUrl(url) != null` (2206–2210); `retitle` 1913; `HistoryActivity` reopens a stored URL (not read in detail) | **No.** The virtual URL would be recorded and is dead after the bytes or the process are gone. It needs a "do not record" condition (estimate 1–3 lines), or a real design if Local files must appear in History |
| Preferred view per site | `Navigation(preferred)` 168, `Prefs.preferredView`/`siteOf` (host); long press 1425–1435; toggle 1501–1508 | **Partly.** It works, but every Local file shares one "site" (`appassets.androidplatform.net`), which would also be listed in History's settings. Accepting that costs 0 lines; hiding it is a condition in 2–3 places |
| Ads and trackers | `blocked()` 1021 uses `loadingPage` as the source; `adsSwitch`/`blockedLine` 851–873 per site; `allowedImages` 1929 | **Yes for blocking.** External subresources are third-party to the virtual host and are blocked as on any page. The per-site ads switch would apply to "all Local files" as one site: 0 lines if accepted |
| Share, Copy link | menu 816–819 and 828–831 share or copy `nav.url` | **No.** It would hand on a meaningless URL. Disable them for Local files (estimate 2 conditions) |
| Open in another browser | menu 832–835; `offerElsewhere` 1609–1623 (empty page, failure); paywall snackbar 2120–2122; error 2166 | **No.** Another browser would request the real domain. 3–4 call sites need a guard (estimate ~5–10 lines) |
| Reload | menu 800–806 `site.reload()`; retry 1631 | **Yes**, while the bytes are kept: the WebView re-requests the virtual URL. After process death the 404 path shows and offers "open elsewhere", see the row above |
| Back | `site.goBack()` 433–435 | **Yes**, while the bytes are kept (the same mechanism). Not tested |
| Recents / assistant | `onProvideAssistContent` 469 publishes `nav.url` as `webUri` | **No.** Skip it for Local files (1 line) |
| Save as Markdown, quote card source | `saveMarkdown` 1274–1300 puts `url` in the note; `CurrentArticle.url` used as the card's source (`CartolinaActivity.kt:73–75`) | **No.** A virtual URL as "source". Use the file name or nothing (estimate ~5 lines) |
| Menu header | `fillMenu` 772–789 shows `siteOf(url)` and its initial | **No**, cosmetically: it would show `appassets.androidplatform.net` (estimate ~3 lines) |
| Relative images in the reading view | the reader receives image URLs from the extraction (`allowedImages` 1929) | **No.** Relative images resolve to the virtual host and must be dropped, or the reader view must not fetch them from the network (estimate ~5 lines) |
| Site permissions (location) | `onGeolocationPermissionsShowPrompt` 2071–2072 keyed by `siteOf(origin)` | With the CSP sandbox the origin is opaque. What WebView then passes as `origin` is **unverified** |
| WebView settings | site view 305–306 sets neither access setting | Not needed for D, but `allowContentAccess = false` is recommended by the docs anyway (1 line) |

**Rough count (estimate):**
- **About 12–14 places** in `MainActivity.kt`, plus `LinkActivity.kt`, `AndroidManifest.xml` and possibly `CartolinaActivity.kt`.
- **New or changed Kotlin of the order of 100–200 lines**, most of it in intake and serving.
- Kotlin unit tests for the intake and the serving rules.
- MHTML through a Kotlin parser would add another 100+ lines (estimate). MHTML through `content://` is excluded by the rule.

**Non-code cost**, from AGENTS.md rules (verified that the rules exist):
- the user guide and the site, in English and Italian;
- `design/SPEC.md`;
- `GLOSSARY.md` already has the term;
- the sender behaviour (Files by Google, Samsung, grant lifetime, Back and reload) can only be checked on a phone, and phone checks need the maintainer.
- An open, ongoing cost: every future feature that touches `nav.url` (share, History, per-site choices) must ask "and for a Local file?".

## Open uncertainties

- What Files by Google and Samsung My Files send for `.html`, `.htm` and `.mhtml`: MIME type, authority, `DISPLAY_NAME`, flags.
- Whether a `.mhtml` arrives as `application/octet-stream` on real phones (vendor MIME tables), and which extension Chrome's saved pages get on disk.
- Whether `LinkActivity` re-granting to `MainActivity` works as read from AOSP. Whether grants survive `MainActivity` going to the background (`singleTask`, `moveTaskToBack`).
- `loadDataWithBaseURL`: what URL the page callbacks report, and whether Back re-renders the data.
- Option D: whether WebView's meta-charset sniffing behaves as for network responses, and whether `evaluateJavascript` runs under a CSP `sandbox allow-scripts` header.
- MHTML: whether `evaluateJavascript` runs in a sandboxed MHTML document. The no-stream conclusion is read from source, not run.
- The reader WebView's file and content settings, set by Tauri in the untracked `generated/` folder.
- Fennec's loading path for `content://` HTML.
- How Chrome opens and shares a downloaded `.html` from its own Downloads.

## Sources

AOSP refs: frameworks/base `1cdfff555f4a`, DocumentsUI `6b61c8e5a7bc`, mime-support `050677d03ae3` (main, 2026-12-16). Chromium `39b21b65c414` (main). Material Files `93c33396`. Firefox `40a223c3`. Privacy Browser `e451c68a`. Kiwi `86afd150`. Fennec esr68 `bb3f4406`.

1. AOSP DocumentsUI, `src/com/android/documentsui/AbstractActionHandler.java`, `buildViewIntent` — https://android.googlesource.com/platform/packages/apps/DocumentsUI/+/6b61c8e5a7bc/src/com/android/documentsui/AbstractActionHandler.java
2. AOSP DocumentsUI, `src/com/android/documentsui/files/ActionHandler.java`, share — https://android.googlesource.com/platform/packages/apps/DocumentsUI/+/6b61c8e5a7bc/src/com/android/documentsui/files/ActionHandler.java
3. AOSP `core/java/com/android/internal/content/FileSystemProvider.java`, `getDocumentType` — https://android.googlesource.com/platform/frameworks/base/+/1cdfff555f4a/core/java/com/android/internal/content/FileSystemProvider.java
4. AOSP `external/mime-support/mime.types` — https://android.googlesource.com/platform/external/mime-support/+/050677d03ae3/mime.types
5. AOSP `mime/java-res/android.mime.types` — https://android.googlesource.com/platform/frameworks/base/+/1cdfff555f4a/mime/java-res/android.mime.types
6. Material Files `util/IntentExtensions.kt` and `filejob/FileJobs.kt` (`OpenFileJob`) — https://github.com/zhanghai/MaterialFiles/blob/93c333960aa897836ba3f215a19d0cb0de494db1/app/src/main/java/me/zhanghai/android/files/filejob/FileJobs.kt
7. Material Files `file/FileProvider.kt` — https://github.com/zhanghai/MaterialFiles/blob/93c333960aa897836ba3f215a19d0cb0de494db1/app/src/main/java/me/zhanghai/android/files/file/FileProvider.kt
8. Material Files `file/MimeTypeConversionExtensions.kt` — https://github.com/zhanghai/MaterialFiles/blob/93c333960aa897836ba3f215a19d0cb0de494db1/app/src/main/java/me/zhanghai/android/files/file/MimeTypeConversionExtensions.kt
9. Material Files `file/MimeType.kt` (`GENERIC`) and `compat/MimeTypeMapCompat.kt` — https://github.com/zhanghai/MaterialFiles/tree/93c333960aa897836ba3f215a19d0cb0de494db1/app/src/main/java/me/zhanghai/android/files
10. `FileUriExposedException` — https://developer.android.com/reference/android/os/FileUriExposedException
11. `Intent.FLAG_GRANT_READ_URI_PERMISSION` — https://developer.android.com/reference/android/content/Intent#FLAG_GRANT_READ_URI_PERMISSION
12. Sharing a file, "Grant permissions for the file" — https://developer.android.com/training/secure-file-sharing/share-file
13. AOSP `services/core/java/com/android/server/wm/ActivityRecord.java` (`removeFromHistory`, `removeUriPermissionsLocked`) — https://android.googlesource.com/platform/frameworks/base/+/1cdfff555f4a/services/core/java/com/android/server/wm/ActivityRecord.java
14. AOSP `services/core/java/com/android/server/uri/UriGrantsManagerService.java` — https://android.googlesource.com/platform/frameworks/base/+/1cdfff555f4a/services/core/java/com/android/server/uri/UriGrantsManagerService.java
15. Retrieving file information — https://developer.android.com/training/secure-file-sharing/retrieve-info
16. Chromium `chrome/android/java/src/org/chromium/chrome/browser/offlinepages/OfflinePageArchivePublisherBridge.java`; `chrome/browser/offline_pages/android/offline_page_archive_publisher_impl.cc` — https://chromium.googlesource.com/chromium/src/+/39b21b65c414/chrome/android/java/src/org/chromium/chrome/browser/offlinepages/OfflinePageArchivePublisherBridge.java
17. Chromium `chrome/android/java/AndroidManifest.xml` — https://chromium.googlesource.com/chromium/src/+/39b21b65c414/chrome/android/java/AndroidManifest.xml
18. Intents and intent filters, "Data test" — https://developer.android.com/guide/components/intents-filters#DataTest
19. `<data>` manifest element — https://developer.android.com/guide/topics/manifest/data-element
20. `WebSettings` (`setAllowFileAccess`, `setAllowContentAccess`, `setAllowFileAccessFromFileURLs`, `setAllowUniversalAccessFromFileURLs`, `setDefaultTextEncodingName`) — https://developer.android.com/reference/android/webkit/WebSettings
21. `Build.VERSION_CODES.CINNAMON_BUN` = 37 — https://developer.android.com/reference/android/os/Build.VERSION_CODES#CINNAMON_BUN
22. Chromium `android_webview/docs/cors-and-webview-api.md` — https://chromium.googlesource.com/chromium/src/+/39b21b65c414/android_webview/docs/cors-and-webview-api.md
23. Privacy Browser `MainWebViewActivity.kt` (`allowFileAccess = true` for MHT, MHT copy to cache, intent `data` loaded as URL) — https://gitweb.stoutner.com/?p=PrivacyBrowserAndroid.git;a=blob;f=app/src/main/java/com/stoutner/privacybrowser/activities/MainWebViewActivity.kt;hb=e451c68a528bd81b5149848035b3345dda35298e
24. WebViews – Unsafe File Inclusion — https://developer.android.com/privacy-and-security/risks/webview-unsafe-file-inclusion
25. `WebView.loadDataWithBaseURL`, `loadData` — https://developer.android.com/reference/android/webkit/WebView#loadDataWithBaseURL(java.lang.String,%20java.lang.String,%20java.lang.String,%20java.lang.String,%20java.lang.String)
26. Load in-app content, "loadDataWithBaseURL" and "Things to avoid" — https://developer.android.com/develop/ui/views/layout/webapps/load-local-content
27. `androidx.webkit.WebViewAssetLoader` — https://developer.android.com/reference/androidx/webkit/WebViewAssetLoader
28. Load in-app content, "WebViewAssetLoader" — https://developer.android.com/develop/ui/views/layout/webapps/load-local-content
29. `WebResourceResponse` constructors — https://developer.android.com/reference/android/webkit/WebResourceResponse
30. Chromium `content/browser/renderer_host/navigation_policy_container_builder.cc`, `ComputeSandboxFlags` (CSP sandbox; MHTML forced sandbox) — https://chromium.googlesource.com/chromium/src/+/39b21b65c414/content/browser/renderer_host/navigation_policy_container_builder.cc
31. `WebViewClient.shouldInterceptRequest` — https://developer.android.com/reference/android/webkit/WebViewClient#shouldInterceptRequest(android.webkit.WebView,%20android.webkit.WebResourceRequest)
32. Android `WebSettings.setAllowContentAccess` note ("Apps should not open content:// URLs from any external source") — same as [20]
33. Chromium `third_party/blink/renderer/platform/mhtml/mhtml_archive.cc`, `CanLoadArchive` — https://chromium.googlesource.com/chromium/src/+/39b21b65c414/third_party/blink/renderer/platform/mhtml/mhtml_archive.cc
34. Chromium `content/browser/renderer_host/navigation_request.cc`, `CanLoadMhtmlArchiveFromURL` and its use — https://chromium.googlesource.com/chromium/src/+/39b21b65c414/content/browser/renderer_host/navigation_request.cc
35. Chromium `content/browser/loader/download_utils_impl.cc`, `MustDownload` — https://chromium.googlesource.com/chromium/src/+/39b21b65c414/content/browser/loader/download_utils_impl.cc
36. Chromium `content/public/browser/content_browser_client.cc`, `AllowRenderingMhtmlOverHttp` — https://chromium.googlesource.com/chromium/src/+/39b21b65c414/content/public/browser/content_browser_client.cc
37. Chromium `android_webview/browser/aw_content_browser_client.cc` — https://chromium.googlesource.com/chromium/src/+/39b21b65c414/android_webview/browser/aw_content_browser_client.cc
38. Chromium `components/embedder_support/android/util/android_stream_reader_url_loader.cc` — https://chromium.googlesource.com/chromium/src/+/39b21b65c414/components/embedder_support/android/util/android_stream_reader_url_loader.cc
39. Chromium `android_webview/browser/network_service/aw_proxying_url_loader_factory.cc` (`InterceptResponseDelegate`) — https://chromium.googlesource.com/chromium/src/+/39b21b65c414/android_webview/browser/network_service/aw_proxying_url_loader_factory.cc
40. Kiwi Browser `chrome/android/java/AndroidManifest.xml` (repository archived) — https://github.com/kiwibrowser/src/blob/86afd150b847c9dd6f9ad3faddee1a28b8c9b23b/chrome/android/java/AndroidManifest.xml
41. Firefox for Android `mobile/android/fenix/app/src/main/AndroidManifest.xml` — https://github.com/mozilla-firefox/firefox/blob/40a223c3f944b0407bbd951e4147ca959e351afb/mobile/android/fenix/app/src/main/AndroidManifest.xml
42. Fennec (mozilla-esr68) `mobile/android/base/AndroidManifest.xml.in` — https://hg-edge.mozilla.org/releases/mozilla-esr68/file/bb3f440689f395ed15d6a6177650c0b0ad37146a/mobile/android/base/AndroidManifest.xml.in
43. Privacy Browser `app/src/main/AndroidManifest.xml` — https://gitweb.stoutner.com/?p=PrivacyBrowserAndroid.git;a=blob;f=app/src/main/AndroidManifest.xml;hb=e451c68a528bd81b5149848035b3345dda35298e
