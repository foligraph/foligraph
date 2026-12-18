'use client';
import { Suspense } from 'react';
import { ReviewScreen, ReviewSkeleton } from '@/components/changes/ReviewScreen';

export default function ReviewPage() {
  return (
    <Suspense fallback={<ReviewSkeleton />}>
      <ReviewScreen />
    </Suspense>
  );
}
