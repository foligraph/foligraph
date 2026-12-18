# @foligraph/core

The shared core of Foligraph, used by the Studio (in the browser), the Studio helper, the CLI and the MCP server. Because they all share it, each of them reports exactly the same findings.

- `readRepository(fs)` reads a working copy: `foligraph.config.json`, the metamodel graph (content types in `model/types/*.json`, relation types in `model/relations/*.json`), `views/*.json`, and the content tree under `content/`. Each entry is a folder with `index.md` and `meta.json`, which holds the entry's fields and its edges (`relations`).
- `validateRepository(repo)` checks the content types, the relation types and the view definitions against their JSON Schemas (`schemas/`). It also checks the content against the metamodel: fields, and each edge's source type, target type, count and properties. Then it checks asset keys and the folder format, and reports the earlier format (reference fields, `children` lists). `findBinaryFiles` finds binary files.
- `resolveView(view, graph, metamodel)` builds the denormalized tree: the selected fields, and children down to `depth`. The targets of followed relations go under `relations`, forwards or backwards by inverse name, with the edge's properties in `edge`. They are embedded up to `referenceDepth` and guarded against cycles.
- `buildView` and `planPublication` produce variants, fragments (by subtree, depth or field groups) and manifests as content-addressed objects plus the `current` pointer. They rebuild incrementally, using the entries each view read.
- `proposeMigrations` and `writeMigration` find the entries a metamodel change breaks and rename, set a default for, or remove the field. For a removed relation type they rename or remove its edges.
- `planRelationMigration` and `migrateRelations` convert the earlier format into relation types and edges (`foligraph migrate relations`).
- `setEdges`, `incomingEdges` and `moveEntry` edit the graph: set an entry's edges of one relation, find the edges pointing at an entry, and move an entry while rewriting the edges to it.
- File systems: `MemoryFileSystem`, `NodeFileSystem` (`@foligraph/core/node`) and `BrowserFileSystem` (`@foligraph/core/browser`, File System Access API).
