---
id: "cc25cd8b-cee1-487b-a7fc-8c3b5300b133"
type: "requirement"
label: "Binary assets externally"
action: "store binary assets outside the git repository, in external object storage (e.g. an S3 bucket), and keep only references to them in the content files"
ears_type: "ubiquitous"
rationale: "Binary files bloat git repositories; only their references are versioned."
---
