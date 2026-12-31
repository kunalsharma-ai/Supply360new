'use client';
import { REPORT_FORMATS, REPORT_KINDS, REPORT_LABELS, type ReportKind, supplyCode } from '@s360/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ClipboardList,
  Clock,
  Download,
  FileDown,
  Filter,
  FlaskConical,
  FolderKanban,
  Gift,
  MousePointerClick,
  PieChart,
  Radar,
  Scale,
  ScrollText,
  Share2,
  ShieldAlert,
  Shuffle,
  Timer,
  Users,
  type LucideIcon,
} from 'lucide-react';
import { useState, type FormEvent, useSyncExternalStore } from 'react';
import { toast } from 'sonner';
import { errMsg } from '@/components/execution/use-batch-actions';
import { PageHeader } from '@/components/page-header';
import { useCan } from '@/components/session';
import { Button } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { DataTable } from '@/components/ui/data-table';
import { Field } from '@/components/ui/field';
import { Input, Select } from '@/components/ui/input';
import { Empty, ErrorState, Loading, NoPermission } from '@/components/ui/states';
import { Badge } from '@/components/ui/badge';
import { zonesWith } from '@/lib/zones';
import { api } from '@/lib/api';
import { when } from '@/lib/execution';
import type { ProjectSummary } from '@/lib/ingestion';

interface Export {
  id: string;
  kind: ReportKind;
  label: string;
  format: string;
  status: 'queued' | 'building' | 'ready' | 'failed' | 'expired';
  rows: number | null;
  fileName: string | null;
  error: string | null;
  downloads: number;
  timezone: string;
  expiresAt: string;
  createdAt: string;
}
const STATE = {
  queued: ['Waiting', 'accent'],
  building: ['Being made', 'accent'],
  ready: ['Ready', 'success'],
  failed: ['Failed', 'danger'],
  expired: ['Removed', 'neutral'],
} as const;
const WHAT: Record<ReportKind, { icon: LucideIcon; text: string }> = {
  project_summary: { icon: ClipboardList, text: 'One project on one page' },
  invitation_funnel: { icon: Filter, text: 'Invited, opened, started, completed' },
  participation: { icon: MousePointerClick, text: 'Every event of every person' },
  quotas: { icon: PieChart, text: 'Completes and what is left' },
  allocations: { icon: Shuffle, text: 'How the target was divided' },
  audience_selections: { icon: Users, text: 'Who was picked, in numbers' },
  redirects: { icon: Share2, text: 'Where people landed at the end' },
  ir_loi: { icon: Timer, text: 'How many qualify, how long it takes' },
  quality: { icon: ShieldAlert, text: 'Answers that looked wrong' },
  reconciliation: { icon: Scale, text: 'Our count against the source' },
  reward_events: { icon: Gift, text: 'Points and their confirmations' },
  delivery_forecast: { icon: Radar, text: 'Invitations needed and risk' },
  audit: { icon: ScrollText, text: 'Every change and who made it' },
  synthetic_qa: { icon: FlaskConical, text: 'Test runs only, never real people' },
};
const NEEDS_PROJECT: ReportKind[] = ['project_summary', 'synthetic_qa'];

