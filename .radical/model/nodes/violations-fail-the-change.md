---
id: "db109d51-30e6-40b8-9813-cef5e42f3ae6"
type: "requirement"
label: "Violations fail the change"
action: "fail its end-to-end tests, naming the rule, its impact and the element, and keep no list of accepted violations"
ears_type: "unwanted-behaviour"
rationale: "A violation fixed in the change that brought it costs minutes; one shipped is found by an editor or a reader who cannot get past it. WCAG 2.2 level AA is the model's decision (see \"Conforms to the chosen WCAG level\"), and so is failing on every impact, not only serious and critical, while none is found. Refusing the merge of such a pull request waits for the GitHub workflow that runs these tests as a required check; there is no remote or CI yet."
unwanted_condition: "a change brings a violation of WCAG 2.2 level AA that axe-core finds, of any impact"
---
