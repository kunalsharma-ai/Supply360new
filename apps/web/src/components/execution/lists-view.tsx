'use client';
import { supplyCode } from '@s360/contracts';
import { useQuery } from '@tanstack/react-query';
import { PageHeader } from '@/components/page-header';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { DataTable } from '@/components/ui/data-table';
import { Flag } from '@/components/ui/flag';
import { Status } from '@/components/ui/status';
import { Empty, ErrorState, Loading } from '@/components/ui/states';
import { api } from '@/lib/api';
import { fmtN } from '@/lib/audience';
import { countryName } from '@/lib/ingestion';
import { statusLabel, words } from '@/lib/status';
import { hh, when, type BatchRow, type Overview } from '@/lib/execution';
import { BatchesTable } from './batches-table';
import { useBatchActions } from './use-batch-actions';

/** How many of each state there are. */
const Totals = ({ t }: { t: Record<string, number> }) => (
  <div className="flex flex-wrap gap-1.5">
    {Object.entries(t).map(([k, n]) => (
      <Status key={k} value={k} count={fmtN(n)} />
    ))}
  </div>
);
const Code = ({ of }: { of: string | null }) => <span className="font-mono text-xs">{of ? supplyCode(of) : '—'}</span>;

interface ReminderRow {
  id: string;
  projectCode: string;
  countryCode: string;
  attempt: number;
  dueAt: string;
  status: string;
  reason: string | null;
  doneAt: string | null;
}

export function RemindersView() {
  const q = useQuery({
    queryKey: ['execution', 'reminders'],
    queryFn: () => api<{ totals: Record<string, number>; items: ReminderRow[] }>('/execution/reminders'),
  });
  return (
    <>
      <PageHeader
        title="Reminders"
        description="Mails to people who were invited and have not opened the survey. Opening it cancels their reminders."
      />
      <Card>
        <CardHeader
          title="Reminders"
          description="Times come from each project's policy."
          action={q.data && <Totals t={q.data.totals} />}
        />
        {q.error ? (
          <ErrorState error={q.error} />
        ) : !q.data ? (
          <Loading />
        ) : !q.data.items.length ? (
          <Empty title="No reminders yet">
            They are planned when invitations are sent under a policy with reminder times.
          </Empty>
        ) : (
          <DataTable
            id="reminders"
            label="Reminders"
            rows={q.data.items}
            rowKey={(r) => r.id}
            search={(r) => `${supplyCode(r.projectCode)} ${countryName(r.countryCode)} ${statusLabel(r.status)}`}
            searchLabel="Search project or country"
            columns={[
              { key: 'project', head: 'Project', sort: (r) => r.projectCode, cell: (r) => <Code of={r.projectCode} /> },
              {
                key: 'country',
                head: 'Country',
                sort: (r) => countryName(r.countryCode),
                cell: (r) => (
                  <span className="inline-flex items-center gap-2">
                    <Flag code={r.countryCode} className="w-5" /> {countryName(r.countryCode)}
                  </span>
                ),
              },
              { key: 'nth', head: 'Reminder', sort: (r) => r.attempt, cell: (r) => `Number ${r.attempt}` },
              {
                key: 'due',
                head: 'Due',
                sort: (r) => r.dueAt,
                cell: (r) => <span className="text-muted">{when(r.dueAt)}</span>,
              },
              { key: 'status', head: 'Status', sort: (r) => r.status, cell: (r) => <Status value={r.status} /> },
              {
                key: 'why',
                head: 'Why',
                wide: true,
                optional: true,
                cell: (r) => <span className="text-muted">{words(r.reason)}</span>,
              },
            ]}
          />
        )}
      </Card>
    </>
  );
}