export default function ReportsPage() {
  const canRead = useCan('reports.read');
  const canExport = useCan('reports.export');
  const canAudit = useCan('audit.read');
  const qc = useQueryClient();
  const [kind, setKind] = useState<ReportKind>('invitation_funnel');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  // The server has its own time zone and its own list of them, so both wait for the browser.
  const zone = useSyncExternalStore(
    () => () => {},
    () => Intl.DateTimeFormat().resolvedOptions().timeZone,
    () => '',
  );
  const projects = useQuery({
    queryKey: ['projects', '', ''],
    queryFn: () => api<{ items: ProjectSummary[] }>('/projects'),
    enabled: canRead,
  });
  const list = useQuery({
    queryKey: ['exports'],
    queryFn: () => api<{ items: Export[]; ttlHours: number }>('/reports/exports'),
    enabled: canRead,
    refetchInterval: (q) =>
      q.state.data?.items.some((x) => x.status === 'queued' || x.status === 'building') ? 1000 : false,
  });
  const create = useMutation({
    mutationFn: (body: unknown) => api<Export>('/reports/exports', { method: 'POST', body }),
    onSuccess: () => {
      toast.success('Export queued');
      void qc.invalidateQueries({ queryKey: ['exports'] });
    },
    onError: (e) => toast.error(errMsg(e)),
  });
  if (!canRead) return <NoPermission permission="reports.read" />;
  const onSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const iso = (v: FormDataEntryValue | null) => (v ? new Date(String(v)).toISOString() : undefined);
    create.mutate({
      kind,
      format: f.get('format'),
      projectId: f.get('projectId') || undefined,
      from: iso(f.get('from')),
      to: iso(f.get('to')),
      timezone: f.get('timezone'),
    });
  };
  const kinds = REPORT_KINDS.filter((k) => k !== 'audit' || canAudit);
  return (
    <>
      <PageHeader
        title="Reports"
        description="Download results as Excel, CSV or JSON. A file is ready in a moment, stays for 24 hours, and only you can open it."
      />
      <div className="space-y-6">
        {canExport && (
          <Card>
            <CardHeader title="New export" description="Pick a report, then the project and the days." />
            <CardBody>
              <form className="space-y-6" onSubmit={onSubmit}>
                <fieldset>
                  <legend className="sr-only">Report</legend>
                  <div className="grid gap-2.5 min-[30rem]:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
                    {kinds.map((k) => {
                      const { icon: Icon, text } = WHAT[k];
                      return (
                        <label
                          key={k}
                          className="group relative flex cursor-pointer items-start gap-3 rounded-xl border border-border p-3 transition-colors hover:border-accent/50 has-checked:border-accent has-checked:bg-accent/8 has-focus-visible:ring-4 has-focus-visible:ring-ring/25"
                        >
                          <input
                            type="radio"
                            name="kind"
                            value={k}
                            checked={kind === k}
                            onChange={() => setKind(k)}
                            className="sr-only"
                          />
                          <span
                            aria-hidden
                            className="grid size-9 shrink-0 place-items-center rounded-lg bg-surface-3 text-muted transition-colors group-has-checked:bg-accent group-has-checked:text-accent-contrast"
                          >
                            <Icon className="size-4.5" />
                          </span>
                          <span className="min-w-0">
                            <span className="block text-sm font-semibold">{REPORT_LABELS[k]}</span>
                            <span className="block text-xs text-muted">{text}</span>
                          </span>
                        </label>
                      );
                    })}
                  </div>
                </fieldset>
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-[1.6fr_1fr_1fr_0.8fr_1.2fr]">
                  <Field label="Project" icon={FolderKanban} id="r-project">
                    <Select name="projectId" required={NEEDS_PROJECT.includes(kind)} defaultValue="">
                      {!NEEDS_PROJECT.includes(kind) && <option value="">All projects</option>}
                      {(projects.data?.items ?? []).map((p) => (
                        <option key={p.id} value={p.id}>
                          {supplyCode(p.projectCode)} · {p.name}
                        </option>
                      ))}
                    </Select>
                  </Field>
                  <Field label="From" id="r-from" hint="Empty: from the start">
                    <Input name="from" type="date" max={to || undefined} onChange={(e) => setFrom(e.target.value)} />
                  </Field>
                  <Field label="To" id="r-to" hint="Empty: until now">
                    <Input name="to" type="date" min={from || undefined} onChange={(e) => setTo(e.target.value)} />
                  </Field>
                  <Field label="Format" id="r-format">
                    <Select name="format" defaultValue="xlsx">
                      {REPORT_FORMATS.map((f) => (
                        <option key={f} value={f}>
                          {f === 'xlsx' ? 'Excel' : f.toUpperCase()}
                        </option>
                      ))}
                    </Select>
                  </Field>
                  <Field label="Time zone" icon={Clock} id="r-tz">
                    <Select name="timezone" defaultValue={zone} key={zone}>
                      {(zone ? zonesWith(zone) : []).map((z) => (
                        <option key={z}>{z}</option>
                      ))}
                    </Select>
                  </Field>
                </div>
                <Button type="submit" variant="primary" size="lg" disabled={create.isPending}>
                  <FileDown /> Export
                </Button>
              </form>
            </CardBody>
          </Card>
        )}
        <Card className="overflow-hidden">
          <CardHeader title="Your exports" description={`Kept for ${list.data?.ttlHours ?? 24} hours, then removed.`} />
          {list.isLoading ? (
            <Loading tall />
          ) : list.error ? (
            <ErrorState error={list.error} />
          ) : !list.data?.items.length ? (
            <Empty title="No exports yet" art="reports">
              A report you ask for above appears here, ready to download.
            </Empty>
          ) : (
            <DataTable
              id="exports"
              label="Your exports"
              rows={list.data.items}
              rowKey={(x) => x.id}
              rowTestId="export-row"
              pageSize={10}
              columns={[
                {
                  key: 'report',
                  head: 'Report',
                  wide: true,
                  sort: (x) => x.label,
                  cell: (x) => (
                    <div>
                      <span className="block font-semibold">{x.label}</span>
                      <span className="block text-xs text-muted">
                        {x.format === 'xlsx' ? 'Excel' : x.format.toUpperCase()} · {x.timezone}
                      </span>
                    </div>
                  ),
                },
                {
                  key: 'status',
                  head: 'Status',
                  sort: (x) => x.status,
                  cell: (x) => (
                    <div>
                      <Badge tone={STATE[x.status][1]}>{STATE[x.status][0]}</Badge>
                      {x.error && <span className="block text-xs text-danger">{x.error}</span>}
                    </div>
                  ),
                },
                { key: 'rows', head: 'Rows', right: true, sort: (x) => x.rows, cell: (x) => x.rows ?? '—' },
                { key: 'at', head: 'Requested', sort: (x) => x.createdAt, cell: (x) => when(x.createdAt) },
                {
                  key: 'until',
                  head: 'Kept until',
                  optional: true,
                  sort: (x) => x.expiresAt,
                  cell: (x) => when(x.expiresAt),
                },
                {
                  key: 'do',
                  head: 'Download',
                  quiet: true,
                  cell: (x) =>
                    x.status === 'ready' &&
                    canExport && (
                      <Button asChild size="sm">
                        <a href={`/api/v1/reports/exports/${x.id}/download`} download={x.fileName ?? undefined}>
                          <Download /> Download
                        </a>
                      </Button>
                    ),
                },
              ]}
            />
          )}
        </Card>
      </div>
    </>
  );
}
