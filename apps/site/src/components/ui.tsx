import type { CSSProperties, ReactNode } from 'react';
import { ICONS, type IconName } from '@s360/brand/icons';
import SHOTS from '@/content/shots.json';
import type { Hue, Shot as ShotName } from '@/content/types';
import { COST, COST_WITH_PLANS } from '@/content/words';
import { altOf, getPlans, getSite } from '@/lib/site';

/** Text with links written as [words](/path). */
export function Rich({ children }: { children: string }) {
  return children.split(/(\[[^\]]+\]\([^)]+\))/).map((s, i) => {
    const m = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(s);
    return m ? (
      <a key={i} href={m[2]}>
        {m[1]}
      </a>
    ) : (
      s
    );
  });
}

export const Icon = ({ name, size = 24 }: { name: IconName; size?: number }) => (
  <svg
    viewBox="0 0 24 24"
    width={size}
    height={size}
    fill="none"
    stroke="currentColor"
    strokeWidth="1.9"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden
  >
    <path d={ICONS[name]} />
  </svg>
);
export const Arrow = () => (
  <svg
    className="arrow"
    viewBox="0 0 24 24"
    width="20"
    height="20"
    fill="none"
    stroke="currentColor"
    strokeWidth="2.4"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden
  >
    <path d="M4 12h15M13 6l6 6-6 6" />
  </svg>
);

/** What a board of dots shows, one after the other. Drawn by enhance/dots.ts. */
export type DotShape = { icon: IconName } | { text: string } | { bars: number[] } | 'map' | 'rings';
export const Dots = ({
  show,
  way = 'fly',
  hold = 3600,
  className,
  id,
}: {
  show: DotShape[];
  way?: string;
  hold?: number;
  className?: string;
  id?: string;
}) => (
  <canvas
    className={`dots ${className ?? ''}`}
    id={id}
    data-dots={JSON.stringify(show)}
    data-way={way}
    data-hold={hold}
    aria-hidden="true"
  />
);

/** A real screen of the application, in a window or on a phone. Press it to see it large. */
export async function Shot({
  name,
  sizes = '(min-width: 1240px) 1160px, 94vw',
  first,
  tall,
  note = true,
  plain,
}: {
  name: ShotName;
  sizes?: string;
  first?: boolean;
  /** Shows the whole picture, whatever its height. */
  tall?: boolean;
  note?: boolean;
  plain?: boolean;
}) {
  const s = SHOTS[name];
  const alt = altOf(await getSite(), name);
  const phone = name.startsWith('phone');
  const set = (type: string) => s.sizes.map((w) => `/media/${s.file}-${w}.${type} ${w}w`).join(', ');
  const mid = s.sizes[Math.min(1, s.sizes.length - 1)]!;
  const picture = (
    <picture>
      <source type="image/avif" srcSet={set('avif')} sizes={sizes} />
      <source type="image/webp" srcSet={set('webp')} sizes={sizes} />
      <img
        src={`/media/${s.file}-${mid}.webp`}
        width={s.w}
        height={s.h}
        alt={alt}
        loading={first ? 'eager' : 'lazy'}
        fetchPriority={first ? 'high' : undefined}
        decoding="async"
      />
    </picture>
  );
  if (plain)
    return (
      <a href={`/media/${s.file}-${s.sizes.at(-1)}.webp`} data-zoom>
        {picture}
      </a>
    );
  return (
    <figure className={`shot ${phone ? 'shot-phone' : ''} ${tall ? 'shot-tall' : ''}`}>
      <a className="shot-frame" href={`/media/${s.file}-${s.sizes.at(-1)}.webp`} data-zoom>
        {!phone && (
          <span className="shot-bar" aria-hidden>
            <i />
            <i />
            <i />
          </span>
        )}
        {picture}
      </a>
      {note && <figcaption>Real screen, demo data. Press it to look closer.</figcaption>}
    </figure>
  );
}

export const Button = ({
  href,
  children,
  kind = 'hot',
}: {
  href: string;
  children: ReactNode;
  kind?: 'hot' | 'line' | 'ink' | 'white';
}) => (
  <a className={`btn btn-${kind}`} href={href}>
    {children}
    <Arrow />
  </a>
);

export async function Questions({ items, open }: { items: { q: string; a: string }[]; open?: boolean }) {
  // The one answer that depends on what the Samp360 DIY team set.
  const plans = items.some((f) => f.a === COST) && (await getPlans()).subscriptions;
  return (
    <div className="faq">
      {items.map((f, i) => (
        <details key={f.q} name={open ? undefined : 'faq'} open={open && i === 0}>
          <summary>
            <h3>{f.q}</h3>
            <span className="plus" aria-hidden />
          </summary>
          <p>
            <Rich>{plans && f.a === COST ? COST_WITH_PLANS : f.a}</Rich>
          </p>
        </details>
      ))}
    </div>
  );
}

export const Section = ({
  hue,
  tone,
  id,
  className,
  children,
}: {
  hue?: Hue;
  tone?: 'deep' | 'light' | 'white' | 'ink' | 'hot';
  id?: string;
  className?: string;
  children: ReactNode;
}) => (
  <section id={id} className={`band ${tone ?? 'white'} ${hue ? `hue-${hue}` : ''} ${className ?? ''}`}>
    <div className="wrap">{children}</div>
  </section>
);
export const vars = (v: Record<string, string | number>) => v as CSSProperties;
