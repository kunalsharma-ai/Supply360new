'use client';
import { CheckCircle2, CircleDashed, CircleSlash, Clock, MapPin, PieChart, Target, Users, XCircle } from 'lucide-react';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { ProgressRing } from '@/components/fun/progress-ring';
import { Button } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { countryName, fmtDate, fmtRange, plain, rangeOf, sourceName, type ProjectDetail } from '@/lib/ingestion';

function Fact({ icon: Icon, label, children }: { icon: typeof Users; label: string; children: ReactNode }) {
  return (
    <div className="relative min-h-11 pl-14">
      <dt className="text-xs text-muted">
        <span className="absolute top-0 left-0 grid size-11 place-items-center rounded-xl bg-accent/10 text-accent">
          <Icon className="size-5" aria-hidden />
        </span>
        {label}
      </dt>
      <dd className="mt-0.5 text-base leading-snug font-semibold">{children}</dd>
    </div>
  );
}

/** What the project needs, in one look. Everything here comes from SampTrek or SampCode. */
export function BriefCard({ d }: { d: ProjectDetail }) {
  const mine = d.markets.filter((m) => m.isSupply360Vendor);
  const ms = mine.length ? mine : d.markets;
  const groups = [...new Set(ms.flatMap((m) => (m.targetGroup ? [m.targetGroup] : [])))];
  const target = mine.reduce((a, m) => a + (m.vendorTarget ?? 0), 0);
  const done = mine.reduce((a, m) => a + (m.vendorCompletes ?? 0), 0);
  return (
    <Card data-testid="brief">
      <CardBody>
        <div className="flex flex-wrap items-center justify-between gap-4">
          <h2 className="text-lg font-bold tracking-tight">What is needed</h2>
          <div className="flex items-center gap-3">
            <ProgressRing id="brief-ring" value={target ? done / target : 0}>
              {target ? Math.round((done / target) * 100) : 0}%
            </ProgressRing>
            <p className="text-sm">
              <span className="font-display text-2xl font-extrabold tabular-nums">{done}</span>
              <span className="text-muted"> of {target}</span>
              <span className="block text-xs text-muted">completes done</span>
            </p>
          </div>
        </div>
        <dl className="mt-5 grid gap-4 border-t border-border pt-5 sm:grid-cols-2 xl:grid-cols-4">
          <Fact icon={Users} label="Who is needed">
            {groups.length ? groups.join(', ') : plain(d.category)}
            {groups.length > 0 && d.category && (
              <span className="block text-sm font-normal text-muted">{plain(d.category)}</span>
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
        <p className="mt-5 flex flex-wrap gap-x-5 gap-y-1 border-t border-border pt-4 text-sm text-muted">
          <span>Project manager: {d.projectManagerName ?? '—'}</span>
          <span>Type: {plain(d.projectType)}</span>
          <span>
            {d.fieldStartAt || d.fieldEndAt
              ? `Fieldwork: ${fmtDate(d.fieldStartAt)} to ${fmtDate(d.fieldEndAt)}`
              : `Fieldwork dates: not set in ${sourceName(d)}`}
          </span>
        </p>
      </CardBody>
    </Card>
  );
}

/** What Launch looks at. Reference only: the next step above says what to do. */
export function ChecksCard({ d }: { d: ProjectDetail }) {
  const l = d.launch;
  return (
    <Card>
      <CardHeader
        title="Launch checks"
        action={
          <Button asChild size="sm" variant="secondary" className="text-accent">
            <Link href={`/projects/${d.id}/audience`}>
              <PieChart /> Quotas and audience
            </Link>
          </Button>
        }
      />
      <ul className="divide-y divide-border">
        {d.checks.map((c) => {
          // Before launch, these are not failures: Launch does them itself or asks for the link.
          const later = !c.ok && !!l && !!c.fix;
          const skippable = !!l?.skippable.some((s) => s.key === c.key);
          return (
            <li key={c.key} className="flex items-start gap-2.5 px-5 py-2.5 text-sm">
              {c.ok ? (
                <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-success" aria-label="Passed" />
              ) : c.ignored ? (
                <CircleSlash className="mt-0.5 size-4 shrink-0 text-muted" aria-label="Ignored" />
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
                  !c.ok &&
                  (c.detail || c.ignored || skippable) && (
                    <p className="text-xs text-muted">
                      {[c.detail, c.ignored ? 'Ignored at launch' : skippable ? 'You can launch without it' : '']
                        .filter(Boolean)
                        .join('. ')}
                    </p>
                  )
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </Card>
  );
}
