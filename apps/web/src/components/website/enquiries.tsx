'use client';
import { ENQUIRY_NAMES, type Enquiry } from '@s360/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, Mail, RotateCcw, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { api } from '@/lib/api';
import { Badge } from '../ui/badge';
import { Button } from '../ui/button';
import { Card } from '../ui/card';
import { Dialog } from '../ui/dialog';
import { Empty, ErrorState, Loading } from '../ui/states';

const when = (iso: string) => new Date(iso).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' });

/** What people wrote through the contact form. The answer goes by mail, from the admin's own mailbox. */
export function Enquiries() {
  const qc = useQueryClient();
  const [gone, setGone] = useState<Enquiry | null>(null);
  const q = useQuery({
    queryKey: ['site', 'enquiries'],
    queryFn: () => api<{ items: Enquiry[] }>('/site/enquiries'),
  });
  const m = useMutation({
    mutationFn: ({ e, to }: { e: Enquiry; to: 'new' | 'answered' | null }) =>
      to
        ? api(`/site/enquiries/${e.id}/status`, { method: 'POST', body: { status: to } })
        : api(`/site/enquiries/${e.id}`, { method: 'DELETE' }),
    onSuccess: (_, { to }) => {
      toast.success(to === 'answered' ? 'Marked as answered' : to ? 'Open again' : 'Deleted');
      setGone(null);
      void qc.invalidateQueries({ queryKey: ['site', 'enquiries'] });
    },
    onError: (e) => toast.error(e.message),
  });
  if (q.isLoading) return <Loading />;
  if (q.error || !q.data) return <ErrorState error={q.error} />;
  if (!q.data.items.length)
    return (
      <Card>
        <Empty title="Nobody has written yet">
          Messages from the contact form of the website arrive here, and the bell tells you.
        </Empty>
      </Card>
    );
  return (
    <>
      <ul className="space-y-4" aria-label="Enquiries">
        {q.data.items.map((e) => (
          <li key={e.id} data-testid="enquiry">
            <Card className="p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <h2 className="text-lg font-bold">
                    {e.name}
                    {e.company && <span className="font-medium text-muted">, {e.company}</span>}
                  </h2>
                  <p className="text-sm break-all text-muted">{e.email}</p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Badge tone="neutral">{ENQUIRY_NAMES[e.topic]}</Badge>
                  <Badge tone={e.status === 'new' ? 'accent' : 'success'}>
                    {e.status === 'new' ? 'New' : 'Answered'}
                  </Badge>
                </div>
              </div>
              <p className="mt-3 max-w-prose break-words whitespace-pre-wrap">{e.message}</p>
              <div className="mt-4 flex flex-wrap items-center gap-2">
                <span className="mr-auto text-sm text-muted">
                  {when(e.createdAt)}, from {e.page}
                </span>
                <Button size="sm" asChild>
                  <a href={`mailto:${e.email}?subject=${encodeURIComponent('Your message to Samp360 DIY')}`}>
                    <Mail /> Answer by mail
                  </a>
                </Button>
                <Button
                  size="sm"
                  disabled={m.isPending}
                  onClick={() => m.mutate({ e, to: e.status === 'new' ? 'answered' : 'new' })}
                >
                  {e.status === 'new' ? <Check /> : <RotateCcw />} {e.status === 'new' ? 'Answered' : 'Open again'}
                </Button>
                <Button size="sm" aria-label={`Delete the message of ${e.name}`} onClick={() => setGone(e)}>
                  <Trash2 />
                </Button>
              </div>
            </Card>
          </li>
        ))}
      </ul>
      {gone && (
        <Dialog
          open
          onOpenChange={(o) => !o && setGone(null)}
          title="Delete this message?"
          description={`${gone.name} and the message are gone for good.`}
        >
          <div className="flex justify-end gap-2">
            <Button onClick={() => setGone(null)}>Keep it</Button>
            <Button variant="danger" disabled={m.isPending} onClick={() => m.mutate({ e: gone, to: null })}>
              <Trash2 /> Delete
            </Button>
          </div>
        </Dialog>
      )}
    </>
  );
}
