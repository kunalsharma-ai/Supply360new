'use client';
import { type AccessRequest, ROLE_LABELS, Role, canGrant, type UserSummary } from '@s360/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, Copy, KeyRound, Mail, Phone, Plus, ShieldCheck, ShieldOff, UserCog, X } from 'lucide-react';
import { useSearchParams } from 'next/navigation';
import { useEffect, useState, type FormEvent } from 'react';
import { toast } from 'sonner';
import { PageHeader } from '@/components/page-header';
import { useCan, useSession } from '@/components/session';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardHeader } from '@/components/ui/card';
import { Avatar } from '@/components/ui/avatar';
import { DataTable } from '@/components/ui/data-table';
import { Status } from '@/components/ui/status';
import { Tooltip } from '@/components/ui/tooltip';
import { Dialog } from '@/components/ui/dialog';
import { Input, Label } from '@/components/ui/input';
import { Empty, ErrorState, Loading, NoPermission } from '@/components/ui/states';
import { countryName, fmtTime } from '@/lib/ingestion';
import { api, ApiError } from '@/lib/api';
import { cn } from '@/lib/cn';

type Tab = 'people' | 'requests' | 'roles';
type RoleRow = { role: Role; label: string; permissions: string[] };
const errMsg = (e: unknown) => (e instanceof ApiError ? (e.problem.detail ?? e.message) : 'Request failed');

function RolePicker({
  value,
  onChange,
  grantable,
}: {
  value: Role[];
  onChange: (r: Role[]) => void;
  grantable: (r: Role) => boolean;
}) {
  return (
    <fieldset className="grid grid-cols-2 gap-1.5">
      <legend className="mb-1.5 text-xs font-medium text-muted">Roles</legend>
      {Role.options.map((r) => {
        const on = value.includes(r);
        const ok = grantable(r);
        return (
          <label
            key={r}
            className={cn(
              'flex items-center gap-2 rounded-md border border-border px-2.5 py-1.5 text-sm',
              on && 'border-accent/50 bg-accent/10',
              !ok && 'opacity-40',
            )}
          >
            <input
              type="checkbox"
              className="accent-[var(--accent)]"
              checked={on}
              disabled={!ok}
              onChange={() => onChange(on ? value.filter((x) => x !== r) : [...value, r])}
            />
            {ROLE_LABELS[r]}
          </label>
        );
      })}
    </fieldset>
  );
}

