'use client';
import { OUTCOME_LABELS, OUTCOMES } from '@s360/contracts';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { ProjectForecastView } from '@/components/intelligence/delivery-view';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { Empty, ErrorState, Loading } from '@/components/ui/states';
import { fmtN } from '@/lib/audience';
import { mins, OUTCOME_TONE, pct, type Fieldwork } from '@/lib/fieldwork';
import { countryName } from '@/lib/ingestion';
import { Bar, CellsCard, Funnel, Participation, Stat, Table, Td, Th, useFieldwork } from './fieldwork-views';

/** Closed until asked for, so the page opens with the numbers most people need. */
function More({ title, children }: { title: string; children: ReactNode }) {
  return (
    <details>
      <summary className="cursor-pointer rounded-md px-1 text-sm font-medium text-accent">{title}</summary>
      <div className="mt-4">{children}</div>
    </details>
  );
}

/** Everything measured about one project, from the source's signed callbacks and its response list only. */
export function ResultsView({ projectId: id }: { projectId: string }) {
  const q = useFieldwork(id);
  if (q.error) return <ErrorState error={q.error} />;
  if (!q.data) return <Loading />;
  const fw = q.data;
  const left = fw.project.daysLeft;
  return (
    <div className="space-y-6">
      <Funnel fw={fw} />
      <Card>
        <CardHeader
          title="Outcomes"
          description={
            left == null
              ? 'No field end date'
              : left > 0
                ? `${left} days left in field`
                : 'Field end date passed: sending has stopped'
          }
          action={
            fw.openFlags > 0 && (
              <Button asChild size="sm">
                <Link href={`/projects/${id}/quality`}>
                  {fw.openFlags} {fw.openFlags === 1 ? 'flag' : 'flags'} to review
                </Link>
              </Button>
            )
          }
        />
        <CardBody className="flex flex-wrap gap-1.5">
          {OUTCOMES.map((o) => (
            <Badge key={o} tone={OUTCOME_TONE(o)}>
              {OUTCOME_LABELS[o]} {fmtN(fw.total[o])}
            </Badge>
          ))}
        </CardBody>
      </Card>
      <CountriesCard fw={fw} />
      <CellsCard fw={fw} />
      <More title="Forecast: invitations still needed and the end date">
        <ProjectForecastView id={id} />
      </More>
      <More title="How long the survey takes">
        <LoiCard id={id} fw={fw} />
      </More>
      <More title="Every event">
        <Participation id={id} />
      </More>
    </div>
  );
}

function CountriesCard({ fw }: { fw: Fieldwork }) {
  return (
    <Card>
      <CardHeader
        title="Countries"
        description="Incidence is completes ÷ (completes + terminates). Expected values come from the project's brief. Sending stops by itself once a country has its completes."
      />
      <CardBody>
        <Table
          head={
            <>
              <Th>Country</Th>
              <Th right>Completes</Th>
              <Th>Progress</Th>
              <Th right>Remaining</Th>
              <Th right>Incidence</Th>
              <Th right>Median minutes</Th>
              <Th right>Terminates</Th>
              <Th right>Quota full</Th>
              <Th right>Quality fail</Th>
              <Th right>Security</Th>
            </>
          }
        >
          {fw.markets.map((m) => {
            const d = m.incidence != null && m.expectedIrPercent != null ? m.incidence - m.expectedIrPercent : null;
            return (
              <tr key={m.countryCode}>
                <Td>{countryName(m.countryCode)}</Td>
                <Td right>
                  {fmtN(m.complete)} / {fmtN(m.target)}
                </Td>
                <Td>
                  <Bar value={m.complete} max={m.target ?? 0} label={`${m.complete} of ${m.target ?? 0}`} />
                </Td>
                <Td right>{fmtN(m.remaining)}</Td>
                <Td right>
                  <span className={d == null ? '' : d < -10 ? 'text-danger' : d > 10 ? 'text-success' : ''}>
                    {pct(m.incidence)}
                  </span>
                  <span className="block text-xs text-muted">expected {pct(m.expectedIrPercent)}</span>
                </Td>
                <Td right>
                  {mins(m.medianLoiMinutes)}
                  <span className="block text-xs text-muted">expected {mins(m.expectedLoiMinutes)}</span>
                </Td>
                <Td right>{fmtN(m.terminate)}</Td>
                <Td right>{fmtN(m.quota_full)}</Td>
                <Td right>{fmtN(m.quality_fail)}</Td>
                <Td right>{fmtN(m.security_reject + m.duplicate)}</Td>
              </tr>
            );
          })}
        </Table>
      </CardBody>
    </Card>
  );
}

function LoiCard({ id, fw }: { id: string; fw: Fieldwork }) {
  const max = Math.max(1, ...fw.loi.histogram.map((b) => b.n));
  return (
    <div className="space-y-4">
      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5">
        <Stat label="Completes measured" value={fmtN(fw.loi.n)} />
        <Stat label="25th percentile" value={mins(fw.loi.p25)} />
        <Stat label="Median" value={mins(fw.loi.median)} />
        <Stat label="75th percentile" value={mins(fw.loi.p75)} />
        <Stat
          label="Speeder rule"
          value={fw.speederPercent ? `< ${fw.speederPercent}%` : 'Off'}
          hint={
            <Link className="underline" href={`/automation?project=${id}`}>
              Set in the policy
            </Link>
          }
        />
      </dl>
      <Card>
        <CardHeader
          title="Survey length"
          description="From the start and end times the survey platform reports. Completes without a reported start are left out, never guessed."
        />
        <CardBody>
          {fw.loi.n === 0 ? (
            <Empty title="No measured completes yet">It appears once start times are reported.</Empty>
          ) : (
            <Table
              head={
                <>
                  <Th>Minutes</Th>
                  <Th>Share</Th>
                  <Th right>Completes</Th>
                </>
              }
            >
              {fw.loi.histogram.map((b, i) => (
                <tr key={b.from}>
                  <Td mono>
                    {b.from}
                    {i === fw.loi.histogram.length - 1 ? '+' : `–${b.from + fw.loi.bucketMinutes}`}
                  </Td>
                  <Td>
                    <Bar value={b.n} max={max} label={`${b.n} completes`} />
                  </Td>
                  <Td right>{fmtN(b.n)}</Td>
                </tr>
              ))}
            </Table>
          )}
        </CardBody>
      </Card>
    </div>
  );
}
