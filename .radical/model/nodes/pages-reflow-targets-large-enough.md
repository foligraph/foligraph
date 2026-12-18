---
id: "df394759-68bb-45f5-9aff-687716503dff"
type: "fitness-fn"
label: "Pages reflow, targets large enough"
cadence: "triggered"
characteristic: "interaction-capability"
invocation: "automated"
scope: "atomic"
trigger: "pull-request"
---

Playwright tests in the Chrome installed on the machine. The website (apps/website/e2e/layout.spec.ts, served from apps/website/out): each page (/ and the page of an address that does not exist) in four viewports (320 CSS px wide, the width of a 1280 px window at 400% zoom; iPhone 15 and Pixel 7 as Playwright emulates them, with touch; a 1280 px desktop): how far the page scrolls sideways (documentElement.scrollWidth beyond its clientWidth), and which pointer targets are smaller than 24 × 24 CSS px without an exception of WCAG 2.5.8 (inline in a sentence, a large enough label, the spacing rule), with layoutOf in apps/website/e2e/checks.ts; two tests check the measure itself on a page made for it. The Studio (apps/studio/e2e/layout.spec.ts, through the real helper on a working copy of acme-content): its main screens (the nested, graph and table lenses, the views, the model, the changes, a review request) in a window of 1024 × 768 CSS px, its smallest, scroll 0 px sideways; its targets are held by axe-core's target-size rule in "No accessibility violations". Content hidden with overflow-x: hidden does not scroll and is not seen here; a two-dimensional part scrolls in its own container, which the page's width does not count.

Threshold: 0 px of sideways scrolling on every page of the website in the four viewports and on every main screen of the Studio at 1024 px; 0 targets of the website under 24 × 24 CSS px that WCAG 2.5.8 does not allow.

Run it: npx --prefix apps/website playwright test -c apps/website; npx --prefix apps/studio playwright test -c apps/studio layout.spec.ts.
