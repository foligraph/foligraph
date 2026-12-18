'use client';
import { Suspense } from 'react';
import { ConflictsScreen, ConflictsSkeleton } from '@/components/changes/ConflictsScreen';

export default function ConflictsPage() {
  return (
    <Suspense fallback={<ConflictsSkeleton />}>
      <ConflictsScreen />
    </Suspense>
  );
}
