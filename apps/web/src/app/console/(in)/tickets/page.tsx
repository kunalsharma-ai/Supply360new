'use client';
import {
  TICKET_CATEGORY_LABELS,
  TICKET_PRIORITIES,
  TICKET_STATUS_LABELS,
  TICKET_STATUSES,
  type ConsoleTicket,
  type TicketLine,
} from '@s360/contracts';
import { ArrowLeft, Lock, Send } from 'lucide-react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useState, type FormEvent } from 'react';
import { TicketBadge, usePaged } from '@/components/console/parts';
import { useAct, useConsole, useMay } from '@/components/console/session';
import { Top } from '@/components/console/shell';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Toggle } from '@/components/ui/choice';
import { Label, Select, Textarea } from '@/components/ui/input';
import { Empty, ErrorState, Skeleton } from '@/components/ui/states';
import { cn } from '@/lib/cn';
import { ago, fmtTime } from '@/lib/ingestion';

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

function Talk({ id, onBack }: { id: string; onBack: () => void }) {
  const q = useConsole<{ ticket: ConsoleTicket; messages: TicketLine[] }>(`/tickets/${id}`);
  const helpers = useConsole<{ items: { id: string; name: string }[] }>('/tickets/helpers');
  const may = useMay('tickets.manage');
  const [text, setText] = useState('');
  const [note, setNote] = useState(false);
  const write = useAct(() => setText(''));
  const change = useAct();
  if (q.error) return <ErrorState error={q.error} />;
  if (!q.data) return <Skeleton />;
  const { ticket: t, messages } = q.data;
  const set = (body: object) => change.mutate({ path: `/tickets/${id}`, method: 'PATCH', body, done: 'Saved' });
  const send = (e: FormEvent) => {
    e.preventDefault();
    if (text.trim())
      write.mutate({
        path: `/tickets/${id}/messages`,
        body: { message: text, internal: note },
        done: note ? 'Note kept' : 'Answer sent',
      });
  };
  const pick = 'h-9 w-auto text-sm';
  return (
    <div className="flex min-w-0 flex-col" data-testid="ticket-open">
      <div className="border-b border-border p-5">
        <button
          type="button"
          onClick={onBack}
          className="mb-2 inline-flex min-h-8 items-center gap-1.5 text-sm font-semibold text-accent lg:hidden"
        >
          <ArrowLeft className="size-4" /> All tickets
        </button>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-xl font-bold break-words">{t.subject}</h2>
            <p className="mt-0.5 text-sm text-muted">
              #{t.number}, {TICKET_CATEGORY_LABELS[t.category]}. {t.askedBy} at{' '}
              <Link href={`/console/workspaces/${t.workspaceId}`} className="font-semibold text-accent hover:underline">
                {t.workspace}
              </Link>
              , {fmtTime(t.createdAt)}
            </p>
          </div>
          <TicketBadge s={t.status} />
        </div>
        {may && (
          <div className="mt-4 flex flex-wrap gap-2">
            <Select
              aria-label="Status"
              className={pick}
              value={t.status}
              disabled={change.isPending}
              onChange={(e) => set({ status: e.target.value })}
            >
              {TICKET_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {TICKET_STATUS_LABELS[s]}
                </option>
              ))}
            </Select>
            <Select
              aria-label="Priority"
              className={pick}
              value={t.priority}
              disabled={change.isPending}
              onChange={(e) => set({ priority: e.target.value })}
            >
              {TICKET_PRIORITIES.map((p) => (
                <option key={p} value={p}>
                  {cap(p)} priority
                </option>
              ))}
            </Select>
            <Select
              aria-label="Who works on it"
              className={pick}
              value={t.assignedTo ?? ''}
              disabled={change.isPending}
              onChange={(e) => set({ assignedTo: e.target.value || null })}
            >
              <option value="">Nobody yet</option>
              {t.assignedTo && !helpers.data?.items.some((h) => h.id === t.assignedTo) && (
                <option value={t.assignedTo}>{t.assignee}</option>
              )}
              {helpers.data?.items.map((h) => (
                <option key={h.id} value={h.id}>
                  {h.name}
                </option>
              ))}
            </Select>
          </div>
        )}
      </div>
      <ol className="flex-1 space-y-4 p-5" aria-label="Messages">
        {messages.map((m) => (
          <li key={m.id} className={cn('flex', m.fromTeam && 'justify-end')}>
            <div
              className={cn(
                'max-w-[min(36rem,88%)] rounded-2xl px-4 py-3 text-base',
                m.internal
                  ? 'border border-dashed border-warning bg-amber-400/10'
                  : m.fromTeam
                    ? 'btn-primary rounded-br-md'
                    : 'rounded-bl-md border border-border bg-surface-2',
              )}
            >
              <p className="flex items-center gap-1.5 text-sm font-semibold">
                {m.internal && <Lock className="size-3.5" aria-hidden />} {m.author}
                {m.internal && ', note for the team'}
              </p>
              <p className="mt-0.5 break-words whitespace-pre-wrap">{m.body}</p>
              <p className={cn('mt-1 text-xs', (!m.fromTeam || m.internal) && 'text-muted')}>{fmtTime(m.at)}</p>
            </div>
          </li>
        ))}
      </ol>
      {may && (
        <form onSubmit={send} className="border-t border-border p-5">
          <Label htmlFor="t-reply">{note ? 'Note for the team' : 'Your answer'}</Label>
          <Textarea id="t-reply" rows={3} maxLength={4000} value={text} onChange={(e) => setText(e.target.value)} />
          <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
            <Toggle id="t-note" checked={note} onChange={setNote}>
              Only the team sees it
            </Toggle>
            <Button type="submit" variant="primary" disabled={!text.trim() || write.isPending}>
              {note ? <Lock /> : <Send />} {note ? 'Keep the note' : 'Send the answer'}
            </Button>
          </div>
        </form>
      )}
    </div>
  );
}

