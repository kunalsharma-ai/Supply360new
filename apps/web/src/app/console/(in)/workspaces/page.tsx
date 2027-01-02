'use client';
import type { Plan, WorkspaceCreate, WorkspaceCreated, WorkspaceSummary } from '@s360/contracts';
import { Building2, Mail, Plus, Tag, User } from 'lucide-react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useState, type FormEvent } from 'react';
import { LinkDialog, OnBadge, SubBadge } from '@/components/console/parts';
import { useAct, useConsole, useMay, useSubscriptions } from '@/components/console/session';
import { Top } from '@/components/console/shell';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { DataTable, type Column } from '@/components/ui/data-table';
import { Dialog } from '@/components/ui/dialog';
import { Field } from '@/components/ui/field';
import { Input, Select } from '@/components/ui/input';
import { Empty, ErrorState, Skeleton } from '@/components/ui/states';
import { ago, fmtDate } from '@/lib/ingestion';

const SHOW = {
  all: 'All workspaces',
  active: 'Active',
  suspended: 'Suspended',
  trial: 'On trial',
  ending: 'Ending soon',
  expired: 'Run out',
  full: 'Full',
  none: 'Without a plan',
} as const;
type Show = keyof typeof SHOW;
/** The ones that mean something without subscriptions. */
const PLAIN: readonly string[] = ['all', 'active', 'suspended'];
const OF_PLANS = ['plan', 'sub', 'until'];
const soon = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);
const fits = (w: WorkspaceSummary, s: Show, days: number) =>
  ({
    all: true,
    active: w.status === 'active',
    suspended: w.status === 'suspended',
    trial: w.subscription === 'trial',
    ending: ['trial', 'active'].includes(w.subscription) && !!w.runsOutOn && w.runsOutOn <= soon(days),
    expired: w.subscription === 'expired',
    full: w.userLimit !== null && w.activeUsers >= w.userLimit,
    none: w.subscription === 'none',
  })[s];

const COLUMNS: Column<WorkspaceSummary>[] = [
  {
    key: 'name',
    head: 'Workspace',
    wide: true,
    sort: (w) => w.name,
    cell: (w) => (
      <span>
        <Link href={`/console/workspaces/${w.id}`} className="font-semibold hover:text-accent hover:underline">
          {w.name}
        </Link>
        <span className="block text-sm font-normal text-muted">{w.slug}</span>
      </span>
    ),
  },
  { key: 'status', head: 'Status', sort: (w) => w.status, cell: (w) => <OnBadge s={w.status} /> },
  {
    key: 'plan',
    head: 'Plan',
    sort: (w) => w.planName,
    cell: (w) => w.planName ?? <span className="text-muted">None</span>,
  },
  { key: 'sub', head: 'Subscription', sort: (w) => w.subscription, cell: (w) => <SubBadge s={w.subscription} /> },
  {
    key: 'until',
    head: 'Runs until',
    optional: true,
    sort: (w) => w.runsOutOn,
    cell: (w) => (w.runsOutOn ? fmtDate(w.runsOutOn) : <span className="text-muted">No end</span>),
  },
  {
    key: 'people',
    head: 'People',
    right: true,
    sort: (w) => w.activeUsers,
    cell: (w) => (w.userLimit ? `${w.activeUsers} of ${w.userLimit}` : w.activeUsers),
  },
  {
    key: 'last',
    head: 'Last sign-in',
    optional: true,
    sort: (w) => w.lastSignInAt,
    cell: (w) => (w.lastSignInAt ? ago(w.lastSignInAt) : <span className="text-muted">Never</span>),
  },
  { key: 'made', head: 'Created', optional: 'off', sort: (w) => w.createdAt, cell: (w) => fmtDate(w.createdAt) },
];

