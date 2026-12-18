'use client';
/**
 * The picture at an asset key, read from the asset store by the Studio
 * helper. Only ever shown through <img>: a script in an SVG does not run
 * there. An SVG becomes a data: URL, not a blob: one, because a blob: URL
 * opened in a tab of its own would run in the Studio's origin.
 */
import { useEffect, useState, type ReactNode } from 'react';
import type { WorkspaceState } from '@/lib/workspace';
import { useOpenWorkspace } from './Gate';

const TYPES: Record<string, string> = { svg: 'image/svg+xml', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', avif: 'image/avif', gif: 'image/gif' };

/** The type of the picture at a key by its extension; undefined: not a picture. */
export const pictureType = (key: string): string | undefined => TYPES[key.slice(key.lastIndexOf('.') + 1)];

/** Address by key. A key is the hash of its content, so what it names never changes. */
const loaded = new Map<string, Promise<string | null>>();

/** Lets a key be looked up again, after it was uploaded. */
export const forgetPicture = (key: string) => loaded.delete(key);

type Source = Pick<WorkspaceState, 'helper' | 'fs' | 'config'>;

async function read(ws: Source, key: string): Promise<string | null> {
  const type = pictureType(key)!;
  if (type === 'image/svg+xml') {
    const store = ws.config?.assets?.store;
    // Without the helper, a drawing kept in the repository is still a file of the working copy.
    const text = ws.helper ? new TextDecoder().decode(await ws.helper.readAsset(key)) : store && ws.fs && !store.includes(':') ? await ws.fs.readText(`${store.replace(/\/+$/, '')}/${key}`) : null;
    return text === null ? null : `data:${type};charset=utf-8,${encodeURIComponent(text)}`;
  }
  return ws.helper ? URL.createObjectURL(new Blob([await ws.helper.readAsset(key)], { type })) : null;
}

function usePicture(key: string | null): string | null {
  const ws = useOpenWorkspace();
  const { helper, fs, config } = ws;
  const [found, setFound] = useState<{ key: string; url: string | null } | null>(null);
  useEffect(() => {
    if (!key || !pictureType(key)) return;
    let live = true;
    let url = loaded.get(key);
    if (!url) loaded.set(key, (url = read({ helper, fs, config }, key).catch(() => null)));
    void url.then((u) => live && setFound({ key, url: u }));
    return () => {
      live = false;
    };
  }, [key, helper, fs, config]);
  return found && found.key === key ? found.url : null;
}

/** The picture at `name`, or `children` while there is none to show. `alt` is empty where the text beside it says the same. */
export function AssetImage({ name, alt = '', children }: { name: string | null; alt?: string; children?: ReactNode }) {
  const url = usePicture(name);
  // eslint-disable-next-line @next/next/no-img-element -- a local picture of a static export: there is nothing to optimise
  return url ? <img className="asset-img" src={url} alt={alt} draggable={false} /> : <>{children}</>;
}
