<p><img src="brand/foligraph-logo.svg" alt="foligraph" height="56"></p>

# Foligraph — a git-based headless CMS

[foligraph.com](https://foligraph.com) · The command is `foligraph`, the packages are `@foligraph/*`, and a content repository is set up in `foligraph.config.json`. A repository set up before the project had its name, with `cms.config.json`, works as before. The logo and how to use it are in [`brand/`](brand).

Foligraph is an open-source headless CMS that differs from the others in three ways:

1. **Content lives in git.** Each content entry is a folder with `index.md` (its Markdown body) and `meta.json` (its fields and its edges to other entries). The folder tree is the content tree. Binary assets go to S3 under a content-hash key, and the content stores only that key. An example or a small site may keep SVG drawings in a folder of the repository instead (`"assets": { "store": "assets" }`).
2. **The lifecycle is a branching strategy.** A *Change* is a branch `change/<name>`. Submitting it opens a *Review Request* (a GitHub pull request or GitLab merge request). Required reviewers and the CI *Check Run* approve it, and merging to `main` publishes it. Nothing reaches `main` any other way.
3. **Views are fragments of the graph, cut out by rules.** Content is stored as a normalized graph whose edges are typed relations. Each *View Definition* (`views/<name>.json`) says where to start, which entries to keep and what to follow next. On publish the CLI builds it into static JSON files: whole trees with the related entries embedded. A client application reads a variant in one request, or reads a manifest plus only the fragments it needs. There is no server-side API.

There are no user accounts. The Studio works on your local working copy and uses your own git, GitHub/GitLab and AWS credentials.

## Packages

| Package | What it is |
|---|---|
| [`packages/core`](packages/core) | Shared core used by the Studio, the helper, the CLI and the MCP server. It holds the content folder format, the JSON Schemas of the metamodel and the view definitions, validation, view resolution (variants, fragments, manifests), publication planning and migration planning. |
| [`packages/cli`](packages/cli) | `foligraph`: `check` (the Check Run), `publish` (incremental, atomic switch), `preview remove`, `types`, `migrate relations`, `assets gc`, `studio`. |
| [`packages/sdk`](packages/sdk) | `@foligraph/sdk`: the client library that reads published views (about 1.4 kB min+gzip, budget 10 kB), with a cache and retries. It does not depend on the core. |
| [`packages/studio-helper`](packages/studio-helper) | A local process started by `foligraph studio`. It listens on loopback only and serves the Studio. It also handles the working copy's files, git, Review Requests and asset uploads. Its browser entry (`@foligraph/studio-helper/browser`) does the same through the GitHub or GitLab API, for the Studio opened without it. |
| [`packages/mcp-server`](packages/mcp-server) | A file-based MCP server that gives AI agents the same operations as the Studio. |
| [`apps/studio`](apps/studio) | The Studio, a Next.js static export used in the browser. |
| [`apps/website`](apps/website) | [foligraph.com](https://foligraph.com): one page on the six ideas of Foligraph (a graph, all in git, kinds of types, prototypes, reads apart from writes, the client SDK), a Next.js static export. `pnpm website` runs it on port 4320, and `pnpm --filter @foligraph/website build` writes it to `apps/website/out`. |
| [`templates`](templates) | CI pipelines for content repositories (GitHub Actions, GitLab CI). |
| [`fixtures/app-demo`](fixtures/app-demo) | An example content repository holding a whole web application: layouts, pages, sections, nested widgets, reusable blocks, menus and data. Used by `pnpm demo`. |
| [`fixtures/casino`](fixtures/casino) | The whole site of an online casino (fictional brand): built as Site › Page › Layout › Section › Widget, with the casino as a kind of site and game rails as a kind of widget: shared pages, layouts, header and footer with menus, who sees each section and when, and the games, campaigns and market rules they show. It holds content only: amounts, stakes and rankings come from the game platform. Its pictures are drawings of its own. `pnpm demo --casino`. |
| [`fixtures/acme-content`](fixtures/acme-content) | A small example content repository (a blog). |

## A content repository

```
foligraph.config.json            content/types/views folders, asset store, publish target, live preview
model/types/<Type>.json        the metamodel's nodes: one content type per file, value fields only
model/relations/<name>.json    the metamodel's edges: one relation type per file (JSON Schemas: core/schemas)
views/<name>.json              view definitions
content/home/index.md          a content entry: Markdown body
content/home/meta.json         { "type": "Page", "order": 1, "fields": { "title": "Acme" }, "relations": { "layout": ["app/layouts/default"] } }
content/home/about/...         its child entries
```

The metamodel is a graph. Content types are its nodes and hold only value fields (text, Markdown, numbers, dates, selects, assets, JSON). Relation types are its edges. A relation type names the pairs of content types it may join:

```json
{
  "name": "author",
  "label": "Written by",
  "allow": [{ "from": ["Article"], "to": ["Author"] }],
  "required": true,
  "inverse": "articles",
  "inverseLabel": "Wrote",
  "props": [{ "name": "role", "type": "select", "options": ["author", "editor"] }]
}
```

- `many` lets a source have several targets, in order. `required` means every entry of a source type must have one. Both count all the targets of the relation together: types that are counted apart (one layout, any number of sections) have a relation each, and both may read "Contains".
- `inverse` names the relation read from the target side, so a view can follow it backwards (an author's `articles`).
- `label` and `inverseLabel` are how people read it from either end, as verbs: a site *Contains* its pages, a page is *Part of* a site. Several relations may read the same. `name` and `inverse` are the keys in the files and in the published JSON, and stay when a label changes.
- `props` are optional edge properties, defined like fields.
- A pair end is a type name, a whole group as `"@widgets"` (every type of the group, including types added later) or `"*"` for any type.

An entry keeps its edges in its own `meta.json` under `relations`, by relation name. An edge is the target's path, or `{ "to": "<path>", "role": "editor" }` when it has properties. Moving an entry rewrites every edge that points to it.

**A type may extend another.** `"extends": "Widget"` gives a type the fields and the relations of its parent, and it is allowed wherever the parent is: a section that may hold a `Widget` may hold every kind of widget, those added later too. A view of a type has the entries of its kinds. `"abstract": true` marks a type that only exists to be extended: no entry has it. A type's file names its own fields only.

**A relation type may say what things are made of.** With `"kind": "composition"` its targets are parts of the entry: `many` gives the parts in order (the sections of a layout), a single target is the frame the entry is shown in (the layout of a page). A part is kept once and may be in several wholes, so a page can be in two sites. Nothing may be inside itself: `foligraph check` reports such a circle. The engine knows no names of types; `Site`, `Page`, `Layout`, `Section` and `Widget` are those of the casino example.

The folder tree is a relation too. The one relation type of kind `containment`, `contains` by convention, says which types may hold which as child entries. Made in the Studio with *Belongs to*, it is named `holds` and reads "Holds", to tell it from "Contains", the parts an entry may share with others. Its edges are the subfolders, not entries in `meta.json`. Child entries are listed by `order` (entries without one come last, by name).

**Own or shared.** What an entry holds by the containment is its own (a composition in UML): it is in the entry's folder and is deleted with it. What it has by a relation of kind `composition` ("Contains") stands on its own and may be a part of several (an aggregation in UML). A type may be both: a layout has its own configuration, or one that many layouts share. `foligraph check` and the Studio keep two rules:

- A type that another type holds as its own, and no other relation leads to, lives only there: an entry of it elsewhere is an error (`content.no-owner`).
- What belongs to one entry is no part of another by a `composition` (`content.owned-part`). *Share* in its details takes it out first, and choosing it in another entry does the same; *Put in…* gives it to one entry again.

**How many.** A line of the model in the Studio says how many entries of the one type an entry of the other may have: `0..1` at most one, `1` exactly one, `0..*` any number, `1..*` one or more. It is chosen in the window of the line. Where a relation joins other types too, the two get a relation of their own that reads the same, and their links and the views that follow them go along. The containment, of which a model has one, says it for each pair: `{ "from": ["Site"], "to": ["Page"], "many": false, "required": true }`. The *+* offers nothing to an entry that is full; `foligraph check` reports one that has too many (`content.relation-many`) or lacks what it needs (`content.required`).

**New or existing.** The *+* of an entry in the Studio offers both: something new of each type that may stand there, and under *Attach existing* what is there already. A part that may be shared is linked; what belongs to another entry is shared with it; what lives in one entry only (a menu item) moves here from the other. In the model, the *+* gives the type at hand another one, new or there already, as below.

**An entry may be based on another.** A common page has the layout and the sections that all pages share; the main page is based on it and keeps only what differs. This is about entries, so nothing has to be drawn in the model:

```json
{
  "type": "Page",
  "basedOn": "common-page",
  "fields": { "title": "Main page" },
  "relations": { "sections": ["main-header", "hero"] },
  "overrides": { "sections": { "hide": ["footer"], "replace": { "header": "main-header" }, "after": { "hero": "header" } } }
}
```

- The base is of the same type, or of one that the type extends. It may have a base of its own; there are no circles.
- A field or a text that is empty has the value of the base. Of a relation to one, the entry has the base's target or its own. Of a relation to many it has the base's, in their order, and may add some, hide some and put its own in place of some. `after` names the one of the base that an added one follows.
- It also holds what the base holds: a site based on another has its pages, each based on the page there, in the order of the base and before its own. Such a page has no file until something in it differs; then the file says only that. It has the title of the other, unless it says its own. A link to a page of the base leads to the one that stands in its place here. `"overrides": { "holds": { "hide": ["casino/news"] } }` leaves one out (`holds` being the name of the containment). A prototype does not come along.
- The title of an entry that names its base itself, and the place in the tree, are always its own.
- Whatever changes in the base changes at once in all that is based on it. A new section shows on every page, and any page can hide it.
- `"abstract": true` on an entry makes it a *prototype*: a pattern for others, in no view, and no application gets it. (On a content type the same word means that no entry is made of it, only of its kinds.) A prototype stands on its own, also where its type lives only in an owner: a page in no site.
- `"locked": { "fields": ["theme"], "relations": { "sections": ["footer"] } }` in the base says what those based on it cannot change (`body` is the text).
- An entry is not deleted while another is based on it. Moving it takes the others along.

`foligraph check` reports a base that is missing (`content.broken-base`), of another type (`content.base-type`) or based on itself (`content.base-circle`), and a change of what is locked (`content.locked`). Views, the published JSON and the checks read the whole entry. Over MCP, `read_entry` gives both: what the file says, and the whole as `effective`. One that is only held because of a base is marked `echo`; `update_entry` gives it a file, and `delete_entry` hides it in the one that holds it.

In the Studio this is the section *Base* in the details of an entry: *New page based on it*, *Base it on…*, *Prototype*. *Prototype* takes the entry out of the one it belongs to and lists it under *Prototypes*, beside the sites; what is based on it stays where it is. To make a page from a prototype, or an ordinary page of one, the Studio asks which site it goes into. What comes from the base is paler and says from where, the pages of a site based on another too: change one, and it is kept for this site alone; *Hide* leaves it out, and the arrow beside it brings it back. The pen beside a section of the base changes it for this page alone, with a section of its own that is based on the shared one, or puts another in its place, or hides it; the arrow back returns to the base's. A change made in the details of something the page has from its base (a section of its prototype, a widget in it, a page that a site has because its base does) asks first where it is made: *Only in New page*, which gives the page a version of its own of each thing on the way down to it, or *In Page Prototype, and everywhere*. *Delete* asks the same: hide it only here, or delete it everywhere. Where the same thing is drawn more than once, as in a site with the prototype and a page based on it, it counts where it was clicked. The answer *everywhere* is not asked again for the same thing in the same page while the Studio is open. The padlock in the base locks a field or a section. Where some pages have their own already, the Studio names them and asks: bring the shared one back there, or do not lock it.

A folder that may hold anything (`"to": ["*"]`) owns nothing: it only files. In the list of the content what is built (a site) comes first, then the shelves of what is shared; what belongs to one entry is listed in that one only. When a change of the model in the Studio leaves an entry in a folder that may no longer hold it, the entry is moved out with the links to it; what had one owner goes into it.

A type may belong to a `group` (such as `widgets`). How entries look is for the application that shows them: the metamodel does not say it.

**A type may say where its parts stand.** The parts of an entry stand under each other; with `"arrange": "row"` they stand side by side (the widgets of a header, columns). `"slot": true` marks the place in a layout where the parts of the page go. Types that extend it take both over. A relation type says what goes there: with `"into": "layout"` the sections a page lists stand in its layout and nowhere else, and `foligraph check` reports a page whose layout has no place for them. This is structure, not looks: there is no word for sizes, colours or screens, and an application may arrange the parts in its own way.

A text field may have a role. `"role": "title"` marks the one that names the entry wherever it is listed, `"role": "slug"` the one filled with the name of the entry's folder when it is created. A type has one of each at most, those it takes from its parent included. Without a title an entry goes by its folder's name. No tool guesses a role from the name of a field.

A field or a relation type may carry `"condition": true`: its value limits who sees the entry, or when (an audience, a market, a device, a date). The Studio says it on the entry. The site applies the conditions itself.

A view is a start and the steps from there, each with rules:

```json
{
  "name": "new-players",
  "title": "Offers for new players",
  "root": { "type": "Promotion" },
  "where": [{ "relation": "shownTo", "is": "casino/audiences/new-players" }],
  "follow": [
    { "relation": "contains", "where": [{ "type": "Bonus" }], "follow": [{ "relation": "terms" }, { "relation": "eligibleGames" }] }
  ]
}
```

- `root` is every entry of a type (`{ "type": "Game" }`, with the types that extend it) or one entry (`{ "entry": "casino" }`).
- `where` keeps the entries that pass every rule. A rule looks at the entry's `type`, at a `field` (or `body`), or at a `relation`, read either way. It asks for a value with `is` or for words with `contains`; without either, for anything at all. `"not": true` turns it round.
- `follow` lists what to go on to from the entries kept: a relation, its inverse name, or `contains` for the child entries. `"deep": true` follows the same relation all the way down. A step has its own `where`, `fields` and `follow`.
- `fields` limits what is sent of an entry, at any step.
- `variants` are smaller versions of the view, with fewer `fields` or only some `relations`. `fragments` cut it into pieces that load one by one.

Followed entries appear under the node's `relations` (with the edge's properties under `edge`), child entries under `children`. A relation back into an entry being embedded is left as `{ "$ref": "<path>" }`.

Views in the older format (`relations`, `depth`, `referenceDepth`, `referenceChildren`) are still built. The Studio shows them as the steps that do the same, and writes them so when they are changed.

Repositories in the earlier format (reference fields and a `children` list in each content type) fail `foligraph check` until `foligraph migrate relations` converts them. The command writes one relation type per reference field name, the containment `contains` from the `children` lists, and the edges into each `meta.json`; views that followed `children` then follow `contains`.

## The Studio

One window for the content and for its model. Both are graphs, and both are walked, searched and edited in the same way.

| Where | What is there |
|---|---|
| **The bar on top** | What you are working on and whether it is kept, the one search (Ctrl/Cmd+K: find an entry, a type or a view, or do something), the buttons that fold the parts away, and the next step (*Start a change*, *Send for review*). |
| **The left edge** | *Content*, *Views*, *Model* and *Changes*. Each has its own list beside it: the sites as a tree and the other kinds of entries by the groups of the model, the views with how much is in each, the types by group, what differs in a change. |
| **The middle** | One document: a site, a page, a layout, a view, everything of one kind, or the types. The button beside the ways of seeing puts a second way next to the first. |
| **Details** on the right | What is chosen, and the one place where entries and views are edited. One section is open at a time; the folded ones say in short what is in them. A type is only read here, it is edited on the graph of the model. |
| **The bottom panel** | *Problems*, each leading to the field that has to be put right, and *Data*, the JSON an application receives. Folded away at first. |

The list, the details and the panel fold away (Ctrl/Cmd+B, I and J) and are resized by their edges; the browser keeps them as you left them. Light and dark follow the computer until you choose one at the bottom of the left edge.

**A document can be seen in four ways**, all of the same entries:

| | |
|---|---|
| **Nested** | The hierarchy as boxes in boxes, a nested tree map: a site holds its pages, a page its layout, the layout its sections and those of the page, a section its widgets. From a page down the boxes stand as on the page: its layout around it, its own sections at the layout's `slot`, parts under each other or side by side as their types say. A box with nothing in it shows what it points at: a reel the pictures of its games, a menu the names of its links. In a view the boxes nest by its steps, in the model a type has its parts in its box, and its kinds in a field of their own there ("Kinds of section"). What is in nothing else stands in a box of its group. |
| **Graph** | A typical graph: a node for each entry, the larger the more is tied to it, and a line between any two that are tied. [WebCola](https://ialab.it.monash.edu/webcola/) arranges it so that no node covers another. An open entry is a box with its name as the head: what is part of it alone stands inside, and folds into it: a click on `–` folds it, on `+7` opens it again, *Collapse all* and *Expand all* do it for the whole graph. What several entries share stays outside, and the lines of what is folded stay at its node. Drag a node and it stays there, scroll to move over the graph, pinch or scroll with Ctrl/Cmd to zoom. A page is drawn with what it is tied to, a view only with what its rules keep. In the model the graph is where the types are built (see below). |
| **Gallery**, **Table** | The entries by kind. |

**One button adds.** Beside the title stands what it adds to: *Add to Casino*, and once a page is chosen, *Add to Lobby*. Where the chosen entry can have no parts, it names the one that it stands in; with nothing chosen it says *New entry*. Its window offers what can be made new there, what exists and can be attached, another based on the chosen entry, and *Something else…* for what goes elsewhere. The `+` at a section of the details opens the same window for that section alone, and the search (Ctrl/Cmd+K) opens it with the typed name filled in. In the model the button says *New type*, or *Add to Page*. The list on the left is for finding the way, and adds nothing.

A click chooses, a double click or Enter goes in, and the names above the title lead back. The way of seeing stays as you chose it when you go to another document or to the views. The model has its own, which is the graph at first, and no gallery.

- **A view** is made under *Views* and changed in its details, as a recipe that reads like a sentence: *Promotions* where *shown to is New players*, then *terms* and *eligible games*. *Rule* offers only what the entries really have, with how many each value keeps. *Follow* offers only links that lead somewhere. Each step shows how many entries it keeps, and the document follows every change. A step can be listed alone.
- **No forms.** Click a value in the details and type. Only what is filled in shows; the rest is one click away. Parts and links are reordered by dragging or with Alt and the arrow keys.
- **No save button.** Every edit is written at once and committed on the current Change a moment later, several together, in words. *Undo* (Ctrl/Cmd+Z) takes back one at a time, also edits of the model.
- **Delete says first what it does.** The window lists what goes with the entry (what is in its folder), the entries it is taken out of, and those based on it, which keep all they have and are based on nothing from then on. For a type: its entries, with the same, the kinds that stay, and the relations that lead only to it. Nothing goes until *Delete* is pressed, and *Undo* brings it back.
- **The first edit on the published version** asks what you are working on and starts a Change with it.
- **The model is built as a graph.** A type is a card with its attributes, the types of a group stand in one area, and the relations are lines with their names: thick for *made of*, thin for *linked to*, dashed for *a kind of*. What leads to others stands before them, and lines run between the cards, never through them.
  - Double click an empty place, or press *New type* beside the title with nothing chosen, to make a type that stands on its own.
  - With a type chosen, the button beside the title (*Add to Page*) and the `+` of its card open one window. Name a new type there, or take one that exists, then say what it is to the page: *Belongs to Page* (it lives only there), *Part of Page* (others may have it too), *Linked from Page* (it stands on its own; call the link in your own words, *Links to* until you do) or *A kind of Page*. How many a page may have of it (`0..1`, `1`, `0..*`, `1..*`) is said in the same window. Drag the `+` onto another card, or to an empty place, for the same window with that type, or a new one there.
  - Over the chosen card stand *Settings* and *Delete*.
  - Click an attribute or a line to change it in a small window beside it. A line says its names from both ends and how many; the rest is under *More*.
  - Drag a card and it stays there, while the others make room. Dropped into the area of another group, the type is of that group.
  - A group folds into one node, one at a time or all at once. *Attributes* lists them on every card, or on none.

  Where the cards stand is kept in your browser, not in the repository.
- **Editing the model** asks what becomes of the entries that no longer match, and changes them in the same edit. A change that would break the model is refused before anything is written.
- **A change can be looked at.** Under *Changes*, a change opens as a document like any other, in the way of seeing you are in: both versions in one drawing. What was added is green with a `+`, what says something else is amber with a `~`, what was removed is red with a `–` and stays as a dashed outline where it was. *Only changes* shows them with what they are tied to, *Everything* also the rest, dimmed. The list on the left names each entry, type and view that differs. The details say what was and what is: words, pictures side by side, the order of parts. Another change is looked at the same way without switching to it. The comparison is with the published version the change began from, read from git.
- **The checks** run as you edit. An error is marked on its entry and listed under *Problems*.

The Studio knows no content type and no field by name: it reads the relations, `role`, `group`, `condition`, `arrange`, `slot` and `into` from the metamodel. It shows structure and data, not a preview: how content looks is up to the application.

### Without a terminal: straight on GitHub or GitLab

*Open from GitHub or GitLab…* on the first screen opens a repository with only its address and the editor's token: no `foligraph studio`, no git to install, no proxy. Both hosting APIs answer pages directly (CORS), so the Studio works through them:

- **Reading.** The files the Studio reads (`foligraph.config.json`, the content, the model, the views and an asset folder in the repository) are downloaded once and kept in the browser (IndexedDB). Opening the repository again reads them from there, and a switch of branch downloads only the files that differ. GitHub sends a hundred files in one GraphQL request.
- **Committing.** The automatic commits go straight to the change's branch in the git hosting (GitHub: the Git Data API; GitLab: one commit with all the files). There is nothing to push. On GitHub a commit is refused when someone else moved the branch in the meantime.
- **Changes and review requests** work as with the helper: main is read-only, a change is the branch `change/<name>`, *Send for review* opens the pull or merge request, *Merge* and *Discard* do it in the git hosting.
- **Bringing main in** merges in the browser with the same rules as the helper: a file changed on one side only is taken from that side, `meta.json` field by field, and only a field changed on both sides is asked about. Files the Studio does not read come from main as well. GitHub gets a merge commit. GitLab's API makes no merge commits, so there the change becomes one commit on top of main (its commits squashed, the branch moved with force).
- **The token.** GitHub: a fine-grained token with *Contents* and *Pull requests* (read and write). GitLab: a token with the `api` scope. It is sent only to the git hosting, kept for the tab, and on the device only when *Remember the token* is ticked.
- **Not here:** uploads to an S3 bucket (they need the helper's cloud credentials; an asset folder in the repository works), and git servers other than GitHub and GitLab.

## The static server

The static server holds one prefix for `main` and one prefix `preview/<change>` per change branch:

```
current.json               the active Publication and its view index (the pointer)
objects/<sha256>.json      variants, fragments and manifests, named by their content (immutable)
publications/<commit>.json and .deps.json
```

Publishing works in three steps:

1. Upload the objects the store does not have yet.
2. Write the Publication's record.
3. Switch `current.json` in one write.

If any step fails, the previous Publication stays active and the pipeline can simply run again. Only the views whose projection includes a changed entry are rebuilt. On a 10,000-entry repository a one-entry change publishes in about 1.4 s (`node packages/cli/scripts/bench.mjs`).

## Development

```sh
pnpm install
pnpm demo           # builds what is missing, prepares .demo/app-demo (its own git repo) and opens the Studio
pnpm demo --reset   # start the demo content from scratch (--rebuild: build everything again)
pnpm demo --acme    # the small blog fixture instead of the composed web application
pnpm demo --casino  # the online casino example
pnpm demo --empty   # a project with nothing in it, to build a model from nothing
pnpm build          # the packages (core first)
pnpm test           # vitest
pnpm size           # SDK size budget
node packages/cli/dist/bin.js check --root fixtures/acme-content
```

The architecture, requirements, scenarios and fitness functions are modelled in [`.radical/model`](.radical/model) (Radical). `.radical/radical.json` maps the model's containers to these folders and binds the tests to the scenarios they verify.

## License

[MIT](LICENSE). Each published package carries the same license file.
