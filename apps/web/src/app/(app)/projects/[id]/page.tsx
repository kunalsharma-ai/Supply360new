'use client';
import { type LifecycleAction, supplyCode } from '@s360/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { BookmarkPlus, CheckCircle2, Copy, CopyPlus, Ellipsis, Link2, OctagonX, Pause } from 'lucide-react';
import dynamic from 'next/dynamic';
import { useParams } from 'next/navigation';
import { DropdownMenu } from 'radix-ui';
import { useState, type FormEvent } from 'react';
import { toast } from 'sonner';
import { InvitedPeople } from '@/components/execution/invited-people';
import { RequestCard, useSampleRequests } from '@/components/marketplace/sample-requests-view';
import { BriefCard, ChecksCard } from '@/components/projects/brief';
import { FlowCard } from '@/components/projects/flow';
import { errMsg } from '@/components/quick/plan';
import { SyntheticQaCard } from '@/components/synthetic-qa-card';
import { useScene } from '@/components/dots/scene';
import { useCan } from '@/components/session';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { Dialog } from '@/components/ui/dialog';
import { Input, Label } from '@/components/ui/input';
import { ErrorState, Loading, NoPermission } from '@/components/ui/states';
import { greetNow } from '@/components/greetings/ask';
import { api } from '@/lib/api';
import { cn } from '@/lib/cn';
import {
  ACTION_LABELS,
  countryName,
  fmtTime,
  sourceName,
  sourceTone,
  type Market,
  type ProjectDetail,
  fmtN,
} from '@/lib/ingestion';

const QuickDialog = dynamic(() => import('@/components/quick/quick-dialog').then((m) => m.QuickDialog), { ssr: false });
const CopySetupDialog = dynamic(() => import('@/components/setup/copy-setup').then((m) => m.CopySetupDialog), {
  ssr: false,
});
const SaveTemplateDialog = dynamic(() => import('@/components/setup/copy-setup').then((m) => m.SaveTemplateDialog), {
  ssr: false,
});

