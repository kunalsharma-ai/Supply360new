'use client';
import {
  CheckCircle2,
  CircleDashed,
  Clock,
  MapPin,
  PieChart,
  Rocket,
  Send,
  Target,
  Users,
  XCircle,
} from 'lucide-react';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { ProgressRing } from '@/components/fun/progress-ring';
import { Button } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { countryName, fmtDate, fmtRange, plain, rangeOf, type ProjectDetail } from '@/lib/ingestion';
import { ClientLogo } from './parts';

function Fact({ icon: Icon, label, children }: { icon: typeof Users; label: string; children: ReactNode }) {
  return (
    <div className="relative min-h-9 pl-12">
      <dt className="text-xs text-muted">
        <span className="absolute top-0 left-0 grid size-9 place-items-center rounded-lg bg-accent/10 text-accent">
          <Icon className="size-4" aria-hidden />
        </span>
        {label}
      </dt>
      <dd className="text-sm font-medium">{children}</dd>
    </div>
  );
}

/** The client and what they asked for, in one look. Everything here comes from SampTrek. */
export function BriefCard({ d }: { d: ProjectDetail }) {
  const mine = d.markets.filter((m) => m.isSupply360Vendor);
  const ms = mine.length ? mine : d.markets;
  const groups = [...new Set(ms.flatMap((m) => (m.targetGroup ? [m.targetGroup] : [])))];
  const target = mine.reduce((a, m) => a + (m.vendorTarget ?? 0), 0);
  const done = mine.reduce((a, m) => a + (m.vendorCompletes ?? 0), 0);
  return (
    <Card data-testid="client-brief">
      <CardBody>
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex min-w-0 items-center gap-4">
            <ClientLogo name={d.clientName} logo={d.clientLogo} />
            <div className="min-w-0">
              <p className="text-xs text-muted">Client</p>
              <h2 className="text-xl font-semibold tracking-tight break-words">
                {d.clientName ?? 'Not set in SampTrek'}
              </h2>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <ProgressRing id="brief-ring" value={target ? done / target : 0}>
              {target ? Math.round((done / target) * 100) : 0}%
            </ProgressRing>
            <p className="text-sm">
              <span className="text-lg font-semibold tabular-nums">{done}</span>
              <span className="text-muted"> of {target}</span>
              <span className="block text-xs text-muted">completes done</span>
            </p>
          </div>
        </div>
        <dl className="mt-5 grid gap-4 border-t border-border pt-5 sm:grid-cols-2">
          <Fact icon={Users} label="Who they need">
            {groups.length ? groups.join(', ') : plain(d.category)}
            {groups.length > 0 && d.category && (
              <span className="block text-xs font-normal text-muted">{plain(d.category)}</span>
            )}
          </Fact>
          <Fact icon={MapPin} label="Where">
            {ms.map((m) => countryName(m.countryCode)).join(', ') || '—'}
          </Fact>
          <Fact icon={Clock} label="Survey length">
            {fmtRange(rangeOf(ms.map((m) => m.loiMinutes)), ' minutes')}
          </Fact>
          <Fact icon={Target} label="How many people qualify">
            {fmtRange(rangeOf(ms.map((m) => m.irPercent)), '%')}
          </Fact>
        </dl>
        <p className="mt-5 flex flex-wrap gap-x-5 gap-y-1 border-t border-border pt-4 text-xs text-muted">
          <span>Project manager: {d.projectManagerName ?? '—'}</span>
          <span>Type: {plain(d.projectType)}</span>
          <span>
            {d.fieldStartAt || d.fieldEndAt
              ? `Fieldwork: ${fmtDate(d.fieldStartAt)} to ${fmtDate(d.fieldEndAt)}`
              : 'Fieldwork dates: not set in SampTrek'}
          </span>
        </p>
      </CardBody>
    </Card>
  );
}

/** One card, one next step: launch, or what to do after it. */
export function NextStepCard({ d, onLaunch }: { d: ProjectDetail; onLaunch: () => void }) {
  const l = d.launch;
  return (
    <Card>
      {l ? (
        <CardBody>
          <h2 className="text-base font-semibold">{l.possible ? 'Ready to launch' : 'Not ready to launch yet'}</h2>
          {l.possible ? (
            <p className="mt-1 text-sm text-muted">
              {l.missingLinks.length
                ? `Paste the survey link for ${l.missingLinks.map(countryName).join(' and ')}, check the audience and go.`
                : 'Everything the client sent is here. Check the audience and go.'}
            </p>
          ) : (
            <ul className="mt-2 space-y-1.5 text-sm">
              {l.blockers.map((b) => (
                <li key={b} className="flex items-start gap-2">
                  <XCircle className="mt-0.5 size-4 shrink-0 text-danger" aria-hidden /> {b}
                </li>
              ))}
            </ul>
          )}
          <Button variant="primary" size="lg" className="mt-4 w-full" disabled={!l.possible} onClick={onLaunch}>
            <Rocket /> Launch
          </Button>
        </CardBody>
      ) : (
        d.lifecycle === 'live' && (
          <CardBody>
            <h2 className="text-base font-semibold">Live. Next: invite people</h2>
            <p className="mt-1 text-sm text-muted">Nobody is contacted until you send a batch of invitations.</p>
            <Button asChild variant="primary" size="lg" className="mt-4 w-full">
              <Link href={`/invitations?project=${d.id}`}>
                <Send /> Send invitations
              </Link>
            </Button>
          </CardBody>
        )
      )}
      <CardHeader
        title="Launch checks"
        action={
          <Button asChild size="sm" variant="secondary" className="text-accent">
            <Link href={`/quotas?project=${d.id}`}>
              <PieChart /> Quotas and audience
            </Link>
          </Button>
        }
      />
      <ul className="divide-y divide-border">
        {d.checks.map((c) => {
          // Before launch, these are not failures: Launch does them itself or asks for the link.
          const later = !c.ok && !!l && !!c.fix;
          return (
            <li key={c.key} className="flex items-start gap-2.5 px-5 py-2.5 text-sm">
              {c.ok ? (
                <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-success" aria-label="Passed" />
              ) : later ? (
                <CircleDashed className="mt-0.5 size-4 shrink-0 text-accent" aria-label="Done while launching" />
              ) : (
                <XCircle className="mt-0.5 size-4 shrink-0 text-danger" aria-label="Failed" />
              )}
              <div>
                <p>{c.label}</p>
                {later ? (
                  <p className="text-xs text-muted">
                    {c.fix === 'link' ? 'You paste it while launching' : 'Launch does this for you'}
                  </p>
                ) : (
                  !c.ok && c.detail && <p className="text-xs text-muted">{c.detail}</p>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </Card>
  );
}
