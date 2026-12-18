---
id: "930a7094-76b9-46f5-a781-a20e5c916ffc"
type: "fitness-fn"
label: "Heuristic review held and acted on"
cadence: "temporal"
characteristic: "interaction-capability"
every: "180d"
invocation: "manual"
max_age: "180d"
metrics: "review(Heuristic review of the Studio) passed"
scope: "holistic"
---

Every 180 days, and before each release of the Studio, two maintainers of apps/studio and one person who edits content with it each walk the Studio's main journeys alone (find an entry, start a change, edit it, send it for review, resolve a conflict, merge) against Nielsen's ten heuristics and the seven principles of ISO 9241-110:2020, then merge their findings and rate each on Nielsen's severity scale (0 not a problem, 1 cosmetic, 2 minor, 3 major, 4 catastrophe; the mean of the three ratings). Every finding rated 3 or 4 gets an issue and is fixed before the release. The record is committed as docs/usability/reviews/<date>.md: the build reviewed, the journeys, the evaluators, and a table of findings (where, heuristic or principle, what happens, severity, issue, fixed in). The review is then entered for radical check with:

sh radical.sh sense review "Heuristic review of the Studio" --passed --by "<the three names>" --note "docs/usability/reviews/<date>.md"

(--failed while a finding rated 3 or 4 is open). The condition passes while the latest such review passed and is no older than 180 days.

Threshold: a passed review of the Studio no older than 180 days, from three evaluators, with no finding rated 3 or 4 open.

Tool: a review record in the repository (Markdown) and radical sense review. None has been held yet (2026-12-18): the first waits for the maintainers and an editor.
