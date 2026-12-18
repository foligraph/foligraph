# Foligraph brand

<p><img src="foligraph-logo.svg" alt="foligraph" height="64"></p>

**Foligraph** is a git-based headless CMS. Its address is [foligraph.com](https://foligraph.com).

## The name

*Folio* is a leaf of a book, a page, and *folium* is the Latin for leaf. *Graph* is what the content is: entries joined by typed relations. A Foligraph is pages that form a graph.

- In a sentence, write **Foligraph**, with a capital F.
- The logo writes it in lowercase: **foligraph**.
- The command, the package scope, the configuration file and the domain are lowercase too: `foligraph`, `@foligraph/*`, `foligraph.config.json`, `foligraph.com`.
- The editor's application is **Foligraph Studio**.

## The mark

The mark is a leaf whose veins form a tree. The stem is where the tree starts. The midrib and the side veins are relations, and each dot at a vein's end is an entry. Read one way it is a leaf, a page. Read the other way it is the content tree and the graph that Foligraph keeps.

The veins are cut out of the leaf, so whatever is behind it shows through them.

| File | Use it |
|---|---|
| [`foligraph-mark.svg`](foligraph-mark.svg) | As the app icon and favicon: the yellow leaf on its dark tile. PNGs are in [`png/`](png). |
| [`foligraph-leaf.svg`](foligraph-leaf.svg) | As the yellow leaf alone, on a dark ground (the Studio's title bar). |
| [`foligraph-leaf-ink.svg`](foligraph-leaf-ink.svg) | As the dark leaf alone, on a light ground. |
| [`foligraph-logo.svg`](foligraph-logo.svg) | As the logo on a light ground: the tile and the name. |
| [`foligraph-logo-dark.svg`](foligraph-logo-dark.svg) | As the logo on a dark ground: the yellow leaf and the name in light ink. |
| [`foligraph-logo-mono.svg`](foligraph-logo-mono.svg) | In one colour, the colour of the text around it (`currentColor`): for print, stamps and embossing. |

Keep clear space around the logo at least a quarter of the tile wide. Below 16 px, use the tile, not the leaf alone. Do not turn the leaf, change its colours, outline it, or set the name in another typeface.

## Colours

| Name | Hex | Where |
|---|---|---|
| Ink | `#1b343e` | The tile, the name on light grounds, the Studio's frame (`--frame`) |
| Leaf | `#ffc931` | The leaf, and what is chosen in the Studio (`--mark`) |
| Light ink | `#eaf2f3` | The name on dark grounds (`--frame-ink`) |
| Accent | `#0a6576` / `#74cfdf` dark | Links and actions in the Studio (`--accent`) |
| Ground | `#e8edee` | The Studio's background (`--bg`) |

The Studio's own colours are in [`apps/studio/app/globals.css`](../apps/studio/app/globals.css).

## Type

- **Bricolage Grotesque** (bold, 700, tracking −2%) for the name and headings. The name in the logo is drawn from it as outlines, so the logo needs no font.
- **Schibsted Grotesk** for everything else in the Studio.

Both are open fonts (SIL Open Font License), and the Studio carries them in its build.
