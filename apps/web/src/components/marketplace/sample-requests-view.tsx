'use client';
import { type MarketplaceSettings, type SampleRequestState, type StepMode, supplyCode } from '@s360/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Bot, Check, Hand, Layers, Link2, Sparkles, TriangleAlert } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { toast } from 'sonner';
import { PageHeader } from '@/components/page-header';
import { useCan, useHas } from '@/components/session';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { Select } from '@/components/ui/input';
import { Empty, ErrorState, Loading, NoPermission } from '@/components/ui/states';
import { fmtTime } from '@/lib/ingestion';
import { api, ApiError } from '@/lib/api';
import { cn } from '@/lib/cn';

interface Wave {
  wave: number;
  released: boolean;
  applied: boolean;
  releasedAt: string | null;
  markets: { countryCode: string; completes: number }[];
}
interface Match {
  madpKey: string;
  values: Record<string, string[]>;
  matchedBy?: string;
}
export interface SampleRequest {
  id: string;
  code: string;
  state: SampleRequestState;
  stateLabel: string;
  blockers: string[];
  blocked: string | null;
  launchType: 'full' | 'soft' | 'batch';
  audience: { key: string; segment: string; name: string };
  attributes: { panel: string; key: string; name: string; values: string[]; matched: boolean; match: Match | null }[];
  markets: { countryCode: string; completes: number; released: number; cpi: number | null; currency: string | null }[];
  plan: Wave[];
  released: number;
  applied: number;
  appliedBy: string | null;
  appliedAt: string | null;
  project: { id: string; projectCode: string; name: string; lifecycle: string } | null;
  sourceProjectCode: string;
}
interface Attr {
  panel: string;
  key: string;
  name: string;
  values: string[];
  requests: string[];
  match: Match | null;
  complete: boolean;
  suggestion: Match | null;
}
/** What the last sync of each SampTrek connection said about sample requests. */
interface SourceState {
  id: string;
  name: string;
  mode: 'fixture' | 'live';
  lastSyncAt: string | null;
  ok: boolean | null;
  sampleRequests: number | null;
  notes: string[];
  errors: number;
}
interface Madp {
  key: string;
  label: string;
  values: string[];
  options: { value: string; label: string }[];
}

const TONE: Record<SampleRequestState, 'neutral' | 'accent' | 'success' | 'warning' | 'danger'> = {
  waiting_project: 'neutral',
  needs_vendor: 'warning',
  needs_matching: 'warning',
  ready: 'accent',
  applied: 'success',
  new_batch: 'accent',
  stopped: 'danger',
  completed: 'neutral',
};
const TYPE: Record<SampleRequest['launchType'], string> = {
  full: 'Full launch',
  soft: 'Soft launch',
  batch: 'Batch launch',
};
const errText = (e: unknown) => (e instanceof ApiError ? e.message : 'Something went wrong');
const n = (v: number) => v.toLocaleString('en-US');

/**
 * Says why sample requests may be missing: a note from the last sync (no marketplace:read, an old SampTrek), a failed
 * sync (requests are read only after a clean one), no sync yet, or read fine with nothing launched at SampTrek yet.
 */
