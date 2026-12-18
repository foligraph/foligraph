/**
 * The drawings of the website: the content graph, the flow in git, kinds of a type, a page based on a prototype,
 * and the split of writes and reads. They are plain SVG in the colours of the brand, and say what the text says.
 */

const TYPE = { site: '#e08a45', page: '#d0668f', section: '#9b7be0', game: '#3db3a2', bonus: '#e6b422', widget: '#5aa9d6' } as const;

type Box = { x: number; y: number; w?: number; type: string; color: string; name: string; mark?: boolean; faint?: boolean };

/** A card of the graph: the type above the name, a dot in the type's colour. x and y are its centre. */
function Card({ x, y, w = 150, type, color, name, mark, faint }: Box) {
  const h = 52;
  return (
    <g className={`card${mark ? ' mark' : ''}${faint ? ' faint' : ''}`} transform={`translate(${x - w / 2} ${y - h / 2})`}>
      <rect width={w} height={h} rx="12" />
      <circle cx="18" cy={h / 2} r="5" fill={color} />
      <text x="32" y="21" className="t-type">
        {type}
      </text>
      <text x="32" y="38" className="t-name">
        {name}
      </text>
    </g>
  );
}

/** A line from the bottom of one card to the top of another, with its name in the middle. */
function Edge({ from, to, label, id, dash }: { from: [number, number]; to: [number, number]; label?: string; id?: string; dash?: boolean }) {
  const [x1, y1] = [from[0], from[1] + 26];
  const [x2, y2] = [to[0], to[1] - 26];
  const my = (y1 + y2) / 2;
  const d = `M${x1} ${y1}C${x1} ${my} ${x2} ${my} ${x2} ${y2 - 6}`;
  const lx = (x1 + x2) / 2;
  return (
    <g className={`edge${dash ? ' dash' : ''}`}>
      <path id={id} d={d} markerEnd="url(#arrow)" />
      {label && (
        <g transform={`translate(${lx} ${my})`}>
          <rect x={-label.length * 3.6 - 9} y="-11" width={label.length * 7.2 + 18} height="22" rx="11" />
          <text textAnchor="middle" y="4">
            {label}
          </text>
        </g>
      )}
    </g>
  );
}

function Defs() {
  return (
    <defs>
      <marker id="arrow" viewBox="0 0 10 10" refX="5" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
        <path d="M0 0L10 5L0 10z" className="arrowhead" />
      </marker>
      <marker id="kind" viewBox="0 0 12 12" refX="6" refY="6" markerWidth="12" markerHeight="12" orient="auto-start-reverse">
        <path d="M1 1L11 6L1 11z" className="kindhead" />
      </marker>
    </defs>
  );
}

/** The content of a site as a graph: one section is in two pages, a game and a bonus are linked from sections. */
export function GraphArt() {
  const site: [number, number] = [300, 46];
  const lobby: [number, number] = [160, 160];
  const promos: [number, number] = [440, 160];
  const hero: [number, number] = [82, 282];
  const rail: [number, number] = [300, 282];
  const offer: [number, number] = [518, 282];
  const game: [number, number] = [160, 404];
  const bonus: [number, number] = [450, 404];
  return (
    <svg viewBox="0 0 600 440" className="art art-graph" role="img" aria-label="A site holds two pages; both pages contain the same Top games section; sections link to a game and a bonus.">
      <Defs />
      <Edge from={site} to={lobby} label="Holds" />
      <Edge from={site} to={promos} label="Holds" />
      <Edge from={lobby} to={hero} />
      <Edge from={lobby} to={rail} label="Contains" id="e-lobby-rail" />
      <Edge from={promos} to={rail} label="Contains" id="e-promos-rail" />
      <Edge from={promos} to={offer} />
      <Edge from={rail} to={game} label="Shows" />
      <Edge from={offer} to={bonus} label="Gives" />
      <circle r="4" className="flow">
        <animateMotion dur="3.2s" repeatCount="indefinite">
          <mpath href="#e-lobby-rail" />
        </animateMotion>
      </circle>
      <circle r="4" className="flow">
        <animateMotion dur="3.2s" begin="1.6s" repeatCount="indefinite">
          <mpath href="#e-promos-rail" />
        </animateMotion>
      </circle>
      <Card x={site[0]} y={site[1]} type="Site" color={TYPE.site} name="Kestrel Lane" />
      <Card x={lobby[0]} y={lobby[1]} type="Page" color={TYPE.page} name="Lobby" />
      <Card x={promos[0]} y={promos[1]} type="Page" color={TYPE.page} name="Promotions" />
      <Card x={hero[0]} y={hero[1]} w={140} type="Section" color={TYPE.section} name="Welcome" />
      <Card x={rail[0]} y={rail[1]} type="Section" color={TYPE.section} name="Top games" mark />
      <Card x={offer[0]} y={offer[1]} w={140} type="Section" color={TYPE.section} name="Spring offer" />
      <Card x={game[0]} y={game[1]} type="Game" color={TYPE.game} name="Starfall" />
      <Card x={bonus[0]} y={bonus[1]} type="Bonus" color={TYPE.bonus} name="Free spins" />
      <g className="note" transform="translate(312 330)">
        <text>one entry, in two pages</text>
      </g>
    </svg>
  );
}

