---
id: "e7d8657f-3396-44a0-bfbf-bd2a0244486d"
type: "adr"
label: "Immutable objects, one pointer revalidated"
alternatives: |
  1. Pointer with max-age=30 (as before): fewer revalidations, but a CDN copy plus the SDK's TTL could show an old Publication for a minute.
  2. Purge the CDN after each publish: exact, but tied to one CDN's API and credentials in every content repository.
  3. A cache in the helper for the working copy: faster on a slow disk, and wrong whenever git or an editor changes a file outside the Studio.
concern: "caching"
consequences: |
  • Nothing to invalidate: a new Publication is new keys, and the old ones stay valid for readers still on them.
  • A CDN serves almost every request; only the small pointer is revalidated, once per pointerTtl per reader.
  • An application shows a new Publication up to 30 s late unless it calls refresh() or sets a shorter pointerTtl.
  • The Studio never shows a stale file, at the cost of reading the working copy for every request on loopback.
context: "Foligraph has no server and no database to put a cache in front of: applications read Publications as static files (S3 or a folder, usually behind a CDN) through @foligraph/sdk, and the Studio reads the working copy through the helper on loopback. Reads are many (every page view of an application) and the same files are read again and again. The forces: a copy kept by a browser, a CDN or the SDK is wrong from the moment the file changes until it expires; a reader that combines a new pointer with an old manifest (or the reverse) sees a mix of two Publications; the Studio must show what is in the working copy now, as edits and git change it under it; a cache library or server would be a second store to run, fill and invalidate; and an answer of the helper meant for this editor must not be kept anywhere else."
date: "2026-12-18"
decision: |
  Only immutable files are cached; the one file that changes is revalidated, so no cache can be wrong for longer than the SDK's pointer TTL.
  - Everything a Publication stores is named by the SHA-256 of its content (objects/<sha256>.json: variants, fragments, manifests) or by its commit (publications/<commit>.json), and never changes: `foligraph publish` writes them with Cache-Control `public, max-age=31536000, immutable`; assets (assets/<sha256>.<ext>) likewise (the helper's upload). The deps of a Publication (for the next build only) are `no-store`.
  - The pointer current.json is the only file that changes; it is written last with `no-cache`, so every browser and CDN asks the server again (with its ETag) before using it.
  - @foligraph/sdk keeps objects in memory by their key (at most cacheSize, 500, least recently used first): a key always names the same content, so a kept object is never wrong. It keeps the pointer for pointerTtl (30,000 ms by default; refresh() forgets it), so a reader sees a new Publication at most 30 s after the switch, and every read in between comes from one Publication.
  - The helper's API answers `no-store` (the working copy changes under the Studio at any moment, and the answers are this editor's); a stored asset, named by its content, `private, max-age=31536000, immutable`; the Studio's hashed build files (_next/static) `public, max-age=31536000, immutable`, its pages `no-cache`.
  - No cache library or cache server (Redis, Valkey, lru-cache, keyv…) in any package: adding one supersedes this decision.
status: "accepted"
---
