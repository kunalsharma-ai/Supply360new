'use client';
import { type ProjectUpdate, supplyCode } from '@s360/contracts';
import { useQuery } from '@tanstack/react-query';
import { CheckCircle2 } from 'lucide-react';
import Link from 'next/link';
import { useState, type ReactNode } from 'react';
import { useWaitingRequests } from '@/components/marketplace/waiting-requests';
import { ErrorState, Loading } from '@/components/ui/states';
import { api } from '@/lib/api';
import { cn } from '@/lib/cn';
import { ago, groupOf, needsAttention, updateText, type ProjectSummary } from '@/lib/ingestion';
import { LOOK, Panel, ROW_LINK } from './parts';

const TITLE = 'px-5 pt-5 pb-3 text-lg font-bold tracking-tight';

function MoreButton({ onClick, children }: { onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="w-full border-t border-border px-5 py-3 text-sm font-semibold text-accent hover:bg-surface-2"
    >
      {children}
    </button>
  );
}

interface Todo {
  key: string;
  href: string;
  name: string;
  code: string;
  reason: string;
  action: string;
}
/** Everything that waits for a person, in one list: projects first by urgency, then orders that need an answer. */
export function useTodo(items: ProjectSummary[]): Todo[] {
  const requests = useWaitingRequests();
  const todo = needsAttention(items).map(({ project: p, reason, action }) => ({
    key: p.id,
    href: `/projects/${p.id}`,
    name: p.name,
    code: supplyCode(p.projectCode),
    reason,
    action,
  }));
  return [
    ...todo,
    ...requests
      .filter(({ r }) => !todo.some((t) => t.key === r.project?.id))
      .map(({ r, what }) => ({
        key: r.id,
        href: r.project ? `/projects/${r.project.id}` : '/sample-requests',
        name: r.project?.name ?? r.audience.name,
        code: supplyCode(r.sourceProjectCode),
        reason: what,
        action: 'Open',
      })),
  ];
}

/** What waits for a person, the most urgent first, each with the button that moves it on. */
export function AttentionPanel({ items }: { items: ProjectSummary[] }) {
  const [all, setAll] = useState(false);
  const show = 5;
  const list = useTodo(items);
  return (
    <section aria-labelledby="attention" className="mb-10">
      <h2 id="attention" className="mb-3 text-2xl font-extrabold">
        What to do next
      </h2>
      {!list.length ? (
        <p className="card flex items-center gap-2 rounded-3xl px-5 py-5 font-semibold">
          <CheckCircle2 className="size-5 text-success" aria-hidden /> All done. Nothing is waiting for you.
        </p>
      ) : (
        <ul className="stagger space-y-2.5">
          {(all ? list : list.slice(0, show)).map((t, i) => (
            <li
              key={t.key}
              className={cn(
                'fill-row flex items-center gap-4 rounded-3xl sm:gap-5',
                i === 0 ? 'first-todo px-5 py-6 sm:px-6' : 'bg-surface px-5 py-4 sm:px-6',
              )}
            >
              <div className="min-w-0 flex-1">
                <Link
                  href={t.href}
                  aria-label={`${t.action} ${t.name}`}
                  className={cn(
                    'font-display block font-extrabold text-pretty',
                    i === 0 ? 'text-xl sm:text-2xl' : 'text-lg',
                    ROW_LINK,
                  )}
                >
                  {t.name}
                </Link>
                <p className="mt-0.5 line-clamp-2 text-sm text-muted">
                  {t.reason}
                  <span className="hidden sm:inline">
                    {' '}
                    · <span className="font-mono text-xs">{t.code}</span>
                  </span>
                </p>
              </div>
              <span className="todo-go">{t.action}</span>
            </li>
          ))}
        </ul>
      )}
      {list.length > show && (
        <button
          type="button"
          onClick={() => setAll(!all)}
          className="mt-3 h-10 rounded-full border border-border px-4 text-sm font-bold hover:border-text"
        >
          {all ? 'Show fewer' : `Show all ${list.length}`}
        </button>
      )}
    </section>
  );
}

export function UpdatesPanel() {
  const [all, setAll] = useState(false);
  const show = 5;
  const q = useQuery({
    queryKey: ['projects', 'updates'],
    queryFn: () => api<{ items: ProjectUpdate[] }>('/projects/updates'),
  });
  const items = q.data?.items ?? [];
  return (
    <Panel aria-labelledby="updates" className="overflow-hidden">
      <h2 id="updates" className={TITLE}>
        Latest updates
      </h2>
      {q.isLoading ? (
        <Loading />
      ) : q.error ? (
        <ErrorState error={q.error} />
      ) : !items.length ? (
        <p className="px-5 pt-1 pb-6 text-sm text-muted">Nothing has changed yet.</p>
      ) : (
        <ul className="divide-y divide-border border-t border-border">
          {(all ? items : items.slice(0, show)).map((u) => (
            <li key={u.id} className="relative flex items-center gap-3 px-5 py-3 hover:bg-surface-2">
              <span
                aria-hidden
                className={cn(
                  'size-2.5 shrink-0 rounded-full',
                  u.kind === 'state' && u.to ? LOOK[groupOf(u.to).key].dot : 'bg-sky-500',
                )}
              />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold">{updateText(u)}</p>
                <Link
                  href={`/projects/${u.projectId}`}
                  className={cn('block truncate text-sm text-muted', ROW_LINK)}
                  title={u.projectName}
                >
                  {u.projectName} · <span className="font-mono text-xs">{supplyCode(u.projectCode)}</span>
                </Link>
              </div>
              <time dateTime={u.at} className="shrink-0 text-xs text-muted">
                {ago(u.at)}
              </time>
            </li>
          ))}
        </ul>
      )}
      {items.length > show && <MoreButton onClick={() => setAll(!all)}>{all ? 'Show fewer' : 'Show more'}</MoreButton>}
    </Panel>
  );
}
