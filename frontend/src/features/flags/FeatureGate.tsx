import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { EmptyState } from '@/components/States';
import { useFeature } from '.';

/** A page the owner can switch off: the page, or a line saying it is off for now. */
export function FeatureGate({ flag, children }: { flag: string; children: ReactNode }) {
  if (useFeature(flag)) return children;
  return (
    <EmptyState
      title="This is switched off for now"
      message="It will be back. Everything else works as usual."
      action={<Link to="/" className="vx-btn vx-btn--primary">Back to Home</Link>}
    />
  );
}
