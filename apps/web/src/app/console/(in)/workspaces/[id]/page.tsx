'use client';
import type { ConsoleUser, WorkspaceDetail } from '@s360/contracts';
import { ArrowLeft, Ban, Check, Mail, Pencil, RotateCcw, X } from 'lucide-react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { LogLines } from '@/components/console/log-lines';
import { featureName, Num, OnBadge, ReasonDialog, SubBadge } from '@/components/console/parts';
import { PeopleTable } from '@/components/console/people-table';
import { useAct, useConsole, useMay, useSubscriptions } from '@/components/console/session';
import { Top } from '@/components/console/shell';
import { SubscriptionForm } from '@/components/console/subscription-form';
import { Button } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { Dialog } from '@/components/ui/dialog';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Empty, ErrorState, Skeleton } from '@/components/ui/states';
import { Tabs } from '@/components/ui/tabs';
import { ALL_FEATURES } from '@s360/contracts';
import { ago, fmtDate } from '@/lib/ingestion';

const back = (
  <Link
    href="/console/workspaces"
    className="inline-flex min-h-8 items-center gap-1.5 text-sm font-semibold text-accent hover:underline"
  >
    <ArrowLeft className="size-4" /> All workspaces
  </Link>
);
const neverIn = (users: ConsoleUser[]) => {
  const admins = users
    .filter((u) => u.status === 'active' && u.roles.includes('tenant_admin'))
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  return admins[0] && !admins[0].lastSignInAt ? admins[0] : null;
};

export default function WorkspacePage() {
  const { id } = useParams<{ id: string }>();
  const q = useConsole<WorkspaceDetail>(`/workspaces/${id}`);
  const may = useMay('workspaces.manage');
  const seesPeople = useMay('users.read');
  const seesLog = useMay('audit.read');
  const subscriptions = useSubscriptions();
  const [tab, setTab] = useState<'plan' | 'people' | 'log'>('plan');
  const [open, setOpen] = useState<'status' | 'rename' | null>(null);
  const act = useAct(() => setOpen(null));
  const w = q.data;
  if (!w)
    return (
      <>
        <Top title="Workspace" say="" above={back} />
        {q.error ? (
          <ErrorState error={q.error} />
        ) : (
          <Card>
            <Skeleton />
          </Card>
        )}
      </>
    );
  const suspended = w.status === 'suspended';
  const invitee = neverIn(w.users);
  const path = `/workspaces/${id}`;
  const rename = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const name = String(new FormData(e.currentTarget).get('name'));
    act.mutate({ path, method: 'PATCH', body: { name }, done: 'Renamed' });
  };
  return (
    <>
      <Top
        title={w.name}
        above={back}
        say={
          <span className="flex flex-wrap items-center gap-2">
            <OnBadge s={w.status} /> {subscriptions && <SubBadge s={w.subscription} />} Signs in as {w.slug}, since{' '}
            {fmtDate(w.createdAt)}
          </span>
        }
        actions={
          may && (
            <>
              {invitee && (
                <Button
                  disabled={act.isPending}
                  onClick={() =>
                    act.mutate({ path: `${path}/invite`, done: `Invitation on its way to ${invitee.email}` })
                  }
                >
                  <Mail /> Send invitation again
                </Button>
              )}
              <Button onClick={() => setOpen('rename')}>
                <Pencil /> Rename
              </Button>
              <Button variant={suspended ? 'primary' : 'danger'} onClick={() => setOpen('status')}>
                {suspended ? <RotateCcw /> : <Ban />} {suspended ? 'Reinstate' : 'Suspend'}
              </Button>
            </>
          )
        }
      />
      <div className="mb-8 grid grid-cols-2 gap-x-6 gap-y-6 sm:max-w-2xl">
        <Num
          label="Active people"
          value={w.activeUsers}
          hint={subscriptions ? (w.userLimit ? `of ${w.userLimit} allowed` : 'No limit') : undefined}
        />
        <Num
          label="Features on"
          value={ALL_FEATURES.length - w.featuresOff.length}
          hint={w.lastSignInAt ? `Last sign-in ${ago(w.lastSignInAt)}` : 'Nobody has signed in yet'}
        />
      </div>
      <Tabs
        label="About this workspace"
        value={tab}
        onChange={setTab}
        items={[
          { key: 'plan', label: subscriptions ? 'Plan and limits' : 'Features' },
          ...(seesPeople
            ? [
                {
                  key: 'people' as const,
                  label: 'People',
                  extra: <span className="ml-1.5 opacity-75">{w.users.length}</span>,
                },
              ]
            : []),
          ...(seesLog ? [{ key: 'log' as const, label: 'History' }] : []),
        ]}
      />
      {tab === 'plan' && (
        <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
          {subscriptions && <SubscriptionForm key={JSON.stringify(w.settings)} w={w} readOnly={!may} />}
          <Card>
            <CardHeader
              title="What the workspace can use"
              description={
                subscriptions
                  ? 'From the plan, the exceptions and the Features page'
                  : 'Everything, except what the Features page switches off for everybody'
              }
            />
            <CardBody>
              <ul className="space-y-2.5">
                {ALL_FEATURES.map((f) => {
                  const off = w.featuresOff.includes(f);
                  return (
                    <li key={f} className="flex items-center gap-2.5">
                      {off ? (
                        <X className="size-4.5 text-muted" aria-hidden />
                      ) : (
                        <Check className="size-4.5 text-success" aria-hidden />
                      )}
                      <span className={off ? 'text-muted' : 'font-semibold'}>{featureName(f)}</span>
                      <span className="ml-auto text-sm text-muted">{off ? 'Off' : 'On'}</span>
                    </li>
                  );
                })}
              </ul>
            </CardBody>
          </Card>
        </div>
      )}
      {tab === 'people' && (
        <Card>
          <PeopleTable items={w.users} here />
        </Card>
      )}
      {tab === 'log' && (
        <Card>
          {w.history.length ? <LogLines items={w.history} here /> : <Empty title="Nothing was changed yet" />}
        </Card>
      )}
      {open === 'status' && (
        <ReasonDialog
          title={suspended ? `Reinstate ${w.name}?` : `Suspend ${w.name}?`}
          description={
            suspended
              ? 'Everybody can sign in again, and the workspace goes on where it stopped.'
              : `${w.activeUsers} people are signed out and cannot come back, and nothing more is sent. Nothing is deleted.`
          }
          button={suspended ? 'Reinstate' : 'Suspend'}
          danger={!suspended}
          busy={act.isPending}
          onClose={() => setOpen(null)}
          onGo={(reason) =>
            act.mutate({
              path: `${path}/status`,
              body: { status: suspended ? 'active' : 'suspended', reason },
              done: suspended ? 'Reinstated' : 'Suspended',
            })
          }
        />
      )}
      {open === 'rename' && (
        <Dialog open onOpenChange={(o) => !o && setOpen(null)} title="Rename the workspace">
          <form onSubmit={rename} className="space-y-4">
            <Field label="Name" required hint={`The sign-in name stays ${w.slug}.`}>
              <Input name="name" defaultValue={w.name} minLength={2} maxLength={120} autoFocus />
            </Field>
            <div className="flex justify-end gap-2">
              <Button type="button" onClick={() => setOpen(null)}>
                Cancel
              </Button>
              <Button type="submit" variant="primary" disabled={act.isPending}>
                Save
              </Button>
            </div>
          </form>
        </Dialog>
      )}
    </>
  );
}
