'use client';
import { SUPPORT_TOPICS, type SupportRequest } from '@s360/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, LifeBuoy, Plus, RotateCcw, Send } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { toast } from 'sonner';
import { api, ApiError } from '@/lib/api';
import { cn } from '@/lib/cn';
import { ago, fmtTime } from '@/lib/ingestion';
import { Badge } from '../ui/badge';
import { Button } from '../ui/button';
import { Dialog } from '../ui/dialog';
import { Input, Label, Select, Textarea } from '../ui/input';
import { Empty, ErrorState, Skeleton } from '../ui/states';

const TOPIC: Record<(typeof SUPPORT_TOPICS)[number], string> = {
  question: 'I have a question',
  problem: 'Something does not work',
  access: 'I need access to something',
  idea: 'I have an idea',
};
const errMsg = (e: unknown) =>
  e instanceof ApiError ? (e.problem.detail ?? e.message) : 'That did not work. Try again.';
function State({ r, support }: { r: SupportRequest; support: boolean }) {
  if (r.status === 'closed') return <Badge>Closed</Badge>;
  if (r.status === 'open')
    return <Badge tone="warning">{support && !r.mine ? 'Waits for you' : 'Waits for an admin'}</Badge>;
  return <Badge tone="success">Answered</Badge>;
}

function AskWindow({
  open,
  onOpenChange,
  onDone,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  onDone: (id: string) => void;
}) {
  const ask = useMutation({
    mutationFn: (body: unknown) => api<{ id: string }>('/support', { method: 'POST', body }),
    onSuccess: (r) => {
      toast.success('Your admins have been told');
      onDone(r.id);
    },
    onError: (e) => toast.error(errMsg(e)),
  });
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    ask.mutate({ topic: f.get('topic'), subject: f.get('subject'), message: f.get('message') });
  };
  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title="Ask for support"
      description="Your message goes to the admins of your workspace. The answer comes back here."
    >
      <form onSubmit={submit} className="space-y-4">
        <div>
          <Label htmlFor="s-topic">What is it?</Label>
          <Select id="s-topic" data-icon="list" name="topic">
            {SUPPORT_TOPICS.map((t) => (
              <option key={t} value={t}>
                {TOPIC[t]}
              </option>
            ))}
          </Select>
        </div>
        <div>
          <Label htmlFor="s-subject">In a few words</Label>
          <Input id="s-subject" data-icon="tag" name="subject" required minLength={4} maxLength={140} />
        </div>
        <div>
          <Label htmlFor="s-message">Tell us more</Label>
          <Textarea
            id="s-message"
            name="message"
            required
            minLength={10}
            maxLength={4000}
            rows={5}
            placeholder="What did you do, and what happened? A project code helps."
          />
        </div>
        <div className="flex justify-end gap-2">
          <Button type="button" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" disabled={ask.isPending}>
            <Send /> Send
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

