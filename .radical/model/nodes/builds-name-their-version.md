---
id: "cccd71e7-56a0-4d24-a609-f265d6f2fcd7"
type: "requirement"
label: "Builds name their version"
action: "print with foligraph --version (and -v) the version the command was released as and nothing else, and put the version the Studio was built as into every page it exports, in its generator meta tag (Foligraph Studio <version>) and in the data-version attribute of its html element"
ears_type: "ubiquitous"
rationale: "Support starts with \"which build is running?\"; a build that names its own version answers it at once (Google SRE book, Release Engineering: every package labelled with its build ID). The -v flag, the generator tag and data-version are the model's decision (ADR Semantic versions)."
---
