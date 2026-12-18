---
id: "71cadaa1-a83b-4b0a-aada-7662cb205e0c"
type: "need"
label: "I want to build an open-source headless CMS... but not yet…"
kind: "brief"
source: "Radical Forge"
---

I want to build an open-source headless CMS... but not yet another one, because there are already many of them... unique features:
1. Content stored in git... binary assets of course kept outside, e.g. in an S3 bucket.
2. Content lifecycle management through a branching strategy, and an approval flow through a CI pipeline.
3. Another unique feature is denormalization... content is stored as a graph... but content is to be denormalized for requests... currently e.g. Strapi has a problem returning the whole tree at once... i.e. e.g. a view per query.
4. Technology: React/Next.js, TypeScript.
5. Components (high level): studio (React/Next.js), API (Node.js, TypeScript), CLI (TypeScript, for the pipeline).

Q: How should the content lifecycle map onto the branching strategy? Options: branch per change; environment branches; both.
A: Branch per change: every edit/campaign is a separate branch (draft), review = pull/merge request, publishing = merge to main. Like GitOps for content.

Q: Who/what approves publishing in the approval flow through the CI pipeline? Options: PR review + CI checks; approval in Studio; configurable stages.
A: PR review + CI checks: approval in the git hosting (GitHub/GitLab) by required reviewers + automatic CLI checks (schema validation, links, assets). Studio shows and handles the PR for non-technical editors.

Q: When and where should the denormalized content views ("a view per query") be produced? Options: in the pipeline, materialized; in the API on request + cache; hybrid.
A: (superseded) In the pipeline, materialized: views are defined declaratively (a query/projection of the graph); the CLI in CI builds them on publish and stores them as ready documents (e.g. S3/CDN/KV); the API only serves them.

Q: Where should the content model (types, fields, graph relations) be defined? Options: schema-as-code in the repo; schema editor in Studio; both.
A: (superseded) Schema-as-code in the repo: content types defined in TypeScript/JSON files in the same git repo as the content; versioned and validated in the pipeline. Types for clients are generated from them.

Q: (unprompted note from the user about the architecture and a further unique feature)
A: 1. The denormalized views go to a static server... e.g. an S3 bucket... and from there they can be fetched without the API being involved!!!!... a lightweight client-side SDK will be needed so that, even in the denormalized model, one can choose what is fetched...
2. So there is no API... the studio works on the file system... it connects to it like Radical Studio...

Q: How should the lightweight SDK choose what to fetch from the ready (denormalized) views on the static server, given there is no API? Options: fragments + manifest; view variants; both.
A: Both: view variants for typical cases (e.g. full / summary / list), each fetched with one request, plus fragments + manifest for precise selection: the CLI splits each view into fragments (e.g. subtrees / depth / field groups) and writes a manifest; the SDK reads the manifest, fetches only the chosen fragments and assembles the tree on the client.

Q: How should an editor see a preview of a change (a draft on a branch), given there is no API? Options: preview per branch; only locally in Studio; both.
A: This is a headless CMS, the preview is of the data, not of a finished application that reads the data... if we want a live preview, then preview per branch.

Q: (unprompted note from the user about the Studio and the content format)
A: 1. In the studio I want to be able to create the content metamodel, create content, and define views that will later be denormalized; it works on a local copy from git... so I do not have to authorize and authenticate any more.
2. Content as folders and markdown files + metadata as JSONs...

Q: What should a single content entry look like on disk? Options: folder per entry; pair of files; folder = tree node.
A: Folder = tree node: the folder hierarchy mirrors the content tree (e.g. pages and subpages); each folder has index.md + meta.json, subfolders are the children.

Q: In what format should the content metamodel and the view definitions be stored, given that you create them in the Studio? Options: JSON; TypeScript; both.
A: JSON: the metamodel and the views as JSON files in the repo (with JSON Schema); the Studio edits them, the CLI validates them, TypeScript types for the SDK are generated from them.

Q: (unprompted note from the user about an MCP server)
A: aha... I want an MCP server that will give access to the content... the same way as the studio.

Q: (follow-up from the user on the MCP server)
A: the MCP is file-based, the same as the Radical tools

