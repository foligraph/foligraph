# casino: the site of an online casino (example 2)

The whole site of a **fictional** online casino, Kestrel Lane Casino: its pages, layouts, header, footer and menus, the sections and widgets they are made of, and the games, campaigns and market rules the widgets show. Every brand, provider, regulator, market and help organisation here is invented; phone numbers are placeholders.

## Content, not a database

The repository holds what an editor writes and publishes. What changes while the site runs stays in the system that owns it, and the site asks for it by a key.

| In Foligraph | Not in Foligraph: where the site gets it |
| --- | --- |
| A game's title, summary, picture, categories and `gameId` | Stakes, return to player, open seats: the game platform |
| A jackpot's name, how it works and `jackpotId` | The amount: the game platform |
| A tournament's announcement, prizes, terms and `tournamentId` | The ranking: the game platform |
| A bonus's name, its conditions in words, its terms and `bonusCode` | The amounts, the wagering, the share of a bet that counts, who has it: the bonus engine |
| A rail's rule ("most played", from *Slots*) | The games the rule gives this player: the game platform |
| The name of an audience and what it may be shown | Who is in it: the player's account |
| A payment method's name, logo and one line about it | Limits and fees: the cashier |
| The words on the buttons *Log in* and *Deposit* | The balance: the player's account |

The conditions of a bonus are here because they have to stand beside the offer. They are text to read: a bonus has no number fields, and the bonus engine applies its own record, found by the code.

The content is in English only (`locale` of the casino): Foligraph has no translations yet.

## How the site is built

```
Site ── pages ──▶ Page ── layout ──▶ Layout ── parts ──▶ Section ── parts ──▶ Section, Widget
 ▲                 │
 │                 └── content ──▶ Section, inside the PageContent of that layout
 └ Casino (extends Site)             Header, Footer, Columns, PageContent (extend Section)
                                                     GameRail, Banner, TextBlock… (extend Widget)
```

It is a graph, not a tree. Every part is one entry, kept once, and the wholes point at it:

- **Sites.** *Kestrel Lane Casino* and *Kestrel Lane Help* share the pages about help, safer gambling, terms and privacy.
- **Pages.** A page names its `layout` and, by `content`, its own sections, in order. They are never outside the layout: the metamodel says that `content` goes into it (`"into": "layout"`).
- **Layouts.** *Standard*, *Browse games* (with a sidebar of categories), *Campaign landing* (no menu) and *Game room* (a game fills the screen). Several pages use one layout, so a layout cannot list their sections; it has the section *Page content*, the place where those of the page go. A page with sections in a layout without that place is an error.
- **Sections** hold sections and widgets. *Live tables beside the jackpots* on the lobby is a section (`Columns`) with two sections in it; the one with the jackpots is also on the jackpots page. `Header`, `Footer`, `Columns` and `PageContent` are kinds of section. The metamodel says that the parts of a `Header`, of `Columns` and of a `HeroCarousel` stand side by side (`"arrange": "row"`), and that `PageContent` is the place of the page (`"slot": true`): the Studio's *Nested* arranges a page by it.
- **Widgets** are the smallest parts. A new widget type only needs `"extends": "Widget"`: it has the title, the device and the dates of every widget, and fits into every section.

A casino is a site with extras: the type `Casino` extends `Site` with the lowest age and the layout of a game. The general types (groups *site*, *sections*, *widgets*) have no casino types among them; those of the casino are kinds of them in groups of their own.

**Who sees a section or a widget, and when**: `shownTo` (audiences), `onlyIn` (markets), and the fields `device`, `showFrom` and `showUntil`. Without them everyone sees it. The metamodel marks these fields and relations with `"condition": true`, so the Studio says them on the entry; the site applies them. The lobby greets a visitor with the welcome offer and a regular player with *Continue playing* and the winter reload; players on a break see no offers at all.

## Where the entries are

The folders are for filing only: `casino/sites`, `pages`, `layouts`, `sections`, `widgets` (by kind), `menus`, `games`, `categories`, `providers`, `jackpots`, `promotions`, `audiences`, `markets`, `payments`, `safer-gambling`. Only what belongs to one entry alone is inside it: the items of a menu, the questions of a FAQ, the bonuses and terms of a promotion.

## Content types (by group, the zones of the types' map)

