import TurndownService from 'turndown';
import { isImageCaption } from './captions.ts';
import { placeIn } from './places.ts';
import { hasOwnQuotes } from './quotes.ts';

// The article as Markdown, for sharing its text (to an AI app, a notes app): headings, lists and links stay;
// pictures and embedded media go, since only text is shared, and so do the captions of pictures.
export function toMarkdown(html: string, pageUrl?: string) {
  const service = new TurndownService({ headingStyle: 'atx', codeBlockStyle: 'fenced', bulletListMarker: '-' });
  // A rule, not remove(): Turndown's own image rule comes before removals.
  service.addRule('media', { filter: ['img', 'picture', 'video', 'audio', 'iframe', 'script', 'style'], replacement: () => '' });
  service.addRule('imageCaption', { filter: (node) => isImageCaption(node), replacement: () => '' });
  // A link to a place in the page, as a note's number, leads nowhere outside it: its text stays, as [3].
  service.addRule('inPage', {
    filter: (node) => {
      const href = node.nodeName === 'A' ? (node as Element).getAttribute('href') : null;
      return !!href && (href.startsWith('#') || (!!pageUrl && !!placeIn(href, pageUrl)));
    },
    replacement: (content) => content,
  });
  // Struck text, paragraph by paragraph: the mark does not hold across a blank line (issue #440).
  service.addRule('struck', {
    filter: ['del', 's', 'strike' as keyof HTMLElementTagNameMap],
    replacement: (content, node) => node.parentElement?.closest('del, s, strike') ? content : content.replace(/\S(?:.|\n(?!\s*\n))*/g, (part) => `~~${part.trimEnd()}~~`),
  });
  service.addRule('quote', {
    filter: 'q',
    replacement: (content, node) => hasOwnQuotes(node as Element) ? content : node.parentElement?.closest('q') ? `‘${content}’` : `“${content}”`,
  });
  // A formula as TeX between dollars, as notes apps read it; as MathML, which Markdown allows, when the page gives no TeX.
  service.addRule('formula', {
    filter: (node) => node.nodeName.toLowerCase() === 'math',
    replacement: (_, node) => {
      const math = node as Element;
      const tex = math.getAttribute('data-tex');
      const block = math.getAttribute('display') === 'block';
      if (!tex) return math.outerHTML;
      return block ? `\n\n$$\n${tex}\n$$\n\n` : `$${tex}$`;
    },
  });
  return service.turndown(html);
}
