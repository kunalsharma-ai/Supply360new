'use client';
import { SOURCE_KEYS } from '@s360/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  CheckCircle2,
  CircleDashed,
  Copy,
  DatabaseBackup,
  KeyRound,
  Plus,
  Power,
  RefreshCw,
  ShieldAlert,
  TriangleAlert,
} from 'lucide-react';
import Link from 'next/link';
import { useState, type FormEvent, type ReactNode } from 'react';
import { toast } from 'sonner';
import { SecretForm } from '@/components/integrations/secret-form';
import { ConnectSteps } from '@/components/setup/connect-steps';
import { PageHeader } from '@/components/page-header';
import { useCan } from '@/components/session';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { Dialog } from '@/components/ui/dialog';
import { Input, Label } from '@/components/ui/input';
import { ErrorState, Loading, NoPermission } from '@/components/ui/states';
import { api, ApiError } from '@/lib/api';
import { fmtTime, type Connection } from '@/lib/ingestion';

const errMsg = (e: unknown) => (e instanceof ApiError ? (e.problem.detail ?? e.message) : 'Request failed');
const copy = (t: string) => void navigator.clipboard.writeText(t).then(() => toast.success('Copied'));
const KEY_HELP =
  'Make it in SampCode under Settings, API keys, with the Viewer role. Stored sealed, never shown again.';
/** SampCode will not add a vendor to a survey without these four; the others fall back to its own pages. */
const NEEDED = ['COMPLETE', 'TERMINATE', 'QUOTA_FULL', 'SECURITY_REJECT'];

function CopyLine({ label, text }: { label: string; text: string }) {
  return (
    <div className="flex items-center gap-2">
      <code className="min-w-0 flex-1 truncate rounded bg-surface-2 px-2 py-1 font-mono text-xs" title={text}>
        {text}
      </code>
      <Button size="icon" aria-label={`Copy ${label}`} onClick={() => copy(text)}>
        <Copy />
      </Button>
    </div>
  );
}

function KeyField({ id }: { id: string }) {
  return (
    <div>
      <Label htmlFor={id}>SampCode API key</Label>
      <Input
        id={id}
        name="apiKey"
        required
        pattern={SOURCE_KEYS.sampcode.pattern}
        title={SOURCE_KEYS.sampcode.hint}
        autoComplete="off"
        placeholder="zapx_…"
      />
      <p className="mt-1 text-xs text-muted">{KEY_HELP}</p>
    </div>
  );
}

function Step({ done, title, children }: { done: boolean; title: string; children: ReactNode }) {
  const Icon = done ? CheckCircle2 : CircleDashed;
  return (
    <li className="flex min-w-0 gap-3">
      <Icon
        className={`mt-0.5 size-5 shrink-0 ${done ? 'text-success' : 'text-accent'}`}
        aria-label={done ? 'Done' : 'To do'}
      />
      <div className="min-w-0 flex-1 space-y-2">
        <h3 className="text-sm font-semibold">{title}</h3>
        {children}
      </div>
    </li>
  );
}

/** What a person does in SampCode, once, in order. */
function Setup({ c, canManage, onSaved }: { c: Connection; canManage: boolean; onSaved: () => void }) {
  const save = useMutation({
    mutationFn: (secret: string) => api(`/sources/${c.id}/webhook-secret`, { method: 'PUT', body: { secret } }),
    onSuccess: () => {
      toast.success('Signing secret saved');
      onSaved();
    },
    onError: (e) => toast.error(errMsg(e)),
  });
  // "seen" counts every survey the key can read; the others are those where Samp360 DIY is a vendor.
  const r = c.lastSyncResult;
  const vendor = !!r && r.created + r.updated + r.unchanged > 0;
  return (
    <ol className="space-y-6" aria-label="Set up SampCode">
      <Step done={vendor} title="Add Samp360 DIY as a vendor in SampCode">
        <p className="text-sm text-muted">
          On SampCode&apos;s Companies page, add Samp360 DIY with the vendor ID <strong>{c.vendorCode}</strong> and
          these end links. Then add it to each survey Samp360 DIY should fill: only those surveys come here.
        </p>
        <ul className="space-y-1.5">
          {c.endLinks
            .filter((l) => NEEDED.includes(l.status))
            .map((l) => (
              <li
                key={l.status}
                className="grid grid-cols-1 items-center gap-x-3 gap-y-1 sm:grid-cols-[8rem_minmax(0,1fr)]"
              >
                <span className="text-xs font-medium">{l.status.replace('_', ' ').toLowerCase()}</span>
                <CopyLine label={`${l.status.replace('_', ' ').toLowerCase()} link`} text={l.url} />
              </li>
            ))}
        </ul>
      </Step>
      <Step done={c.hasWebhookSecret} title="Add the webhook in SampCode">
        <p className="text-sm text-muted">
          In SampCode&apos;s Settings, Webhooks, add this address with the events {c.webhookEvents.join(', ')}. Without
          it, changes and completes still arrive, only later.
        </p>
        <CopyLine label="webhook address" text={c.webhookUrl} />
        {canManage && (
          <SecretForm
            id={`wh-${c.id}`}
            label={c.hasWebhookSecret ? 'Replace the signing secret' : 'Signing secret'}
            hint="SampCode shows it once, right after you add the webhook."
            placeholder="whsec_…"
            pending={save.isPending}
            onSave={(secret) => save.mutate(secret)}
          />
        )}
      </Step>
    </ol>
  );
}

