# app-demo: a web application composed in Foligraph

This content repository holds a whole web application, not only its texts. Editors compose it from the following parts:

- **App**: the title, the theme (design tokens), the default layout and the home page.
- **Layout**: a frame made of **Regions** (header, sidebar, main, aside, footer). The region holding a **Slot** shows the page's sections.
- **Page**: a route made of **Sections**. Subpages are its child pages, and a page may choose its own layout.
- **Widgets** go into sections, regions, columns, tabs, cards and blocks, and nest without limit:
  - Containers: `Columns` › `Column`, `Tabs` › `Tab`, `Card`, `Hero` (with buttons).
  - Leaves: `Heading`, `RichText` (the body of `index.md`), `Image`, `Button`, `ViewList` (entries of a published view, such as the posts), `BlockRef` (a reusable **Block**), `Nav` (a **Menu** of nested **MenuItems**).
- **Data** that widgets show: `Post`, `Author`.

What may nest in what is set by each type's `children` in `model/types`. The types are in groups (`app`, `pages`, `widgets`, `widget-parts`, `reuse`, `data`), and a container allows every widget with `"children": ["@widgets"]`: a new widget type only needs `"group": "widgets"`. How a widget looks is up to the application; the metamodel says only that columns and tabs stand side by side (`"arrange": "row"`) and that `Slot` is the place of the page (`"slot": true`). The order of siblings comes from `order` in `meta.json`.

```
content/app/
  layouts/default       header [Nav, Button] · main [Slot] · footer [Columns › Column › RichText | Nav]
  layouts/landing       main [Slot] · footer [BlockRef › newsletter]
  pages/home            Hero · Heading + Columns › Column › Card › RichText · ViewList(posts) · BlockRef
  pages/about           Heading, RichText · Columns › Card; subpage careers: Tabs › Tab › RichText
  pages/pricing         Tabs › Tab › Columns › Column › Card › [RichText, Button]
  pages/blog, contact
  blocks/newsletter     Card › [RichText, Button]
  menus/main, footer    MenuItem › MenuItem
  data/posts, authors
```

## Views (what a renderer fetches)

| View | Contents |
|---|---|
| `site` | The app with its default layout composed: regions, widgets, menus and blocks. The renderer loads it once. |
| `routes` | The route table: each page's route, layout and SEO fields, with no content. |
| `pages` | Every page composed: its sections and widgets, its own layout, blocks, menus, and links to pages with their title and route. It has one fragment per page, so a renderer fetches only the page it shows. |
| `posts` | The posts with their author, in `teaser` and `list` variants, for `ViewList` widgets. |

A renderer maps each type to a component, walks `children` and, at a `Slot`, renders the page's sections. A page without a `layout` uses the app's `defaultLayout` from the `site` view.

In the `pages` view, a subpage appears both as its own page and among its parent page's children.
