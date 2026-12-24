// A <q> gets its quotation marks from the browser. Some pages turn those off and write their own, right before it or
// inside: there it needs no others (issue #440). Not an apostrophe, as in "dell’<q>".
export const hasOwnQuotes = (quote: Element) =>
  /(?:["»‘]|[“„«]\s?)$/.test(quote.previousSibling?.textContent ?? '') ||
  /^\s*["“„«»‘][^]*["“”«»’]\s*$/.test(quote.textContent ?? '');