function SyncFacts({ c }: { c: Connection }) {
  const r = c.lastSyncResult;
  return (
    <div className="space-y-4">
      <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
        <dt className="text-muted">Last sync</dt>
        <dd className="tabular-nums">{fmtTime(c.lastSyncAt)}</dd>
        <dt className="text-muted">Result</dt>
        <dd>
          {!r ? (
            '—'
          ) : r.ok ? (
            <Badge tone="success">
              {r.seen} checked, {r.created} new{r.updated ? `, ${r.updated} changed` : ''}
              {r.unchanged ? `, ${r.unchanged} unchanged` : ''}
            </Badge>
          ) : (
            <Badge tone="danger">{r.errors.length === 1 ? '1 problem' : `${r.errors.length} problems`}</Badge>
          )}
        </dd>
        <dt className="text-muted">Refused webhooks</dt>
        <dd className={c.rejectedCount ? 'text-danger' : ''}>
          {c.rejectedCount}
          {c.lastRejectedReason && (
            <span className="ml-1 inline-flex items-center gap-1 text-xs">
              <ShieldAlert className="size-3 shrink-0" /> {c.lastRejectedReason}
            </span>
          )}
        </dd>
      </dl>
      {[...(r?.errors ?? []), ...(r?.notes ?? [])].map((n) => (
        <p
          key={n}
          className="flex items-start gap-2 rounded-md border border-amber-500/40 bg-amber-400/20 px-3 py-2 text-sm text-warning"
        >
          <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />{' '}
          <span className="min-w-0 break-words">{n}</span>
        </p>
      ))}
      <Button asChild size="sm">
        <Link href="/projects">Open the projects</Link>
      </Button>
    </div>
  );
}

