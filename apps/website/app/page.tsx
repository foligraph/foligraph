import type { ReactNode } from 'react';
import { FanArt, GitArt, GraphArt, KindsArt, PrototypeArt, SplitArt } from '../components/Art';
import { Code } from '../components/Code';
import { Leaf, Logo } from '../components/Leaf';

const FEATURES = [
  { id: 'graph', n: '01', name: 'A graph' },
  { id: 'git', n: '02', name: 'All in git' },
  { id: 'kinds', n: '03', name: 'Kinds of types' },
  { id: 'prototypes', n: '04', name: 'Prototypes' },
  { id: 'views', n: '05', name: 'Reads apart from writes' },
  { id: 'sdk', n: '06', name: 'An optional 1.4 kB SDK' },
];

/** One of the six: the number, the claim, the text and the points, and its drawing or code beside them. */
function Feature({ id, n, kicker, title, children, points, art, flip }: { id: string; n: string; kicker: string; title: ReactNode; children: ReactNode; points: ReactNode[]; art: ReactNode; flip?: boolean }) {
  return (
    <section id={id} className={`feature${flip ? ' flip' : ''}`} aria-labelledby={`${id}-title`}>
      <div className="wrap feature-grid">
        <div className="feature-text">
          <p className="kicker">
            <span className="num">{n}</span>
            {kicker}
          </p>
          <h2 id={`${id}-title`}>{title}</h2>
          <div className="lede">{children}</div>
          <ul className="points">
            {points.map((p, i) => (
              <li key={i}>{p}</li>
            ))}
          </ul>
        </div>
        <div className="feature-art">{art}</div>
      </div>
    </section>
  );
}