export function ScheduleView() {
  const b = useQuery({
    queryKey: ['execution', 'batches'],
    queryFn: () => api<{ items: BatchRow[] }>('/execution/batches'),
  });
  const ov = useQuery({ queryKey: ['execution', 'overview'], queryFn: () => api<Overview>('/execution/overview') });
  const { actions, dialog } = useBatchActions();
  const upcoming =
    b.data?.items.filter((x) => x.status === 'approved' || x.status === 'proposed' || x.status === 'sending') ?? [];
  return (
    <>
      <PageHeader
        title="Schedule"
        description="What goes out next and when. Approved batches leave by themselves, outside quiet hours."
      />
      <div className="space-y-4">
        <Card>
          <CardHeader title="Upcoming and waiting" />
          {b.error ? (
            <ErrorState error={b.error} />
          ) : !b.data ? (
            <Loading />
          ) : upcoming.length ? (
            <CardBody>
              <BatchesTable rows={upcoming} showProject actions={actions} />
            </CardBody>
          ) : (
            <Empty title="Nothing scheduled" />
          )}
        </Card>
        <Card>
          <CardHeader
            title="Project calendars"
            description="Quiet hours, review interval and daily maximum per project, in its own time zone."
          />
          {!ov.data ? (
            <Loading />
          ) : !ov.data.projects.length ? (
            <Empty title="No project has an execution policy yet" />
          ) : (
            <DataTable
              id="calendars"
              label="Project calendars"
              rows={ov.data.projects}
              rowKey={(p) => p.projectId}
              columns={[
                {
                  key: 'project',
                  head: 'Project',
                  wide: true,
                  sort: (p) => p.name,
                  cell: (p) => (
                    <>
                      <span className="block font-semibold">{p.name}</span>
                      <Code of={p.projectCode} />
                    </>
                  ),
                },
                { key: 'mode', head: 'Who sends', sort: (p) => p.mode, cell: (p) => words(p.mode) },
                {
                  key: 'quiet',
                  head: 'Quiet hours',
                  cell: (p) => (
                    <>
                      {p.quietStartHour === p.quietEndHour
                        ? 'None'
                        : `${hh(p.quietStartHour)} to ${hh(p.quietEndHour)}`}{' '}
                      <span className="text-xs text-muted">{p.timezone}</span>
                    </>
                  ),
                },
                {
                  key: 'max',
                  head: 'Most in a day',
                  right: true,
                  sort: (p) => p.dailyMax,
                  cell: (p) => fmtN(p.dailyMax),
                },
                {
                  key: 'every',
                  head: 'Checked every',
                  right: true,
                  optional: true,
                  cell: (p) => `${p.reviewIntervalMinutes} min`,
                },
                {
                  key: 'last',
                  head: 'Last check',
                  optional: true,
                  cell: (p) => <span className="text-muted">{when(p.lastReviewAt)}</span>,
                },
              ]}
            />
          )}
        </Card>
      </div>
      {dialog}
    </>
  );
}

interface RouterRow {
  id: string;
  projectCode: string | null;
  kind: string;
  reason: string | null;
  at: string;
}

export function RouterView() {
  const q = useQuery({
    queryKey: ['execution', 'router'],
    queryFn: () =>
      api<{ since: string; totals: Record<string, number>; items: RouterRow[] }>('/execution/router-events'),
  });
  return (
    <>
      <PageHeader
        title="Survey links"
        description="Every participation link points here. The token in it is opaque and signed; people go to the entry link a person approved for their market, with the token as the survey's [UID]. Link scanners and mail gateways are counted apart and never as clicks."
      />
      <Card>
        <CardHeader title="Last 7 days" action={q.data && <Totals t={q.data.totals} />} />
        {q.error ? (
          <ErrorState error={q.error} />
        ) : !q.data ? (
          <Loading />
        ) : !q.data.items.length ? (
          <Empty title="No link visits yet" />
        ) : (
          <DataTable
            id="link-visits"
            label="Visits to survey links"
            rows={q.data.items}
            rowKey={(e) => e.id}
            columns={[
              { key: 'what', head: 'What happened', sort: (e) => e.kind, cell: (e) => <Status value={e.kind} /> },
              { key: 'project', head: 'Project', sort: (e) => e.projectCode, cell: (e) => <Code of={e.projectCode} /> },
              {
                key: 'detail',
                head: 'Detail',
                wide: true,
                cell: (e) => <span className="text-muted">{words(e.reason)}</span>,
              },
              {
                key: 'when',
                head: 'When',
                sort: (e) => e.at,
                cell: (e) => <span className="whitespace-nowrap text-muted">{when(e.at)}</span>,
              },
            ]}
          />
        )}
      </Card>
    </>
  );
}
