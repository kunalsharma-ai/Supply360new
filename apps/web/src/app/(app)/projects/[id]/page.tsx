'use client';
import { type LifecycleAction, supplyCode } from '@s360/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  CheckCircle2,
  Copy,
  CopyPlus,
  BookmarkPlus,
  Link2,
  OctagonX,
  Pause,
  Play,
  Rocket,
} from 'lucide-react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { toast } from 'sonner';
import { InvitedPeople } from '@/components/execution/invited-people';
import { RequestCard, useSampleRequests } from '@/components/marketplace/sample-requests-view';
import { BriefCard, ChecksCard } from '@/components/projects/brief';
import { FlowCard } from '@/components/projects/flow';
import { errMsg, QuickDialog } from '@/components/quick/quick-dialog';
import { PageHeader } from '@/components/page-header';
import { CopySetupDialog, SaveTemplateDialog } from '@/components/setup/copy-setup';
import { SyntheticQaCard } from '@/components/synthetic-qa-card';
import { useCan } from '@/components/session';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { Dialog } from '@/components/ui/dialog';
import { Input, Label } from '@/components/ui/input';
import { ErrorState, Loading, NoPermission } from '@/components/ui/states';
import { api } from '@/lib/api';
import {
  ACTION_LABELS,
  countryName,
  fmtTime,
  lifecycleLabel,
  lifecycleTone,
  sourceTone,
  type Market,
  type ProjectDetail,
} from '@/lib/ingestion';

const ICONS: Record<LifecycleAction, typeof Play> = {
  mark_ready: CheckCircle2,
  launch: Rocket,
  pause: Pause,
  resume: Play,
  close: OctagonX,
};

/** What an action does to members who were already invited. */
const MEMBER_EFFECT: Partial<Record<LifecycleAction, string>> = {
  pause:
    'Members already invited: the survey goes off their Surveys page and waiting mails are kept back until you resume.',
  resume: 'The survey comes back on the Surveys page of members still held for it, and waiting mails go.',
  close:
    'This can’t be undone. The survey is taken off every member’s Surveys page and waiting mails are dropped. The project and its completes stay on record, and members who finished still get their points once the client approves.',
};
const MEMBER_STATE = {
  open: 'Shown to invited members',
  hold: 'On hold: off the Surveys page, waiting mails kept back',
  closed: 'Closed: off the Surveys page, waiting mails dropped',
};

