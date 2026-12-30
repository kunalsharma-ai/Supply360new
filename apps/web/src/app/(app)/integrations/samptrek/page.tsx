'use client';
import { SampTrekProjectStatus, supplyCode } from '@s360/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Copy,
  DatabaseBackup,
  FlaskConical,
  KeyRound,
  Plus,
  Power,
  RefreshCw,
  ShieldAlert,
  TriangleAlert,
} from 'lucide-react';
import Link from 'next/link';
import { useState, type FormEvent } from 'react';
import { toast } from 'sonner';
import { PageHeader } from '@/components/page-header';
import { useCan } from '@/components/session';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { Dialog } from '@/components/ui/dialog';
import { Input, Label, Select } from '@/components/ui/input';
import { Empty, ErrorState, Loading, NoPermission } from '@/components/ui/states';
import { api, ApiError } from '@/lib/api';
import { fmtTime, type Connection, type ProjectSummary } from '@/lib/ingestion';

const errMsg = (e: unknown) => (e instanceof ApiError ? (e.problem.detail ?? e.message) : 'Request failed');

export default function SampTrekPage() {
  const canRead = useCan('integrations.read');
  const canManage = useCan('integrations.manage');
  const qc = useQueryClient();
  const [adding, setAdding] = useState(false);
  const [mode, setMode] = useState<'fixture' | 'live'>('fixture');
  const [secret, setSecret] = useState<string | null>(null);
  const [replacing, setReplacing] = useState<Connection | null>(null);

  const list = useQuery({
    queryKey: ['sources'],
    queryFn: () => api<{ items: Connection[] }>('/sources'),
    enabled: canRead,
  });
  const projects = useQuery({
    queryKey: ['projects', '', ''],
    queryFn: () => api<{ items: ProjectSummary[] }>('/projects'),
    enabled: canRead,
  });
  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ['sources'] });
    void qc.invalidateQueries({ queryKey: ['projects'] });
    void qc.invalidateQueries({ queryKey: ['inbox'] });
  };

  const create = useMutation({
    mutationFn: (body: unknown) => api<Connection & { webhookSecret: string }>('/sources', { method: 'POST', body }),
    onSuccess: (c) => {
      setAdding(false);
      // A LIVE connection takes SampTrek's own webhook secret (pasted on the card), so this one is never used there.
      if (c.mode === 'fixture') setSecret(c.webhookSecret);
      refresh();
    },
    onError: (e) => toast.error(errMsg(e)),
  });
  const sync = useMutation({
    mutationFn: ({ id, full }: { id: string; full: boolean }) =>
      api<NonNullable<Connection['lastSyncResult']>>(`/sources/${id}/sync`, { method: 'POST', body: { full } }),
    onSuccess: (r) => {
      if (!r.ok) toast.error(`Sync had problems: ${r.errors[0]}`);
      else {
        const sr = r.sampleRequests !== undefined ? `, ${r.sampleRequests} sample requests read` : '';
        toast.success(`Checked ${r.seen}: ${r.created} new, ${r.updated} changed, ${r.unchanged} unchanged${sr}`);
        for (const n of r.notes ?? []) toast.warning(n, { duration: 15_000 });
      }
      refresh();
    },
    onError: (e) => toast.error(errMsg(e)),
  });
  const toggle = useMutation({
    mutationFn: ({ id, enabled }: { id: string; enabled: boolean }) =>
      api(`/sources/${id}`, { method: 'PATCH', body: { enabled } }),
    onSuccess: refresh,
    onError: (e) => toast.error(errMsg(e)),
  });
  const replaceKey = useMutation({
    mutationFn: ({ id, apiKey }: { id: string; apiKey: string }) =>
      api<Connection>(`/sources/${id}`, { method: 'PATCH', body: { apiKey } }),
    onSuccess: (c) => {
      setReplacing(null);
      toast.success('Key replaced. Syncing with the new key…');
      if (c.enabled) sync.mutate({ id: c.id, full: false });
      else refresh();
    },
    onError: (e) => toast.error(errMsg(e)),
  });
  const rotate = useMutation({
    mutationFn: (id: string) => api<{ webhookSecret: string }>(`/sources/${id}/rotate-secret`, { method: 'POST' }),
    onSuccess: (r) => setSecret(r.webhookSecret),
    onError: (e) => toast.error(errMsg(e)),
  });
  const paste = useMutation({
    mutationFn: ({ id, which, secret }: { id: string; which: 'webhook' | 'callback'; secret: string }) =>
      api(`/sources/${id}/${which}-secret`, { method: 'PUT', body: { secret } }),
    onSuccess: (_r, v) => {
      toast.success(v.which === 'webhook' ? 'Webhook secret saved' : 'Callback secret saved');
      refresh();
    },
    onError: (e) => toast.error(errMsg(e)),
  });
  const simulate = useMutation({
    mutationFn: ({ id, ...body }: { id: string; projectCode: string; status: string }) =>
      api<{ status: string }>(`/sources/${id}/fixture/status`, { method: 'POST', body }),
    onSuccess: (r, v) => {
      toast.success(`Signed webhook delivered: ${supplyCode(v.projectCode)} → ${v.status} (${r.status})`);
      refresh();
    },
    onError: (e) => toast.error(errMsg(e)),
  });

  if (!canRead) return <NoPermission permission="integrations.read" />;

  const onCreate = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    create.mutate({
      kind: 'samptrek',
      name: f.get('name'),
      mode,
      vendorCode: f.get('vendorCode'),
      ...(mode === 'live' ? { baseUrl: f.get('baseUrl'), apiKey: f.get('apiKey') } : {}),
    });
  };
  const copy = (t: string) => void navigator.clipboard.writeText(t).then(() => toast.success('Copied'));

  return (
    <>
      <PageHeader
        title="SampTrek Integration"
        description="Supply360 reads projects from SampTrek's public API and listens for its signed webhooks. It never writes to SampTrek."
        actions={
          canManage && (
            <Button variant="primary" onClick={() => setAdding(true)}>
              <Plus /> Add connection
            </Button>
          )
        }
      />
      {list.isLoading ? (
        <Loading />
      ) : list.error ? (
        <ErrorState error={list.error} />
      ) : !list.data?.items.length ? (
        <Card>
          <Empty title="No SampTrek connection yet">
            Start in FIXTURE mode to load labelled sample projects. Switch to LIVE once SampTrek issues a read-only key
            with projects:read, sessions:read, quotas:read and marketplace:read.
          </Empty>
        </Card>
      ) : (
        <div className="space-y-6">
          {list.data.items.map((c) => (
            <Card key={c.id}>
              <CardHeader
                title={
                  <span className="flex flex-wrap items-center gap-2">
                    {c.name}
                    {c.mode === 'fixture' ? <Badge tone="demo">FIXTURE</Badge> : <Badge tone="accent">LIVE</Badge>}
                    {!c.enabled && <Badge tone="danger">Off</Badge>}
                  </span>
                }
                description={
                  c.mode === 'live'
                    ? `${c.baseUrl} · key ${c.hasApiKey ? 'stored sealed' : 'missing'} · vendor code ${c.vendorCode}`
                    : `Sample data shaped like SampTrek's API · vendor code ${c.vendorCode}`
                }
                action={
                  canManage && (
                    <div className="flex flex-wrap gap-2">
                      <Button
                        size="sm"
                        disabled={!c.enabled || sync.isPending}
                        onClick={() => sync.mutate({ id: c.id, full: false })}
                      >
                        <RefreshCw /> Sync now
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={!c.enabled || sync.isPending}
                        onClick={() => sync.mutate({ id: c.id, full: true })}
                      >
                        <DatabaseBackup /> Backfill all
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => toggle.mutate({ id: c.id, enabled: !c.enabled })}
                      >
                        <Power /> {c.enabled ? 'Turn off' : 'Turn on'}
                      </Button>
                    </div>
                  )
                }
              />
              <CardBody className="grid gap-6 md:grid-cols-2">
                <div className="space-y-3 text-sm">
                  <div>
                    <p className="text-xs font-medium text-muted">Webhook URL for SampTrek</p>
                    <div className="mt-1 flex items-center gap-2">
                      <code
                        className="min-w-0 flex-1 truncate rounded bg-surface-2 px-2 py-1 font-mono text-xs"
                        title={c.webhookUrl}
                      >
                        {c.webhookUrl}
                      </code>
                      <Button
                        size="icon"
                        variant="ghost"
                        aria-label="Copy webhook URL"
                        onClick={() => copy(c.webhookUrl)}
                      >
                        <Copy />
                      </Button>
                    </div>
                    <p className="mt-1 text-xs text-muted">Subscribe it to {c.webhookEvents.join(', ')}.</p>
                  </div>
                  {canManage && (
                    <div className="flex flex-wrap gap-2">
                      {c.mode === 'fixture' && (
                        <Button size="sm" variant="ghost" onClick={() => rotate.mutate(c.id)}>
                          <KeyRound /> New signing secret
                        </Button>
                      )}
                      {c.mode === 'live' && (
                        <Button size="sm" variant="ghost" onClick={() => setReplacing(c)}>
                          <KeyRound /> Replace key
                        </Button>
                      )}
                    </div>
                  )}
                  <div>
                    <p className="text-xs font-medium text-muted">Callback URL for the Supply360 vendor in SampTrek</p>
                    <div className="mt-1 flex items-center gap-2">
                      <code
                        className="min-w-0 flex-1 truncate rounded bg-surface-2 px-2 py-1 font-mono text-xs"
                        title={c.callbackUrlTemplate}
                      >
                        {c.callbackUrlTemplate}
                      </code>
                      <Button
                        size="icon"
                        variant="ghost"
                        aria-label="Copy callback URL"
                        onClick={() => copy(c.callbackUrlTemplate)}
                      >
                        <Copy />
                      </Button>
                    </div>
                    <p className="mt-1 text-xs text-muted">
                      Callback secret: {c.hasCallbackSecret ? 'stored sealed' : 'missing, so callbacks are refused'}.
                    </p>
                  </div>
                  {canManage && c.mode === 'live' && (
                    <>
                      <SecretForm
                        id={`wh-${c.id}`}
                        label="SampTrek webhook secret"
                        hint="Shown once by SampTrek in Settings → Developers → Webhooks when you add the webhook URL above."
                        placeholder="whsec_…"
                        pending={paste.isPending}
                        onSave={(secret) => paste.mutate({ id: c.id, which: 'webhook', secret })}
                      />
                      <SecretForm
                        id={`cb-${c.id}`}
                        label="Vendor callback secret"
                        hint="In SampTrek, open the Supply360 vendor, press Show secret next to Callback signing secret and copy it."
                        pending={paste.isPending}
                        onSave={(secret) => paste.mutate({ id: c.id, which: 'callback', secret })}
                      />
                    </>
                  )}
                </div>
                <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
                  <dt className="text-muted">Last sync</dt>
                  <dd className="tabular-nums">{fmtTime(c.lastSyncAt)}</dd>
                  <dt className="text-muted">Result</dt>
                  <dd>
                    {c.lastSyncResult ? (
                      c.lastSyncResult.ok ? (
                        <div className="space-y-1">
                          <Badge tone="success">
                            {c.lastSyncResult.seen} checked, {c.lastSyncResult.created} new
                            {c.lastSyncResult.sampleRequests !== undefined &&
                              `, ${c.lastSyncResult.sampleRequests} sample requests`}
                          </Badge>
                          {c.lastSyncResult.notes?.map((n) => (
                            <p key={n} className="flex items-start gap-1 text-xs text-warning">
                              <TriangleAlert className="mt-0.5 size-3 shrink-0" /> {n}
                            </p>
                          ))}
                        </div>
                      ) : (
                        <Badge tone="danger" title={c.lastSyncResult.errors.join('\n')}>
                          {c.lastSyncResult.errors.length} problems
                        </Badge>
                      )
                    ) : (
                      '—'
                    )}
                  </dd>
                  <dt className="text-muted">Changes since</dt>
                  <dd className="tabular-nums">
                    {c.pollCheckpoint ? fmtTime(c.pollCheckpoint) : 'Full backfill next'}
                  </dd>
                  <dt className="text-muted">Rejected signatures</dt>
                  <dd className={c.rejectedCount ? 'text-danger' : ''}>
                    {c.rejectedCount}
                    {c.lastRejectedReason && (
                      <span className="ml-1 inline-flex items-center gap-1 text-xs">
                        <ShieldAlert className="size-3" /> {c.lastRejectedReason}
                      </span>
                    )}
                  </dd>
                </dl>
                {c.mode === 'fixture' && canManage && (
                  <SimulatePanel
                    projects={projects.data?.items ?? []}
                    pending={simulate.isPending}
                    onSend={(projectCode, status) => simulate.mutate({ id: c.id, projectCode, status })}
                  />
                )}
              </CardBody>
            </Card>
          ))}
          <p className="text-sm text-muted">
            Every delivery is recorded in the{' '}
            <Link className="text-accent underline underline-offset-2" href="/developers">
              webhook log
            </Link>
            .
          </p>
        </div>
      )}

      <Dialog open={adding} onOpenChange={setAdding} title="Add SampTrek connection">
        <form onSubmit={onCreate} className="space-y-4">
          <div>
            <Label htmlFor="name">Name</Label>
            <Input id="name" name="name" required minLength={2} defaultValue="SampTrek" />
          </div>
          <fieldset className="grid grid-cols-2 gap-2">
            <legend className="mb-1.5 text-xs font-medium text-muted">Mode</legend>
            {(['fixture', 'live'] as const).map((m) => (
              <label key={m} className="flex items-center gap-2 rounded-md border border-border px-3 py-2 text-sm">
                <input
                  type="radio"
                  name="mode"
                  checked={mode === m}
                  onChange={() => setMode(m)}
                  className="accent-[var(--accent)]"
                />
                {m === 'fixture' ? 'FIXTURE (sample data)' : 'LIVE (real SampTrek)'}
              </label>
            ))}
          </fieldset>
          <div>
            <Label htmlFor="vendorCode">Supply360's vendor code in SampTrek</Label>
            <Input id="vendorCode" name="vendorCode" required pattern="[A-Za-z0-9_-]{2,40}" defaultValue="S360" />
          </div>
          {mode === 'live' && (
            <>
              <div>
                <Label htmlFor="baseUrl">SampTrek address</Label>
                <Input id="baseUrl" name="baseUrl" type="url" required placeholder="https://samptrek.example.com" />
              </div>
              <div>
                <Label htmlFor="apiKey">Read-only API key</Label>
                <Input
                  id="apiKey"
                  name="apiKey"
                  required
                  pattern="pjx_[A-Za-z0-9_-]{32}"
                  autoComplete="off"
                  placeholder="pjx_…"
                />
                <p className="mt-1 text-xs text-muted">
                  Stored sealed and never shown again. Needs projects:read, sessions:read, quotas:read and
                  marketplace:read (for Marketplace sample requests).
                </p>
              </div>
            </>
          )}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => setAdding(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" disabled={create.isPending}>
              Add connection
            </Button>
          </div>
        </form>
      </Dialog>

      <Dialog
        open={!!replacing}
        onOpenChange={(o) => !o && setReplacing(null)}
        title="Replace SampTrek key"
        description="Keeps this connection and everything it imported. Only the key changes."
      >
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            const apiKey = String(new FormData(e.currentTarget).get('apiKey') ?? '').trim();
            if (replacing) replaceKey.mutate({ id: replacing.id, apiKey });
          }}
        >
          <div>
            <Label htmlFor="newApiKey">New read-only API key</Label>
            <Input
              id="newApiKey"
              name="apiKey"
              required
              pattern="pjx_[A-Za-z0-9_-]{32}"
              autoComplete="off"
              placeholder="pjx_…"
            />
            <p className="mt-1 text-xs text-muted">
              Create it in SampTrek under Settings → Developers with projects:read, sessions:read, quotas:read and
              marketplace:read. Stored sealed and never shown again. Revoke the old key in SampTrek afterwards.
            </p>
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => setReplacing(null)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" disabled={replaceKey.isPending}>
              Replace key
            </Button>
          </div>
        </form>
      </Dialog>

      <Dialog
        open={!!secret}
        onOpenChange={(o) => !o && setSecret(null)}
        title="Webhook signing secret"
        description="Copy it into the SampTrek webhook endpoint now. It is shown only once."
      >
        <div className="flex items-center gap-2">
          <code className="min-w-0 flex-1 break-all rounded bg-surface-2 px-2 py-2 font-mono text-xs">{secret}</code>
          <Button size="icon" variant="ghost" aria-label="Copy secret" onClick={() => secret && copy(secret)}>
            <Copy />
          </Button>
        </div>
        <div className="mt-4 flex justify-end">
          <Button variant="primary" onClick={() => setSecret(null)}>
            I have stored it
          </Button>
        </div>
      </Dialog>
    </>
  );
}

