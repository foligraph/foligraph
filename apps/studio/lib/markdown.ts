/**
 * Renders a Markdown body to HTML for the preview, without anything that
 * runs code or reaches the network: scripts, frames, styles, event handlers,
 * javascript: links and external images are removed.
 */
import { marked } from 'marked';

const DROP = new Set(['SCRIPT', 'IFRAME', 'OBJECT', 'EMBED', 'STYLE', 'LINK', 'META', 'BASE', 'FORM', 'INPUT', 'BUTTON', 'TEXTAREA', 'SELECT', 'AUDIO', 'VIDEO', 'SOURCE', 'SVG', 'MATH']);

export function renderMarkdown(src: string): string {
  const html = marked.parse(src, { async: false, gfm: true }) as string;
  const tpl = document.createElement('template');
  tpl.innerHTML = html;
  const walk = (node: ParentNode) => {
    for (const child of [...node.children]) {
      if (DROP.has(child.tagName.toUpperCase())) {
        child.remove();
        continue;
      }
      for (const attr of [...child.attributes]) {
        const name = attr.name.toLowerCase();
        const value = attr.value.trim().toLowerCase();
        if (name.startsWith('on') || name === 'style' || name === 'srcset') child.removeAttribute(attr.name);
        else if ((name === 'href' || name === 'src' || name === 'xlink:href') && /^(javascript|vbscript|data):/.test(value)) child.removeAttribute(attr.name);
      }
      if (child.tagName === 'IMG') {
        // No external requests from the Studio: show the image's alt text in a fixed box instead.
        const ph = document.createElement('span');
        ph.className = 'md-img';
        ph.textContent = `Image: ${child.getAttribute('alt') || child.getAttribute('src') || ''}`;
        child.replaceWith(ph);
        continue;
      }
      if (child.tagName === 'A') {
        child.setAttribute('rel', 'noopener noreferrer');
        child.setAttribute('target', '_blank');
      }
      walk(child);
    }
  };
  walk(tpl.content);
  return tpl.innerHTML;
}