Q: What is the target scale of one content repository (for build and check tests)? Options: up to 10,000 entries; up to 1,000 entries; up to 100,000 entries.
A: Up to 10,000 entries: a typical site/company; building all views and the checks in CI in a few minutes.

Q: How long may publishing in CI take at most (from the merge to main to the views on the static server) at that scale? Options: <= 5 minutes; <= 1 minute; <= 15 minutes.
A: <= 1 minute: requires an incremental build from the start.

Q: What size limit for the lightweight client SDK (minified + gzip)? Options: <= 5 kB; <= 10 kB; <= 2 kB.
A: <= 10 kB: room for a client-side cache and retry.

Q: How many HTTP requests may the SDK make at most to fetch the whole tree of a view? Options: 1 for a variant, <= 1+N for fragments; always <= 2; no limit.
A: 1 for a variant, <= 1+N for fragments: a variant = 1 request; a selective fetch = the manifest + only the chosen fragments (in parallel), N = the number of chosen fragments.

Q: (unprompted request from the user about the fitness functions)
A: add web vitals to the fitness functions... for the studio - 0 layout shift etc.

Q: How does the life of a Change that is not merged end, and what happens to the branch after the merge? Options: discard + cleanup; no discarding; discard, branch stays.
A: Discard + cleanup: the editor can discard a change (closes the PR, deletes the branch); after the merge the branch is deleted. In both cases the branch preview is deleted from the static server. A closed PR can be reopened as long as the branch exists.

Q: What should happen when publishing (building or uploading the views) in CI fails? Options: atomic switch; automatic retry; overwrite in place.
A: Atomic switch: a new Publication becomes active only after the full upload (switching the "current" pointer/manifest); on failure the previous one stays active, and the pipeline can be run again.

Q: How should a metamodel change that breaks existing content (e.g. a field removed or renamed, a field type changed) be handled? Options: migration in the same change; only a CI block; additive changes only.
A: Migration in the same change: the Studio/CLI detects the affected entries and proposes a migration (rename/default/remove) on the same branch; the CI check blocks the merge until the content matches the metamodel.

Q: Asset upload from the Studio (which runs locally, without its own login): where does the file go, and what happens to orphaned files (e.g. after a change is discarded)? Options: directly to S3 + GC in CI; directly to S3, no GC; staging + promotion in CI.
A: Directly to S3 + GC in CI: the Studio sends the file straight to S3 with the editor's local cloud credentials (e.g. an AWS profile), under a content-hash key; the CLI periodically deletes assets that no branch references.

Q: How should the editor edit the content of an entry (index.md + the fields of meta.json)? Options: form + Markdown; WYSIWYG; both modes.
A: Form + Markdown: the fields of meta.json as a form following the Content Type; the body as a Markdown editor with a preview beside it.

Q: How should views (View Definitions), which the CLI later denormalizes, be defined in the Studio? Options: builder + JSON preview; JSON editor; visual graph.
A: Builder + JSON preview: choose the root, relations, depth and fields in a form/tree, with a preview of the denormalized result on the current branch beside it, plus the variants and fragments.

Q: How should the Studio start and connect to the folder ("like Radical Studio")? Options: local server started by the CLI; browser (File System API); desktop app.
A: Browser (File System API).

Q: How should the Studio (without its own login) talk to GitHub/GitLab: push, PR, review, statuses? Options: local credentials; git CLI only.
A: Local credentials: push through the local git (SSH/credential helper); the PR API through a token from the gh/glab CLI or the editor's environment variable.

Q: Should the Studio, CLI and MCP server share one core (file format, validation, view resolution)? Options: shared core package; separate implementations.
A: Shared core package: a TypeScript monorepo with a core package used by the Studio, the CLI and the MCP server; the SDK as a separate, lightweight package.

Q: A Studio in the browser cannot read local credentials (git SSH, gh/glab, AWS profile). How should this be solved? Options: browser + local helper; browser only + tokens; a local server started by the CLI after all.
A: Browser + local helper: the UI in the browser (Next.js), and a small local process started from the CLI ("<cms> studio") handles git, the git hosting tokens and the upload to S3 with the AWS profile; the content files through the File System API or through the helper.
