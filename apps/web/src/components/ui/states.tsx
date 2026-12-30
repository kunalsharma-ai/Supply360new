import { AlertTriangle, Inbox, Loader2, Lock } from 'lucide-react';
import type { ReactNode } from 'react';

export function Loading({ label = 'Loading' }: { label?: string }) {
  return (
    <div role="status" className="flex items-center gap-2 p-6 text-sm text-muted">
      <Loader2 className="size-4 animate-spin" /> {label}…
    </div>
  );
}
export function Empty({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 p-10 text-center">
      <span className="mb-2 grid size-14 place-items-center rounded-2xl bg-accent/10 text-accent" aria-hidden>
        <Inbox className="size-7" />
      </span>
      <p className="text-base font-semibold">{title}</p>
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
      className="m-4 flex items-start gap-2 rounded-lg border border-danger/30 bg-danger/10 p-4 text-sm text-danger"
    >
      <AlertTriangle className="mt-0.5 size-4 shrink-0" /> {msg}
    </div>
  );
}
export function NoPermission({ permission }: { permission: string }) {
  return (
    <div className="flex flex-col items-center gap-2 p-10 text-center">
      <span className="mb-2 grid size-14 place-items-center rounded-2xl bg-amber-400/20 text-warning" aria-hidden>
        <Lock className="size-7" />
      </span>
      <p className="text-base font-semibold">You do not have access to this</p>
      <p className="text-sm text-muted">
        It needs the <code className="rounded bg-surface-3 px-1 font-mono text-xs">{permission}</code> permission. Ask a
        tenant admin.
      </p>
    </div>
  );
}