function Tickets() {
  const router = useRouter();
  const open = useSearchParams().get('open');
  const [show, setShow] = useState<'open' | 'done' | ''>('open');
  const l = usePaged<ConsoleTicket>('/tickets', 'Subject, workspace, person or number', show && `&status=${show}`);
  const pick = (id: string | null) => router.replace(id ? `/console/tickets?open=${id}` : '/console/tickets');
  return (
    <>
      <Top />
      {l.error ? (
        <ErrorState error={l.error} />
      ) : (
        <Card className="overflow-hidden">
          <div
            className={cn(
              'flex flex-wrap items-center gap-2 border-b border-border px-4 py-3',
              open && 'hidden lg:flex',
            )}
          >
            {l.search}
            <Select
              aria-label="Show"
              className="h-10 w-auto"
              value={show}
              onChange={(e) => setShow(e.target.value as typeof show)}
            >
              <option value="open">Open tickets</option>
              <option value="done">Settled tickets</option>
              <option value="">All tickets</option>
            </Select>
          </div>
          {!l.items ? (
            <Skeleton />
          ) : !l.items.length && !open ? (
            <Empty title={show === 'open' && !l.text ? 'No open tickets' : 'No ticket fits this'} art="questions">
              Workspace admins write to you from Help in the app.
            </Empty>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,24rem)_minmax(0,1fr)]">
              <div className={cn('lg:border-r lg:border-border', open && 'hidden lg:block')}>
                <ul className="divide-y divide-border" aria-label="Tickets">
                  {l.items.map((t) => (
                    <li key={t.id}>
                      <button
                        type="button"
                        onClick={() => pick(t.id)}
                        aria-current={t.id === open ? 'true' : undefined}
                        className="w-full border-l-4 border-transparent px-4 py-3.5 text-left transition-colors hover:bg-surface-2 aria-[current]:border-m1 aria-[current]:bg-surface-2"
                      >
                        <span className="flex items-start justify-between gap-2">
                          <span className="min-w-0 truncate text-base font-semibold">{t.subject}</span>
                          <TicketBadge s={t.status} />
                        </span>
                        <span className="mt-1 flex flex-wrap items-center gap-x-2 text-sm text-muted">
                          #{t.number}, {t.workspace}, {ago(t.updatedAt)}
                          {['high', 'urgent'].includes(t.priority) && <Badge tone="danger">{t.priority}</Badge>}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
                {l.footer && (
                  <div className="flex flex-wrap items-center gap-2 border-t border-border p-3 text-sm text-muted">
                    {l.footer}
                  </div>
                )}
              </div>
              {open ? (
                <Talk key={open} id={open} onBack={() => pick(null)} />
              ) : (
                <div className="hidden place-content-center lg:grid">
                  <Empty title="Choose a ticket" art="questions" />
                </div>
              )}
            </div>
          )}
        </Card>
      )}
    </>
  );
}

export default function Page() {
  return (
    <Suspense>
      <Tickets />
    </Suspense>
  );
}