/** A change in git: a branch off main, edits, a review request and a check run, the merge, and the publication. */
export function GitArt() {
  return (
    <svg viewBox="0 0 600 270" className="art art-git" role="img" aria-label="A change branch leaves main, gets edits, passes review and the check run, is merged, and the merge publishes.">
      <Defs />
      <path className="lane main" d="M20 196H560" />
      <path className="lane change" d="M120 196C160 196 160 96 200 96H400C440 96 440 196 480 196" />
      <text className="lane-name" x="20" y="226">
        main
      </text>
      <text className="lane-name change" x="200" y="74">
        change/spring-campaign
      </text>
      {[60, 120, 480].map((x) => (
        <circle key={x} cx={x} cy="196" r="9" className="commit main" />
      ))}
      {[220, 290].map((x) => (
        <circle key={x} cx={x} cy="96" r="9" className="commit change" />
      ))}
      <text className="small" x="255" y="128" textAnchor="middle">
        edits in the Studio
      </text>
      <g transform="translate(372 96)">
        <rect x="-40" y="-17" width="80" height="34" rx="17" className="pill" />
        <text textAnchor="middle" y="5" className="pill-t">
          Review
        </text>
      </g>
      <g transform="translate(372 146)">
        <rect x="-52" y="-14" width="104" height="28" rx="14" className="pill ok" />
        <text textAnchor="middle" y="5" className="pill-t ok">
          ✓ Check run
        </text>
      </g>
      <path className="lane publish" d="M489 196H520" markerEnd="url(#arrow)" />
      <g transform="translate(560 196)">
        <circle r="26" className="pub" />
        <text textAnchor="middle" y="4" className="pub-t">
          publish
        </text>
      </g>
      <text className="small" x="480" y="232" textAnchor="middle">
        merge
      </text>
    </svg>
  );
}

