---
id: "7058980d-e469-4ed1-8907-60afd6e34943"
type: "fitness-fn"
label: "Phone screenshots unchanged"
cadence: "triggered"
characteristic: "interaction-capability"
invocation: "automated"
scope: "atomic"
trigger: "pull-request"
---

Two Playwright projects of apps/website/playwright.config.ts emulate iPhone 15 and Pixel 7 as Playwright's device list describes them (viewport, scale, touch, user agent), in the Chrome installed on the machine; apps/website/e2e/screens.spec.ts takes each page of the website whole (/ and the page of an address that does not exist), after its fonts load, with animations stopped and at CSS scale, and compares it with the screenshot approved beside the test (screens.spec.ts-snapshots/<page>-<phone>-<platform>.png); at most 0.2% of the pixels may differ. A third test widens a block of the home page to 600 CSS px and checks that the comparison then fails on both phones. A new look is approved with npx --prefix apps/website playwright test -c apps/website --update-snapshots, committing the screenshots in the same pull request. Approved today: darwin (macOS); CI on Linux takes and approves its own in the Playwright Docker image of the version in use.

Threshold: 0 pages of the website on the iPhone 15 and Pixel 7 projects whose whole screenshot differs from the approved one.
