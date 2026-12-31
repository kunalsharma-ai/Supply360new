'use client';
import { PANEL_LABELS, type PanelCode } from '@s360/contracts';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Bar } from '@/components/fieldwork/fieldwork-views';
import { PageHeader } from '@/components/page-header';
import { useCan } from '@/components/session';
import { Badge } from '@/components/ui/badge';
import { Card, CardHeader } from '@/components/ui/card';
import { DataTable } from '@/components/ui/data-table';
import { Select } from '@/components/ui/input';
import { Block, Empty, ErrorState, NoPermission } from '@/components/ui/states';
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

/** The panels side by side: how many people start, and how many of those invited complete. */
function PanelRace({ rows }: { rows: Perf[] }) {
  const measures = [
    { title: 'Start after an invitation', of: (r: Perf) => r.startRate },
    { title: 'Complete after an invitation', of: (r: Perf) => r.completesPerInvite },
  ];
  return (
    <div className="grid gap-4 md:grid-cols-2">
      {measures.map((m) => {
        const list = [...rows].sort((a, b) => (m.of(b) ?? -1) - (m.of(a) ?? -1));
        const max = Math.max(1, ...rows.map((r) => m.of(r) ?? 0));
        return (
          <Card key={m.title} className="p-5">
            <h2 className="mb-4 text-lg font-bold tracking-tight">{m.title}</h2>
            <ol className="space-y-3.5">
              {list.map((r) => (
                <li key={r.key}>
                  <p className="mb-1.5 flex items-baseline justify-between gap-3 text-sm">
                    <span className="font-semibold">{r.key}</span>
                    <span className="font-display text-lg leading-none font-bold tabular-nums">{rate(m.of(r))}</span>
                  </p>
                  <Bar value={m.of(r) ?? 0} max={max} label={`${r.key}: ${rate(m.of(r))}`} />
                </li>
              ))}
            </ol>
          </Card>
        );
      })}
    </div>
  );
}

export default function AudienceIntelligencePage() {
  const can = useCan('audience.read');
  const [days, setDays] = useState(90);
  const q = useQuery({
    queryKey: ['audience-intel', days],
    queryFn: async () => {
      const d = await api<Data>(`/intelligence/audience?days=${days}`);
      return { ...d, panels: d.panels.map((r) => ({ ...r, key: PANEL_LABELS[r.key as PanelCode] ?? r.key })) };
    },
    enabled: can,
  });
  if (!can) return <NoPermission permission="audience.read" />;
  return (
    <>
      <PageHeader
        title="Panel performance"
        description="Which panels, countries and quotas answer best, measured on your own invitations. Small samples are marked."
        actions={
          <Select aria-label="Period" className="w-44" value={days} onChange={(e) => setDays(Number(e.target.value))}>
            <option value={7}>Last 7 days</option>
            <option value={30}>Last 30 days</option>
            <option value={90}>Last 90 days</option>
            <option value={365}>Last year</option>
          </Select>
        }
      />
      {q.isLoading ? (
        <Block className="h-96 rounded-2xl" />
      ) : q.error ? (
        <ErrorState error={q.error} />
      ) : !q.data!.panels.length ? (
        <Card>
          <Empty title="No invitations in this period" art="reports">
            Once projects send invitations, you see here which panels, countries and quotas answer best. Try a longer
            period.
          </Empty>
        </Card>
      ) : (
        <div className="space-y-6">
          <PanelRace rows={q.data!.panels} />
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
