/**
 * Checks of the Studio's end-to-end tests: WCAG 2.2 level AA with axe-core, and how a page fits its window and
 * how large its targets are. They measure and list what they find; the tests judge. apps/website/e2e/checks.ts is
 * the same file for the website (a package does not import another's files): change both together.
 */
import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';

/** The axe-core rules of WCAG 2.0, 2.1 and 2.2 at levels A and AA (ADR "Accessible under the European Accessibility Act"). */
export const WCAG_22_AA = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

/** Every violation of WCAG 2.2 level AA that axe-core finds on what the page shows now, one line per rule and element. */
export async function wcagViolations(page: Page): Promise<string[]> {
  const { violations } = await new AxeBuilder({ page }).withTags(WCAG_22_AA).analyze();
  return violations.flatMap((v) => v.nodes.map((n) => `${v.id} (${v.impact ?? 'unknown'}): ${n.target.join(' ')}: ${v.help}`));
}

/** What a pointer can hit. */
const TARGETS =
  'a[href], button, input:not([type=hidden]), select, textarea, summary, [role=button], [role=link], [role=checkbox], [role=radio], [role=switch], [role=tab], [role=menuitem], [role=treeitem], [role=option]';

export interface Layout {
  /** How far the page scrolls sideways, in CSS px. */
  sideways: number;
  /** The targets under min × min CSS px that no exception of WCAG 2.5.8 allows: `tag "name" width×height`. */
  small: string[];
}

/**
 * How the page fits its window, and its pointer targets smaller than `min` CSS px (24: WCAG 2.2 SC 2.5.8 Target
 * Size (Minimum)) with the exceptions it allows: a link inside a sentence, a control whose label is large enough,
 * and a small target spaced so that a circle of `min` px on its centre touches no other target.
 */
export async function layoutOf(page: Page, min = 24): Promise<Layout> {
  await page.evaluate(() => document.fonts.ready);
  return page.evaluate(
    ({ min, selector }) => {
      const sideways = Math.max(0, document.documentElement.scrollWidth - document.documentElement.clientWidth);
      const targets = [...document.querySelectorAll<HTMLElement>(selector)].filter((el) => el.checkVisibility({ visibilityProperty: true }) && !el.closest('[inert]'));
      const boxes = targets.map((el) => el.getBoundingClientRect());
      const under = (r: DOMRect) => r.width < min || r.height < min;
      const centre = (r: DOMRect) => [r.x + r.width / 2, r.y + r.height / 2] as const;
      const inSentence = (el: HTMLElement) =>
        getComputedStyle(el).display === 'inline' && (el.parentElement?.textContent ?? '').trim().length > (el.textContent ?? '').trim().length;
      const labelled = (el: HTMLElement) => [...((el as HTMLInputElement).labels ?? [])].some((l) => !under(l.getBoundingClientRect()));
      const small = targets.flatMap((el, i) => {
        const r = boxes[i]!;
        if (r.width === 0 || r.height === 0 || !under(r) || inSentence(el) || labelled(el)) return [];
        const [x, y] = centre(r);
        const crowded = boxes.some(
          (o, j) =>
            j !== i &&
            o.width > 0 &&
            !targets[j]!.contains(el) &&
            !el.contains(targets[j]!) &&
            (Math.hypot(Math.max(o.left - x, 0, x - o.right), Math.max(o.top - y, 0, y - o.bottom)) < min / 2 || (under(o) && Math.hypot(centre(o)[0] - x, centre(o)[1] - y) < min)),
        );
        const name = (el.getAttribute('aria-label') ?? el.textContent ?? '').trim().replace(/\s+/g, ' ').slice(0, 40);
        return crowded ? [`${el.tagName.toLowerCase()} "${name}" ${Math.round(r.width)}×${Math.round(r.height)}`] : [];
      });
      return { sideways, small };
    },
    { min, selector: TARGETS },
  );
}
