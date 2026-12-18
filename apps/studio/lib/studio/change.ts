'use client';
/**
 * A change that is open to be looked at: the version it began from, read
 * from git, beside what it is now. Of the change that is checked out that is
 * the working copy, so the drawing follows every edit; any other change is
 * read from git too, without switching to it.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { readRepository, type Repository } from '@foligraph/core';
import { errorText, HelperError } from '../helper';
import { FolderedFiles } from '../memory-fs';
import { useWorkspace } from '../workspace';
import { around, compare, type Comparison } from './compare';
import type { Level, StudioGraph } from './graph';

export interface OpenChange {
  name: string;
  /** The one that is checked out. */
  current: boolean;
  /** Null while it is read, and when it cannot be. */
  c: Comparison | null;
  /** What is drawn at the level that is seen: what changed with what is around it, or everything. */
  g: StudioGraph | null;
  /** Files that differ and are neither content, a type nor a view. */
  other: string[];
  error: { text: string; gone: boolean } | null;
  again: () => void;
}

interface Read {
  key: string;
  name: string;
  base: Repository;
  /** Null: the working copy. */
  head: Repository | null;
  other: string[];
}

export function useOpenChange(name: string | null, level: Level, full: boolean, live: StudioGraph | null): OpenChange | null {
  const { helper, repo, epoch, currentChange, status } = useWorkspace();
  const current = !!name && name === currentChange;
  const [tries, setTries] = useState(0);
  const key = `${epoch}:${tries}:${current ? '' : '!'}${name ?? ''}`;
  const [read, setRead] = useState<Read | null>(null);
  const [failed, setFailed] = useState<{ key: string; text: string; gone: boolean } | null>(null);
  const open = status === 'loading' || status === 'ready';

  useEffect(() => {
    if (!name || !helper || !open) return;
    let wanted = true;
    const at = async (version: 'base' | 'head') => {
      const { files, other } = await helper.changeFiles(name, version);
      return { repo: await readRepository(new FolderedFiles(files)), other };
    };
    Promise.all([at('base'), current ? null : at('head')]).then(
      ([base, head]) => wanted && setRead({ key, name, base: base.repo, head: head && head.repo, other: base.other }),
      (e: unknown) => wanted && setFailed({ key, text: errorText(e).text, gone: e instanceof HelperError && e.code === 'branch-gone' }),
    );
    return () => {
      wanted = false;
    };
  }, [key, name, helper, open, current]);

  // While it is read again, what was read before stays.
  const had = read && read.name === name && !!read.head === !current ? read : null;
  const head = had ? (had.head ?? repo) : null;
  const c = useMemo(() => (had && head ? compare(had.base, head, live ?? undefined) : null), [had, head, live]);
  const part = useMemo(() => (c && !full ? around(c, level) : null), [c, full, level]);
  const again = useCallback(() => setTries((n) => n + 1), []);
  return useMemo(() => {
    if (!name) return null;
    const error = !helper ? { text: 'Changes are kept by git: open the working copy with "foligraph studio" to see them.', gone: true } : failed?.key === key ? failed : null;
    return { name, current, c: error ? null : c, g: error ? null : full ? (c?.g ?? null) : part, other: had?.other ?? [], error, again };
  }, [name, current, helper, failed, key, c, full, part, had, again]);
}
