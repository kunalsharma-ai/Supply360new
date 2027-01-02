'use client';
import { ROLE_LABELS, type ConsoleUser, type OneTimeLink, type Role } from '@s360/contracts';
import { Ban, KeyRound, RotateCcw } from 'lucide-react';
import Link from 'next/link';
import { useState, type ReactNode } from 'react';
import { ago, fmtDate } from '@/lib/ingestion';
import { Badge } from '../ui/badge';
import { Button } from '../ui/button';
import { DataTable, type Column } from '../ui/data-table';
import { Empty } from '../ui/states';
import { LinkDialog, OnBadge, ReasonDialog } from './parts';
import { useAct, useMay } from './session';

/** People of one workspace (`here`), or of all of them, one page at a time. */
export function PeopleTable({
  items,
  here,
  tools,
  footer,
  pageSize,
}: {
  items: ConsoleUser[];
  here?: boolean;
  tools?: ReactNode;
  footer?: ReactNode;
  pageSize?: number;
}) {
  const may = useMay('users.manage');
  const [who, setWho] = useState<ConsoleUser | null>(null);
  const [link, setLink] = useState<{ link: OneTimeLink; who: string } | null>(null);
  const act = useAct(() => setWho(null));
  const make = useAct<OneTimeLink>();
  const columns: Column<ConsoleUser>[] = [
    {
      key: 'name',
      head: 'Name',
      wide: true,
      cell: (u) => (
        <span>
          <span className="font-semibold">{u.name}</span>
          <span className="block text-sm font-normal break-all text-muted">{u.email}</span>
        </span>
      ),
    },
    ...(here
      ? []
      : [
          {
            key: 'ws',
            head: 'Workspace',
            cell: (u: ConsoleUser) => (
              <Link href={`/console/workspaces/${u.workspaceId}`} className="hover:text-accent hover:underline">
                {u.workspace}
              </Link>
            ),
          },
        ]),
    { key: 'roles', head: 'Roles', cell: (u) => u.roles.map((r) => ROLE_LABELS[r as Role] ?? r).join(', ') },
    { key: 'status', head: 'Status', cell: (u) => <OnBadge s={u.status} /> },
    {
      key: 'mfa',
      head: 'Two-step',
      optional: true,
      cell: (u) => <Badge tone={u.mfaEnabled ? 'success' : 'neutral'}>{u.mfaEnabled ? 'On' : 'Not yet'}</Badge>,
    },
    {
      key: 'last',
      head: 'Last sign-in',
      optional: true,
      cell: (u) => (u.lastSignInAt ? ago(u.lastSignInAt) : <span className="text-muted">Never</span>),
    },
    { key: 'made', head: 'Added', optional: 'off', cell: (u) => fmtDate(u.createdAt) },
    ...(may
      ? [
          {
            key: 'do',
            head: 'Actions',
            quiet: true,
            cell: (u: ConsoleUser) => (
              <span className="flex flex-wrap justify-end gap-2">
                {u.status === 'active' && (
                  <Button
                    size="sm"
                    disabled={make.isPending}
                    aria-label={`Password link for ${u.name}`}
                    onClick={() =>
                      make.mutate(
                        { path: `/users/${u.id}/password-link` },
                        { onSuccess: (l) => setLink({ link: l, who: u.name }) },
                      )
                    }
                  >
                    <KeyRound /> Password link
                  </Button>
                )}
                <Button
                  size="sm"
                  variant={u.status === 'active' ? 'danger' : 'secondary'}
                  aria-label={`${u.status === 'active' ? 'Disable' : 'Enable'} ${u.name}`}
                  onClick={() => setWho(u)}
                >
                  {u.status === 'active' ? <Ban /> : <RotateCcw />} {u.status === 'active' ? 'Disable' : 'Enable'}
                </Button>
              </span>
            ),
          },
        ]
      : []),
  ];
  const off = who?.status === 'disabled';
  return (
    <>
      <DataTable
        id={here ? 'console-workspace-people' : 'console-people'}
        label="People"
        rows={items}
        columns={columns}
        rowKey={(u) => u.id}
        rowTestId="person-row"
        search={here ? (u) => `${u.name} ${u.email}` : undefined}
        searchLabel="Search people"
        tools={tools}
        footer={footer}
        pageSize={pageSize}
        empty={<Empty title="Nobody fits this" art="people" />}
      />
      {who && (
        <ReasonDialog
          title={off ? `Enable ${who.name}?` : `Disable ${who.name}?`}
          description={
            off
              ? 'They can sign in again with the password and phone they had.'
              : 'They are signed out at once and cannot sign in. What they did stays.'
          }
          button={off ? 'Enable' : 'Disable'}
          danger={!off}
          busy={act.isPending}
          onClose={() => setWho(null)}
          onGo={(reason) =>
            act.mutate({
              path: `/users/${who.id}/status`,
              body: { status: off ? 'active' : 'disabled', reason },
              done: off ? 'Enabled' : 'Disabled',
            })
          }
        />
      )}
      {link && (
        <LinkDialog
          link={link.link}
          who={link.who}
          note={link.link.mailed ? 'It was sent to them by mail as well.' : 'No mail was sent. Hand it over yourself.'}
          onClose={() => setLink(null)}
        />
      )}
    </>
  );
}
