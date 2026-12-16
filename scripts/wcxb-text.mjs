// The plain text scored by scripts/wcxb.mjs, the same for every extraction: one line per block, so that the words of
// two blocks never run together, also when a block starts inside another one's text. Self-contained: wcxb.mjs puts
// its source in the page, and the tests run it with jsdom's parser.
export function blockText(html, parser = new DOMParser()) {
  const body = parser.parseFromString(html, 'text/html').body;
  const blocks = 'p,div,li,h1,h2,h3,h4,h5,h6,br,tr,td,th,blockquote,pre,figcaption,dt,dd,section,article';
  // A mark of its own between blocks (U+2029, paragraph separator): the line breaks of the HTML source are only spaces.
  body.querySelectorAll(blocks).forEach((block) => { block.before('\u2029'); block.append('\u2029'); });
  return body.textContent.split('\u2029').map((line) => line.replace(/\s+/g, ' ').trim()).filter(Boolean).join('\n');
}
