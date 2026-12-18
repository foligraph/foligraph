---
id: "b65b06b8-058d-432d-8be8-ff82f5e05e08"
type: "requirement"
label: "Format version in the Publication"
action: "write the format of each Publication into its pointer (format 1 now; a pointer without it is format 1), let the SDK read at most two formats and refuse any other with UnsupportedFormatError instead of misreading it, change a released format only by adding, and write a new format only once a released SDK reads it"
ears_type: "ubiquitous"
rationale: "A format named in every Publication is what lets an old SDK tell a change it cannot read from one it can; two at a time lets readers upgrade before the publisher does and bounds what the SDK keeps. Format 1 and the limit of two formats are the model's decision (ADR \"Additive changes, format version in the Publication\")."
---
