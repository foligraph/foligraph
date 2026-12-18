---
id: "6344180c-1d5c-4154-a90b-6882bd4941f3"
type: "requirement"
label: "Only the newest line is supported"
action: "release fixes only on the newest release line (one MINOR while the version is 0.x, one MAJOR from 1.0.0 on), publish nothing on an older line after a newer line's first release, and list only the newest line as supported in the Supported versions table of SECURITY.md"
ears_type: "ubiquitous"
rationale: "Users must know which releases still get fixes; one supported line is a promise a small project can keep (GitHub Docs, Adding a security policy; Semantic Versioning 2.0.0, item 3). A line as one MINOR while the version is 0.x and one MAJOR from 1.0.0 on is the model's decision (ADR Support for the latest line only)."
---