/** A widget type with its kinds: a section that may contain a widget may contain each of them, and those added later. */
export function KindsArt() {
  const kinds = [
    { x: 100, name: 'Game rail', fields: ['layout', 'source'] },
    { x: 240, name: 'Banner', fields: ['image', 'link'] },
    { x: 380, name: 'Menu', fields: ['items'] },
    { x: 520, name: 'Your next one', fields: ['…'], faint: true },
  ];
  return (
    <svg viewBox="0 0 620 330" className="art art-kinds" role="img" aria-label="Game rail, Banner and Menu are kinds of Widget and take its title; a Section contains any widget.">
      <Defs />
      <g className="type" transform="translate(30 28)">
        <rect width="130" height="70" rx="12" />
        <circle cx="18" cy="22" r="5" fill={TYPE.section} />
        <text x="32" y="27" className="t-name">
          Section
        </text>
        <text x="18" y="52" className="t-field">
          title
        </text>
      </g>
      <path className="rel" d="M160 63H262" markerEnd="url(#arrow)" />
      <g transform="translate(212 63)">
        <rect x="-44" y="-12" width="88" height="24" rx="12" className="lbl" />
        <text textAnchor="middle" y="4" className="lbl-t">
          Contains 0..*
        </text>
      </g>
      <g className="type abstract" transform="translate(270 22)">
        <rect width="150" height="70" rx="12" />
        <circle cx="18" cy="22" r="5" fill={TYPE.widget} />
        <text x="32" y="27" className="t-name">
          Widget
        </text>
        <text x="136" y="52" className="t-tag" textAnchor="end">
          abstract
        </text>
        <text x="18" y="52" className="t-field">
          title
        </text>
      </g>
      {kinds.map((k) => (
        <g key={k.name}>
          <path className={`kindline${k.faint ? ' faint' : ''}`} d={`M${k.x} 222C${k.x} 165 345 150 345 104`} markerEnd="url(#kind)" />
          <g className={`type${k.faint ? ' faint' : ''}`} transform={`translate(${k.x - 62} 222)`}>
            <rect width="124" height={58 + k.fields.length * 17} rx="12" />
            <text x="14" y="24" className="t-name">
              {k.name}
            </text>
            <text x="14" y="46" className="t-field inherited">
              title
            </text>
            {k.fields.map((f, i) => (
              <text key={f} x="14" y={64 + i * 17} className="t-field">
                {f}
              </text>
            ))}
          </g>
        </g>
      ))}
      <text className="small" x="470" y="168">
        a kind of
      </text>
    </svg>
  );
}

const SECTIONS = ['Header', 'Hero', 'Top games', 'Footer'];

/** A prototype page and a page based on it: shared sections are pale, its own hero and an added section stand out. */
export function PrototypeArt() {
  const main = [
    { name: 'Header', from: true },
    { name: 'Spring hero', own: true, note: 'in place of Hero' },
    { name: 'Top games', from: true },
    { name: 'Jackpots', own: true, note: 'added' },
    { name: 'Footer', from: true },
  ];
  return (
    <svg viewBox="0 0 600 340" className="art art-proto" role="img" aria-label="Main page is based on Page prototype: it has the prototype's sections, its own hero instead of the prototype's, and one more section.">
      <Defs />
      <g className="page" transform="translate(20 20)">
        <rect width="220" height="300" rx="16" />
        <text x="18" y="32" className="p-title">
          Page prototype
        </text>
        {SECTIONS.map((s, i) => (
          <g key={s} transform={`translate(16 ${52 + i * 58})`}>
            <rect width="188" height="46" rx="9" className="sec" />
            <text x="14" y="28" className="sec-t">
              {s}
            </text>
          </g>
        ))}
      </g>
      <path className="rel" d="M248 170H352" markerEnd="url(#arrow)" />
      <g transform="translate(300 170)">
        <rect x="-40" y="-12" width="80" height="24" rx="12" className="lbl" />
        <text textAnchor="middle" y="4" className="lbl-t">
          based on
        </text>
      </g>
      <g className="page" transform="translate(360 0)">
        <rect width="220" height="340" rx="16" />
        <text x="18" y="32" className="p-title">
          Main page
        </text>
        {main.map((s, i) => (
          <g key={s.name} transform={`translate(16 ${48 + i * 57})`}>
            <rect width="188" height="46" rx="9" className={`sec${s.from ? ' from' : ''}${s.own ? ' own' : ''}`} />
            <text x="14" y={s.note ? 22 : 28} className={`sec-t${s.from ? ' from' : ''}`}>
              {s.name}
            </text>
            {s.note && (
              <text x="14" y="37" className="sec-n">
                {s.note}
              </text>
            )}
            {s.from && (
              <text x="174" y="28" className="sec-n" textAnchor="end">
                from prototype
              </text>
            )}
          </g>
        ))}
      </g>
    </svg>
  );
}