function NewWorkspace({
  onClose,
  onMade,
}: {
  onClose: () => void;
  onMade: (w: WorkspaceCreated, name: string) => void;
}) {
  const plans = useConsole<{ items: Plan[] }>('/plans');
  const subscriptions = useSubscriptions();
  const preset = useConsole<{ subscriptions: { defaultPlanId: string | null } }>(
    '/settings',
    useMay('settings.manage'),
  );
  const [name, setName] = useState('');
  const [slug, setSlug] = useState<string | null>(null);
  const act = useAct<WorkspaceCreated>((r) => onMade(r, name));
  // The sign-in name follows the company's name until somebody types one.
  const own = name
    .toLowerCase()
    .normalize('NFD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const body: WorkspaceCreate = {
      name,
      slug: slug ?? own,
      adminName: String(f.get('adminName')),
      adminEmail: String(f.get('adminEmail')),
      planId: String(f.get('planId') ?? '') || null,
    };
    act.mutate({ path: '/workspaces', body, done: `${name} is ready` });
  };
  if (!plans.data || preset.isLoading) return null;
  return (
    <Dialog
      open
      onOpenChange={(o) => !o && onClose()}
      title="New workspace"
      description="A client organisation with its first admin. The admin chooses a password with a one-time link."
    >
      <form onSubmit={submit} className="space-y-4">
        <Field label="Company" icon={Building2} required>
          <Input value={name} onChange={(e) => setName(e.target.value)} minLength={2} maxLength={120} autoFocus />
        </Field>
        <Field label="Sign-in name" icon={Tag} required hint="People type it when they sign in. It stays as it is now.">
          <Input
            value={slug ?? own}
            onChange={(e) => setSlug(e.target.value.toLowerCase())}
            pattern="[a-z0-9][a-z0-9\-]+"
            title="Small letters, numbers and hyphens"
            maxLength={40}
          />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="First admin" icon={User} required>
            <Input name="adminName" minLength={2} maxLength={120} />
          </Field>
          <Field label="Their e-mail" icon={Mail} required>
            <Input name="adminEmail" type="email" maxLength={254} />
          </Field>
        </div>
        {subscriptions && (
          <Field label="Plan" hint="Without a plan everything is on and there is no limit.">
            <Select name="planId" defaultValue={preset.data?.subscriptions.defaultPlanId ?? ''}>
              <option value="">No plan</option>
              {plans.data.items
                .filter((p) => p.status === 'active')
                .map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                    {p.trialDays ? `, starts with ${p.trialDays} trial days` : ''}
                  </option>
                ))}
            </Select>
          </Field>
        )}
        <div className="flex justify-end gap-2">
          <Button type="button" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" disabled={act.isPending}>
            <Plus /> Create
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

function Workspaces() {
  const router = useRouter();
  const wanted = useSearchParams().get('show') ?? 'all';
  const subscriptions = useSubscriptions();
  const shows = Object.entries(SHOW).filter(([k]) => subscriptions || PLAIN.includes(k));
  const show = (shows.some(([k]) => k === wanted) ? wanted : 'all') as Show;
  const q = useConsole<{ items: WorkspaceSummary[]; endingSoonDays: number }>('/workspaces');
  const may = useMay('workspaces.manage');
  const [adding, setAdding] = useState(false);
  const [made, setMade] = useState<{ w: WorkspaceCreated; name: string } | null>(null);
  const add = may && (
    <Button variant="primary" onClick={() => setAdding(true)}>
      <Plus /> New workspace
    </Button>
  );
  const rows = q.data?.items.filter((w) => fits(w, show, q.data!.endingSoonDays)) ?? [];
  return (
    <>
      <Top actions={add} />
      <Card>
        {q.error ? (
          <ErrorState error={q.error} />
        ) : !q.data ? (
          <Skeleton />
        ) : (
          <DataTable
            id="console-workspaces"
            label="Workspaces"
            rows={rows}
            columns={subscriptions ? COLUMNS : COLUMNS.filter((c) => !OF_PLANS.includes(c.key))}
            rowKey={(w) => w.id}
            rowTestId="workspace-row"
            search={(w) => `${w.name} ${w.slug} ${w.planName ?? ''}`}
            searchLabel="Search workspaces"
            sorted={{ key: 'name' }}
            tools={
              <Select
                aria-label="Show"
                className="h-10 w-auto"
                value={show}
                onChange={(e) =>
                  router.replace(e.target.value === 'all' ? '/console/workspaces' : `?show=${e.target.value}`)
                }
              >
                {shows.map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </Select>
            }
            empty={
              show === 'all' ? (
                <Empty title="No workspaces yet" art="projects" action={add}>
                  Create the first one, and its admin gets a link to sign in.
                </Empty>
              ) : (
                <Empty title="No workspace fits this" art="projects" />
              )
            }
          />
        )}
      </Card>
      {adding && (
        <NewWorkspace
          onClose={() => setAdding(false)}
          onMade={(w, name) => {
            setAdding(false);
            setMade({ w, name });
          }}
        />
      )}
      {made && (
        <LinkDialog
          link={made.w.link}
          who={made.name}
          note={
            made.w.invitation.status === 'queued'
              ? 'The invitation is on its way by mail. You can also hand over this link yourself.'
              : `No invitation was sent: ${made.w.invitation.detail}. Give this link to the first admin yourself.`
          }
          onClose={() => router.push(`/console/workspaces/${made.w.id}`)}
        />
      )}
    </>
  );
}

export default function Page() {
  return (
    <Suspense>
      <Workspaces />
    </Suspense>
  );
}
