---
id: "9a218ac6-a469-43a9-bfe7-3b91c0fd0cc1"
type: "fitness-fn"
label: "Empty views explain themselves"
cadence: "triggered"
characteristic: "interaction-capability"
invocation: "automated"
scope: "holistic"
trigger: "pull-request"
---

Playwright tests (apps/studio/e2e/empty-views.spec.ts) open the Studio, served by the real helper on a working copy of acme-content, in each view that can have nothing to show: a working copy with no changes yet; the review request screen and the conflicts screen with no change picked; a change that merges cleanly; a search for anything that finds nothing. In each they count the visible words of the view besides headings and table headers (text hidden for assistive technology is not read, and a word has a letter) and the visible links and buttons in its main content outside navigation, and fail when a view says fewer than three words or offers no next step; each test also checks the words and the step it offers (start a change, go to the changes, back to the review request, make the entry new).

Threshold: every view that can be empty says why in at least three words besides its headings and offers at least one link or button: every bound test passes.

Tool: Playwright (@playwright/test) with the Chrome installed on the machine.
