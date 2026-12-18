---
id: "fd8ff91e-5f0e-4339-92cd-83d6556827b9"
type: "adr"
label: "Content holds keys, not live data"
alternatives: "Copies of the platform's numbers, synchronised into the repository: every change of a number becomes a commit and a publication, and a page shows an old amount until then."
consequences: "Nothing in the repository goes stale between two publications, and the CMS is no second source for numbers. A renderer needs the platform beside the published views, and a key that the platform does not know is not found by cms check."
context: "The casino example kept a game's return to player and stakes, a jackpot's pool, table opening hours and payment limits beside the texts. They change without a publication and belong to the game platform and the cashier. The person said the CMS is content and not a database."
date: "2026-12-16"
decision: "An entry about something that lives in the game platform (a game, a jackpot, a tournament, a bonus) holds its words, pictures and place on the site, and the platform's key. The site fetches everything live by that key when it renders. A section filled by a rule (newest, most played) holds the rule, never its result."
status: "accepted"
---
