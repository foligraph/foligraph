'use client';
/** Below the document: what the checks found, each a click from where it is put right, and what is chosen as data. */
import { findingHref } from '@/lib/studio/address';
import { fold, type Tab } from '@/lib/studio/frame';
import { useStudio } from '@/lib/studio/session';
import { viewTitle } from '@/lib/studio/views';
import { useWorkspace } from '@/lib/workspace';
import { IconButton } from '../Frame';
import { Data } from './Data';
import { Sign } from './Glyph';
import { useUi } from './Ui';

const SHOWN = 300;

export function Bottom() {
  const { frame, setFrame } = useUi();
  const { findings } = useWorkspace();
  const bad = findings?.some((f) => f.severity === 'error');
  const tab = (key: Tab, label: string, n?: number) => (
    <button type="button" aria-pressed={frame.tab === key} onClick={() => setFrame((f) => ({ ...f, tab: key }))}>
      {label}
      {n !== undefined && <span className={`badge ${bad ? 'bad' : 'quiet'}`}>{n}</span>}
    </button>
  );
  if (!frame.bottom) return <section className="bottom" hidden />;
  return (
    <section className="bottom" aria-label={frame.tab === 'data' ? 'Data' : 'Problems'}>
      <div className="bt">
        {tab('problems', 'Problems', findings?.length)}
        {tab('data', 'Data')}
        <span className="sp" />
        <IconButton name="x" label="Fold away (⌘J)" onClick={() => setFrame((f) => fold(f, 'bottom', false))} />
      </div>
      <div className="scroll">{frame.tab === 'data' ? <Data /> : <Problems />}</div>
    </section>
  );
}

function Problems() {
  const { findings, config } = useWorkspace();
  const { g, views } = useStudio();
  const ui = useUi();
  if (!findings) return <p className="pad note">Checking the working copy…</p>;
  if (!findings.length) {
    return (
      <p className="prob fine">
        <Sign name="ok" />
        All checks pass.
      </p>
    );
  }
  return (
    <>
      <ul>
        {[...findings]
          .sort((a, b) => Number(a.severity === 'warning') - Number(b.severity === 'warning'))
          .slice(0, SHOWN)
          .map((f, i) => {
            const name = f.entry ? g?.name(f.entry) : f.view ? (views[f.view] ? viewTitle(views[f.view]!) : f.view) : f.file;
            const line = (
              <>
                <Sign name="alert" label={f.severity === 'error' ? 'Error' : 'Warning'} />
                {name && <b>{name}</b>}
                <span>{f.message.replace(/^(Content entry|View) "[^"]*":? ?/, '').replace(/^\w/, (c) => c.toUpperCase())}</span>
                <span className="mono mute">{f.entry ?? f.file}</span>
              </>
            );
            return (
              <li key={i}>
                {findingHref(f, config?.typesDir) ? (
                  <button type="button" className={`prob ${f.severity}`} onClick={() => ui.fix(f)}>
                    {line}
                  </button>
                ) : (
                  <div className={`prob ${f.severity}`}>{line}</div>
                )}
              </li>
            );
          })}
      </ul>
      {findings.length > SHOWN && <p className="pad note">{findings.length - SHOWN} more. Put these right first.</p>}
    </>
  );
}
