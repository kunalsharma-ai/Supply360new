'use client';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { centreHref, fmtDate, fmtN, groupCounts, type ProjectListing } from '@/lib/ingestion';
import { CountUp } from '../fun/count-up';

function Number({
  href,
  label,
  value,
  hint,
  part,
}: {
  href: string;
  label: string;
  value: ReactNode;
  hint: ReactNode;
  /** 0 to 1: how much of the whole this is, drawn in dots. */
  part?: number | null;
}) {
  return (
    <Link href={href} className="group flex min-w-0 flex-col border-t-2 border-text pt-3">
      <span className="font-semibold group-hover:text-accent">{label}</span>
      <span className="font-display mt-2 block text-4xl leading-none font-extrabold whitespace-nowrap sm:text-5xl 2xl:text-6xl">
        {value}
      </span>
      <span className="mt-2 block truncate text-sm text-muted">{hint}</span>
      {part != null && (
        <span aria-hidden className="dotbar mt-2.5 block" style={{ '--p': Math.min(1, part) } as React.CSSProperties} />
      )}
    </Link>
  );
}

/** The four numbers of Home, set in type instead of boxes. */
export function HomeTiles({ d }: { d: ProjectListing }) {
  const n = groupCounts(d.counts);
  const { vendorTarget: target, vendorCompletes: done, nextEndAt } = d.totals;
  const next = nextEndAt && d.items.find((p) => p.fieldEndAt && Date.parse(p.fieldEndAt) === Date.parse(nextEndAt));
  const all = n[''];
  return (
    <div className="stagger mb-10 grid grid-cols-2 gap-x-6 gap-y-8 xl:gap-x-8" data-testid="home-numbers">
      <Number
        href={centreHref('live')}
        label="Live now"
        value={<CountUp value={n.live} />}
        hint={`of ${all} project${all === 1 ? '' : 's'}`}
        part={all ? n.live / all : 0}
      />
      <Number
        href="/live"
        label="Completes"
        value={fmtN(done)}
        hint={target ? `of ${fmtN(target)} needed` : 'No target yet'}
        part={target ? done / target : 0}
      />
      <Number
        href={centreHref('new')}
        label="Not launched"
        value={<CountUp value={n.new} />}
        hint="Open one to launch it"
        part={all ? n.new / all : 0}
      />
      <Number
        href={next ? `/projects/${next.id}` : '/projects'}
        label="Next to end"
        value={nextEndAt ? fmtDate(nextEndAt).replace(/ \d{4}$/, '') : 'None'}
        hint={next ? next.name : nextEndAt ? 'End date' : 'No end dates set'}
      />
    </div>
  );
}
