---
id: "aa9e5f76-c330-44ed-8e39-e83a6f5a4560"
type: "fitness-fn"
label: "Cache-Control right on every file"
cadence: "triggered"
characteristic: "security"
invocation: "automated"
scope: "atomic"
trigger: "pull-request"
---

Tests read the Cache-Control of everything Foligraph serves or publishes. `foligraph publish` to a recording store: every object under objects/ and the record publications/<commit>.json are `public, max-age=31536000, immutable`, the deps `no-store`, and current.json `no-cache`, written last. The Studio helper: every GET route of its API table (taken from the table, so a new route without an example request fails) answers `no-store`, refusals too, except a stored asset named by its content (`private, max-age=31536000, immutable`); the Studio's _next/static files are `public, max-age=31536000, immutable` and its pages `no-cache`.

Threshold: 100 % of published files and helper answers carry the Cache-Control of their kind; 0 mutable files cacheable without revalidation.

Tool: Vitest (packages/cli/test/cli.test.ts, packages/studio-helper/test/cache-headers.test.ts).