export default function Home() {
  return (
    <>
      <header className="top">
        <div className="wrap top-bar">
          <a href="#" className="home" aria-label="Foligraph: home">
            <Logo />
          </a>
          <nav aria-label="Sections">
            <a href="#features">Features</a>
            <a href="#scale">Views</a>
            <a href="#sdk">SDK</a>
            <a href="#start" className="btn small">
              Get started
            </a>
          </nav>
        </div>
      </header>

      <main>
        <section className="hero">
          <div className="wrap hero-grid">
            <div>
              <p className="eyebrow">Open-source headless CMS</p>
              <h1>
                Content is a graph.
                <br />
                <span className="hl">Git is the workflow.</span>
              </h1>
              <p className="hero-lede">
                Foligraph keeps your content as a graph of typed relations in a git repository. Editors work on branches, reviews approve, and the pipeline publishes. Your apps read ready-made
                views from a bucket, with plain HTTP or an optional client of 1.4&nbsp;kB.
              </p>
              <div className="cta">
                <a href="#start" className="btn">
                  Get started
                </a>
                <a href="#features" className="btn ghost">
                  Six ideas behind it
                </a>
              </div>
            </div>
            <div className="hero-art">
              <GraphArt />
            </div>
          </div>
        </section>

        <nav id="features" className="strip" aria-label="Features">
          <div className="wrap strip-grid">
            {FEATURES.map((f) => (
              <a key={f.id} href={`#${f.id}`}>
                <span className="num">{f.n}</span>
                {f.name}
              </a>
            ))}
          </div>
        </nav>

        <Feature
          id="graph"
          n="01"
          kicker="A graph"
          title={<>Not a pile of documents. A graph of what your content is.</>}
          points={[
            <>
              Relations go both ways: <code>inverse</code> lets a view follow an author to the articles.
            </>,
            <>Say how many: <code>0..1</code>, <code>1</code>, <code>0..*</code>, <code>1..*</code>. The check holds every entry to it.</>,
            <>Owned or shared: what belongs to an entry lives in its folder; a part stands on its own and can be in many.</>,
            <>Edges carry properties, such as the role of an author.</>,
          ]}
          art={
            <Code title="model/relations/author.json">{`
{
  "name": "author",
  "label": "Written by",
  "allow": [{ "from": ["Article"], "to": ["Author"] }],
  "required": true,
  "inverse": "articles",
  "inverseLabel": "Wrote",
  "props": [
    { "name": "role", "type": "select",
      "options": ["author", "editor"] }
  ]
}`}</Code>
          }
        >
          <p>
            Content types are the nodes of the model, and relation types are its edges, named in your own words: a site <em>Holds</em> its pages, a page <em>Contains</em> sections, an
            article is <em>Written by</em> an author. One section can stand in two pages; edit it once and both have it. The Studio draws the model and the content as the graph they are.
          </p>
        </Feature>

        <Feature
          id="git"
          n="02"
          kicker="All in git"
          flip
          title={<>The whole workflow is git. Nothing else to run.</>}
          points={[
            <>
              Every entry is a folder: <code>index.md</code> for the text, <code>meta.json</code> for fields and links. The folder tree is the content tree.
            </>,
            <>A preview of every change, published from its branch.</>,
            <>No accounts, no database: your own git, GitHub or GitLab and cloud credentials.</>,
            <>History, blame and revert of every word, for free.</>,
          ]}
          art={<GitArt />}
        >
          <p>
            A change is a branch, <code>change/&lt;name&gt;</code>. Submitting it opens a pull request on GitHub or a merge request on GitLab. Required reviewers and the check run approve
            it, and merging to <code>main</code> publishes it. Nothing reaches <code>main</code> any other way.
          </p>
        </Feature>

        <Feature
          id="kinds"
          n="03"
          kicker="Inheritance in the model"
          title={<>Types that extend types. Add a kind, and it fits everywhere.</>}
          points={[
            <>A kind takes the fields and the relations of its parent; its file names only its own.</>,
            <>
              <code>&quot;abstract&quot;: true</code> marks a type that exists only to be extended.
            </>,
            <>A view of a type has the entries of all its kinds.</>,
            <>
              In the Studio it is one answer: <em>A kind of Widget</em>.
            </>,
          ]}
          art={
            <div className="stack">
              <KindsArt />
              <Code title="model/types/GameRail.json">{`
{
  "name": "GameRail",
  "label": "Game rail",
  "extends": "Widget",
  "fields": [
    { "name": "layout", "type": "select",
      "options": ["carousel", "grid", "list"] }
  ]
}`}</Code>
            </div>
          }
        >
          <p>
            <code>&quot;extends&quot;: &quot;Widget&quot;</code> makes a game rail a kind of widget. It is allowed wherever a widget is: a section that may contain a widget may contain every
            kind of widget, also those you add next year, without touching the section.
          </p>
        </Feature>

        <Feature
          id="prototypes"
          n="04"
          kicker="Prototypes in the content"
          flip
          title={<>Build a page once. Base the others on it.</>}
          points={[
            <>A page based on another keeps only what differs: its file says that, and nothing more.</>,
            <>Change the prototype, and every page based on it changes at once.</>,
            <>Hide a section on one page, put your own in its place, or add more after it.</>,
            <>Lock what pages must keep, such as the footer or the theme.</>,
          ]}
          art={
            <div className="stack">
              <PrototypeArt />
              <div className="ask" role="img" aria-label="The Studio asks where a change goes: only in Main page, or in Page prototype and everywhere.">
                <p>
                  <Leaf className="ask-leaf" />
                  <span>
                    You changed <b>Header</b>, which Main page has from its prototype. Where does the change go?
                  </span>
                </p>
                <div className="ask-btns">
                  <span className="btn small">Only in Main page</span>
                  <span className="btn small ghost-dark">In Page prototype, and everywhere</span>
                </div>
              </div>
            </div>
          }
        >
          <p>
            Templates live in the content, not in code. A prototype holds the layout and the sections that pages share; it is in no view, and no app gets it. A page{' '}
            <code>&quot;basedOn&quot;</code> it has all of that, and when an editor changes something that came from the prototype, the Studio asks where the change goes.
          </p>
        </Feature>

        <Feature
          id="views"
          n="05"
          kicker="Reads apart from writes"
          title={<>Writes go to git. Reads never touch it.</>}
          points={[
            <>
              A view starts somewhere and follows relations, with rules: whole trees, with the related entries in them, in <b>one request</b>.
            </>,
            <>Variants are smaller versions of a view; fragments cut it into pieces an app loads one by one.</>,
            <>
              Only the views a change touches are built again: one entry of 10,000 publishes in about <b>1.4&nbsp;s</b>.
            </>,
            <>
              Atomic: the new publication goes live with one write of <code>current.json</code>, or not at all.
            </>,
            <>
              Cheap to serve, and it scales with the CDN: <a href="#scale">what one read costs</a>.
            </>,
          ]}
          art={
            <div className="stack">
              <SplitArt />
              <Code title="views/new-players.json">{`
{
  "name": "new-players",
  "root": { "type": "Promotion" },
  "where": [
    { "relation": "shownTo", "is": "audiences/new-players" }
  ],
  "follow": [
    { "relation": "contains",
      "follow": [{ "relation": "terms" }] }
  ]
}`}</Code>
            </div>
          }
        >
          <p>
            Content is kept normalized, as a graph, where editors write it. The pipeline builds each view from it into static JSON, shaped the way an app reads it. Serve the views from an S3
            bucket behind a CDN, or from an ordinary API of your own that reads them. Either way, no request of a reader ever reaches the repository.
          </p>
        </Feature>

        <section id="scale" className="scale" aria-labelledby="scale-title">
          <div className="wrap">
            <p className="kicker">
              <span className="num">05</span>Views, at any scale
            </p>
            <h2 id="scale-title">
              Views cost almost nothing to serve,
              <br />
              <span className="hl">and they scale almost without end.</span>
            </h2>
            <p className="scale-lede">
              A view is built once, when a change is published, and then read as a file, as often as anyone likes. No server of yours runs for a reader, and no database is asked anything. The
              edges of a CDN answer each user from close by, so ten readers and ten million cost the same work in the pipeline.
            </p>

            <div className="scale-grid">
              <div className="pillar">
                <h3>Cost-efficient</h3>
                <p>
                  You pay for storage and for what is sent, not for servers that wait for traffic. There is no CMS server, no database and no autoscaling to keep running. The work is done
                  once a publish, never once a request.
                </p>
              </div>
              <div className="pillar">
                <h3>Scales with the CDN</h3>
                <p>
                  Each published object is named by its content and never changes, so it is cached for a year (<code>immutable</code>). Only <code>current.json</code>, a few hundred bytes,
                  is cached for 30 seconds. A peak of traffic is met by the edges; the origin hardly notices it.
                </p>
              </div>
              <div className="pillar">
                <h3>Nothing to go down</h3>
                <p>
                  No application server stands between your users and the content. When a publish fails, the last publication goes on serving, and the Studio or git being down never takes
                  a site with it.
                </p>
              </div>
            </div>

            <div className="scale-art">
              <FanArt />
            </div>

            <div className="scale-cols">
              <div>
                <h3>What one read costs</h3>
                <ol className="steps">
                  <li>
                    <b>The pointer.</b> The SDK reads <code>current.json</code>, the active publication. It is shared by every read and kept for 30 seconds.
                  </li>
                  <li>
                    <b>The view.</b> It reads <code>objects/&lt;sha256&gt;.json</code>: the whole tree, related entries in it, from the nearest edge, cached there for a year.
                  </li>
                  <li>
                    <b>Done.</b> One request for a view, or the manifest and the fragments it needs, in parallel. No round trips to follow relations.
                  </li>
                </ol>
              </div>
              <div>
                <h3>Against a CMS with an API</h3>
                <table className="vs">
                  <thead>
                    <tr>
                      <th scope="col" />
                      <th scope="col">A CMS with an API</th>
                      <th scope="col">Foligraph views</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <th scope="row">Each read</th>
                      <td>runs code, asks a database</td>
                      <td>a file from the nearest edge</td>
                    </tr>
                    <tr>
                      <th scope="row">More users</th>
                      <td>more servers, a bigger database</td>
                      <td>the same files, more edges</td>
                    </tr>
                    <tr>
                      <th scope="row">Cache</th>
                      <td>purge by key, and hope</td>
                      <td>new content, new names; one pointer moves</td>
                    </tr>
                    <tr>
                      <th scope="row">At rest</th>
                      <td>servers and a database, always on</td>
                      <td>files in a bucket</td>
                    </tr>
                    <tr>
                      <th scope="row">The CMS is down</th>
                      <td>the site is down</td>
                      <td>the site reads the last publication</td>
                    </tr>
                  </tbody>
                </table>
                <p className="scale-note">
                  Need an API anyway, for your own rules? Put it in front of the bucket: it reads the same files, and the SDK reads it the same way.
                </p>
              </div>
            </div>
          </div>
        </section>

        <Feature
          id="sdk"
          n="06"
          kicker="A lightweight client, if you want it"
          flip
          title={<>The SDK is optional. It is 1.4&nbsp;kB when you take it.</>}
          points={[
            <>
              <b>Types.</b> <code>foligraph types</code> generates TypeScript for your content and views. <code>createClient&lt;Views&gt;</code> checks each view&apos;s name and variant, and every read knows its fields and relations.
            </>,
            <>
              <b>The live publication, found for you.</b> It reads <code>current.json</code> once and shares it by every read for 30&nbsp;seconds.
            </>,
            <>
              <b>A cache that is never wrong.</b> Published objects never change, so it keeps what it has read and never asks for it twice.
            </>,
            <>
              <b>Fragments, put together.</b> It reads the manifest, fetches only the fragments you ask for, in parallel, and hands you one tree.
            </>,
            <>
              <b>Retries, and no half trees.</b> Network errors, 429 and 5xx are tried again with backoff; a missing view is a <code>NotFoundError</code>, never part of one.
            </>,
            <>
              <b>Previews.</b> <code>prefix: &apos;preview/&lt;change&gt;&apos;</code> reads a change before it is merged.
            </>,
          ]}
          art={
            <div className="stack">
              <div className="stats">
                <div>
                  <b>1.4 kB</b>
                  <span>min + gzip</span>
                </div>
                <div>
                  <b>0</b>
                  <span>dependencies</span>
                </div>
                <div>
                  <b>1</b>
                  <span>request a view</span>
                </div>
              </div>
              <Code title="without the SDK: plain fetch, or any language" lang="ts">{`
const base = 'https://views.example.com/main';

// the live publication, and where its views are
const res = await fetch(\`\${base}/current.json\`);
const current = await res.json();

// the whole view, as one JSON file
const key = current.views.home.variants.full;
const home = await (await fetch(\`\${base}/\${key}\`)).json();`}</Code>
              <Code title="with the SDK" lang="ts">{`
import { createClient } from '@foligraph/sdk';
import type { Views } from './foligraph-types';

const client = createClient<Views>({
  baseUrl: 'https://views.example.com',
});

// the whole view: 1 request, typed and cached
const home = await client.view('home');
// a smaller variant of it
const list = await client.view('blog', 'list');
// the manifest, then 1 fragment
const part = await client.select('home', {
  subtrees: ['home/blog'],
});`}</Code>
            </div>
          }
        >
          <p>
            A published view is plain JSON on plain HTTP. Any language, any framework, <code>curl</code> or <code>fetch</code> reads it: one request for the live publication, one for
            the view. Nothing has to be installed, and nothing locks you in.
          </p>
          <p>The SDK does for you what you would otherwise write yourself, in less code than most icons weigh.</p>
        </Feature>

        <section id="start" className="start" aria-labelledby="start-title">
          <div className="wrap start-grid">
            <div>
              <Leaf className="start-leaf" />
              <h2 id="start-title">Start in your own repository</h2>
              <p className="lede">
                One command line does it all: the Studio for editors, the check run for reviews, and the publication of views. An MCP server gives AI agents the same operations as the Studio.
              </p>
            </div>
            <Code title="terminal" lang="sh">{`
# open the Studio on your working copy
foligraph studio

# what the check run says about a change
foligraph check

# build the views and publish them
foligraph publish --target s3://my-bucket/views

# TypeScript types for the SDK
foligraph types`}</Code>
          </div>
        </section>
      </main>

      <footer className="foot">
        <div className="wrap foot-bar">
          <Logo />
          <p>Open source, MIT licence · foligraph.com</p>
        </div>
      </footer>
    </>
  );
}
