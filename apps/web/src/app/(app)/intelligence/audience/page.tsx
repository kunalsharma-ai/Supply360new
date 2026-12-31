'use client';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { PageHeader } from '@/components/page-header';
import { useCan } from '@/components/session';
import { Badge } from '@/components/ui/badge';
import { Card, CardHeader } from '@/components/ui/card';
import { DataTable } from '@/components/ui/data-table';
import { Label, Select } from '@/components/ui/input';
import { Empty, ErrorState, Loading, NoPermission } from '@/components/ui/states';
import { api } from '@/lib/api';
import { fmtN } from '@/lib/audience';
import type { Perf } from '@/lib/intelligence';

interface Data {
  days: number;
  minSample: { sent: number; screened: number };
  definitions: Record<string, string>;
  panels: Perf[];
  countries: Perf[];
  segments: Perf[];
}

const rate = (v: number | null) => (v == null ? '—' : `${v}%`);

function PerfTable({ title, rows, keyLabel }: { title: string; rows: Perf[]; keyLabel: string }) {
  return (
    <Card>
      <CardHeader title={title} />
      <div>
        {!rows.length ? (
          <Empty title="No invitations in this period" />
        ) : (
          <DataTable
            id={`perf-${keyLabel}`}
            label={title}
            rows={rows}
            rowKey={(r) => r.key}
            rowTestId="perf-row"
            pageSize={10}
            columns={[
              {
                key: 'key',
                head: keyLabel,
                wide: true,
                sort: (r) => r.key,
                cell: (r) => (
                  <span className="font-semibold">
                    {r.key}
                    {!r.enoughData && (
                      <Badge tone="neutral" className="ml-2">
                        small sample
                      </Badge>
                    )}
                  </span>
                ),
              },
              { key: 'sent', head: 'Sent', right: true, sort: (r) => r.sent, cell: (r) => fmtN(r.sent) },
              {
                key: 'start',
                head: 'Start rate',
                right: true,
                sort: (r) => r.startRate,
                cell: (r) => rate(r.startRate),
              },
              { key: 'done', head: 'Completes', right: true, sort: (r) => r.complete, cell: (r) => fmtN(r.complete) },
              { key: 'ir', head: 'Qualify', right: true, sort: (r) => r.incidence, cell: (r) => rate(r.incidence) },
              {
                key: 'per',
                head: 'Completes / invite',
                right: true,
                sort: (r) => r.completesPerInvite,
                cell: (r) => rate(r.completesPerInvite),
              },
              {
                key: 'loi',
                head: 'Usual length',
                right: true,
                sort: (r) => r.medianLoiMinutes,
                cell: (r) => (r.medianLoiMinutes == null ? '—' : `${r.medianLoiMinutes} min`),
              },
            ]}
          />
        )}
      </div>
    </Card>
  );
}

export default function AudienceIntelligencePage() {
  const can = useCan('audience.read');
  const [days, setDays] = useState(90);
  const q = useQuery({
    queryKey: ['audience-intel', days],
    queryFn: () => api<Data>(`/intelligence/audience?days=${days}`),
    enabled: can,
  });
  if (!can) return <NoPermission permission="audience.read" />;
  return (
    <>
      <PageHeader
        title="Panel performance"
        description="Which panels, countries and quotas answer best, measured on your own invitations. Small samples are marked."
      />
      <div className="mb-4 w-48">
        <Label htmlFor="ai-days">Period</Label>
        <Select id="ai-days" value={days} onChange={(e) => setDays(Number(e.target.value))}>
          <option value={7}>Last 7 days</option>
          <option value={30}>Last 30 days</option>
          <option value={90}>Last 90 days</option>
          <option value={365}>Last year</option>
        </Select>
      </div>
      {q.isLoading ? (
        <Loading />
      ) : q.error ? (
        <ErrorState error={q.error} />
      ) : (
        <div className="space-y-6">
          <p className="text-xs text-muted">
            Start rate: {q.data!.definitions.startRate}. Incidence: {q.data!.definitions.incidence}. A small sample has
            fewer than {q.data!.minSample.sent} invitations or {q.data!.minSample.screened} screened sessions.
          </p>
          <PerfTable title="Panels" keyLabel="Panel" rows={q.data!.panels} />
          <PerfTable title="Countries" keyLabel="Country" rows={q.data!.countries} />
          <PerfTable title="Quota segments" keyLabel="Segment" rows={q.data!.segments} />
        </div>
      )}
    </>
  );
}