/** People who asked for an account. Nobody gets in before an admin has chosen their roles here. */
function Requests({
  items,
  loading,
  error,
  grantable,
}: {
  items: AccessRequest[] | undefined;
  loading: boolean;
  error: unknown;
  grantable: (r: Role) => boolean;
}) {
  const qc = useQueryClient();
  const [open, setOpen] = useState<{ r: AccessRequest; as: 'approve' | 'decline' } | null>(null);
  const [roles, setRoles] = useState<Role[]>([]);
  const decide = useMutation({
    mutationFn: ({ id, body }: { id: string; body: unknown }) =>
      api(`/access-requests/${id}/decision`, { method: 'POST', body }),
    onSuccess: () => {
      toast.success(open?.as === 'approve' ? `${open.r.name} can sign in now` : 'Request declined');
      setOpen(null);
      void qc.invalidateQueries({ queryKey: ['access-requests'] });
      void qc.invalidateQueries({ queryKey: ['users'] });
    },
    onError: (e) => toast.error(errMsg(e)),
  });
  if (loading) return <Loading />;
  if (error) return <ErrorState error={error} />;
  if (!items?.length)
    return (
      <Card>
        <Empty title="Nobody has asked" art="people">
          When someone asks for an account on the sign-in page, you decide about it here.
        </Empty>
      </Card>
    );
  return (
    <>
      <ul className="grid gap-4 lg:grid-cols-2">
        {items.map((r) => (
          <li key={r.id} className="card flex flex-col gap-3 rounded-2xl p-5">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0">
                <h2 className="text-lg font-bold break-words">{r.name}</h2>
                <p className="text-sm text-muted">
                  {[r.designation, r.country && countryName(r.country)].filter(Boolean).join(', ') ||
                    'No job title given'}
                </p>
              </div>
              <Badge tone={r.status === 'pending' ? 'warning' : r.status === 'approved' ? 'success' : 'neutral'}>
                {r.status === 'pending' ? 'Waiting for you' : r.status === 'approved' ? 'Approved' : 'Declined'}
              </Badge>
            </div>
            <ul className="space-y-1.5 text-sm">
              <li className="flex items-center gap-2 break-all">
                <Mail className="size-4 shrink-0 text-accent" aria-hidden /> {r.email}
              </li>
              {r.phone && (
                <li className="flex items-center gap-2">
                  <Phone className="size-4 shrink-0 text-accent" aria-hidden /> {r.phone}
                </li>
              )}
            </ul>
            {r.note && <p className="rounded-xl bg-surface-2 p-3 text-sm break-words">{r.note}</p>}
            {r.reason && <p className="text-sm text-muted">Declined: {r.reason}</p>}
            <p className="text-xs text-muted">Asked on {fmtTime(r.createdAt)}</p>
            {r.status === 'pending' && (
              <>
                <p className={cn('text-sm font-medium', r.emailVerified ? 'text-success' : 'text-warning')}>
                  {r.emailVerified
                    ? 'The address is confirmed.'
                    : 'The address is not confirmed. Check with this person that the request is theirs.'}
                </p>
                <div className="mt-auto flex flex-wrap gap-2">
                  <Button
                    variant="primary"
                    onClick={() => {
                      setRoles([]);
                      setOpen({ r, as: 'approve' });
                    }}
                  >
                    <Check /> Approve
                  </Button>
                  <Button onClick={() => setOpen({ r, as: 'decline' })}>
                    <X /> Decline
                  </Button>
                </div>
              </>
            )}
          </li>
        ))}
      </ul>
      <Dialog
        open={!!open}
        onOpenChange={(o) => !o && setOpen(null)}
        title={open?.as === 'approve' ? `What may ${open.r.name} do?` : `Decline ${open?.r.name ?? ''}?`}
        description={
          open?.as === 'approve'
            ? 'They sign in with the password they chose, and set up two-step sign-in the first time.'
            : 'They do not get an account. They may ask again.'
        }
      >
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (!open) return;
            const reason = String(new FormData(e.currentTarget).get('why') ?? '');
            decide.mutate({
              id: open.r.id,
              body: open.as === 'approve' ? { decision: 'approve', roles } : { decision: 'decline', reason },
            });
          }}
        >
          {open?.as === 'approve' ? (
            <RolePicker value={roles} onChange={setRoles} grantable={grantable} />
          ) : (
            <div>
              <Label htmlFor="why">Reason (kept in the activity log)</Label>
              <Input id="why" name="why" required minLength={3} maxLength={300} />
            </div>
          )}
          <div className="flex justify-end gap-2">
            <Button type="button" onClick={() => setOpen(null)}>
              Cancel
            </Button>
            <Button
              type="submit"
              variant={open?.as === 'approve' ? 'primary' : 'danger'}
              disabled={decide.isPending || (open?.as === 'approve' && !roles.length)}
            >
              {open?.as === 'approve' ? 'Let them in' : 'Decline'}
            </Button>
          </div>
        </form>
      </Dialog>
    </>
  );
}

