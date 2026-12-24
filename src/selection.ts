import { toMarkdown } from './markdown.ts';

const INLINE = 'a, strong, b, em, i, code, del, s, strike, q, sup, sub, math';
const CONTAINERS = 'ul, ol, table, thead, tbody, tfoot, tr';

/**
 * The text selected in the reading view as Markdown, or null when nothing is. A range leaves out the elements around
 * it: put back the link, the emphasis, the code block or the quotation it sits in, and the list or table when it spans
 * several of their parts. A few words of a list item or of a heading stay plain words.
 */
export function selectedMarkdown(selection: Selection | null, pageUrl: string): string | null {
  if (!selection?.rangeCount || selection.isCollapsed) return null;
  const range = selection.getRangeAt(0);
  const around = range.commonAncestorContainer;
  const holder = around.ownerDocument!.createElement('div');
  holder.append(range.cloneContents());
  let spansParts = true;
  for (let element = around.nodeType === 1 ? around as Element : around.parentElement; element; element = element.parentElement) {
    if (element.matches('li, td, th')) spansParts = false;
    if (!element.matches(`${INLINE}, pre, blockquote`) && !(spansParts && element.matches(CONTAINERS))) continue;
    const shell = element.cloneNode(false) as Element;
    shell.append(...holder.childNodes);
    holder.append(shell);
  }
  // What the reading view adds: the arrow and the spoken label of a link to another site, the bar under a wide table.
  for (const added of holder.querySelectorAll('.ext, .sr-only, .table-bar')) added.remove();
  return toMarkdown(holder.innerHTML, pageUrl).trim() || null;
}