/** Pastes a secret SampTrek drew. Stored sealed; the field empties once saved and the secret is never shown again. */
function SecretForm({
  id,
  label,
  hint,
  placeholder,
  pending,
  onSave,
}: {
  id: string;
  label: string;
  hint: string;
  placeholder?: string;
  pending: boolean;
  onSave: (secret: string) => void;
}) {
  const [value, setValue] = useState('');
  return (
    <form
      className="space-y-1"
      onSubmit={(e) => {
        e.preventDefault();
        if (value.trim().length < 16) return;
        onSave(value.trim());
        setValue('');
      }}
    >
      <Label htmlFor={id}>{label}</Label>
      <div className="flex items-center gap-2">
        <Input
          id={id}
          type="password"
          autoComplete="off"
          minLength={16}
          maxLength={200}
          required
          value={value}
          placeholder={placeholder}
          onChange={(e) => setValue(e.target.value)}
        />
        <Button type="submit" size="sm" disabled={pending}>
          Save
        </Button>
      </div>
      <p className="text-xs text-muted">{hint}</p>
    </form>
  );
}

function SimulatePanel({
  projects,
  pending,
  onSend,
}: {
  projects: ProjectSummary[];
  pending: boolean;
  onSend: (projectCode: string, status: string) => void;
}) {
  const onSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    onSend(String(f.get('projectCode')), String(f.get('status')));
  };
  return (
    <form onSubmit={onSubmit} className="rounded-lg border border-warning/30 bg-warning/5 p-4 md:col-span-2">
      <p className="flex items-center gap-2 text-sm font-medium">
        <FlaskConical className="size-4 text-warning" /> FIXTURE: simulate a SampTrek change
      </p>
      <p className="mt-1 text-xs text-muted">
        Changes a sample project and delivers a signed project.status_changed webhook through the real inbox. Not
        available on LIVE connections or in production.
      </p>
      <div className="mt-3 flex flex-wrap items-end gap-2">
        <div>
          <Label htmlFor="sim-project">Project</Label>
          <Select id="sim-project" name="projectCode" required className="w-64">
            {projects.map((p) => (
              <option key={p.id} value={p.projectCode}>
                {supplyCode(p.projectCode)} · {p.name.replace('FIXTURE · ', '')}
              </option>
            ))}
          </Select>
        </div>
        <div>
          <Label htmlFor="sim-status">New SampTrek status</Label>
          <Select id="sim-status" name="status" defaultValue="HOLD" className="w-36">
            {SampTrekProjectStatus.options.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </Select>
        </div>
        <Button type="submit" disabled={pending || !projects.length}>
          Send signed webhook
        </Button>
      </div>
    </form>
  );
}
