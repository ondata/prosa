import { imageUrls, openGraphImage } from './images.ts';
import { toMarkdown } from './markdown.ts';
import { declared, note as noteOf, noteFileName, type NoteInput } from './note.ts';
import { selectedMarkdown } from './selection.ts';
import { ampCanonical, extractArticle, framedArticle, fullTitle, isApplication, isCollection, isConsentWall, isFreeStart, isPaywalled, isStillLoading, isSubscriberPreview, mayBeArticle, plainTitle } from './reader.ts';

// Runs inside the remote page through evaluateJavascript; the native side reads the returned object.
// null means: show the original page (not an article, a consent wall to answer there, or a subscribers' preview).
// 'loading': the WebView said the page had finished before its document was there (no body yet); ask again later.
// { canonical }: an AMP page whose regular page is elsewhere (issue #283), or a page that only frames its article
// (issue #422); the native side reads that one.
// readAmp: the page itself, when the native side already left it once and came back (Back, or a site that sends
// its regular page back to the AMP one).
// page: the document to read. The desktop extension also reads the one a page frames, where it is (issue #430); the
// address stays the one of the page in the tab.
export function extract(readAmp = false, page = document) {
  if (isStillLoading(page)) return 'loading';
  const readable = mayBeArticle(page);
  const canonical = readAmp ? null : ampCanonical(page) ?? (readable ? null : framedArticle(page));
  if (canonical) return { canonical };
  if (!readable || isConsentWall(page) || isApplication(page)) return null;
  const article = extractArticle(page);
  if (!article?.content || isSubscriberPreview(page, article.textContent ?? '')) return null;
  if (isCollection(page, article.content, article.textContent ?? '')) return null;
  const lead = openGraphImage(page, page.URL);
  const urls = images(article.content);
  return { images: lead && !urls.includes(lead.src) ? [...urls, lead.src] : urls, lead, title: fullTitle(plainTitle(article.title ?? page.title, page), page), content: article.content, url: location.href, lang: page.documentElement.lang, dir: article.dir ?? '', byline: article.byline ?? '', published: article.publishedTime ?? '', siteName: article.siteName ?? '', ...declared(page) };
}

// The image addresses, for the native side to check before the reading view may load them (issue #189). A document of
// its own parses the HTML without loading anything; a page that allows only Trusted Types refuses it: then no images.
function images(html: string) {
  try {
    return imageUrls(new DOMParser().parseFromString(html, 'text/html').body, location.href);
  } catch {
    return [];
  }
}

// Some consent managers (Sourcepoint) add their wall after the page has loaded: the native side asks again.
export function wall() {
  return isConsentWall(document);
}

// "Share text" and "Copy as Markdown": the extracted article's HTML as Markdown. Run in the reading view, as note().
export function markdown(html: string, url: string) {
  return toMarkdown(html, url);
}

// "Copy as Markdown" on selected text: run in the reading view.
export function selection(url: string) {
  return selectedMarkdown(document.getSelection(), url);
}

// "Save as Markdown" (#221): the note and its file name. Run in the reading view, a page of Prosa's own, so that a
// site's rules (Trusted Types) cannot stop it. null when it fails: the native side says so instead of doing nothing.
export function note(input: NoteInput) {
  try {
    return { text: noteOf(input), name: noteFileName(input.title, input.created) };
  } catch {
    return null;
  }
}

// Asked when reading is unavailable and the person taps the book: why, in one line.
// 'start': the article is free, but the page shows only its start until the person presses a button (issue #465).
export function paywall() {
  if (isPaywalled(document)) return true;
  const text = extractArticle(document)?.textContent ?? '';
  return isFreeStart(document, text) ? 'start' : isSubscriberPreview(document, text);
}