function SourceNotes({ sources }: { sources: SourceState[] }) {
  if (!sources.length)
    return (
      <p className="rounded-md border border-amber-500/40 bg-amber-400/20 px-3 py-2 text-sm text-warning">
        No SampTrek connection is on. Add or turn one on in{' '}
        <Link className="underline underline-offset-2" href="/integrations/samptrek">
          Samptrek Integration
        </Link>
        .
      </p>
    );
  return (
    <div className="space-y-2">
      {sources.map((c) => {
        const problem = c.notes.length > 0 || c.ok === false || !c.lastSyncAt;
        const when = c.lastSyncAt ? fmtTime(c.lastSyncAt) : null;
        return (
          <div
            key={c.id}
            className={cn(
              'flex items-start gap-2 rounded-md border px-3 py-2 text-sm',
              problem ? 'border-amber-500/40 bg-amber-400/20 text-warning' : 'border-border text-muted',
            )}
          >
            {problem ? (
              <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
            ) : (
              <Check className="mt-0.5 size-4 shrink-0" aria-hidden />
            )}
            <div>
              <span className="font-medium">{c.name}: </span>
              {!when
                ? 'not synced yet.'
                : c.ok === false
                  ? `the last sync (${when}) had ${c.errors} problem${c.errors === 1 ? '' : 's'}, so sample requests were not read. `
                  : c.notes.length
                    ? c.notes.join(' ')
                    : c.sampleRequests === null
                      ? `last synced ${when}.`
                      : `last sync ${when} read ${c.sampleRequests} new or changed sample request${c.sampleRequests === 1 ? '' : 's'} from SampTrek.`}{' '}
              {problem && (
                <Link className="underline underline-offset-2" href="/integrations/samptrek">
                  Open Samptrek Integration
                </Link>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}

function ModeCard({
  title,
  value,
  onChange,
  disabled,
  auto,
  manual,
}: {
  title: string;
  value: StepMode;
  onChange: (v: StepMode) => void;
  disabled: boolean;
  auto: string;
  manual: string;
}) {
  return (
    <Card className="p-4">
      <div className="text-sm font-semibold">{title}</div>
      <div className="mt-3 grid grid-cols-2 gap-2" role="radiogroup" aria-label={title}>
        {(
          [
            ['auto', 'By itself', auto, Bot],
            ['manual', 'Ask me', manual, Hand],
          ] as const
        ).map(([k, label, text, Icon]) => (
          <button
            key={k}
            role="radio"
            aria-checked={value === k}
            disabled={disabled}
            onClick={() => onChange(k)}
            className={cn(
              'rounded-xl border-2 p-3 text-left transition-all disabled:opacity-60',
              value === k
                ? 'border-accent bg-accent/10 shadow-glow'
                : 'border-border bg-surface hover:-translate-y-0.5 hover:border-accent/40',
            )}
          >
            <div className="flex items-center gap-2 text-sm font-semibold">
              <Icon className="size-4" aria-hidden /> {label}
            </div>
            <p className="mt-1 text-xs text-muted">{text}</p>
          </button>
        ))}
      </div>
    </Card>
  );
}

/** The batches exactly as planned at SampTrek: released or not, and whether Samp360 DIY has put them on the project. */
function Batches({ r }: { r: SampleRequest }) {
  const label = (w: Wave) =>
    r.launchType === 'soft'
      ? w.wave === 1
        ? 'Soft part'
        : 'The rest'
      : r.launchType === 'full'
        ? 'Everything'
        : `Batch ${w.wave}`;
  return (
    <ol className="flex flex-wrap gap-2" aria-label="Batches">
      {r.plan.map((w) => (
        <li
          key={w.wave}
          className={cn(
            'min-w-28 rounded-xl px-3 py-2 text-xs',
            w.applied
              ? 'bg-accent text-accent-contrast'
              : w.released
                ? 'border-2 border-accent bg-accent/10'
                : 'border border-dashed border-border bg-surface-2 text-muted',
          )}
        >
          <div className="font-semibold">{label(w)}</div>
          <div className="tabular-nums">{w.markets.map((m) => `${m.countryCode} ${n(m.completes)}`).join(' · ')}</div>
          <div className="mt-0.5 opacity-80">
            {w.applied ? 'On the project' : w.released ? 'Released, to apply' : 'Planned'}
          </div>
        </li>
      ))}
    </ol>
  );
}

export function RequestCard({ r, canApply }: { r: SampleRequest; canApply: boolean }) {
  const qc = useQueryClient();
  const apply = useMutation({
    mutationFn: () => api(`/sample-requests/${r.id}/apply`, { method: 'POST', body: {} }),
    onSuccess: () => {
      toast.success(`${r.code} applied to ${r.project ? supplyCode(r.project.projectCode) : 'the project'}`);
      void qc.invalidateQueries({ queryKey: ['sample-requests'] });
      void qc.invalidateQueries({ queryKey: ['project'] });
      void qc.invalidateQueries({ queryKey: ['execution'] });
    },
    onError: (e) => toast.error(errText(e)),
  });
  const total = r.markets.reduce((a, m) => a + m.completes, 0);
  const released = r.markets.reduce((a, m) => a + m.released, 0);
  return (
    <Card className="overflow-hidden">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border px-5 py-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-base font-semibold">{r.code}</h2>
            <Badge tone={TONE[r.state]}>{r.stateLabel}</Badge>
          </div>
          <p className="mt-1 text-xs text-muted">
            {TYPE[r.launchType]} · {r.audience.name} ·{' '}
            {r.project ? (
              <Link className="text-accent underline-offset-2 hover:underline" href={`/projects/${r.project.id}`}>
                {supplyCode(r.project.projectCode)} {r.project.name}
              </Link>
            ) : (
              `project ${supplyCode(r.sourceProjectCode)} (not imported yet)`
            )}
          </p>
        </div>
        <div className="text-right text-xs text-muted">
          <div className="text-lg font-semibold text-text tabular-nums">
            {n(released)} / {n(total)}
          </div>
          released at SampTrek
        </div>
      </div>
      <CardBody className="space-y-4">
        <Batches r={r} />
        <div className="flex flex-wrap gap-2">
          {r.attributes.map((a) => (
            <span
              key={`${a.panel}/${a.key}`}
              className={cn(
                'inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs',
                a.matched ? 'bg-success/15 text-success' : 'bg-amber-400/20 text-warning',
              )}
              title={a.match ? `MADP ${a.match.madpKey}` : 'Not matched with MADP yet'}
            >
              {a.matched ? <Check className="size-3" aria-hidden /> : <Link2 className="size-3" aria-hidden />}
              {a.name}: {a.values.join(', ')}
              {a.match?.matchedBy === 'auto' && <Sparkles className="size-3" aria-label="matched automatically" />}
            </span>
          ))}
        </div>
        <div className="dt dt-scroll rounded-xl border border-border">
          <table role="table" className="w-full text-sm">
            <thead role="rowgroup">
              <tr role="row" className="text-left text-xs text-muted">
                <th role="columnheader" className="py-1">
                  Market
                </th>
                <th role="columnheader">Completes</th>
                <th role="columnheader">Released</th>
                <th role="columnheader">CPI</th>
              </tr>
            </thead>
            <tbody role="rowgroup">
              {r.markets.map((m) => (
                <tr role="row" key={m.countryCode} className="border-t border-border">
                  <td role="cell" data-head="Market" className="py-1.5 font-medium">
                    {m.countryCode}
                  </td>
                  <td role="cell" data-head="Completes" className="tabular-nums">
                    {n(m.completes)}
                  </td>
                  <td role="cell" data-head="Released" className="tabular-nums">
                    {n(m.released)}
                  </td>
                  <td role="cell" data-head="CPI" className="tabular-nums">
                    {m.cpi != null ? `${m.cpi.toFixed(2)} ${m.currency ?? ''}` : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {(r.blockers.length > 0 || r.blocked) && (
          <ul className="space-y-1 rounded-xl bg-amber-400/20 p-3 text-xs text-warning">
            {[...r.blockers, ...(r.blocked && !r.blockers.includes(r.blocked) ? [r.blocked] : [])].map((b) => (
              <li key={b} className="flex gap-1.5">
                <TriangleAlert className="mt-0.5 size-3.5 shrink-0" aria-hidden /> {b}
              </li>
            ))}
          </ul>
        )}
        <div className="flex flex-wrap items-center gap-3">
          {(r.state === 'ready' || r.state === 'new_batch') && canApply && (
            <Button variant="primary" disabled={apply.isPending} onClick={() => apply.mutate()}>
              <Layers aria-hidden />
              {r.state === 'ready'
                ? 'Apply to the project'
                : `Apply batch ${r.applied + 1}${r.released > r.applied + 1 ? `–${r.released}` : ''}`}
            </Button>
          )}
          {r.appliedAt && (
            <span className="text-xs text-muted">
              Last applied {fmtTime(r.appliedAt)} by {r.appliedBy}. Invitations follow the project&apos;s sending plan.
            </span>
          )}
        </div>
      </CardBody>
    </Card>
  );
}

/** Match one panel attribute: a MADP attribute and, for each panel value, the MADP values it stands for. */
function MatchRow({ a, madp, canEdit }: { a: Attr; madp: Madp[]; canEdit: boolean }) {
  const qc = useQueryClient();
  const start = a.match ?? a.suggestion;
  const [key, setKey] = useState(start?.madpKey ?? '');
  const [values, setValues] = useState<Record<string, string[]>>(start?.values ?? {});
  const m = madp.find((x) => x.key === key);
  const choices = m ? (m.options.length ? m.options : m.values.map((v) => ({ value: v, label: v }))) : [];
  const save = useMutation({
    mutationFn: () =>
      api(`/sample-requests/attributes/${a.panel}/${encodeURIComponent(a.key)}`, {
        method: 'PUT',
        body: { madpKey: key, values: Object.fromEntries(a.values.map((v) => [v, values[v] ?? []])) },
      }),
    onSuccess: () => {
      toast.success(`${a.name} matched`);
      void qc.invalidateQueries({ queryKey: ['sample-requests'] });
    },
    onError: (e) => toast.error(errText(e)),
  });
  const ready = !!key && a.values.every((v) => (values[v]?.length ?? 0) > 0);
  return (
    <tr role="row" className="border-t border-border align-top">
      <td role="cell" data-head="SampTrek attribute" className="py-3 pr-3">
        <div className="font-medium">{a.name}</div>
        <div className="text-xs text-muted">
          {a.panel.toUpperCase()} · {a.requests.join(', ')}
        </div>
        <div className="mt-1">
          {a.complete ? (
            <Badge tone="success">{a.match?.matchedBy === 'auto' ? 'Matched automatically' : 'Matched'}</Badge>
          ) : a.suggestion ? (
            <Badge tone="accent">Same name in MADP</Badge>
          ) : (
            <Badge tone="warning">Needs a person</Badge>
          )}
        </div>
      </td>
      <td role="cell" data-head="MADP attribute" className="py-3 pr-3">
        <Select
          aria-label={`MADP attribute for ${a.name}`}
          value={key}
          disabled={!canEdit}
          onChange={(e) => {
            setKey(e.target.value);
            setValues({});
          }}
        >
          <option value="">Choose a MADP attribute</option>
          {madp.map((x) => (
            <option key={x.key} value={x.key}>
              {x.label}
            </option>
          ))}
        </Select>
      </td>
      <td role="cell" data-head="Answers" className="py-3 pr-3">
        <div className="space-y-1.5">
          {a.values.map((v) => (
            <div key={v} className="flex items-center gap-2 text-xs">
              <span className="w-28 shrink-0 truncate font-medium" title={v}>
                {v}
              </span>
              <Select
                aria-label={`MADP value for ${v}`}
                className="h-8"
                disabled={!canEdit || !m}
                value={values[v]?.[0] ?? ''}
                onChange={(e) => setValues({ ...values, [v]: e.target.value ? [e.target.value] : [] })}
              >
                <option value="">—</option>
                {choices.map((c) => (
                  <option key={c.value} value={c.value}>
                    {c.label}
                  </option>
                ))}
              </Select>
            </div>
          ))}
        </div>
      </td>
      <td role="cell" className="py-3">
        {canEdit && (
          <Button
            size="sm"
            variant={a.complete ? 'secondary' : 'primary'}
            disabled={!ready || save.isPending}
            onClick={() => save.mutate()}
          >
            {a.complete ? 'Save' : a.suggestion && !a.match ? 'Confirm' : 'Match'}
          </Button>
        )}
      </td>
    </tr>
  );
}

interface Matching {
  madpConnected: boolean;
  madp: Madp[];
  attributes: Attr[];
}
interface Listing {
  settings: MarketplaceSettings;
  data: SampleRequest[];
  sources?: SourceState[];
}
/** The Marketplace orders of one project, or of all projects. */
export const useSampleRequests = (enabled: boolean, projectId?: string) =>
  useQuery({
    queryKey: ['sample-requests', 'list', projectId ?? ''],
    queryFn: () => api<Listing>(`/sample-requests${projectId ? `?project=${projectId}` : ''}`),
    enabled: useHas('sample_requests') && enabled,
    refetchInterval: 30_000,
  });
export const useMatching = (enabled: boolean) =>
  useQuery({
    queryKey: ['sample-requests', 'attributes'],
    queryFn: () => api<Matching>('/sample-requests/attributes'),
    enabled,
  });

/** SampTrek's attributes beside the MADP ones. With `codes`, only what those requests still need. */
export function MatchTable({ m, codes }: { m: Matching; codes?: string[] }) {
  const canEdit = useCan('quotas.manage') && m.madpConnected;
  const rows = codes
    ? m.attributes.filter((a) => !a.complete && a.requests.some((c) => codes.includes(c)))
    : m.attributes;
  return (
    <div className="dt dt-scroll rounded-xl border border-border" tabIndex={0}>
      <table role="table" className="w-full text-sm">
        <thead role="rowgroup">
          <tr role="row" className="text-left text-xs text-muted">
            <th role="columnheader" className="pb-2">
              SampTrek attribute
            </th>
            <th role="columnheader" className="pb-2">
              MADP attribute
            </th>
            <th role="columnheader" className="pb-2">
              Answers
            </th>
            <th role="columnheader" className="pb-2">
              <span className="sr-only">Save</span>
            </th>
          </tr>
        </thead>
        <tbody role="rowgroup">
          {rows.map((a) => (
            <MatchRow
              key={`${a.panel}/${a.key}/${a.match?.madpKey ?? a.suggestion?.madpKey ?? ''}`}
              a={a}
              madp={m.madp}
              canEdit={canEdit}
            />
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function SampleRequestsView() {
  const canRead = useCan('projects.read');
  const canMatch = useCan('quotas.manage');
  const canAllocate = useCan('allocation.manage');
  const canApply = canMatch && canAllocate;
  const canSettings = useCan('settings.manage');
  const qc = useQueryClient();
  const list = useSampleRequests(canRead);
  const attrs = useMatching(canRead);
  const settings = useMutation({
    mutationFn: (s: MarketplaceSettings) => api('/sample-requests/settings', { method: 'PUT', body: s }),
    onSuccess: () => {
      toast.success('Saved');
      void qc.invalidateQueries({ queryKey: ['sample-requests'] });
    },
    onError: (e) => toast.error(errText(e)),
  });
  if (!canRead) return <NoPermission permission="projects.read" />;
  if (list.isLoading) return <Loading />;
  if (list.error) return <ErrorState error={list.error} />;
  const s = list.data!.settings;
  const open = attrs.data?.attributes.filter((a) => !a.complete).length ?? 0;
  return (
    <div className="space-y-6">
      <PageHeader
        title="Sample requests"
        description="Audiences ordered in SampTrek's Marketplace, over all projects. You don't need this page to run a project: its own page shows its request and the next step. Here you choose what Samp360 DIY does by itself."
      />
      <div className="grid gap-4 md:grid-cols-3">
        <ModeCard
          title="Matching attributes with MADP"
          value={s.matching}
          disabled={!canSettings || settings.isPending}
          onChange={(v) => settings.mutate({ ...s, matching: v })}
          auto="Same name and same answers are matched at once. Anything else waits for a person."
          manual="A person confirms every match. Same-name ones are offered ready to confirm."
        />
        <ModeCard
          title="Applying requests and batches"
          value={s.apply}
          disabled={!canSettings || settings.isPending}
          onChange={(v) => settings.mutate({ ...s, apply: v })}
          auto="Each new request and each released batch goes on the project by itself once everything is matched."
          manual="A person presses Apply for the request and for each new batch."
        />
        <ModeCard
          title="Launching the project"
          value={s.launch}
          disabled={!canSettings || settings.isPending}
          onChange={(v) => settings.mutate({ ...s, launch: v })}
          auto="Once applied and SampTrek's live link is in, the project holds people in MADP and goes live by itself. What still stands in the way shows on the request."
          manual="A person presses Launch on the project."
        />
      </div>

      <SourceNotes sources={list.data!.sources ?? []} />

      {list.data!.data.length === 0 ? (
        <Empty title="No sample requests yet">
          They arrive with the SampTrek sync once a project is launched from SampTrek&apos;s Marketplace. The SampTrek
          key needs the marketplace:read permission.
        </Empty>
      ) : (
        <div className="space-y-4">
          {list.data!.data.map((r) => (
            <RequestCard key={r.id} r={r} canApply={canApply} />
          ))}
        </div>
      )}

      {attrs.data && attrs.data.attributes.length > 0 && (
        <Card>
          <CardHeader
            title={`Match attributes with MADP${open ? ` · ${open} to do` : ''}`}
            description={
              attrs.data.madpConnected
                ? "SampTrek's panel attributes and answers, and the MADP attribute each one stands for. Special-category data is never matched."
                : 'Connect MADP first (Integrations, MADP).'
            }
          />
          <CardBody>
            <MatchTable m={attrs.data} />
          </CardBody>
        </Card>
      )}
    </div>
  );
}
