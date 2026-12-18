'use client';
import type { ReactNode } from 'react';
import { BareFrame, Frame } from '@/components/Frame';
import { UiProvider } from '@/components/studio/Ui';
import { NoticesProvider } from '@/lib/notices';
import { StudioProvider } from '@/lib/studio/session';
import { WorkspaceProvider } from '@/lib/workspace';

export function Providers({ children }: { children: ReactNode }) {
  return (
    <NoticesProvider>
      <WorkspaceProvider>
        <StudioProvider>
          <UiProvider fallback={<BareFrame />}>
            <Frame>{children}</Frame>
          </UiProvider>
        </StudioProvider>
      </WorkspaceProvider>
    </NoticesProvider>
  );
}
