'use client';
/** The pictures the content already uses, and a new one from the computer. */
import { useMemo, useRef, useState } from 'react';
import { ASSET_KEY } from '@foligraph/core';
import { useGraph } from '@/lib/studio/session';
import { useNotices } from '@/lib/notices';
import { useWorkspace } from '@/lib/workspace';
import { AssetImage, forgetPicture, pictureType } from '../AssetImage';
import type { Save } from './Value';
import { useUi } from './Ui';

const SHOWN = 60;

export function PicturePicker({ label, value, onPick }: { label: string; value: string; onPick: Save }) {
  const g = useGraph();
  const ws = useWorkspace();
  const ui = useUi();
  const { fail } = useNotices();
  const file = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const used = useMemo(() => {
    const out = new Map<string, string>();
    for (const e of g.entries.values()) for (const v of Object.values(e.fields)) for (const k of Array.isArray(v) ? v : [v]) if (typeof k === 'string' && ASSET_KEY.test(k) && pictureType(k) && !out.has(k)) out.set(k, g.name(e.path));
    return [...out];
  }, [g]);
  const upload = !ws.helper ? 'Uploading needs the Studio helper ("foligraph studio").' : ws.session && !ws.session.assets ? 'This repository has no place for files set in foligraph.config.json.' : null;

  const take = (key: string | undefined) => {
    ui.pop(null);
    void onPick(key);
  };
  const send = async (f: File) => {
    setBusy(true);
    try {
      const up = await ws.helper!.uploadAsset(f);
      forgetPicture(up.key);
      take(up.key);
    } catch (e) {
      fail(e, `"${f.name}" was not uploaded`);
      setBusy(false);
    }
  };

  return (
    <>
      <h4>{label}</h4>
      <div className="pics">
        {used.slice(0, SHOWN).map(([key, name]) => (
          <button key={key} type="button" className={key === value ? 'on' : ''} onClick={() => take(key)} aria-label={`The picture of ${name}`} title={name}>
            <AssetImage name={key} />
          </button>
        ))}
      </div>
      {!used.length && <p>No picture is used yet.</p>}
      <div className="pop-foot">
        <button type="button" className="btn" disabled={!!upload || busy} onClick={() => file.current?.click()}>
          {busy ? 'Uploading…' : 'Upload a file'}
        </button>
        {value && (
          <button type="button" className="btn ghost" onClick={() => take(undefined)}>
            Remove
          </button>
        )}
        <input ref={file} type="file" hidden onChange={(e) => e.target.files?.[0] && void send(e.target.files[0])} />
      </div>
      {upload && <p>{upload}</p>}
    </>
  );
}