export default function UsersPage() {
  const me = useSession();
  const canRead = useCan('users.read');
  const canManage = useCan('users.manage');
  const qc = useQueryClient();
  const asked = useSearchParams().get('tab');
  const [tab, setTab] = useState<Tab>(asked === 'requests' && canManage ? 'requests' : 'people');
  const [link, setLink] = useState<{ name: string; url: string; expiresAt: string } | null>(null);
  const [creating, setCreating] = useState(false);
  // From the quick actions at the top of every page.
  const add = useSearchParams().get('add');
  useEffect(() => {
    if (add) setCreating(true);
  }, [add]);
  const [newRoles, setNewRoles] = useState<Role[]>(['supply_executive']);
  const [editing, setEditing] = useState<UserSummary | null>(null);
  const [editRoles, setEditRoles] = useState<Role[]>([]);
  const [disabling, setDisabling] = useState<UserSummary | null>(null);

  const users = useQuery({
    queryKey: ['users'],
    queryFn: () => api<{ items: UserSummary[]; nextCursor: string | null }>('/users?limit=200'),
    enabled: canRead,
  });
  const roles = useQuery({ queryKey: ['roles'], queryFn: () => api<RoleRow[]>('/roles'), enabled: tab === 'roles' });
  const requests = useQuery({
    queryKey: ['access-requests'],
    queryFn: () => api<{ items: AccessRequest[] }>('/access-requests'),
    enabled: canManage,
  });
  const waiting = requests.data?.items.filter((r) => r.status === 'pending').length ?? 0;
  const passwordLink = useMutation({
    mutationFn: (u: UserSummary) =>
      api<{ url: string; expiresAt: string }>(`/users/${u.id}/password-link`, { method: 'POST' }),
    onSuccess: (r, u) => setLink({ name: u.name, ...r }),
    onError: (e) => toast.error(errMsg(e)),
  });
  const grantable = (r: Role) => canGrant(me.permissions, r);
  const done = (msg: string) => {
    toast.success(msg);
    void qc.invalidateQueries({ queryKey: ['users'] });
  };

  const create = useMutation({
    mutationFn: (body: unknown) => api<UserSummary>('/users', { method: 'POST', body }),
    onSuccess: (u) => {
      setCreating(false);
      done(`${u.name} added. They set up two-step sign-in the first time they sign in.`);
    },
    onError: (e) => toast.error(errMsg(e)),
  });
  const setRoles = useMutation({
    mutationFn: ({ id, roles }: { id: string; roles: Role[] }) =>
      api(`/users/${id}/roles`, { method: 'PATCH', body: { roles } }),
    onSuccess: () => {
      setEditing(null);
      done('Roles saved');
    },
    onError: (e) => toast.error(errMsg(e)),
  });
  const setStatus = useMutation({
    mutationFn: ({ id, status, reason }: { id: string; status: 'active' | 'disabled'; reason: string }) =>
      api(`/users/${id}/status`, { method: 'PATCH', body: { status, reason } }),
    onSuccess: (_d, v) => {
      setDisabling(null);
      done(v.status === 'disabled' ? 'Account disabled and signed out everywhere' : 'Account enabled');
    },
    onError: (e) => toast.error(errMsg(e)),
  });

  if (!canRead) return <NoPermission permission="users.read" />;

  const onCreate = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    create.mutate({ name: f.get('name'), email: f.get('email'), password: f.get('password'), roles: newRoles });
  };

  return (
    <>
      <PageHeader
        title="People and roles"
        description="Who can sign in, and what each person may do."
        actions={
          canManage && (
            <Button variant="primary" onClick={() => setCreating(true)}>
              <Plus /> Add person
            </Button>
          )
        }
      />
      <div
        role="tablist"
        aria-label="People and roles"
        className="mb-5 flex w-fit max-w-full flex-wrap gap-1 rounded-2xl border border-border bg-surface p-1.5"
      >
        {(
          [
            ['people', 'People'],
            ...(canManage ? [['requests', 'Requests'] as const] : []),
            ['roles', 'What each role may do'],
          ] as [Tab, string][]
        ).map(([t, label]) => (
          <button
            key={t}
            role="tab"
            aria-selected={tab === t}
            onClick={() => setTab(t)}
            className={cn(
              'inline-flex h-10 items-center gap-2 rounded-xl px-4 text-sm font-semibold transition-colors',
              tab === t ? 'btn-primary' : 'text-muted hover:bg-surface-2 hover:text-text',
            )}
          >
            {label}
            {t === 'requests' && waiting > 0 && (
              <span className="fun-pop rounded-full bg-red-700 px-2 text-xs leading-5 font-bold text-white tabular-nums">
                {waiting}
              </span>
            )}
          </button>
        ))}
      </div>

      {tab === 'requests' && canManage && (
        <Requests
          items={requests.data?.items}
          loading={requests.isLoading}
          error={requests.error}
          grantable={grantable}
        />
      )}

      {tab === 'people' && (
        <Card>
          {users.isLoading ? (
            <Loading />
          ) : users.error ? (
            <ErrorState error={users.error} />
          ) : !users.data?.items.length ? (
            <Empty title="No people yet" />
          ) : (
            <DataTable
              id="people"
              label="People"
              rows={users.data.items}
              rowKey={(u) => u.id}
              search={(u) => `${u.name} ${u.email} ${u.roles.map((r) => ROLE_LABELS[r]).join(' ')}`}
              searchLabel="Search name, e-mail or role"
              columns={[
                {
                  key: 'name',
                  head: 'Name',
                  sort: (u) => u.name,
                  cell: (u) => (
                    <span className="flex items-center gap-3">
                      <Avatar name={u.name} />
                      <span className="min-w-0">
                        <span className="block font-semibold">{u.name}</span>
                        <span className="block text-xs font-normal text-muted">{u.email}</span>
                      </span>
                    </span>
                  ),
                },
                {
                  key: 'roles',
                  head: 'Roles',
                  cell: (u) => (
                    <span className="flex flex-wrap gap-1">
                      {u.roles.map((r) => (
                        <Badge key={r} tone="accent" className="whitespace-nowrap">
                          {ROLE_LABELS[r]}
                        </Badge>
                      ))}
                    </span>
                  ),
                },
                {
                  key: 'mfa',
                  head: 'Two-step',
                  sort: (u) => (u.mfaEnabled ? 1 : 0),
                  cell: (u) => (
                    <Status
                      value="mfa"
                      label={u.mfaEnabled ? 'On' : 'Not set up'}
                      tone={u.mfaEnabled ? 'success' : 'warning'}
                    />
                  ),
                },
                { key: 'status', head: 'Status', sort: (u) => u.status, cell: (u) => <Status value={u.status} /> },
                {
                  key: 'last',
                  head: 'Last sign-in',
                  optional: true,
                  sort: (u) => u.lastSignInAt,
                  cell: (u) => (
                    <span className="whitespace-nowrap text-muted tabular-nums">
                      {u.lastSignInAt ? fmtTime(u.lastSignInAt) : 'Never'}
                    </span>
                  ),
                },
                {
                  key: 'do',
                  head: 'Actions',
                  quiet: true,
                  className: 'text-right',
                  cell: (u) => (
                    <span className="inline-flex flex-wrap justify-end gap-2 xl:flex-nowrap">
                      {canManage && u.id !== me.user.id && u.roles.every(grantable) && (
                        <>
                          <Tooltip label="Roles">
                            <Button
                              size="icon"
                              aria-label="Roles"
                              onClick={() => {
                                setEditing(u);
                                setEditRoles(u.roles);
                              }}
                            >
                              <UserCog />
                            </Button>
                          </Tooltip>
                          {u.status === 'active' && (
                            <Tooltip label="Password link">
                              <Button
                                size="icon"
                                aria-label="Password link"
                                disabled={passwordLink.isPending}
                                onClick={() => passwordLink.mutate(u)}
                              >
                                <KeyRound />
                              </Button>
                            </Tooltip>
                          )}
                          {u.status === 'active' ? (
                            <Tooltip label="Disable">
                              <Button size="icon" aria-label="Disable" onClick={() => setDisabling(u)}>
                                <ShieldOff />
                              </Button>
                            </Tooltip>
                          ) : (
                            <Tooltip label="Enable">
                              <Button
                                size="icon"
                                aria-label="Enable"
                                onClick={() =>
                                  setStatus.mutate({ id: u.id, status: 'active', reason: 'Re-enabled by admin' })
                                }
                              >
                                <ShieldCheck />
                              </Button>
                            </Tooltip>
                          )}
                        </>
                      )}
                      {u.id === me.user.id && <span className="text-xs text-muted">You</span>}
                    </span>
                  ),
                },
              ]}
            />
          )}
        </Card>
      )}

      {tab === 'roles' && (
        <Card>
          <CardHeader title="Role matrix" description="Give a person one role or several." />
          {roles.isLoading ? (
            <Loading />
          ) : roles.error ? (
            <ErrorState error={roles.error} />
          ) : (
            <ul className="divide-y divide-border">
              {roles.data?.map((r) => (
                <li key={r.role} className="px-5 py-4">
                  <p className="text-sm font-medium">{r.label}</p>
                  <div className="mt-2 flex flex-wrap gap-1">
                    {r.permissions.map((p) => (
                      <code key={p} className="rounded bg-surface-2 px-1.5 py-0.5 font-mono text-xs text-muted">
                        {p}
                      </code>
                    ))}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>
      )}

      <Dialog
        open={creating}
        onOpenChange={setCreating}
        title="Add a person"
        description="They sign in with this password and set up an authenticator app at first sign-in."
      >
        <form onSubmit={onCreate} className="space-y-4">
          <div>
            <Label htmlFor="n-name">Full name</Label>
            <Input id="n-name" name="name" required minLength={2} />
          </div>
          <div>
            <Label htmlFor="n-email">Work e-mail</Label>
            <Input id="n-email" name="email" type="email" required />
          </div>
          <div>
            <Label htmlFor="n-pass">Initial password</Label>
            <Input id="n-pass" name="password" type="password" required minLength={14} autoComplete="new-password" />
            <p className="mt-1 text-xs text-muted">
              At least 14 characters with letters and numbers. Share it securely.
            </p>
          </div>
          <RolePicker value={newRoles} onChange={setNewRoles} grantable={grantable} />
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setCreating(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" disabled={create.isPending || !newRoles.length}>
              Add person
            </Button>
          </div>
        </form>
      </Dialog>

      <Dialog
        open={!!editing}
        onOpenChange={(o) => !o && setEditing(null)}
        title={`Roles for ${editing?.name ?? ''}`}
        description="Changes apply at their next request and are recorded in the audit log."
      >
        <RolePicker value={editRoles} onChange={setEditRoles} grantable={grantable} />
        <div className="flex justify-end gap-2 pt-5">
          <Button variant="secondary" onClick={() => setEditing(null)}>
            Cancel
          </Button>
          <Button
            variant="primary"
            disabled={!editRoles.length || setRoles.isPending}
            onClick={() => editing && setRoles.mutate({ id: editing.id, roles: editRoles })}
          >
            Save roles
          </Button>
        </div>
      </Dialog>

      <Dialog
        open={!!disabling}
        onOpenChange={(o) => !o && setDisabling(null)}
        title={`Disable ${disabling?.name ?? ''}?`}
        description="They are signed out everywhere at once and cannot sign in until enabled again."
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const reason = String(new FormData(e.currentTarget).get('reason') ?? '');
            if (disabling) setStatus.mutate({ id: disabling.id, status: 'disabled', reason });
          }}
          className="space-y-4"
        >
          <div>
            <Label htmlFor="reason">Reason (kept in the audit log)</Label>
            <Input id="reason" name="reason" required minLength={3} />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setDisabling(null)}>
              Cancel
            </Button>
            <Button type="submit" variant="danger" disabled={setStatus.isPending}>
              Disable account
            </Button>
          </div>
        </form>
      </Dialog>

      <Dialog
        open={!!link}
        onOpenChange={(o) => !o && setLink(null)}
        title={`Password link for ${link?.name ?? ''}`}
        description="Give it to this person only, in a way you trust. It works once."
      >
        <code
          data-testid="password-link"
          className="block rounded-xl border border-border bg-surface-2 p-3 font-mono text-sm break-all"
        >
          {link?.url}
        </code>
        <p className="mt-2 text-sm text-muted">
          It runs out on {fmtTime(link?.expiresAt ?? null)}. You will not see it again after closing this window.
        </p>
        <div className="mt-5 flex justify-end">
          <Button
            variant="primary"
            onClick={() =>
              void navigator.clipboard.writeText(link?.url ?? '').then(
                () => toast.success('Link copied'),
                () => toast.error('Copying is blocked here. Select the link and copy it.'),
              )
            }
          >
            <Copy /> Copy the link
          </Button>
        </div>
      </Dialog>
    </>
  );
}
