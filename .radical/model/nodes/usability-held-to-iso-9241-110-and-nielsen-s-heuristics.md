---
id: "19fec13d-b75f-4422-9b71-a1410f379c56"
type: "adr"
label: "Usability held to ISO 9241-110 and Nielsen's heuristics"
alternatives: |
  1. Usability testing with editors only: finds the real problems, but rarely and expensively; the review and the tests keep the basics between rounds.
  2. A design review on each pull request without a checklist: depends on who reviews, and nothing shows a drift over time.
  3. Analytics in the Studio (drop-off, rage clicks): shows where people struggle, not why, and the Studio runs on the editor's own computer with no telemetry.
concern: "usability"
consequences: |
  • An empty view that says nothing or offers no next step fails its pull request, naming the view.
  • Found and fixed on 2026-12-18: a working copy with no changes said so but offered no way to start one (it now offers "Start a change"); a search that found nothing only said "Nothing matches" inside the list (it now says, as a status, that nothing is called that yet and offers to make it new).
  • The review costs three people about half a day each per cycle; it finds what no test describes.
  • No heuristic review has been held yet: the fitness function fails until the first one is recorded, which waits for the maintainers and an editor.
  • New views that can be empty must be added to the empty-views test as they are built.
context: "Editors use Foligraph's Studio (apps/studio) to do their daily work on content: browse it as nested sheets, a graph or tables, find an entry with the search for anything, start a change, edit, send the change for review, resolve its conflicts and merge it. Most of them are not developers and few are trained in Git, on which the Studio's changes are built. The forces: a screen added by another contributor drifts from the others until the same thing is named and placed differently on each; a working copy with no changes, a search that finds nothing or a screen opened with nothing picked looks broken unless it says why and what to do; Git's own words (branch, merge, rebase) lose editors who never asked to learn them; and usability problems are cheap to find with a few evaluators and a checklist, and expensive once editors have learned to work around them. The website (apps/website) has no task beyond reading two pages and is not reviewed here."
date: "2026-12-18"
decision: "The Studio is held to the seven interaction principles of ISO 9241-110:2020 (suitability for the user's tasks, self-descriptiveness, conformity with user expectations, learnability, controllability, use error robustness, user engagement) and to Nielsen's ten usability heuristics. What can be tested is tested on every pull request: each view that can have nothing to show (a working copy with no changes, the review request and conflicts screens with no change picked, a change that merges cleanly, a search that finds nothing) says why in at least three words besides its headings and offers the next step as a link or button in its main content (apps/studio/e2e/empty-views.spec.ts). What cannot be tested is found by a heuristic review every 180 days and before each release of the Studio: two maintainers of apps/studio and one person who edits content with it walk the main journeys alone against the heuristics and principles, then merge their findings and rate each on Nielsen's severity scale (0 to 4); every finding rated 3 or 4 gets an issue and is fixed before the release. The record is committed as docs/usability/reviews/<date>.md, and the review is entered with sh radical.sh sense review \"Heuristic review of the Studio\" --passed --by \"<the three names>\" (--failed while a 3 or 4 is open), which radical check reads. Accessibility is decided in \"Accessible under the European Accessibility Act\" and reflow and target size in \"Pages reflow and can be touched\"; they are not repeated here."
status: "accepted"
---
