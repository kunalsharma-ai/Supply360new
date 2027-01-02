'use client';
import { CONSOLE_ROLES, type ConsoleAdmin, type ConsoleRole, type OneTimeLink } from '@s360/contracts';
import { Ban, KeyRound, Plus, RotateCcw, Smartphone } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { LinkDialog, OnBadge } from '@/components/console/parts';
import { useAct, useAdmin, useConsole, useMay } from '@/components/console/session';
import { Top } from '@/components/console/shell';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { DataTable, type Column } from '@/components/ui/data-table';
import { Dialog } from '@/components/ui/dialog';
import { Field } from '@/components/ui/field';
import { Input, Select } from '@/components/ui/input';
import { ErrorState, Skeleton } from '@/components/ui/states';
import { ago } from '@/lib/ingestion';

const ROLES = Object.entries(CONSOLE_ROLES) as [ConsoleRole, (typeof CONSOLE_ROLES)[ConsoleRole]][];
type Made = { link: OneTimeLink; who: string };

export default function Admins() {
  const q = useConsole<{ items: ConsoleAdmin[] }>('/admins');
  const me = useAdmin();
  const may = useMay('admins.manage');
  const [adding, setAdding] = useState(false);
  const [made, setMade] = useState<Made | null>(null);
  const [lost, setLost] = useState<ConsoleAdmin | null>(null);
  const act = useAct();
  const link = useAct<OneTimeLink>();
  const invite = useAct<{ link: OneTimeLink }>();
  const makeLink = (a: ConsoleAdmin, resetCode: boolean) =>
    link.mutate(
      { path: `/admins/${a.id}/password-link`, body: { resetCode } },
      {
        onSuccess: (l) => {
          setLost(null);
          setMade({ link: l, who: a.name });
        },
      },
    );
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const body = Object.fromEntries(new FormData(e.currentTarget));
    invite.mutate(
      { path: '/admins', body },
      {
        onSuccess: (r) => {
          setAdding(false);
          setMade({ link: r.link, who: String(body.name) });
        },
      },
    );
  };
  const columns: Column<ConsoleAdmin>[] = [
    {
      key: 'name',
      head: 'Name',
      wide: true,
      sort: (a) => a.name,
      cell: (a) => (
        <span>
          <span className="font-semibold">{a.name}</span>
          {a.id === me.id && <span className="text-muted"> (you)</span>}
          <span className="block text-sm font-normal break-all text-muted">{a.email}</span>
        </span>
      ),
    },
    {
      key: 'role',
      head: 'Role',
      cell: (a) =>
        may && a.id !== me.id ? (
          <Select
            aria-label={`Role of ${a.name}`}
            className="h-9 w-auto"
            value={a.role}
            disabled={act.isPending}
            onChange={(e) =>
              act.mutate({
                path: `/admins/${a.id}`,
                method: 'PATCH',
                body: { role: e.target.value },
                done: 'Role changed',
              })
            }
          >
            {ROLES.map(([k, r]) => (
              <option key={k} value={k}>
                {r.name}
              </option>
            ))}
          </Select>
        ) : (
          CONSOLE_ROLES[a.role].name
        ),
    },
    {
      key: 'status',
      head: 'Status',
      cell: (a) =>
        a.status === 'active' && !a.ready ? <Badge tone="warning">Invited</Badge> : <OnBadge s={a.status} />,
    },
    {
      key: 'mfa',
      head: 'Two-step',
      cell: (a) => <Badge tone={a.mfaEnabled ? 'success' : 'neutral'}>{a.mfaEnabled ? 'On' : 'Not yet'}</Badge>,
    },
    {
      key: 'last',
      head: 'Last sign-in',
      cell: (a) => (a.lastSignInAt ? ago(a.lastSignInAt) : <span className="text-muted">Never</span>),
    },
    ...(may
      ? [
          {
            key: 'do',
            head: 'Actions',
            quiet: true,
            cell: (a: ConsoleAdmin) =>
              a.id !== me.id && (
                <span className="flex flex-wrap justify-end gap-2">
                  {a.status === 'active' && (
                    <Button size="sm" aria-label={`New link for ${a.name}`} onClick={() => setLost(a)}>
                      <KeyRound /> New link
                    </Button>
                  )}
                  <Button
                    size="sm"
                    variant={a.status === 'active' ? 'danger' : 'secondary'}
                    aria-label={`${a.status === 'active' ? 'Disable' : 'Enable'} ${a.name}`}
                    disabled={act.isPending}
                    onClick={() =>
                      act.mutate({
                        path: `/admins/${a.id}`,
                        method: 'PATCH',
                        body: { status: a.status === 'active' ? 'disabled' : 'active' },
                        done: a.status === 'active' ? 'Disabled and signed out' : 'Enabled',
                      })
                    }
                  >
                    {a.status === 'active' ? <Ban /> : <RotateCcw />} {a.status === 'active' ? 'Disable' : 'Enable'}
                  </Button>
                </span>
              ),
          },
        ]
      : []),
  ];
  return (
    <>
      <Top
        actions={
          may && (
            <Button variant="primary" onClick={() => setAdding(true)}>
              <Plus /> New admin
            </Button>
          )
        }
      />
      <Card>
        {q.error ? (
          <ErrorState error={q.error} />
        ) : !q.data ? (
          <Skeleton />
        ) : (
          <DataTable
            id="console-admins"
            label="Console admins"
            rows={q.data.items}
            columns={columns}
            rowKey={(a) => a.id}
            rowTestId="admin-row"
          />
        )}
      </Card>
      <Card className="mt-6">
        <CardHeader title="What each role may do" />
        <CardBody>
          <dl className="grid gap-5 sm:grid-cols-2 xl:grid-cols-4">
            {ROLES.map(([k, r]) => (
              <div key={k} className="stat">
                <dt className="font-bold">{r.name}</dt>
                <dd className="mt-1 text-sm text-muted">{r.about}</dd>
              </div>
            ))}
          </dl>
        </CardBody>
      </Card>
      {adding && (
        <Dialog
          open
          onOpenChange={(o) => !o && setAdding(false)}
          title="New Console admin"
          description="They choose a password with a one-time link, and set up two-step sign-in."
        >
          <form onSubmit={submit} className="space-y-4">
            <Field label="Name" required>
              <Input name="name" minLength={2} maxLength={120} autoFocus />
            </Field>
            <Field label="E-mail" required>
              <Input name="email" type="email" maxLength={254} />
            </Field>
            <Field label="Role">
              <Select name="role" defaultValue="support">
                {ROLES.map(([k, r]) => (
                  <option key={k} value={k}>
                    {r.name}: {r.about}
                  </option>
                ))}
              </Select>
            </Field>
            <div className="flex justify-end gap-2">
              <Button type="button" onClick={() => setAdding(false)}>
                Cancel
              </Button>
              <Button type="submit" variant="primary" disabled={invite.isPending}>
                <Plus /> Add
              </Button>
            </div>
          </form>
        </Dialog>
      )}
      {lost && (
        <Dialog
          open
          onOpenChange={(o) => !o && setLost(null)}
          title={`A new link for ${lost.name}`}
          description="The old password works until they choose a new one with the link."
        >
          <div className="flex flex-wrap justify-end gap-2">
            {lost.mfaEnabled && (
              <Button variant="danger" disabled={link.isPending} onClick={() => makeLink(lost, true)}>
                <Smartphone /> They lost the phone too
              </Button>
            )}
            <Button variant="primary" disabled={link.isPending} onClick={() => makeLink(lost, false)}>
              <KeyRound /> Make the link
            </Button>
          </div>
        </Dialog>
      )}
      {made && (
        <LinkDialog
          link={made.link}
          who={made.who}
          note={made.link.mailed ? 'It was sent to them by mail as well.' : 'No mail was sent. Hand it over yourself.'}
          onClose={() => setMade(null)}
        />
      )}
    </>
  );
}