export default function SampCodePage() {
  const canRead = useCan('integrations.read');
  const canManage = useCan('integrations.manage');
  const qc = useQueryClient();
  const [adding, setAdding] = useState(false);
  const [mode, setMode] = useState<'live' | 'fixture'>('live');
  const [replacing, setReplacing] = useState<Connection | null>(null);
  const list = useQuery({
    queryKey: ['sources'],
    queryFn: () => api<{ items: Connection[] }>('/sources'),
    select: (d) => ({ items: d.items.filter((c) => c.kind === 'sampcode') }),
    enabled: canRead,
  });
  const refresh = () => {
    for (const k of ['sources', 'projects', 'inbox']) void qc.invalidateQueries({ queryKey: [k] });
  };
  const onError = (e: unknown) => toast.error(errMsg(e));

  const sync = useMutation({
    mutationFn: ({ id, full }: { id: string; full: boolean }) =>
      api<NonNullable<Connection['lastSyncResult']>>(`/sources/${id}/sync`, { method: 'POST', body: { full } }),
    onSuccess: (r) => {
      if (r.ok) toast.success(`Checked ${r.seen}: ${r.created} new, ${r.updated} changed, ${r.unchanged} unchanged`);
      else toast.error(`Sync had problems: ${r.errors[0]}`);
      refresh();
    },
    onError,
  });
  const create = useMutation({
    mutationFn: (body: unknown) => api<Connection>('/sources', { method: 'POST', body }),
    onSuccess: (c) => {
      setAdding(false);
      refresh();
      sync.mutate({ id: c.id, full: true });
    },
    onError,
  });
  const patch = useMutation({
    mutationFn: ({ id, ...body }: { id: string; enabled?: boolean; apiKey?: string }) =>
      api<Connection>(`/sources/${id}`, { method: 'PATCH', body }),
    onSuccess: (c, v) => {
      setReplacing(null);
      refresh();
      if (v.apiKey && c.enabled) sync.mutate({ id: c.id, full: false });
    },
    onError,
  });

  if (!canRead) return <NoPermission permission="integrations.read" />;

  const onCreate = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    create.mutate({
      kind: 'sampcode',
      name: 'SampCode',
      mode,
      vendorCode: f.get('vendorCode'),
      ...(mode === 'live' ? { baseUrl: f.get('baseUrl'), apiKey: f.get('apiKey') } : {}),
    });
  };

  return (
    <>
      <PageHeader
        title="SampCode"
        description="Surveys that have Samp360 DIY as a vendor in SampCode arrive as projects, with their link already filled in. Samp360 DIY only reads: it never changes SampCode."
        actions={
          canManage &&
          !!list.data?.items.length && (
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
          <ConnectSteps
            title="Connect SampCode in three steps"
            steps={[
              'In SampCode, open Settings, API keys, and make a key with the Viewer role.',
              "Press Add connection, choose LIVE, and paste SampCode's address and the key.",
              'Follow the two steps you then see here: add Samp360 DIY as a vendor, and add the webhook.',
            ]}
            action={
              canManage && (
                <>
                  <Button variant="primary" size="lg" onClick={() => setAdding(true)}>
                    <Plus /> Add connection
                  </Button>
                  <p className="text-sm text-muted">Only looking around? Choose demo data in the window.</p>
                </>
              )
            }
          />
        </Card>
      ) : (
        <div className="space-y-6">
          {list.data.items.map((c) => (
            <Card key={c.id} data-testid="sampcode-connection">
              <CardHeader
                title={
                  <span className="flex flex-wrap items-center gap-2">
                    {c.name}
                    {c.mode === 'fixture' ? <Badge tone="demo">Demo data</Badge> : <Badge tone="accent">LIVE</Badge>}
                    {!c.enabled && <Badge tone="danger">Off</Badge>}
                  </span>
                }
                description={
                  c.mode === 'live' ? (
                    <span className="[overflow-wrap:anywhere]">
                      {c.baseUrl} · vendor ID {c.vendorCode}
                    </span>
                  ) : (
                    'Labelled sample surveys, not real'
                  )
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
                        disabled={!c.enabled || sync.isPending}
                        onClick={() => sync.mutate({ id: c.id, full: true })}
                      >
                        <DatabaseBackup /> Backfill all
                      </Button>
                      {c.mode === 'live' && (
                        <Button size="sm" onClick={() => setReplacing(c)}>
                          <KeyRound /> Replace key
                        </Button>
                      )}
                      <Button
                        size="sm"
                        disabled={patch.isPending}
                        onClick={() => patch.mutate({ id: c.id, enabled: !c.enabled })}
                      >
                        <Power /> {c.enabled ? 'Turn off' : 'Turn on'}
                      </Button>
                    </div>
                  )
                }
              />
              <CardBody className="grid grid-cols-1 gap-8 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
                {c.mode === 'live' ? (
                  <Setup c={c} canManage={canManage} onSaved={refresh} />
                ) : (
                  <p className="text-sm text-muted">
                    These samples show how SampCode surveys look here. Add a LIVE connection for real ones; its set-up
                    steps appear on its card.
                  </p>
                )}
                <SyncFacts c={c} />
              </CardBody>
            </Card>
          ))}
        </div>
      )}

      <Dialog open={adding} onOpenChange={setAdding} title="Add SampCode connection">
        <form onSubmit={onCreate} className="space-y-4">
          <fieldset className="grid grid-cols-2 gap-2">
            <legend className="mb-1.5 text-xs font-medium text-muted">Mode</legend>
            {(['live', 'fixture'] as const).map((m) => (
              <label key={m} className="flex items-center gap-2 rounded-md border border-border px-3 py-2 text-sm">
                <input
                  type="radio"
                  name="mode"
                  checked={mode === m}
                  onChange={() => setMode(m)}
                  className="accent-[var(--accent)]"
                />
                {m === 'fixture' ? 'Demo data (made up)' : 'LIVE (real SampCode)'}
              </label>
            ))}
          </fieldset>
          {mode === 'live' && (
            <>
              <div>
                <Label htmlFor="baseUrl">SampCode address</Label>
                <Input id="baseUrl" name="baseUrl" type="url" required placeholder="https://sampcode.example.com" />
              </div>
              <KeyField id="apiKey" />
            </>
          )}
          <div>
            <Label htmlFor="vendorCode">Samp360 DIY&apos;s vendor ID in SampCode</Label>
            <Input
              id="vendorCode"
              data-icon="tag"
              name="vendorCode"
              required
              pattern="[A-Za-z0-9_\-]{2,40}"
              defaultValue="S360"
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" onClick={() => setAdding(false)}>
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
        title="Replace SampCode key"
        description="Keeps this connection and everything it imported. Only the key changes."
      >
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            const apiKey = String(new FormData(e.currentTarget).get('apiKey') ?? '').trim();
            if (replacing) patch.mutate({ id: replacing.id, apiKey });
          }}
        >
          <KeyField id="newApiKey" />
          <div className="flex justify-end gap-2">
            <Button type="button" onClick={() => setReplacing(null)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" disabled={patch.isPending}>
              Replace key
            </Button>
          </div>
        </form>
      </Dialog>
    </>
  );
}
