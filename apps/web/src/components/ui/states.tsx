import { AlertTriangle } from 'lucide-react';
import type { ReactNode } from 'react';
import type { ArtName } from '@/lib/sections';
import { cn } from '@/lib/cn';
import { Art } from '../art/art';
import { LogoMark } from '../shell/logo';

/** The living logo. It shows only while something is really on its way, and not at all when that is quick. */
export function Loading({
  label = 'Loading',
  tall,
}: {
  label?: string;
  /** As high as an empty list, so that nothing below it jumps. */ tall?: boolean;
}) {
  return (
    <div
      role="status"
      className={cn(
        'late flex flex-col items-center justify-center gap-3 p-6 text-sm text-muted',
        tall ? 'min-h-[17.5rem]' : 'min-h-36',
      )}
    >
      <LogoMark live className="size-12" /> {label}…
    </div>
  );
}
/** Holds the shape of a list or of tiles while its data loads, so the page does not jump. */
export function Skeleton({ rows = 5, label = 'Loading' }: { rows?: number; label?: string }) {
  return (
    <div role="status" className="late space-y-4 p-5">
      <span className="sr-only">{label}…</span>
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="flex items-center gap-4" aria-hidden>
          <div className="skeleton size-11 shrink-0 rounded-xl" />
          <div className="flex-1 space-y-2">
            <div className="skeleton h-3.5" style={{ width: `${62 - ((i * 13) % 30)}%` }} />
            <div className="skeleton h-3" style={{ width: `${38 - ((i * 7) % 16)}%` }} />
          </div>
          <div className="skeleton hidden h-8 w-24 sm:block" />
        </div>
      ))}
    </div>
  );
}
/** One shape that stands in for a tile or a chart. */
export function Block({ className }: { className?: string }) {
  return <div aria-hidden className={cn('skeleton late', className)} />;
}
export function Empty({
  title,
  children,
  action,
  art = 'empty',
}: {
  title: string;
  children?: ReactNode;
  action?: ReactNode;
  art?: ArtName;
}) {
  return (
    <div className="flex flex-col items-center justify-center gap-1.5 px-6 py-8 text-center">
      <Art name={art} className="mb-2 h-auto w-36" />
      <p className="text-lg font-bold">{title}</p>
      {children && <p className="max-w-md text-sm text-pretty text-muted">{children}</p>}
      {action && <div className="mt-3">{action}</div>}
    </div>
  );
}
export function ErrorState({ error }: { error: unknown }) {
  const msg = error instanceof Error ? error.message : 'Something went wrong';
  return (
    <div
      role="alert"
      className="fun-pop m-4 flex items-start gap-3 rounded-xl border border-danger/30 bg-danger/10 p-4 text-sm text-danger"
    >
      <AlertTriangle className="mt-0.5 size-5 shrink-0" /> {msg}
    </div>
  );
}
export function NoPermission({ permission }: { permission: string }) {
  return (
    <div className="card flex flex-col items-center gap-2 rounded-2xl p-10 text-center">
      <Art name="security" className="mb-2 h-auto w-40" />
      <p className="text-lg font-bold">You do not have access to this</p>
      <p className="text-sm text-muted">
        It needs the <code className="rounded bg-surface-3 px-1 font-mono text-xs">{permission}</code> permission. Ask a
        tenant admin.
      </p>
    </div>
  );
}
