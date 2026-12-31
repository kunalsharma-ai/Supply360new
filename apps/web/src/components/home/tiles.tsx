'use client';
import { CalendarClock, CircleCheckBig, Radio, Rocket, type LucideIcon } from 'lucide-react';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { centreHref, fmtDate, fmtN, groupCounts, type ProjectListing } from '@/lib/ingestion';
import type { Section } from '@/lib/look';
import { CountUp } from '../fun/count-up';
import { useSectionStyle } from '../section';

function Tile({
  href,
  icon: Icon,
  section,
  label,
  value,
  hint,
  part,
}: {
  href: string;
  icon: LucideIcon;
  section: Section;
  label: string;
  value: ReactNode;
  hint: ReactNode;
  /** 0 to 1: how much of the whole this is, drawn as a bar. */
  part?: number | null;
}) {
  return (
    <Link
      href={href}
      style={useSectionStyle(section)}
      className="card card-lift group relative flex min-w-0 flex-col justify-between gap-3 overflow-hidden rounded-2xl p-4 sm:p-5"
    >
      <span aria-hidden className="absolute inset-x-0 top-0 h-1.5 bg-gradient-to-r from-m1 via-m2 to-m3" />
      <span className="flex items-center justify-between gap-2">
        <span className="text-sm font-medium text-muted">{label}</span>
        <span
          aria-hidden
          className="tile-m grid size-11 shrink-0 place-items-center rounded-xl transition-transform duration-300 group-hover:scale-110"
        >
          <Icon className="size-5" />
        </span>
      </span>
      <span className="min-w-0">
        <span className="font-display block text-2xl leading-tight font-extrabold tracking-tight tabular-nums sm:text-3xl">
          {value}
        </span>
        <span className="mt-0.5 block truncate text-sm text-muted">{hint}</span>
        {part != null && (
          <span aria-hidden className="mt-2.5 block h-2 overflow-hidden rounded-full bg-surface-3">
            <span
              className="grow-x block h-full rounded-full bg-gradient-to-r from-m1 to-m2"
              style={{ width: `${Math.min(100, part * 100)}%` }}
            />
          </span>
        )}
      </span>
    </Link>
  );
}

export function HomeTiles({ d }: { d: ProjectListing }) {
  const n = groupCounts(d.counts);
  const { vendorTarget: target, vendorCompletes: done, nextEndAt } = d.totals;
  const next = nextEndAt && d.items.find((p) => p.fieldEndAt && Date.parse(p.fieldEndAt) === Date.parse(nextEndAt));
  const all = n[''];
  return (
    <div className="stagger mb-6 grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4" data-testid="home-numbers">
      <Tile
        href={centreHref('live')}
        icon={Radio}
        section="people"
        label="Live now"
        value={<CountUp value={n.live} />}
        hint={`of ${all} project${all === 1 ? '' : 's'}`}
        part={all ? n.live / all : 0}
      />
      <Tile
        href={centreHref('new')}
        icon={Rocket}
        section="projects"
        label="Not launched"
        value={<CountUp value={n.new} />}
        hint="Open one to launch it"
        part={all ? n.new / all : 0}
      />
      <Tile
        href="/live"
        icon={CircleCheckBig}
        section="home"
        label="Completes"
        value={fmtN(done)}
        hint={target ? `of ${fmtN(target)} needed` : 'No target yet'}
        part={target ? done / target : 0}
      />
      <Tile
        href={next ? `/projects/${next.id}` : '/projects'}
        icon={CalendarClock}
        section="questions"
        label="Next to end"
        value={nextEndAt ? fmtDate(nextEndAt).replace(/ \d{4}$/, '') : 'None'}
        hint={next ? next.name : nextEndAt ? 'End date' : 'No end dates set'}
      />
    </div>
  );
}
