'use client';
import { SOURCE_NAMES, type SourceKind } from '@s360/contracts';
import { Database, Network } from 'lucide-react';
import Link from 'next/link';
import type { AudienceConnection } from '@/lib/audience';
import type { Connection } from '@/lib/ingestion';
import { Panel } from '../projects/parts';
import { useCan } from '../session';
import { useMadp, useSources } from '../setup/setup-guide';
import { Badge } from '../ui/badge';
import { ErrorState, Loading } from '../ui/states';

type Health = { text: string; tone: 'neutral' | 'success' | 'demo' | 'danger'; note: string };
const sourceHealth = (kind: SourceKind, all: Connection[]): Health => {
  const on = all.filter((c) => c.kind === kind && c.enabled);
  if (!on.length) return { text: 'Not connected', tone: 'neutral', note: 'Projects from here do not arrive yet.' };
  const failing = on.find((c) => c.lastSyncResult && !c.lastSyncResult.ok);
  if (failing)
    return { text: 'Problem', tone: 'danger', note: failing.lastSyncResult!.errors[0] ?? 'The last update failed.' };
  const refused = on.reduce((a, c) => a + c.rejectedCount, 0);
  const extra = refused ? ` ${refused} messages were refused for a bad signature.` : '';
  return on.some((c) => c.mode === 'live')
    ? { text: 'Connected', tone: 'success', note: `Projects arrive by themselves.${extra}` }
    : { text: 'Demo data', tone: 'demo', note: `Labelled sample projects, not real ones.${extra}` };
};
const madpHealth = (all: AudienceConnection[]): Health => {
  const on = all.filter((c) => c.enabled);
  if (!on.length) return { text: 'Not connected', tone: 'neutral', note: 'No people to invite yet.' };
  if (on.some((c) => c.lastCheckResult && !c.lastCheckResult.ok))
    return { text: 'Problem', tone: 'danger', note: 'MADP did not answer the last check.' };
  return on.some((c) => c.mode === 'live')
    ? { text: 'Connected', tone: 'success', note: 'Finds the people and sends the mails.' }
    : { text: 'Demo data', tone: 'demo', note: 'Labelled made-up people. Nobody real is mailed.' };
};

/** Whether projects and people can arrive. */
export function Connections() {
  const sources = useSources();
  const madp = useMadp();
  if (!useCan('integrations.read')) return null;
  const rows = [
    ...(sources.data
      ? (Object.keys(SOURCE_NAMES) as SourceKind[]).map((k) => ({
          name: SOURCE_NAMES[k],
          icon: Network,
          href: `/integrations/${k}`,
          ...sourceHealth(k, sources.data.items),
        }))
      : []),
    ...(madp.data
      ? [{ name: 'MADP', icon: Database, href: '/integrations/madp', ...madpHealth(madp.data.items) }]
      : []),
  ];
  return (
    <Panel aria-labelledby="connections" className="overflow-hidden">
      <h2 id="connections" className="px-5 pt-5 pb-3 text-lg font-bold tracking-tight">
        Connections
      </h2>
      {!rows.length ? (
        sources.error || madp.error ? (
          <ErrorState error={sources.error ?? madp.error} />
        ) : (
          <Loading />
        )
      ) : (
        <ul className="divide-y divide-border border-t border-border">
          {rows.map((r) => (
            <li key={r.name} className="relative flex items-center gap-3.5 px-5 py-3.5 hover:bg-surface-2">
              <r.icon className="size-5 shrink-0 text-accent" aria-hidden />
              <div className="min-w-0 flex-1">
                <Link href={r.href} className="text-sm font-semibold after:absolute after:inset-0 hover:text-accent">
                  {r.name}
                </Link>
                <p className="line-clamp-2 text-sm text-muted">{r.note}</p>
              </div>
              <Badge tone={r.tone} className="shrink-0">
                {r.text}
              </Badge>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}
