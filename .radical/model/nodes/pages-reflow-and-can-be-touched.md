---
id: "bc2311c0-ff28-4fe2-a8a9-3baab5cb6975"
type: "adr"
label: "Pages reflow and can be touched"
alternatives: |
  1. Manual checks on a device bench before release: catches what emulation misses, but late and by hand.
  2. axe-core's target-size rule alone for the website: checks 2.5.8 but not reflow.
  3. Making the Studio reflow to 320 px: its three panels would stack and the sheets lose their room; editors do not work in it on phones.
  4. A cloud device farm for every pull request: real devices, at a price per minute and with slower runs.
concern: "mobile-performance"
consequences: |
  • A page that scrolls sideways or a target too small to hit fails the pull request, with the page, the viewport and the element in the test report.
  • Found and fixed on 2026-12-18: the website's comparison table scrolled the page 64 px sideways at 320 CSS px (narrower cells now); the Studio's "Page" link under an entry's name was 18 px high (now 24 px).
  • Not fixed, a decision for a person: in a 1024 × 768 window the Studio's model chart fits itself into view at about 0.8 of its size, and its field rows are 21 px high; options are to never fit it smaller than 24/26 of its size or to make the rows taller.
  • Emulated phones are not real ones: their CPU, memory and browser chrome are not tested here.
  • Every intended change of the website's look needs its new screenshots approved in the pull request; screenshots of the long home page are about 1.4 MB each.
  • The Studio below 1024 px wide, and on phones, is not supported.
context: "Foligraph's website (apps/website) is read on phones and by people who zoom in; its Studio (apps/studio) is a desktop workbench with side panels, sheets that pan and zoom, and tables, used on computers by editors, some of whom also zoom in or use a small laptop. The forces: a layout that scrolls sideways at 320 CSS px (a 1280 px window at 400% zoom) or a 16 px icon button fails some readers (WCAG 2.2: 1.4.10 Reflow, 2.5.8 Target Size (Minimum)); a workbench with three panels cannot reflow to 320 px and still be a workbench, yet it must not break in the smaller windows editors have; a layout that breaks on a phone is seldom seen by a team that works on desktops; and screenshots differ between systems in their fonts and rendering."
date: "2026-12-18"
decision: "The website: every page works in a window 320 CSS px wide and on phones without scrolling sideways (WCAG 2.2 SC 1.4.10); parts that need two dimensions (the code samples) scroll inside their own container, which can be focused and scrolled with the keyboard. The Studio is a desktop workbench: its smallest window is 1024 × 768 CSS px, in which no main screen scrolls sideways; its sheets (nested, graph, model) and tables pan and scroll inside their own panels, and narrower windows are not supported. Every pointer target of both is at least 24 × 24 CSS px (WCAG 2.2 SC 2.5.8, level AA), with the exceptions it allows: a link inside a sentence, a control whose label of that size activates it, a smaller target spaced so that a circle of 24 px on its centre touches no other target. Checks, on every pull request, in Playwright with the Chrome installed on the machine: the website's pages (/ and the page of an address that does not exist) in four viewports (320 CSS px; iPhone 15 and Pixel 7 as Playwright emulates them, with touch; a 1280 px desktop), measuring sideways scrolling and targets (apps/website/e2e/layout.spec.ts); the Studio's main screens in a window of 1024 × 768 CSS px, measuring sideways scrolling (apps/studio/e2e/layout.spec.ts), and its targets by axe-core's target-size rule in its accessibility tests. Screenshots on phones: the website's pages, whole, on iPhone 15 and Pixel 7 emulated in Chrome, compared on every pull request with the screenshots approved beside the test (apps/website/e2e/screens.spec.ts-snapshots, one per page, phone and platform); a new look is approved with --update-snapshots in the same pull request. The approved screenshots are those of macOS (darwin) today; once there is CI, its Linux screenshots are taken in the Playwright Docker image of the version in use and approved beside them. The Studio, not used on phones, has no phone screenshots. The rest of WCAG 2.2 AA is decided in \"Accessible under the European Accessibility Act\"."
status: "accepted"
---
