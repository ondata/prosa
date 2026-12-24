/** A paragraph to read aloud (issue #358): its words, the element to mark while they are read, and the node they end
 * in: an item of a list with a list inside goes on well after its own words. */
export type Spoken = { element: Element; text: string; last: Node };

const BLOCKS = 'article, blockquote, dd, div, dl, dt, figcaption, figure, h1, h2, h3, h4, h5, h6, hr, li, ol, p, pre, section, table, ul';

/**
 * What the voice does not say: the line under the title, the words for screen readers about a link, the marks of
 * notes, the TeX kept in a formula.
 */
const SILENT = '.meta, .table-bar, a .sr-only, sup:has(a), annotation';

/**
 * The article on screen, title included, as the paragraphs to read aloud, in order. A table or a block of code is one
 * word, `table` or `code`. The caption of an image is left out, shown or not: the paragraphs stay the same when the
 * images are turned on or off.
 */
export function spokenBlocks(root: Element, table: string, code: string): Spoken[] {
  const found: Spoken[] = [];
  const read = (element: Element) => {
    let text = '';
    let last: Node = element;
    const flush = () => {
      const words = text.replace(/\s+/g, ' ').trim();
      if (/[\p{L}\p{N}]/u.test(words)) found.push({ element, text: words, last });
      text = '';
    };
    const collect = (node: Node) => {
      if (node.nodeType === 3 /* text */) {
        text += node.nodeValue;
        if (node.nodeValue!.trim()) last = node;
      }
      if (node.nodeType !== 1 /* element */) return;
      const child = node as Element;
      if (child.matches(SILENT)) return;
      if (child.matches('br')) text += ' ';
      else if (child.matches('table, pre')) {
        flush();
        found.push({ element: child, text: child.matches('table') ? table : code, last: child });
      } else if (child.matches(BLOCKS)) {
        flush();
        if (!child.matches('figcaption') || child.closest('figure')?.querySelector('table, pre, code')) read(child);
      } else child.childNodes.forEach(collect);
    };
    element.childNodes.forEach(collect);
    flush();
  };
  read(root);
  return found;
}
