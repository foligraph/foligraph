---
id: "7a260842-83c6-4da0-8fbd-a58133cc60ee"
type: "scenario"
label: "Asset read by its key only"
given: "an SVG with a script stored through the Studio Helper in a folder store"
then: "the helper answers with the picture under a policy that runs no script, with 401, and with 400"
when: "the picture is requested by its key with the session token, without the token, and by a path that is no key"
---
