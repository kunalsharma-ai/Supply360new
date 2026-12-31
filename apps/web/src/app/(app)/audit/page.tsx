'use client';
import type { AuditEvent } from '@s360/contracts';
import { useInfiniteQuery } from '@tanstack/react-query';
import { PageHeader } from '@/components/page-header';
import { useCan } from '@/components/session';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Empty, ErrorState, Loading, NoPermission } from '@/components/ui/states';
import { DataTable } from '@/components/ui/data-table';
import { words } from '@/lib/status';
import { fmtTime } from '@/lib/ingestion';
import { api } from '@/lib/api';

type Page = { items: AuditEvent[]; nextCursor: string | null };

/** `auth.mfa_enrolled` as words: what it is about, then what was done. */
const said = (action: string) => {
  const [about, ...did] = action.split('.');
  return did.length ? `${words(about)}: ${did.join(' ').replaceAll('_', ' ')}` : words(about);
};

export default function AuditPage() {
  const can = useCan('audit.read');
  const q = useInfiniteQuery({
    queryKey: ['audit', 'all'],
    queryFn: ({ pageParam }) =>
      api<Page>(`/audit?limit=50${pageParam ? `&cursor=${encodeURIComponent(pageParam)}` : ''}`),
    initialPageParam: '' as string,
    getNextPageParam: (p) => p.nextCursor ?? undefined,
    enabled: can,
  });
  if (!can) return <NoPermission permission="audit.read" />;
  const rows = q.data?.pages.flatMap((p) => p.items) ?? [];
  return (
    <>
      <PageHeader
        title="Activity log"
        description="Every change, with who made it and when. Nobody can edit or delete an entry."
      />
      <Card>
        {q.isLoading ? (
          <Loading />
        ) : q.error ? (
          <ErrorState error={q.error} />
        ) : !rows.length ? (
          <Empty title="No activity yet" />
        ) : (
          <DataTable
            id="audit"
            label="Activity log"
            rows={rows}
            rowKey={(e) => e.id}
            pageSize={50}
            search={(e) =>
              `${e.action} ${words(e.action)} ${e.actorEmail ?? 'system'} ${e.targetType} ${e.reason ?? ''}`
            }
            searchLabel="Search what is loaded"
            columns={[
              {
                key: 'action',
                head: 'What happened',
                sort: (e) => e.action,
                cell: (e) => (
                  <>
                    <span className="block font-semibold">{said(e.action)}</span>
                    <span className="block font-mono text-xs text-muted">{e.action}</span>
                  </>
                ),
              },
              {
                key: 'who',
                head: 'Who',
                sort: (e) => e.actorEmail ?? 'system',
                cell: (e) => <span>{e.actorEmail ?? 'Samp360 DIY itself'}</span>,
              },
              {
                key: 'target',
                head: 'About',
                optional: true,
                cell: (e) => (
                  <span className="text-muted">
                    {words(e.targetType)}
                    {e.targetId ? <span className="font-mono text-xs"> {e.targetId.slice(0, 8)}</span> : ''}
                  </span>
                ),
              },
              {
                key: 'reason',
                head: 'Reason',
                wide: true,
                optional: true,
                cell: (e) => <span className="text-muted">{e.reason ?? '—'}</span>,
              },
              {
                key: 'when',
                head: 'When',
                sort: (e) => e.at,
                cell: (e) => <span className="whitespace-nowrap text-muted tabular-nums">{fmtTime(e.at)}</span>,
              },
            ]}
          />
        )}
        {q.hasNextPage && (
          <div className="border-t border-border p-3 text-center">
            <Button size="sm" onClick={() => q.fetchNextPage()} disabled={q.isFetchingNextPage}>
              Load older entries
            </Button>
          </div>
        )}
      </Card>
    </>
  );
}
