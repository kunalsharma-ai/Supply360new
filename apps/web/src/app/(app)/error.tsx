'use client';
import { House, RotateCcw } from 'lucide-react';
import { Art } from '@/components/art/art';
import { Button } from '@/components/ui/button';

/** A page that broke while drawing. The menu stays, and trying again often helps. */
export default function PageError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div
      role="alert"
      className="card mx-auto mt-6 flex max-w-xl flex-col items-center gap-2 rounded-2xl px-6 py-12 text-center"
    >
      <Art name="empty" className="mb-3 h-auto w-44" />
      <h1 className="text-2xl font-bold tracking-tight">This page could not be shown</h1>
      <p className="max-w-sm text-pretty text-muted">Nothing you saved is lost. Try once more, or go back to Home.</p>
      {error.digest && <p className="font-mono text-xs text-muted">Code for support: {error.digest}</p>}
      <div className="mt-5 flex flex-wrap justify-center gap-2.5">
        <Button variant="primary" onClick={reset}>
          <RotateCcw /> Try again
        </Button>
        <Button asChild>
          <a href="/dashboard">
            <House /> Go to Home
          </a>
        </Button>
      </div>
    </div>
  );
}
