---
id: "35e675da-68e4-4d0d-b1c3-fe49f3275e80"
type: "fitness-fn"
label: "No accessibility violations"
cadence: "triggered"
characteristic: "interaction-capability"
invocation: "automated"
scope: "holistic"
trigger: "pull-request"
---

Playwright tests run axe-core (@axe-core/playwright) with the rules tagged wcag2a, wcag2aa, wcag21a, wcag21aa and wcag22aa, WCAG 2.2 level AA, target-size included:
- on each page of the website (/ and the page of an address that does not exist) on a 1280 px desktop and on Pixel 7 (apps/website/e2e/accessibility.spec.ts);
- on 12 states of the Studio served by the real helper on a working copy of acme-content with the change spring-campaign: the content nested, as a graph and as a table; the views; the model, also in a window of 1024 × 768 CSS px; the search for anything, open and finding nothing; the dialog that starts a change; the changes; the review request; the conflicts of a change that merges cleanly (apps/studio/e2e/accessibility.spec.ts).
Each test fails on any violation of any impact and names it as "rule (impact): element: help" (wcagViolations in apps/website/e2e/checks.ts); a further test checks that an image button without a name is reported as button-name (critical) at its element.

Threshold: no violation of any impact on any page or state: every bound test passes.

Tool: axe-core with Playwright (@axe-core/playwright 4.x, @playwright/test) and the Chrome installed on the machine.
