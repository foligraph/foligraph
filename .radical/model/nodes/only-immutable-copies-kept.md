---
id: "4211b31b-45eb-4d33-9da2-f556e0ce555a"
type: "requirement"
label: "Only immutable copies kept"
action: "keep in the SDK's memory only objects named by their content (at most cacheSize, 500 by default) and the pointer of the Publication for at most pointerTtl (30,000 ms by default, forgotten on refresh()), read each view from one pointer so that a read is never a mix of two Publications, and keep no other copy of content between requests, in a cache library or a cache server"
ears_type: "ubiquitous"
rationale: "A key that names its content is never out of date, so the only stale copy possible is the pointer, and its age bounds how late a reader sees a new Publication (Amazon Builders' Library, Caching challenges and strategies). The bounds 500 and 30,000 ms are the model's decision (ADR \"Immutable objects, one pointer revalidated\")."
---
