'use client';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { RotateCcw } from 'lucide-react';
import Link from 'next/link';
import { toast } from 'sonner';
import { PageHeader } from '@/components/page-header';
import { useCan } from '@/components/session';
import { Button } from '@/components/ui/button';
import { Card, CardHeader } from '@/components/ui/card';
import { DataTable } from '@/components/ui/data-table';
import { Status } from '@/components/ui/status';
import { Empty, ErrorState, Loading, NoPermission } from '@/components/ui/states';
import { api, ApiError } from '@/lib/api';
import { fmtTime, type InboxEvent } from '@/lib/ingestion';

export default function DevelopersPage() {
  const canRead = useCan('integrations.read');
  const canManage = useCan('integrations.manage');
  const qc = useQueryClient();
  const inbox = useQuery({
    queryKey: ['inbox'],
    queryFn: () => api<{ items: InboxEvent[] }>('/sources/events?limit=100'),
    enabled: canRead,
    refetchInterval: 15_000,
  });
  const retry = useMutation({
    mutationFn: (id: string) => api<{ status: string }>(`/sources/events/${id}/retry`, { method: 'POST' }),
    onSuccess: (r) => {
      toast[r.status === 'failed' ? 'error' : 'success'](`Retry: ${r.status}`);
      void qc.invalidateQueries({ queryKey: ['inbox'] });
    },
    onError: (e) => toast.error(e instanceof ApiError ? (e.problem.detail ?? e.message) : 'Retry failed'),
  });
  if (!canRead) return <NoPermission permission="integrations.read" />;

  return (
    <>
      <PageHeader
        title="API and webhooks"
        description={
          <>
            Every signed webhook SampTrek and SampCode delivered, kept once per event id. Duplicates are counted, not
            reprocessed. Signing secrets are on the{' '}
            <Link className="text-accent underline underline-offset-2" href="/integrations/samptrek">
              SampTrek
            </Link>{' '}
            and{' '}
            <Link className="text-accent underline underline-offset-2" href="/integrations/sampcode">
              SampCode
            </Link>{' '}
            pages.
          </>
        }
      />
      <Card>
        <CardHeader title="Webhook inbox" description="Failed events are retried automatically, up to five times." />
        {inbox.isLoading ? (
          <Loading />
        ) : inbox.error ? (
          <ErrorState error={inbox.error} />
        ) : !inbox.data?.items.length ? (
          <Empty title="No webhooks received yet" />
        ) : (
          <DataTable
            id="inbox"
            label="Webhook inbox"
            rows={inbox.data.items}
            rowKey={(e) => e.id}
            search={(e) => `${e.eventType} ${e.eventId} ${e.error ?? ''}`}
            columns={[
              {
                key: 'event',
                head: 'Event',
                sort: (e) => e.eventType,
                cell: (e) => (
                  <>
                    <span className="block font-mono text-xs font-semibold">{e.eventType}</span>
                    <span className="block font-mono text-xs font-normal text-muted">{e.eventId}</span>
                  </>
                ),
              },
              { key: 'status', head: 'Status', sort: (e) => e.status, cell: (e) => <Status value={e.status} /> },
              {
                key: 'dup',
                head: 'Duplicates',
                right: true,
                optional: true,
                sort: (e) => e.duplicates,
                cell: (e) => e.duplicates,
              },
              {
                key: 'note',
                head: 'Note',
                wide: true,
                optional: true,
                cell: (e) => <span className="text-muted">{e.error ?? '—'}</span>,
              },
              {
                key: 'at',
                head: 'Received',
                sort: (e) => e.receivedAt,
                cell: (e) => <span className="whitespace-nowrap text-muted tabular-nums">{fmtTime(e.receivedAt)}</span>,
              },
              {
                key: 'do',
                head: 'Actions',
                quiet: true,
                className: 'text-right',
                cell: (e) =>
                  canManage && e.status === 'failed' ? (
                    <Button size="sm" onClick={() => retry.mutate(e.id)}>
                      <RotateCcw /> Retry
                    </Button>
                  ) : null,
              },
            ]}
          />
        )}
      </Card>
    </>
  );
}