function Talk({ r, support, onBack }: { r: SupportRequest; support: boolean; onBack: () => void }) {
  const qc = useQueryClient();
  const [text, setText] = useState('');
  const after = () => qc.invalidateQueries({ queryKey: ['support'] });
  const reply = useMutation({
    mutationFn: () => api(`/support/${r.id}/messages`, { method: 'POST', body: { message: text } }),
    onSuccess: () => {
      setText('');
      return after();
    },
    onError: (e) => toast.error(errMsg(e)),
  });
  const status = useMutation({
    mutationFn: (s: 'open' | 'closed') => api(`/support/${r.id}/status`, { method: 'POST', body: { status: s } }),
    onSuccess: after,
    onError: (e) => toast.error(errMsg(e)),
  });
  return (
    <div className="flex min-w-0 flex-col">
      <div className="border-b border-border p-5">
        <button
          type="button"
          onClick={onBack}
          className="mb-2 inline-flex min-h-8 items-center gap-1.5 text-sm font-semibold text-accent lg:hidden"
        >
          <ArrowLeft className="size-4" /> All requests
        </button>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-xl font-bold break-words">{r.subject}</h2>
            <p className="mt-0.5 text-sm text-muted">
              {TOPIC[r.topic]} · {r.mine ? 'You' : r.askedBy}, {fmtTime(r.createdAt)}
              {r.page && ` · on ${r.page}`}
            </p>
          </div>
          <State r={r} support={support} />
        </div>
      </div>
      <ol className="flex-1 space-y-4 p-5" aria-label="Messages">
        {r.messages.map((m) => {
          const own = support && !r.mine ? m.fromSupport : !m.fromSupport;
          return (
            <li key={m.id} className={cn('fun-pop flex', own && 'justify-end')}>
              <div
                className={cn(
                  'max-w-[min(36rem,88%)] rounded-2xl px-4 py-3 text-base',
                  own ? 'btn-primary rounded-br-md' : 'rounded-bl-md border border-border bg-surface-2',
                )}
              >
                <p className="text-sm font-semibold">{own ? 'You' : m.author}</p>
                <p className="mt-0.5 break-words whitespace-pre-wrap">{m.body}</p>
                <p className={cn('mt-1 text-xs', !own && 'text-muted')}>{fmtTime(m.at)}</p>
              </div>
            </li>
          );
        })}
      </ol>
      <div className="border-t border-border p-5">
        {r.status === 'closed' ? (
          <Button onClick={() => status.mutate('open')} disabled={status.isPending}>
            <RotateCcw /> Open it again
          </Button>
        ) : (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (text.trim()) reply.mutate();
            }}
          >
            <Label htmlFor="s-reply">Your reply</Label>
            <Textarea id="s-reply" rows={3} maxLength={4000} value={text} onChange={(e) => setText(e.target.value)} />
            <div className="mt-3 flex flex-wrap justify-end gap-2">
              <Button type="button" onClick={() => status.mutate('closed')} disabled={status.isPending}>
                Close the request
              </Button>
              <Button type="submit" variant="primary" disabled={!text.trim() || reply.isPending}>
                <Send /> Send
              </Button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}

/** Requests to the admins of the workspace: a list, and the chosen conversation next to it. */
export function Support() {
  const qc = useQueryClient();
  const [asking, setAsking] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const q = useQuery({
    queryKey: ['support'],
    queryFn: () => api<{ items: SupportRequest[]; canAnswer: boolean }>('/support'),
    refetchInterval: 60_000,
  });
  const items = q.data?.items ?? [];
  const now = items.find((r) => r.id === open);
  return (
    <>
      {q.isLoading ? (
        <div className="card rounded-2xl">
          <Skeleton rows={4} />
        </div>
      ) : q.error ? (
        <ErrorState error={q.error} />
      ) : !items.length ? (
        <div className="card rounded-2xl">
          <Empty
            title="No requests yet"
            art="help"
            action={
              <Button variant="primary" size="lg" onClick={() => setAsking(true)}>
                <LifeBuoy /> Ask for support
              </Button>
            }
          >
            Write to the admins of your workspace. They get a notification, and their answer appears here.
          </Empty>
        </div>
      ) : (
        <>
          <div className="mb-4 flex justify-end">
            <Button variant="primary" onClick={() => setAsking(true)}>
              <Plus /> New request
            </Button>
          </div>
          <div className="card grid grid-cols-1 overflow-hidden rounded-2xl lg:grid-cols-[minmax(0,22rem)_minmax(0,1fr)]">
            <ul
              className={cn('divide-y divide-border lg:border-r lg:border-border', now && 'hidden lg:block')}
              aria-label="Requests"
            >
              {items.map((r) => (
                <li key={r.id}>
                  <button
                    type="button"
                    onClick={() => setOpen(r.id)}
                    aria-current={r.id === open ? 'true' : undefined}
                    className="w-full border-l-4 border-transparent px-4 py-3.5 text-left transition-colors hover:bg-surface-2 aria-[current]:border-m1 aria-[current]:bg-surface-2"
                  >
                    <span className="block truncate text-base font-semibold">{r.subject}</span>
                    <span className="mt-1 flex flex-wrap items-center justify-between gap-2 text-sm text-muted">
                      <span>
                        {r.mine ? 'You' : r.askedBy}, {ago(r.updatedAt)}
                      </span>
                      <State r={r} support={!!q.data?.canAnswer} />
                    </span>
                  </button>
                </li>
              ))}
            </ul>
            {now ? (
              <Talk key={now.id} r={now} support={!!q.data?.canAnswer} onBack={() => setOpen(null)} />
            ) : (
              <div className="hidden place-content-center lg:grid">
                <Empty title="Choose a request" art="questions" />
              </div>
            )}
          </div>
        </>
      )}
      <AskWindow
        open={asking}
        onOpenChange={setAsking}
        onDone={(id) => {
          setAsking(false);
          void qc.invalidateQueries({ queryKey: ['support'] }).then(() => setOpen(id));
        }}
      />
    </>
  );
}
