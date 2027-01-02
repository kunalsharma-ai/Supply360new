'use client';
import { TICKET_CATEGORIES, TICKET_CATEGORY_LABELS, type TeamSupport, type TicketStatus } from '@s360/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Headset, Plus, Send } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { toast } from 'sonner';
import { api } from '@/lib/api';
import { cn } from '@/lib/cn';
import { ago, fmtTime } from '@/lib/ingestion';
import { useCan } from '../session';
import { Badge } from '../ui/badge';
import { Button } from '../ui/button';
import { Dialog } from '../ui/dialog';
import { Field } from '../ui/field';
import { Input, Label, Select, Textarea } from '../ui/input';
import { Empty } from '../ui/states';

/** Writing to the people who run Samp360 DIY. Only for admins of the workspace, and only where the Console is on. */
export function useTeamSupport() {
  const q = useQuery({
    queryKey: ['team-support'],
    queryFn: () => api<TeamSupport>('/team-support'),
    enabled: useCan('settings.manage'),
    refetchInterval: 60_000,
  });
  return q.data && (q.data.open || q.data.tickets.length > 0) ? q.data : null;
}
const settled = (s: TicketStatus) => s === 'resolved' || s === 'closed';
/** The workspace's view: whose turn it is, without the steps of the team. */
const State = ({ s }: { s: TicketStatus }) =>
  settled(s) ? (
    <Badge>{s === 'resolved' ? 'Resolved' : 'Closed'}</Badge>
  ) : s === 'waiting' ? (
    <Badge tone="success">Answered</Badge>
  ) : (
    <Badge tone="warning">With the team</Badge>
  );

export function TeamSupportView({ d }: { d: TeamSupport }) {
  const qc = useQueryClient();
  const [asking, setAsking] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const [text, setText] = useState('');
  const act = useMutation({
    mutationFn: ({ path, body }: { path: string; body?: unknown; done: string }) =>
      api(`/team-support${path}`, { method: 'POST', body }),
    onSuccess: (_, { done }) => {
      toast.success(done);
      setAsking(false);
      setText('');
      void qc.invalidateQueries({ queryKey: ['team-support'] });
    },
    onError: (e) => toast.error(e.message),
  });
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    act.mutate({ path: '', body: Object.fromEntries(new FormData(e.currentTarget)), done: 'Sent to the team' });
  };
  const add = d.open && (
    <Button variant="primary" onClick={() => setAsking(true)}>
      <Plus /> Write to the team
    </Button>
  );
  return (
    <>
      {(d.email || d.hours) && (
        <p className="mb-4 flex flex-wrap items-center gap-x-4 gap-y-1 text-muted">
          <Headset className="size-5" aria-hidden />
          {d.email && (
            <a href={`mailto:${d.email}`} className="font-semibold text-accent hover:underline">
              {d.email}
            </a>
          )}
          {d.hours}
        </p>
      )}
      {!d.tickets.length ? (
        <div className="card rounded-2xl">
          <Empty title="Nothing asked yet" art="help" action={add}>
            Ask the people who run Samp360 DIY about your plan, your limits or a problem. Their answer appears here.
          </Empty>
        </div>
      ) : (
        <>
          <div className="mb-4 flex justify-end">{add}</div>
          <ul className="space-y-3" aria-label="Tickets to the team">
            {d.tickets.map((t) => (
              <li key={t.id} className="card rounded-2xl" data-testid="team-ticket">
                <button
                  type="button"
                  aria-expanded={open === t.id}
                  onClick={() => {
                    setOpen(open === t.id ? null : t.id);
                    setText('');
                  }}
                  className="flex w-full flex-wrap items-center justify-between gap-3 px-5 py-4 text-left"
                >
                  <span className="min-w-0">
                    <span className="block text-base font-semibold break-words">{t.subject}</span>
                    <span className="text-sm text-muted">
                      #{t.number}, {t.askedBy}, {ago(t.updatedAt)}
                    </span>
                  </span>
                  <State s={t.status} />
                </button>
                {open === t.id && (
                  <div className="border-t border-border p-5">
                    <ol className="space-y-4" aria-label="Messages">
                      {t.messages.map((m) => (
                        <li key={m.id} className={cn('flex', !m.fromTeam && 'justify-end')}>
                          <div
                            className={cn(
                              'max-w-[min(36rem,88%)] rounded-2xl px-4 py-3',
                              m.fromTeam
                                ? 'rounded-bl-md border border-border bg-surface-2'
                                : 'btn-primary rounded-br-md',
                            )}
                          >
                            <p className="text-sm font-semibold">
                              {m.fromTeam ? `${m.author}, Samp360 DIY team` : m.author}
                            </p>
                            <p className="mt-0.5 break-words whitespace-pre-wrap">{m.body}</p>
                            <p className={cn('mt-1 text-xs', m.fromTeam && 'text-muted')}>{fmtTime(m.at)}</p>
                          </div>
                        </li>
                      ))}
                    </ol>
                    <form
                      className="mt-5"
                      onSubmit={(e) => {
                        e.preventDefault();
                        if (text.trim())
                          act.mutate({ path: `/${t.id}/messages`, body: { message: text }, done: 'Sent to the team' });
                      }}
                    >
                      <Label htmlFor="team-reply">{settled(t.status) ? 'Write again to open it' : 'Your reply'}</Label>
                      <Textarea
                        id="team-reply"
                        rows={3}
                        maxLength={4000}
                        value={text}
                        onChange={(e) => setText(e.target.value)}
                      />
                      <div className="mt-3 flex flex-wrap justify-end gap-2">
                        {!settled(t.status) && (
                          <Button
                            disabled={act.isPending}
                            type="button"
                            onClick={() => act.mutate({ path: `/${t.id}/close`, done: 'Closed' })}
                          >
                            Close the ticket
                          </Button>
                        )}
                        <Button type="submit" variant="primary" disabled={!text.trim() || act.isPending}>
                          <Send /> Send
                        </Button>
                      </div>
                    </form>
                  </div>
                )}
              </li>
            ))}
          </ul>
        </>
      )}
      {asking && (
        <Dialog
          open
          onOpenChange={(o) => !o && setAsking(false)}
          title="Write to the Samp360 DIY team"
          description="For questions your own admins cannot answer. The other admins of your workspace see it too."
        >
          <form onSubmit={submit} className="space-y-4">
            <Field label="What is it about?">
              <Select name="category">
                {TICKET_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {TICKET_CATEGORY_LABELS[c]}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="In a few words" required>
              <Input name="subject" minLength={4} maxLength={140} />
            </Field>
            <Field label="Tell us more" required>
              <Textarea name="message" minLength={10} maxLength={4000} rows={5} />
            </Field>
            <div className="flex justify-end gap-2">
              <Button type="button" onClick={() => setAsking(false)}>
                Cancel
              </Button>
              <Button type="submit" variant="primary" disabled={act.isPending}>
                <Send /> Send
              </Button>
            </div>
          </form>
        </Dialog>
      )}
    </>
  );
}