export default function ProjectPage() {
  const { id } = useParams<{ id: string }>();
  const canRead = useCan('projects.read');
  const canManage = useCan('projects.manage');
  const qc = useQueryClient();
  const [acting, setActing] = useState<LifecycleAction | null>(null);
  const [launching, setLaunching] = useState(false);
  const [linking, setLinking] = useState<Market | null>(null);
  const [copying, setCopying] = useState(false);
  const [saving, setSaving] = useState(false);

  const p = useQuery({
    queryKey: ['project', id],
    queryFn: () => api<ProjectDetail>(`/projects/${id}`),
    enabled: canRead,
  });
  const versions = useQuery({
    queryKey: ['project', id, 'versions'],
    queryFn: () => api<{ items: { version: number; via: string; receivedAt: string }[] }>(`/projects/${id}/versions`),
    enabled: canRead,
  });
  const requests = useSampleRequests(canRead, id);
  const refresh = () => {
    for (const k of ['sample-requests', 'execution', 'projects']) void qc.invalidateQueries({ queryKey: [k] });
    return qc.invalidateQueries({ queryKey: ['project', id] });
  };

  const move = useMutation({
    mutationFn: (b: { action: LifecycleAction; reason: string }) =>
      api(`/projects/${id}/lifecycle`, { method: 'POST', body: b }),
    onSuccess: (_d, v) => {
      setActing(null);
      toast.success(`${ACTION_LABELS[v.action]}: done`);
      void refresh();
    },
    onError: (e) => toast.error(errMsg(e)),
  });
  const approve = useMutation({
    mutationFn: (b: { cc: string; entryUrl: string }) =>
      api(`/projects/${id}/markets/${b.cc}/entry-link`, { method: 'PUT', body: { entryUrl: b.entryUrl } }),
    onSuccess: () => {
      setLinking(null);
      toast.success('Entry link saved');
      void refresh();
    },
    onError: (e) => toast.error(errMsg(e)),
  });

  if (!canRead) return <NoPermission permission="projects.read" />;
  if (p.isLoading) return <Loading />;
  if (p.error || !p.data) return <ErrorState error={p.error} />;
  const d = p.data;

  const onAct = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    move.mutate({ action: acting!, reason: String(new FormData(e.currentTarget).get('reason')) });
  };
  const onLink = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    approve.mutate({ cc: linking!.countryCode, entryUrl: String(new FormData(e.currentTarget).get('entryUrl')) });
  };
  const copy = (text: string) => void navigator.clipboard.writeText(text).then(() => toast.success('Copied'));

  return (
    <>
      <Link href="/projects" className="mb-3 inline-flex items-center gap-1 text-xs text-muted hover:text-text">
        <ArrowLeft className="size-3.5" /> All projects
      </Link>
      <PageHeader
        eyebrow={
          <div className="flex flex-wrap items-center gap-1.5">
            {d.sourceMode === 'fixture' && <Badge tone="demo">FIXTURE data</Badge>}
            <Badge tone={sourceTone(d.sourceStatus)}>SampTrek {d.sourceStatus}</Badge>
            <Badge tone={lifecycleTone(d.lifecycle)}>{lifecycleLabel(d.lifecycle)}</Badge>
            {d.lifecycle === 'live' && (
              <Badge tone={d.dispatchAllowed ? 'success' : 'neutral'}>
                {d.dispatchAllowed ? 'Sending allowed' : 'Sending stopped'}
              </Badge>
            )}
          </div>
        }
        title={d.name}
        description={
          <>
            <span className="font-mono">{supplyCode(d.projectCode)}</span> · {d.projectCode} in SampTrek
          </>
        }
      />

      <FlowCard
        d={d}
        onLaunch={() => setLaunching(true)}
        onResume={d.actions.some((a) => a.action === 'resume' && a.allowed) ? () => setActing('resume') : undefined}
      />

      <div role="toolbar" aria-label="Project actions" className="mb-6 flex flex-wrap gap-2">
        {d.actions
          // Only what can be done now. Getting ready is part of Launch, which has its own card below.
          .filter((a) => a.action !== 'mark_ready' && a.action !== 'launch')
          .filter((a) => a.action !== 'resume' && a.allowed)
          .map((a) => {
            const Icon = ICONS[a.action];
            return (
              <Button
                key={a.action}
                variant={a.action === 'close' ? 'danger' : 'secondary'}
                size="sm"
                disabled={!a.allowed}
                title={a.reason ?? undefined}
                onClick={() => setActing(a.action)}
              >
                <Icon /> {ACTION_LABELS[a.action]}
              </Button>
            );
          })}
        <span className="mx-1 hidden w-px bg-border sm:block" aria-hidden />
        <Button
          size="sm"
          onClick={() => setCopying(true)}
          title="Copy policy, reminders, allocation and cell criteria from another project or a template"
        >
          <CopyPlus /> Copy setup
        </Button>
        {canManage && (
          <Button size="sm" variant="secondary" onClick={() => setSaving(true)}>
            <BookmarkPlus /> Save as template
          </Button>
        )}
      </div>
      <CopySetupDialog open={copying} onOpenChange={setCopying} projectId={id} projectCode={d.projectCode} />
      <SaveTemplateDialog open={saving} onOpenChange={setSaving} projectId={id} />
      {d.members && (
        <p role="status" className="mb-6 text-sm text-muted">
          <span className="font-medium text-text">Invited members: </span>
          {d.members.state === d.members.wanted
            ? `${MEMBER_STATE[d.members.wanted]}${d.members.name ? ` as “${d.members.name}”` : ''}.`
            : d.members.error
              ? `MADP has not taken the last change yet (${d.members.error}). Supply360 keeps trying.`
              : 'Telling MADP about the last change; this takes about a minute.'}
        </p>
      )}
      {!d.launch && (
        <div className="mb-6 empty:hidden">
          <InvitedPeople projectId={id} />
        </div>
      )}
      <div className="grid items-start gap-6 lg:grid-cols-3">
        <div className="min-w-0 space-y-6 lg:col-span-2">
          <BriefCard d={d} />
          <Card>
            <CardHeader title="Countries" description="What is needed in each country, and Supply360's share." />
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border text-left text-xs text-muted">
                    <th className="px-5 py-3 font-medium">Country</th>
                    <th className="px-3 py-3 font-medium">Who</th>
                    <th className="px-3 py-3 font-medium">Survey</th>
                    <th className="px-3 py-3 text-right font-medium">Completes</th>
                    <th className="px-5 py-3 font-medium">Entry link</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {d.markets.map((m) => (
                    <tr key={m.countryCode}>
                      <td className="px-5 py-3">
                        <p className="font-medium">{countryName(m.countryCode)}</p>
                        <p className="mt-0.5 flex items-center gap-1.5 text-xs text-muted">
                          <span className="font-mono whitespace-nowrap">
                            {m.countryCode}
                            {m.language ? ` · ${m.language}` : ''}
                          </span>
                          <Badge tone={sourceTone(m.sourceStatus)}>{m.sourceStatus}</Badge>
                        </p>
                      </td>
                      <td className="max-w-56 px-3 py-3">{m.targetGroup ?? <span className="text-muted">—</span>}</td>
                      <td className="px-3 py-3 text-xs whitespace-nowrap tabular-nums">
                        {m.loiMinutes ?? '—'} min · {m.irPercent ?? '—'}% qualify
                      </td>
                      <td className="px-3 py-3 text-right tabular-nums">
                        {m.isSupply360Vendor ? (
                          <>
                            {m.vendorCompletes ?? 0} <span className="text-muted">/ {m.vendorTarget ?? 0}</span>
                          </>
                        ) : (
                          <span className="text-xs text-muted">Not a vendor</span>
                        )}
                      </td>
                      <td className="px-5 py-3 text-xs whitespace-nowrap">
                        {m.entryUrl ? (
                          <span className="inline-flex items-center gap-1 text-success" title={m.entryUrl}>
                            <CheckCircle2 className="size-3.5" />
                            {m.entryFrom === 'samptrek' ? 'From SampTrek' : 'Added'}
                          </span>
                        ) : m.isSupply360Vendor ? (
                          <span className="text-muted">Paste it when you launch</span>
                        ) : (
                          <span className="text-muted">—</span>
                        )}
                        {canManage && m.isSupply360Vendor && m.entryFrom === 'person' && (
                          <Button size="sm" variant="secondary" className="ml-2" onClick={() => setLinking(m)}>
                            <Link2 /> Change
                          </Button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </div>

        <div className="min-w-0 space-y-6">
          <SyntheticQaCard projectId={id} />
        </div>

        {(requests.data?.data.length ?? 0) > 0 && (
          <details className="min-w-0 lg:col-span-3">
            <summary className="cursor-pointer rounded-md px-1 text-sm font-medium text-muted hover:text-text">
              Sample request from SampTrek&apos;s Marketplace: {requests.data!.data.map((r) => r.code).join(', ')}
            </summary>
            <div className="mt-4 space-y-4">
              {requests.data!.data.map((r) => (
                // Read only here: the next step above has the button.
                <RequestCard key={r.id} r={r} canApply={false} />
              ))}
            </div>
          </details>
        )}

        <details className="min-w-0 lg:col-span-3">
          <summary className="cursor-pointer rounded-md px-1 text-sm font-medium text-muted hover:text-text">
            Technical details: launch checks, redirect URLs and versions
          </summary>
          <div className="mt-4 grid grid-cols-1 items-start gap-6 lg:grid-cols-3">
            <ChecksCard d={d} />
            <Card className="lg:col-span-2">
              <CardHeader
                title="Redirect URLs for SampTrek"
                description="Paste these into Supply360's vendor redirect settings in SampTrek. Arrivals are recorded as unverified until the signed callback confirms them (Phase 5)."
              />
              <ul className="divide-y divide-border">
                {d.redirects.map((r) => (
                  <li key={r.status} className="flex items-center gap-3 px-5 py-2.5">
                    <span className="w-36 shrink-0 font-mono text-xs">{r.status}</span>
                    <code className="min-w-0 flex-1 truncate font-mono text-xs text-muted" title={r.url}>
                      {r.url}
                    </code>
                    <span className="w-16 shrink-0 text-right text-xs text-muted tabular-nums">{r.hits} hits</span>
                    <Button size="icon" variant="ghost" aria-label={`Copy ${r.status} URL`} onClick={() => copy(r.url)}>
                      <Copy />
                    </Button>
                  </li>
                ))}
              </ul>
            </Card>

            <Card>
              <CardHeader
                title="Versions"
                description="A new version is kept each time the content changes at SampTrek."
              />
              <CardBody className="pt-3">
                {versions.data?.items.length ? (
                  <ol className="space-y-2 text-sm">
                    {versions.data.items.map((v) => (
                      <li key={v.version} className="flex items-center justify-between gap-2">
                        <span className="font-medium">Version {v.version}</span>
                        <span className="text-xs text-muted">
                          {v.via} · {fmtTime(v.receivedAt)}
                        </span>
                      </li>
                    ))}
                  </ol>
                ) : (
                  <Loading />
                )}
              </CardBody>
            </Card>
          </div>
        </details>
      </div>

      {launching && (
        <QuickDialog
          projectId={id}
          projectName={d.name}
          launch
          missingLinks={d.launch?.missingLinks}
          onClose={() => setLaunching(false)}
          onDone={() => {
            void refresh();
            void qc.invalidateQueries({ queryKey: ['quotas', id] });
            void qc.invalidateQueries({ queryKey: ['quick-setup', id] });
          }}
        />
      )}

      <Dialog
        open={!!acting}
        onOpenChange={(o) => !o && setActing(null)}
        title={acting ? `${ACTION_LABELS[acting]} ${supplyCode(d.projectCode)}` : ''}
        description="Every change is written to the audit log with your reason."
      >
        <form onSubmit={onAct} className="space-y-4">
          {acting && MEMBER_EFFECT[acting] && <p className="text-sm">{MEMBER_EFFECT[acting]}</p>}
          <div>
            <Label htmlFor="reason">Reason</Label>
            <Input id="reason" name="reason" required minLength={3} maxLength={500} autoFocus />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => setActing(null)}>
              Cancel
            </Button>
            <Button type="submit" variant={acting === 'close' ? 'danger' : 'primary'} disabled={move.isPending}>
              {acting ? ACTION_LABELS[acting] : ''}
            </Button>
          </div>
        </form>
      </Dialog>

      <Dialog
        open={!!linking}
        onOpenChange={(o) => !o && setLinking(null)}
        title={`Entry link for ${linking?.countryCode ?? ''}`}
        description="Paste the live link SampTrek gave Supply360 for this country. Supply360 fills [UID] with its own reference for each person."
      >
        <form onSubmit={onLink} className="space-y-4">
          <div>
            <Label htmlFor="entryUrl">Live entry link</Label>
            <Input
              id="entryUrl"
              name="entryUrl"
              type="url"
              required
              defaultValue={linking?.entryUrl ?? ''}
              placeholder="https://samptrek.example/s/Ab12Cd34?uid=[UID]"
              autoFocus
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => setLinking(null)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" disabled={approve.isPending}>
              Save link
            </Button>
          </div>
        </form>
      </Dialog>
    </>
  );
}
