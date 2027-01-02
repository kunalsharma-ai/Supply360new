'use client';
import type { ConsoleEnquiry } from '@s360/contracts';
import { Check, Mail, RotateCcw } from 'lucide-react';
import { usePaged } from '@/components/console/parts';
import { useAct, useMay } from '@/components/console/session';
import { Top } from '@/components/console/shell';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Empty, ErrorState, Skeleton } from '@/components/ui/states';
import { fmtTime } from '@/lib/ingestion';

export default function Enquiries() {
  const l = usePaged<ConsoleEnquiry>('/enquiries', 'Name, company or words');
  const may = useMay('enquiries.manage');
  const act = useAct();
  return (
    <>
      <Top actions={l.search} />
      {l.error ? (
        <ErrorState error={l.error} />
      ) : !l.items ? (
        <Card>
          <Skeleton />
        </Card>
      ) : !l.items.length ? (
        <Card>
          <Empty title={l.text ? 'No enquiry fits this' : 'Nobody has written yet'} art="invitations">
            Messages from the contact form of the website arrive here.
          </Empty>
        </Card>
      ) : (
        <ul className="space-y-4" aria-label="Enquiries">
          {l.items.map((e) => (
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
                  <div className="flex flex-wrap gap-2">
                    <Badge>{e.topic}</Badge>
                    <Badge tone={e.status === 'new' ? 'accent' : 'success'}>{e.status}</Badge>
                  </div>
                </div>
                <p className="mt-3 max-w-prose break-words whitespace-pre-wrap">{e.message}</p>
                <div className="mt-4 flex flex-wrap items-center gap-2">
                  <span className="mr-auto text-sm text-muted">{fmtTime(e.createdAt)}</span>
                  <Button size="sm" asChild>
                    <a href={`mailto:${e.email}?subject=${encodeURIComponent('Your message to Samp360 DIY')}`}>
                      <Mail /> Answer by mail
                    </a>
                  </Button>
                  {may && (
                    <Button
                      size="sm"
                      disabled={act.isPending}
                      onClick={() =>
                        act.mutate({
                          path: `/enquiries/${e.id}/status`,
                          body: { status: e.status === 'new' ? 'answered' : 'new' },
                          done: e.status === 'new' ? 'Marked as answered' : 'Open again',
                        })
                      }
                    >
                      {e.status === 'new' ? <Check /> : <RotateCcw />} {e.status === 'new' ? 'Answered' : 'Open again'}
                    </Button>
                  )}
                </div>
              </Card>
            </li>
          ))}
        </ul>
      )}
      {l.footer && <div className="mt-4 flex items-center justify-end gap-2 text-sm text-muted">{l.footer}</div>}
    </>
  );
}
