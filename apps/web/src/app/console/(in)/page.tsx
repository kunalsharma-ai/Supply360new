'use client';
import type { ConsoleAuditEvent, ConsoleOverview } from '@s360/contracts';
import { ArrowRight, CircleCheck } from 'lucide-react';
import Link from 'next/link';
import { MonthBars } from '@/components/console/month-bars';
import { Num } from '@/components/console/parts';
import { LogLines } from '@/components/console/log-lines';
import { useConsole, useMay } from '@/components/console/session';
import { Top } from '@/components/console/shell';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { ErrorState, Skeleton } from '@/components/ui/states';

export default function Overview() {
  const q = useConsole<ConsoleOverview>('/overview');
  const log = useConsole<{ items: ConsoleAuditEvent[] }>('/audit?limit=8', useMay('audit.read'));
  const d = q.data;
  if (q.error)
    return (
      <>
        <Top /> <ErrorState error={q.error} />
      </>
    );
  if (!d)
    return (
      <>
        <Top />
        <Card>
          <Skeleton rows={6} />
        </Card>
      </>
    );
  const w = d.workspaces;
  return (
    <>
      <Top />
      <div className="stagger mb-8 grid grid-cols-2 gap-x-6 gap-y-8 xl:grid-cols-4" data-testid="console-numbers">
        <Num
          label="Active workspaces"
          value={w.active}
          hint={w.suspended ? `${w.suspended} suspended` : `of ${w.total}`}
          href="/console/workspaces"
        />
        <Num label="Active people" value={d.users} hint="in all workspaces" href="/console/people" />
        <Num
          label="Waiting for a price"
          value={d.prices.asked}
          hint={d.prices.confirmed ? `${d.prices.confirmed} confirmed, to be launched` : 'Nothing waits to be launched'}
          href="/console/prices?show=asked"
        />
        <Num
          label="Open tickets"
          value={d.tickets.open}
          hint={`${d.tickets.resolved} settled so far`}
          href="/console/tickets"
        />
        {d.subscriptions && (
          <Num
            label="On trial"
            value={w.trial}
            hint={w.endingSoon ? `${w.endingSoon} subscriptions end soon` : 'Nothing ends soon'}
            href="/console/workspaces?show=trial"
          />
        )}
      </div>
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.35fr)]">
        <Card>
          <CardHeader title="Waits for you" />
          {d.attention.length ? (
            <ul className="divide-y divide-border">
              {d.attention.map((a) => (
                <li key={a.href}>
                  <Link
                    href={a.href}
                    className="group flex items-center justify-between gap-3 px-5 py-4 font-semibold hover:text-accent"
                  >
                    {a.text}
                    <ArrowRight
                      className="size-4 shrink-0 transition-transform group-hover:translate-x-1"
                      aria-hidden
                    />
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <CardBody>
              <p className="flex items-center gap-2.5 text-muted">
                <CircleCheck className="size-5 text-success" aria-hidden /> Nothing waits right now.
              </p>
            </CardBody>
          )}
        </Card>
        <Card>
          <CardHeader title="New workspaces" description="In each of the last twelve months" />
          <CardBody>
            <MonthBars months={d.newWorkspaces} />
          </CardBody>
        </Card>
      </div>
      {log.data && (
        <Card className="mt-6">
          <CardHeader
            title="Last changes"
            action={
              <Link href="/console/log" className="text-sm font-semibold text-accent hover:underline">
                Whole log
              </Link>
            }
          />
          <LogLines items={log.data.items} />
        </Card>
      )}
    </>
  );
}