/** Writes go to git, the pipeline builds views, reads come from a bucket or an API of your own. */
export function SplitArt() {
  const box = (x: number, y: number, w: number, title: string, sub: string, cls = '') => (
    <g className={`node ${cls}`} transform={`translate(${x} ${y})`}>
      <rect width={w} height="54" rx="12" />
      <text x={w / 2} y="24" textAnchor="middle" className="n-t">
        {title}
      </text>
      <text x={w / 2} y="41" textAnchor="middle" className="n-s">
        {sub}
      </text>
    </g>
  );
  return (
    <svg viewBox="0 0 700 250" className="art art-split" role="img" aria-label="The Studio and AI agents write to git; the pipeline builds views; an S3 bucket or your API serves them to applications.">
      <Defs />
      <rect x="0" y="0" width="372" height="250" rx="18" className="band write" />
      <rect x="372" y="0" width="328" height="250" rx="18" className="band read" />
      <text x="20" y="232" className="band-t">
        WRITES · git
      </text>
      <text x="680" y="232" className="band-t" textAnchor="end">
        READS · views
      </text>
      {box(18, 34, 120, 'Studio', 'editors')}
      {box(18, 118, 120, 'MCP server', 'AI agents')}
      {box(176, 76, 118, 'Git', 'branch → review')}
      {box(316, 76, 112, 'Pipeline', 'builds views', 'bridge')}
      {box(470, 34, 112, 'S3 bucket', 'or any CDN')}
      {box(470, 118, 112, 'Your API', 'serves the views')}
      {box(608, 76, 80, 'Apps', 'SDK')}
      <path className="rel" d="M138 61C158 61 156 103 174 103" markerEnd="url(#arrow)" />
      <path className="rel" d="M138 145C158 145 156 103 174 103" markerEnd="url(#arrow)" />
      <path className="rel" d="M294 103H314" markerEnd="url(#arrow)" />
      <path className="rel" d="M428 103C450 103 448 61 468 61" markerEnd="url(#arrow)" />
      <path className="rel" d="M428 103C450 103 448 145 468 145" markerEnd="url(#arrow)" />
      <path className="rel" d="M582 61C598 61 590 103 606 103" markerEnd="url(#arrow)" />
      <path className="rel" d="M582 145C598 145 590 103 606 103" markerEnd="url(#arrow)" />
    </svg>
  );
}

/** One publication, many readers: the bucket is the origin, the edges of a CDN answer the users near them. */
export function FanArt() {
  const edges = [42, 114, 186, 258];
  const users: [number, number][] = [];
  edges.forEach((y) => {
    for (let r = 0; r < 3; r++) for (let c = 0; c < 22; c++) users.push([560 + c * 19 + (r % 2) * 9, y - 17 + r * 17]);
  });
  return (
    <svg viewBox="0 0 1000 312" className="art art-fan" role="img" aria-label="The pipeline writes a publication to a bucket once; edges of a CDN cache it and answer any number of users near them.">
      <Defs />
      <g className="fan-node" transform="translate(10 123)">
        <rect width="130" height="54" rx="12" />
        <text x="65" y="24" textAnchor="middle" className="n-t">
          Pipeline
        </text>
        <text x="65" y="41" textAnchor="middle" className="n-s">
          once a publish
        </text>
      </g>
      <path className="fan-line" d="M140 150H196" markerEnd="url(#arrow)" />
      <g className="fan-node origin" transform="translate(200 123)">
        <rect width="130" height="54" rx="12" />
        <text x="65" y="24" textAnchor="middle" className="n-t">
          Bucket
        </text>
        <text x="65" y="41" textAnchor="middle" className="n-s">
          the origin
        </text>
      </g>
      {edges.map((y) => (
        <g key={y}>
          <path className="fan-line" d={`M330 150C380 150 380 ${y} 430 ${y}`} />
          <g className="fan-node edge" transform={`translate(432 ${y - 20})`}>
            <rect width="96" height="40" rx="10" />
            <text x="48" y="25" textAnchor="middle" className="n-t">
              CDN edge
            </text>
          </g>
          <path className="fan-line thin" d={`M528 ${y}H550`} />
        </g>
      ))}
      {users.map(([x, y], i) => (
        <circle key={i} cx={x} cy={y} r="4.5" className="user" style={{ animationDelay: `${(i * 137) % 2400}ms` }} />
      ))}
      <text x="990" y="306" textAnchor="end" className="fan-cap">
        readers, as many as come
      </text>
    </svg>
  );
}
