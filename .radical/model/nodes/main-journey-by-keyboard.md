---
id: "53ca804b-052f-4c17-92ac-543e5a5f7b86"
type: "fitness-fn"
label: "Main journey by keyboard"
cadence: "triggered"
characteristic: "interaction-capability"
invocation: "automated"
scope: "holistic"
trigger: "pull-request"
---

A Playwright test (apps/studio/e2e/keyboard.spec.ts) walks the Studio's main journey without the mouse, on a working copy of acme-content served by the real helper: start the change spring-campaign, rename "Acme" to "Spring sale at Acme", send the change for review. For each step it presses Tab until the control, found by its role and accessible name, has focus, checks that it shows an outline or a box shadow and that something of it can be seen (at its centre or one of its corners nothing else is drawn on top), then types or presses Enter. A control not reached within 200 presses (a missing tabindex, or focus caught in a trap) is reported. It fails on any control not reached, without a focus indicator or hidden, and unless the review request of the change is open at the end.

Threshold: every step reached with Tab within 200 presses, every focused control indicated and not hidden, and the journey completed: the bound test passes.

Tool: Playwright (@playwright/test) with the Chrome installed on the machine.
