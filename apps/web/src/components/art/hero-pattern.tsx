import type { ReactNode } from 'react';
import type { Section } from '@/lib/look';

const line = { fill: 'none', stroke: 'currentColor', strokeWidth: 1.5, strokeOpacity: 0.34 } as const;
const spot = { fill: 'currentColor', fillOpacity: 0.12 } as const;

/** What each section's banner is drawn with: routes, crowds, talk, circuits, bars. */
const SHAPES: Record<Section, ReactNode> = {
  home: (
    <>
      {[70, 120, 170, 220].map((r) => (
        <circle key={r} cx="560" cy="110" r={r} {...line} />
      ))}
      <path d="M330 40 460 96 560 30 700 150M460 96 520 190" {...line} />
      {['330 40', '460 96', '560 30', '700 150', '520 190'].map((p) => (
        <circle key={p} cx={p.split(' ')[0]} cy={p.split(' ')[1]} r="6" fill="currentColor" fillOpacity="0.55" />
      ))}
    </>
  ),
  projects: (
    <>
      <path
        d="M260 230C380 210 470 150 560 20M330 240C450 215 560 150 640 10M420 240C540 210 650 140 720 0"
        {...line}
        strokeDasharray="2 12"
        strokeLinecap="round"
        strokeWidth={4}
      />
      <circle cx="690" cy="60" r="90" {...spot} />
    </>
  ),
  people: (
    <>
      {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => (
        <g key={i} transform={`translate(${320 + i * 62} ${i % 2 ? 150 : 96})`} {...spot}>
          <circle r="17" />
          <path d="M-32 66a32 32 0 0 1 64 0z" />
        </g>
      ))}
    </>
  ),
  questions: (
    <>
      <path
        d="M330 40h150a22 22 0 0 1 22 22v44a22 22 0 0 1-22 22H380l-28 26v-26h-22a22 22 0 0 1-22-22V62a22 22 0 0 1 22-22z"
        {...spot}
      />
      <path
        d="M560 96h170a22 22 0 0 1 22 22v44a22 22 0 0 1-22 22h-16v26l-30-26H560a22 22 0 0 1-22-22v-44a22 22 0 0 1 22-22z"
        {...line}
      />
    </>
  ),
  automation: (
    <>
      <path
        d="M300 50h110l30 30h120l36 36h204M300 130h70l40 40h130l30-30h230M420 0v50M560 80V0M640 220v-80"
        {...line}
      />
      {['300 50', '440 80', '596 116', '410 170', '640 140', '560 80'].map((p) => (
        <rect
          key={p}
          x={Number(p.split(' ')[0]) - 6}
          y={Number(p.split(' ')[1]) - 6}
          width="12"
          height="12"
          rx="3"
          fill="currentColor"
          fillOpacity="0.45"
        />
      ))}
    </>
  ),
  reports: (
    <>
      {[40, 74, 58, 104, 86, 132, 118, 168, 150, 196].map((h, i) => (
        <rect key={i} x={300 + i * 46} y={220 - h} width="26" height={h} rx="7" {...spot} />
      ))}
      <path d="M313 170 405 150 497 122 589 108 681 60 760 20" {...line} strokeWidth={2.5} />
    </>
  ),
  settings: (
    <>
      {[50, 100, 150, 200].map((y, i) => (
        <g key={y}>
          <path d={`M320 ${y}h440`} {...line} />
          <circle cx={400 + ((i * 137) % 300)} cy={y} r="13" fill="currentColor" fillOpacity="0.3" />
        </g>
      ))}
    </>
  ),
  help: (
    <>
      <path
        d="M250 60c70-50 140 50 210 0s140 50 210 0 140 50 210 0M250 120c70-50 140 50 210 0s140 50 210 0 140 50 210 0M250 180c70-50 140 50 210 0s140 50 210 0 140 50 210 0"
        {...line}
      />
    </>
  ),
};

export function HeroPattern({ section }: { section: Section }) {
  return (
    <>
      <div className="hero-light" aria-hidden />
      <svg className="hero-pattern" viewBox="0 0 800 220" preserveAspectRatio="xMaxYMid slice" aria-hidden>
        {SHAPES[section]}
      </svg>
    </>
  );
}