const MENU_ITEM =
  'flex cursor-pointer items-start gap-3 rounded-lg px-3 py-2.5 text-sm font-semibold outline-none data-[highlighted]:bg-surface-2';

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
      if (v.action === 'launch' || v.action === 'close') greetNow();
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

  const { vendorCompletes: done = 0, vendorTarget: target = 0 } = p.data ?? {};
  useScene(
    p.data && target
      ? [
          {
            text: `${Math.min(100, Math.round(((done ?? 0) / target) * 100))}%`,
            say: `${fmtN(done ?? 0)} of ${fmtN(target)} completes.`,
          },
          { module: 'execution', say: p.data.name },
        ]
      : null,
  );

  if (!canRead) return <NoPermission permission="projects.read" />;
  if (p.isLoading) return <Loading />;
  if (p.error || !p.data) return <ErrorState error={p.error} />;
  const d = p.data;

  const can = (a: LifecycleAction) => d.actions.some((x) => x.action === a && x.allowed);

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
      <FlowCard
        d={d}
        onLaunch={() => setLaunching(true)}
        footer={
          <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
            {d.members && (
              <p role="status" className="min-w-0 flex-1 basis-72 text-sm text-muted">
                <span className="font-medium text-text">Invited members: </span>
                {d.members.state === d.members.wanted
                  ? `${MEMBER_STATE[d.members.wanted]}${d.members.name ? ` as “${d.members.name}”` : ''}.`
                  : d.members.error
                    ? `MADP has not taken the last change yet (${d.members.error}). Samp360 DIY keeps trying.`
                    : 'Telling MADP about the last change; this takes about a minute.'}
              </p>
            )}
            <div role="toolbar" aria-label="Project actions" className="ml-auto flex flex-wrap gap-2">
              {can('pause') && (
                <Button onClick={() => setActing('pause')}>
                  <Pause /> Pause
                </Button>
              )}
              <DropdownMenu.Root modal={false}>
                <DropdownMenu.Trigger asChild>
                  <Button>
                    <Ellipsis /> More
                  </Button>
                </DropdownMenu.Trigger>
                <DropdownMenu.Portal>
                  <DropdownMenu.Content
                    align="end"
                    sideOffset={8}
                    className="z-50 w-72 rounded-xl border border-border bg-surface p-1.5 shadow-xl"
                  >
                    <DropdownMenu.Item className={MENU_ITEM} onSelect={() => setCopying(true)}>
                      <CopyPlus className="mt-0.5 size-4 shrink-0 text-accent" />
                      <span>
                        Copy setup
                        <span className="block text-xs text-muted">
                          Use the limits of another project or a template
                        </span>
                      </span>
                    </DropdownMenu.Item>
                    {canManage && (
                      <DropdownMenu.Item className={MENU_ITEM} onSelect={() => setSaving(true)}>
                        <BookmarkPlus className="mt-0.5 size-4 shrink-0 text-accent" />
                        <span>
                          Save as template
                          <span className="block text-xs text-muted">Use this setup again later</span>
                        </span>
                      </DropdownMenu.Item>
                    )}
                    {can('close') && (
                      <>
                        <DropdownMenu.Separator className="my-1.5 h-px bg-border" />
                        <DropdownMenu.Item className={cn(MENU_ITEM, 'text-danger')} onSelect={() => setActing('close')}>
                          <OctagonX className="mt-0.5 size-4 shrink-0" />
                          <span>
                            Close project
                            <span className="block text-xs text-muted">Ends it for good</span>
                          </span>
                        </DropdownMenu.Item>
                      </>
                    )}
                  </DropdownMenu.Content>
                </DropdownMenu.Portal>
              </DropdownMenu.Root>
            </div>
          </div>
        }
        onResume={can('resume') ? () => setActing('resume') : undefined}
      />

      {copying && (
        <CopySetupDialog open={copying} onOpenChange={setCopying} projectId={id} projectCode={d.projectCode} />
      )}
      {saving && <SaveTemplateDialog open={saving} onOpenChange={setSaving} projectId={id} />}
      {!d.launch && (
        <div className="mb-6 empty:hidden">
          <InvitedPeople projectId={id} />
        </div>
      )}
      <div className="space-y-6">
        <BriefCard d={d} />
        <Card>
          <CardHeader title="Countries" description="What is needed in each country, and Samp360 DIY's share." />
          <div className="dt dt-scroll" tabIndex={0}>
            <table role="table" className="w-full text-sm">
              <thead role="rowgroup">
                <tr role="row" className="border-b border-border text-left text-xs text-muted">
                  <th role="columnheader" className="px-5 py-3 font-medium">
                    Country
                  </th>
                  <th role="columnheader" className="px-3 py-3 font-medium">
                    Who
                  </th>
                  <th role="columnheader" className="px-3 py-3 font-medium">
                    Survey
                  </th>
                  <th role="columnheader" className="px-3 py-3 text-right font-medium">
                    Completes
                  </th>
                  <th role="columnheader" className="px-5 py-3 font-medium">
                    Entry link
                  </th>
                </tr>
              </thead>
              <tbody role="rowgroup" className="divide-y divide-border">
                {d.markets.map((m) => (
                  <tr role="row" key={m.countryCode}>
                    <td role="cell" data-head="Country" className="px-5 py-3">
                      <p className="font-medium">{countryName(m.countryCode)}</p>
                      <p className="mt-0.5 flex items-center gap-1.5 text-xs text-muted">
                        <span className="font-mono whitespace-nowrap">
                          {m.countryCode}
                          {m.language ? ` · ${m.language}` : ''}
                        </span>
                        <Badge tone={sourceTone(m.sourceStatus)}>{m.sourceStatus}</Badge>
                      </p>
                    </td>
                    <td role="cell" data-head="Who" className="max-w-56 px-3 py-3">
                      {m.targetGroup ?? <span className="text-muted">—</span>}
                    </td>
                    <td role="cell" data-head="Survey" className="px-3 py-3 text-xs whitespace-nowrap tabular-nums">
                      {m.loiMinutes ?? '—'} min · {m.irPercent ?? '—'}% qualify
                    </td>
                    <td role="cell" data-head="Completes" className="px-3 py-3 text-right tabular-nums">
                      {m.isSupply360Vendor ? (
                        <>
                          {m.vendorCompletes ?? 0} <span className="text-muted">/ {m.vendorTarget ?? 0}</span>
                        </>
                      ) : (
                        <span className="text-xs text-muted">Not a vendor</span>
                      )}
                    </td>
                    <td role="cell" data-head="Entry link" className="px-5 py-3 text-xs whitespace-nowrap">
                      {m.entryUrl ? (
                        <span className="inline-flex items-center gap-1 text-success" title={m.entryUrl}>
                          <CheckCircle2 className="size-3.5" />
                          {m.entryFrom === 'person' ? 'Added' : `From ${sourceName(d)}`}
                        </span>
                      ) : m.isSupply360Vendor ? (
                        <span className="text-muted">
                          {d.source === 'sampcode'
                            ? 'Not sent by SampCode yet'
                            : d.launch
                              ? 'Paste it when you launch'
                              : 'No link yet'}
                        </span>
                      ) : (
                        <span className="text-muted">—</span>
                      )}
                      {canManage && !m.entryUrl && m.isSupply360Vendor && !d.launch && d.source !== 'sampcode' && (
                        <Button size="sm" variant="secondary" className="ml-2" onClick={() => setLinking(m)}>
                          <Link2 /> Add link
                        </Button>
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
        <SyntheticQaCard projectId={id} show="used" />

        {(requests.data?.data.length ?? 0) > 0 && (
          <details className="fold min-w-0 rounded-2xl border border-border bg-surface">
            <summary className="text-sm font-semibold hover:bg-surface-2">
              Sample request from SampTrek&apos;s Marketplace: {requests.data!.data.map((r) => r.code).join(', ')}
            </summary>
            <div className="space-y-4 border-t border-border p-5">
              {requests.data!.data.map((r) => (
                // Read only here: the next step above has the button.
                <RequestCard key={r.id} r={r} canApply={false} />
              ))}
            </div>
          </details>
        )}

        <details className="fold min-w-0 rounded-2xl border border-border bg-surface">
          <summary className="text-sm font-semibold hover:bg-surface-2">Technical details</summary>
          <div className="grid grid-cols-1 items-start gap-6 border-t border-border p-5 lg:grid-cols-3">
            <ChecksCard d={d} />
            {d.source === 'samptrek' && (
              <Card className="lg:col-span-2">
                <CardHeader
                  title="Redirect URLs for SampTrek"
                  description="Paste these into Samp360 DIY's vendor redirect settings in SampTrek. Arrivals are recorded as unverified until the signed callback confirms them."
                />
                <ul className="divide-y divide-border">
                  {d.redirects.map((r) => (
                    <li key={r.status} className="flex items-center gap-3 px-5 py-2.5">
                      <span className="w-36 shrink-0 font-mono text-xs">{r.status}</span>
                      <code className="min-w-0 flex-1 truncate font-mono text-xs text-muted" title={r.url}>
                        {r.url}
                      </code>
                      <span className="w-16 shrink-0 text-right text-xs text-muted tabular-nums">{r.hits} hits</span>
                      <Button
                        size="icon"
                        variant="ghost"
                        aria-label={`Copy ${r.status} URL`}
                        onClick={() => copy(r.url)}
                      >
                        <Copy />
                      </Button>
                    </li>
                  ))}
                </ul>
              </Card>
            )}

            <Card>
              <CardHeader
                title="Versions"
                description="A new version is kept each time the content changes at the source."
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
            <div className="min-w-0 empty:hidden lg:col-span-3">
              <SyntheticQaCard projectId={id} show="unused" />
            </div>
          </div>
        </details>
      </div>

      {launching && (
        <QuickDialog
          projectId={id}
          projectName={d.name}
          launch
          missingLinks={d.launch?.missingLinks}
          skippable={d.launch?.skippable}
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
        description="Say why, in a few words. It is kept in the activity log."
      >
        <form onSubmit={onAct} className="space-y-4">
          {acting && MEMBER_EFFECT[acting] && <p className="text-sm">{MEMBER_EFFECT[acting]}</p>}
          <div>
            <Label htmlFor="reason">Reason</Label>
            <Input id="reason" data-icon="note" name="reason" required minLength={3} maxLength={500} autoFocus />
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
        description="Paste the live link SampTrek gave Samp360 DIY for this country. Samp360 DIY fills [UID] with its own reference for each person."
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
