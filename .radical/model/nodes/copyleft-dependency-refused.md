---
id: "37689f1a-3b3c-4800-b0d0-f749f0ccf8bb"
type: "scenario"
label: "Copyleft dependency refused"
given: "the policy of scripts/license-policy.json and a listing with a MIT package, a GPL-3.0-only package and @img/sharp-libvips-linux-x64 under LGPL-3.0-or-later"
then: "the GPL-3.0-only package is the one violation, the libvips package passes as a recorded exception with its reason, and the production dependencies of this repository have 0 violations"
when: "scripts/licenses.mjs judges the listing"
---
