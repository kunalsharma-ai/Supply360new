'use client';
import type { UserSummary } from '@s360/contracts';
import { useQuery } from '@tanstack/react-query';
import {
  CircleDashed,
  Database,
  FileLock2,
  Fingerprint,
  KeyRound,
  LogOut,
  type LucideIcon,
  ScrollText,
  ShieldCheck,
  UserRoundX,
  Webhook,
} from 'lucide-react';
import Link from 'next/link';
import { PageHeader } from '@/components/page-header';
import { useCan } from '@/components/session';
import { Avatar } from '@/components/ui/avatar';
import { Card, CardHeader } from '@/components/ui/card';
import { ErrorState, NoPermission, Skeleton } from '@/components/ui/states';
import { Status } from '@/components/ui/status';
import { api } from '@/lib/api';

/** What the code does today. Each line names something that is built and tested, not a plan. */
const CONTROLS: { name: string; icon: LucideIcon; note: string }[] = [
  {
    name: 'Every workspace sees only its own data',
    icon: Database,
    note: 'The database itself filters every table by workspace.',
  },
  {
    name: 'Two-step sign-in',
    icon: Fingerprint,
    note: 'A password and a code from the phone at every sign-in. A code works once.',
  },
  { name: 'Account lock', icon: UserRoundX, note: 'Five wrong passwords lock an account for 15 minutes.' },
  {
    name: 'Sign-out ends the session at once',
    icon: LogOut,
    note: 'The same happens the moment an account is switched off.',
  },
  {
    name: 'A record nobody can change',
    icon: ScrollText,
    note: 'The app can add to the audit log, but never edit or delete it.',
  },
  {
    name: 'Protection from other websites',
    icon: ShieldCheck,
    note: 'Another site cannot send a change in your name.',
  },
  { name: 'Secrets are encrypted', icon: FileLock2, note: 'Sign-in keys and passwords of connections (AES-256-GCM).' },
  {
    name: 'Signed messages from other systems',
    icon: Webhook,
    note: 'A message with a wrong signature, or an old one, is refused.',
  },
];
const PLANNED = { name: 'Single sign-on with a company account', note: 'Not built yet.' };

export default function SecurityPage() {
  const can = useCan('security.read');
  const canUsers = useCan('users.read');
  const users = useQuery({
    queryKey: ['users'],
    queryFn: () => api<{ items: UserSummary[] }>('/users?limit=200'),
    enabled: can && canUsers,
  });
  if (!can) return <NoPermission permission="security.read" />;
  const active = (users.data?.items ?? []).filter((u) => u.status === 'active');
  const pending = active.filter((u) => !u.mfaEnabled);
  const ready = active.length - pending.length;
  return (
    <>
      <PageHeader title="Security" description="What protects this workspace, and accounts that need attention." />
      <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader
            title="What protects this workspace"
            action={<Status value="on" tone="success" label={`${CONTROLS.length} on`} />}
          />
          <ul className="grid sm:grid-cols-2">
            {CONTROLS.map((c) => (
              <li key={c.name} className="flex items-start gap-3.5 px-5 py-4">
                <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-success/12 text-success">
                  <c.icon className="size-5" aria-hidden />
                </span>
                <div className="min-w-0">
                  <p className="text-sm font-bold">{c.name}</p>
                  <p className="mt-0.5 text-sm text-pretty text-muted">{c.note}</p>
                </div>
              </li>
            ))}
          </ul>
          <p className="flex items-center gap-2.5 border-t border-border px-5 py-4 text-sm text-muted">
            <CircleDashed className="size-4 shrink-0" aria-hidden />
            <span>
              <span className="font-semibold text-text">{PLANNED.name}.</span> {PLANNED.note}
            </span>
          </p>
        </Card>
        <Card>
          <CardHeader title="Two-step sign-in" description="Active accounts that never finished setting it up" />
          {!canUsers ? (
            <p className="p-5 text-sm text-muted">Your role does not show the people of this workspace.</p>
          ) : users.error ? (
            <ErrorState error={users.error} />
          ) : !users.data ? (
            <Skeleton rows={3} />
          ) : (
            <>
              <div className="px-5 pt-5">
                <p className="font-display text-2xl font-bold tabular-nums">
                  {ready}{' '}
                  <span className="text-base font-semibold text-muted">of {active.length} people are set up</span>
                </p>
                <div className="mt-3 h-2.5 overflow-hidden rounded-full bg-surface-3" aria-hidden>
                  <div
                    className="h-full rounded-full bg-success"
                    style={{ width: `${active.length ? (ready / active.length) * 100 : 0}%` }}
                  />
                </div>
              </div>
              {pending.length ? (
                <ul className="mt-3 divide-y divide-border">
                  {pending.map((u) => (
                    <li key={u.id} className="flex items-center gap-3 px-5 py-3 text-sm">
                      <Avatar name={u.name} />
                      <span className="min-w-0">
                        <span className="block truncate font-semibold">{u.name}</span>
                        <span className="block truncate text-xs text-muted">{u.email}</span>
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="flex items-center gap-2 p-5 text-sm">
                  <ShieldCheck className="size-4 text-success" aria-hidden /> Everybody is protected.
                </p>
              )}
              <p className="border-t border-border px-5 py-4">
                <Link
                  href="/users"
                  className="inline-flex items-center gap-2 text-sm font-semibold text-accent underline underline-offset-4"
                >
                  <KeyRound className="size-4" aria-hidden /> Open people and roles
                </Link>
              </p>
            </>
          )}
        </Card>
      </div>
    </>
  );
}