| Group | Types |
| --- | --- |
| site | `Site`, `Page`, `LegalPage` (a page), `Layout`, `Folder` |
| sections | `Section`; its kinds `Header`, `Footer`, `Columns`, `PageContent` |
| widgets | `Widget` (abstract); its kinds `TextBlock`, `HeroCarousel`, `Banner`, `FaqList`, `Logo`, `Nav`, `SearchBox` |
| widget-parts | `Menu`, `MenuItem`, `FaqItem` |
| casino | `Casino` (a site), `Audience` |
| casino-widgets | kinds of widget: `GameRail`, `CategoryTiles`, `PromotionList`, `JackpotTicker`, `Leaderboard`, `ProviderStrip`, `PaymentLogos`, `AccountButtons`, `LegalNotice`, `CasinoBanner` (a banner) |
| games | `Game` (abstract); its kinds `Slot`, `LiveTable`, `TableGame` |
| game-data | `GameCategory`, `GameProvider`, `Jackpot` |
| promotions | `Promotion`, `Bonus`, `BonusTerms`, `Tournament` |
| compliance | `Market`, `PaymentMethod`, `SaferGamblingTool`, `HelpOrganisation` |

## Relation types

A relation that names a type holds for its kinds too.

| Relation | From → to | Inverse | Edge properties |
| --- | --- | --- | --- |
| **What is made of what** | | | |
| `pages` | Site → Page | `sites` | |
| `layout` | Page → Layout | `usedBy` | |
| `content` | Page → Section, into its layout | `onPages` | |
| `parts` | Layout → Section; Section → Section, Widget; HeroCarousel → Banner | `partOf` | |
| **The folders** | | | |
| `contains` | Folder → any; Menu, MenuItem → MenuItem; FaqList → FaqItem; Promotion → Bonus, BonusTerms | | |
| **Links** | | | |
| `homePage` | Site → Page | | |
| `gameLayout` | Casino → Layout | | |
| `menu` | Nav → Menu | `navigation` | |
| `opens` | MenuItem → Page, GameCategory | `inMenus` | |
| `promotes` | Banner → Page; CasinoBanner → Promotion, Tournament, Jackpot, Game | `banners` | |
| `shows` | GameRail → Game | `rails` | `badge`, `pinnedUntil` |
| `fromCategory` | GameRail, CategoryTiles → GameCategory | `listedOn` | |
| `lists` | PromotionList, Leaderboard, JackpotTicker, ProviderStrip, PaymentLogos → what they list | `listedIn` | |
| `shownTo` | Section, Widget, MenuItem, Promotion → Audience | `sees` | |
| `onlyIn` | Section, Widget → Market | `localContent` | |
| `category`, `provider` | Game → GameCategory, GameProvider | `gamesInIt`, `games` | |
| `jackpot` | Slot → Jackpot | `linkedGames` | |
| `availableIn` | Game, PaymentMethod, Promotion → Market | `offers` | `launchDate` |
| `eligibleGames` | Bonus, Tournament → Game | `eligibleFor` | |
| `terms` | Bonus, Tournament → BonusTerms | `appliesTo` | |
| `licences` | LegalNotice → Market | `namedIn` | |
| `helpLines`, `saferTools` | Market → HelpOrganisation, SaferGamblingTool | `servesMarkets`, `offeredIn` | `mandatory` |

## Views (what the site fetches)

| View | Contents |
| --- | --- |
| `sites` | Every site: its theme and its pages with their routes, titles and layouts. |
| `routes` | Every page's route, layout and SEO fields, no content. |
| `layouts` | Every layout composed: header, footer and other sections with their menus, and the place for the page. One fragment per layout. |
| `pages` | Every page composed: its sections and the sections in them, their widgets with the games, promotions and jackpots they show, and who sees what. One fragment per page. |
| `lobby` | The lobby alone, composed the same way. Variant `rails`. |
| `games` | Every game for its game page, slots and tables alike. Variant `card`. |
| `categories` | Every game category with its games. |
| `promotions` | Promotions with their bonuses, terms, eligible games, audiences and markets. |
| `markets` | Each market with its help lines, safer-gambling tools and (inverse `offers`) everything offered there. |
| `safer-gambling` | The tools with the markets that offer them, and the help organisations with the markets they serve. |

## Pictures

The games, banners, campaigns, studios, payment methods and the logo have simple drawings made for this example. They are SVG files in `assets/`, named by the hash of their content, and an entry's asset field holds that name. `foligraph.config.json` says `"assets": { "store": "assets" }`: a folder in the repository instead of an S3 bucket, so the example runs without a cloud account. Such a folder takes drawings as text only; photographs belong in object storage.

Run it in the Studio with `pnpm demo --casino`.
