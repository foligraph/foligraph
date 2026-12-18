---
id: "da418af3-05e7-4ccf-a766-4fc4d12c5a5a"
type: "requirement"
label: "Safe updates merge on their own"
action: "merge it without a person once the release has been public for at least 3 days, and leave major updates and every update of a 0.x package for a person, labelled major-update or pre-1.0, as renovate.json decides"
ears_type: "event-driven"
rationale: "Under semantic versioning a patch or minor release adds no breaking change, and 0.x versions promise nothing (semver.org 4, 6, 7); a short minimum release age lets a bad release be pulled before it is merged (Renovate docs, Automerge, minimumReleaseAge). The model decides 1.0.0, 3 days, 0.x and the labels major-update and pre-1.0."
trigger: "Renovate opens a patch or minor update of a package at version 1.0.0 or above and every required check passes"
---
