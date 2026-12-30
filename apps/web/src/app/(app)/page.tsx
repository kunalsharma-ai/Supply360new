'use client';
import { SOURCE_NAMES, type SourceKind } from '@s360/contracts';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowRight,
  CalendarClock,
  CircleCheckBig,
  Database,
  FolderKanban,
  Network,
  Radio,
  Rocket,
  type LucideIcon,
} from 'lucide-react';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { LaunchScene } from '@/components/fun/launch-scene';
import { AttentionPanel, UpdatesPanel, useTodo } from '@/components/projects/home-panels';
import { Panel } from '@/components/projects/parts';
import { useCan, useSession } from '@/components/session';
import { SetupGuide, useMadp, useSources } from '@/components/setup/setup-guide';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Empty, ErrorState, Loading } from '@/components/ui/states';
import { api } from '@/lib/api';
import type { AudienceConnection } from '@/lib/audience';
import { cn } from '@/lib/cn';
import { centreHref, fmtDate, fmtN, groupCounts, type Connection, type ProjectListing } from '@/lib/ingestion';

const greeting = (h = new Date().getHours()) =>
  h < 5 ? 'Hello' : h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';

/** The welcome: one sentence on where things stand, and the one button that moves the work on. */
function Welcome({ name, data }: { name: string; data: ProjectListing | undefined }) {
  const waiting = useTodo(data?.items ?? []);
  const first = waiting[0];
  return (
    <section className="relative mb-6 overflow-hidden rounded-3xl bg-[linear-gradient(115deg,#1b2fb8,#2a52f0_60%,#2f7bff)] text-white">
      <div className="grid items-center md:grid-cols-[1.35fr_1fr]">
        <div className="relative px-6 py-8 md:py-10 md:pl-10">
          <h1 className="text-3xl font-extrabold tracking-tight md:text-4xl">
            {greeting()}, {name}
          </h1>
          <p className="mt-2 max-w-xl text-lg text-white">
            {!data
              ? 'Here is where your projects stand.'
              : first
                ? `${waiting.length} ${waiting.length === 1 ? 'project is' : 'projects are'} waiting for you. Start with ${first.name}.`
                : data.items.length
                  ? 'Nothing is waiting for you. Everything runs by itself.'
                  : 'No projects yet. Connect a source below and they arrive by themselves.'}
          </p>
          <div className="mt-6 flex flex-wrap gap-3">
            {first && (
              <Link
                href={first.href}
                className="inline-flex min-h-12 items-center gap-2 rounded-xl bg-[#ffc53d] px-6 py-2 text-base font-bold text-[#101a3d] shadow-[0_10px_24px_-10px_rgb(0_0_0/0.5)] transition-colors hover:bg-[#ffd264]"
              >
                <Rocket className="size-5 shrink-0" aria-hidden />
                {first.action} {first.name}
              </Link>
            )}
            <Link
              href="/projects"
              className="inline-flex min-h-12 items-center gap-2 rounded-xl bg-white px-6 py-2 text-base font-bold text-[#1b2fb8] transition-colors hover:bg-[#e8eeff]"
            >
              See all projects
            </Link>
          </div>
        </div>
        <LaunchScene className="hidden h-full max-h-64 w-full self-end md:block" />
      </div>
    </section>
  );
}

function Tile({
  href,
  icon: Icon,
  tint,
  label,
  value,
  hint,
}: {
  href: string;
  icon: LucideIcon;
  tint: string;
  label: string;
  value: ReactNode;
  hint: ReactNode;
}) {
  return (
    <Link
      href={href}
      className="fun-wiggle flex min-w-0 flex-col items-start gap-3 sm:flex-row sm:items-center sm:gap-4 rounded-2xl border border-border bg-surface p-4 transition-colors hover:border-accent/50"
    >
      <span
        aria-hidden
        className={cn('grid size-12 shrink-0 place-items-center rounded-2xl bg-gradient-to-br text-white', tint)}
      >
        <Icon className="size-6" />
      </span>
      <span className="max-w-full min-w-0">
        <span className="block text-sm text-muted">{label}</span>
        <span className="font-display block text-2xl leading-tight font-extrabold tracking-tight tabular-nums">
          {value}
        </span>
        <span className="block truncate text-xs text-muted">{hint}</span>
      </span>
    </Link>
  );
}

function Numbers({ d }: { d: ProjectListing }) {
  const n = groupCounts(d.counts);
  const { vendorTarget: target, vendorCompletes: done, nextEndAt } = d.totals;
  const next = nextEndAt && d.items.find((p) => p.fieldEndAt && Date.parse(p.fieldEndAt) === Date.parse(nextEndAt));
  return (
    <div className="mb-6 grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4" data-testid="home-numbers">
      <Tile
        href={centreHref('live')}
        icon={Radio}
        tint="from-emerald-400 to-teal-600"
        label="Live now"
        value={n.live}
        hint={`of ${n['']} project${n[''] === 1 ? '' : 's'}`}
      />
      <Tile
        href={centreHref('new')}
        icon={Rocket}
        tint="from-orange-400 to-rose-500"
        label="Not launched"
        value={n.new}
        hint="Open one to launch it"
      />
      <Tile
        href="/live"
        icon={CircleCheckBig}
        tint="from-sky-400 to-blue-600"
        label="Completes"
        value={fmtN(done)}
        hint={target ? `of ${fmtN(target)} needed` : 'No target yet'}
      />
      <Tile
        href={next ? `/projects/${next.id}` : '/projects'}
        icon={CalendarClock}
        tint="from-amber-300 to-orange-500"
        label="Next to end"
        value={nextEndAt ? fmtDate(nextEndAt) : 'None'}
        hint={next ? next.name : nextEndAt ? 'End date' : 'No end dates set'}
      />
    </div>
  );
}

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

function Connections() {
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

/** Home answers one question: what do I do now? */
export default function HomePage() {
  const me = useSession();
  const canProjects = useCan('projects.read');
  const projects = useQuery({
    queryKey: ['projects', '', ''],
    queryFn: () => api<ProjectListing>('/projects'),
    enabled: canProjects,
  });
  const d = projects.data;
  return (
    <>
      <Welcome name={me.user.name.split(' ')[0] ?? ''} data={d} />
      {d && d.items.length > 0 && <Numbers d={d} />}
      <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <div className="min-w-0 space-y-6">
          {!canProjects ? (
            <Panel>
              <Empty title="Projects are not available for your role">Ask an admin if you need them.</Empty>
            </Panel>
          ) : projects.isLoading ? (
            <Panel>
              <Loading />
            </Panel>
          ) : projects.error || !d ? (
            <ErrorState error={projects.error} />
          ) : d.items.length ? (
            <>
              <AttentionPanel items={d.items} />
              <UpdatesPanel />
            </>
          ) : (
            <Panel>
              <Empty
                title="No projects yet"
                action={
                  <Button asChild variant="primary">
                    <Link href="/settings">
                      <FolderKanban /> Connect a source <ArrowRight />
                    </Link>
                  </Button>
                }
              >
                Projects come from {Object.values(SOURCE_NAMES).join(' and ')} by themselves once they are connected.
              </Empty>
            </Panel>
          )}
        </div>
        <div className="min-w-0 space-y-6">
          <SetupGuide projects={d?.items} />
          <Connections />
        </div>
      </div>
    </>
  );
}
