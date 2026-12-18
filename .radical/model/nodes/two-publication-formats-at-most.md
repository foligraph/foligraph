---
id: "3705d918-9093-4daa-970d-ed836b4c744b"
type: "fitness-fn"
label: "Two Publication formats at most"
cadence: "triggered"
characteristic: "compatibility"
invocation: "automated"
scope: "atomic"
trigger: "pull-request"
---

Tests check the format version of the Publication end to end: the pointer the core writes holds PUBLICATION_FORMAT; the SDK reads it, and a pointer without a format as format 1; it refuses a newer format with UnsupportedFormatError naming it instead of misreading it; the formats it reads (FORMATS) are at most 2 and include the one the core writes; `foligraph publish` over a pointer of another format builds everything again and writes its own format.

Threshold: the SDK reads at most 2 formats, always the one written; 0 Publications of an unknown format read without a typed error.

Tool: Vitest (packages/sdk/test/sdk.test.ts, packages/cli/test/cli.test.ts).
