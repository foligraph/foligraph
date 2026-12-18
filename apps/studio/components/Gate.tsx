'use client';
/**
 * Renders a screen once a working copy is open (metamodel read), its
 * fixed-size skeleton while connecting, or a pointer to the start screen.
 */
import { EmptyState, Icon } from './Icon';
import Link from 'next/link';
import type { ReactNode } from 'react';
import type { FoligraphConfig, Metamodel } from '@foligraph/core';
import type { CachedFileSystem } from '@/lib/fs';
import { useWorkspace, type Core, type Workspace } from '@/lib/workspace';

export type OpenWorkspace = Workspace & { core: Core; fs: CachedFileSystem; config: FoligraphConfig; metamodel: Metamodel };

export function useOpenWorkspace(): OpenWorkspace {
  const ws = useWorkspace();
  if (!ws.core || !ws.fs || !ws.config || !ws.metamodel) throw new Error('No working copy is open');
  return ws as OpenWorkspace;
}

export function Gate({ skeleton, children }: { skeleton: ReactNode; children: ReactNode }) {
  const ws = useWorkspace();
  if (ws.status === 'idle' || ws.status === 'error') return <NotOpen />;
  if (!ws.core || !ws.fs || !ws.config || !ws.metamodel) return <>{skeleton}</>;
  return <>{children}</>;
}

export function NotOpen() {
  const ws = useWorkspace();
  return (
    <main id="main" className="screen center-screen">
      <div className="card notopen">
        {ws.status === 'error' && ws.error ? (
          <EmptyState
            icon="alert"
            title="The working copy could not be opened"
            action={
              <Link className="btn primary" href="/">
                Open working copy
              </Link>
            }
          >
            <span role="alert">
              {ws.error.text}
              {ws.error.detail && <span className="mono"> {ws.error.detail}</span>}
            </span>
          </EmptyState>
        ) : (
          <EmptyState
            icon="folder"
            title="No working copy is open"
            action={
              <Link className="btn primary" href="/">
                Open working copy
                <Icon name="arrowRight" size={15} />
              </Link>
            }
          >
            Open a local clone of a content repository first, or run <code>foligraph studio</code> inside one.
          </EmptyState>
        )}
      </div>
    </main>
  );
}

/** Grey placeholder lines of a fixed height. */
export function SkeletonLines({ n, className }: { n: number; className?: string }) {
  return (
    <div className={`skeleton-lines ${className ?? ''}`} aria-hidden="true">
      {Array.from({ length: n }, (_, i) => (
        <div key={i} className="sk-line" />
      ))}
    </div>
  );
}
