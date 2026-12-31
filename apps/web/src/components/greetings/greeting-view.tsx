'use client';
import type { Greeting } from '@s360/contracts';
import { ArrowRight, X } from 'lucide-react';
import Link from 'next/link';
import { Dialog as D } from 'radix-ui';
import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react';
import { themeOf } from '@/lib/look';
import { useFunMotion } from '../fun/use-fun-motion';
import { useLook } from '../providers';
import { Logo, LogoMark } from '../shell/logo';
import { Scene } from './scenes';
import { chime } from './sound';

const FILM = 4600;
const CARD = 9000;
const d = (ms: number) => ({ '--d': `${ms}ms` }) as CSSProperties;

/** Closes after `ms`, unless it is held; `leave` closes it now. */
function useLeave(ms: number, onDone: () => void) {
  const move = useFunMotion();
  const [leaving, setLeaving] = useState(false);
  const [held, hold] = useState(false);
  const left = useRef(ms);
  const leave = useCallback(() => setLeaving(true), []);
  useEffect(() => {
    if (held) return;
    const from = Date.now();
    const t = setTimeout(leave, left.current);
    return () => {
      clearTimeout(t);
      left.current = Math.max(1200, left.current - (Date.now() - from));
    };
  }, [held, leave]);
  useEffect(() => {
    if (!leaving) return;
    const t = setTimeout(onDone, move ? 400 : 0);
    return () => clearTimeout(t);
  }, [leaving, move, onDone]);
  return { leaving, leave, hold };
}

/** Fills the screen for a moment after signing in. The page loads and works underneath, so it delays nothing. */
function Film({ g, onDone }: { g: Greeting; onDone: () => void }) {
  const { look } = useLook();
  const { leaving, leave } = useLeave(FILM, onDone);
  const go = useRef<HTMLButtonElement>(null);
  // Colours a person picked for themselves win over those of the greeting.
  const [a, b] = look.welcomeTheme ? themeOf(look.welcomeTheme).g : [];
  const own = a
    ? {
        '--s1': `color-mix(in oklab, ${a} 40%, #050816)`,
        '--s2': `color-mix(in oklab, ${a} 62%, #050816)`,
        '--s3': `color-mix(in oklab, ${b} 55%, #050816)`,
      }
    : {};
  return (
    <D.Root open onOpenChange={(o) => !o && leave()}>
      <D.Portal>
        <D.Content
          data-testid="greeting"
          data-kind={g.kind}
          data-scene={g.scene}
          data-sky={g.sky}
          data-leaving={leaving || undefined}
          onOpenAutoFocus={(e) => {
            e.preventDefault();
            go.current?.focus();
          }}
          onInteractOutside={(e) => e.preventDefault()}
          className="greet-film sky fixed inset-0 z-[70] flex flex-col overflow-hidden text-white"
          style={{ ...own, ...{ '--long': `${FILM}ms`, '--ring': '#fff' } } as CSSProperties}
        >
          <div className="grid min-h-0 flex-1 content-center justify-items-center gap-y-7 overflow-y-auto px-6 py-10 text-center">
            <div className="relative w-[min(30rem,82vw,72vh)]">
              <Scene scene={g.scene} sky={g.sky} className="h-auto w-full" />
              {g.scene === 'reveal' && (
                <LogoMark live onDark className="greet-word absolute inset-0 m-auto size-[24%]" />
              )}
            </div>
            <div className="relative max-w-3xl">
              <D.Title
                className="greet-word text-4xl leading-tight font-extrabold tracking-tight text-balance sm:text-6xl"
                style={d(350)}
              >
                {g.title}
              </D.Title>
              <D.Description className="greet-word mt-3 text-lg font-medium sm:text-2xl" style={d(600)}>
                {g.line || 'Samp360 DIY'}
              </D.Description>
              <button
                ref={go}
                onClick={leave}
                className="greet-word mt-7 inline-flex h-12 items-center gap-2 rounded-full bg-white px-7 text-base font-bold text-[#12235f] transition-transform hover:scale-[1.03]"
                style={d(800)}
              >
                Go to my work <ArrowRight className="size-5" aria-hidden />
              </button>
            </div>
          </div>
          <div className="relative flex shrink-0 items-center justify-between gap-4 px-6 pb-5">
            {g.scene === 'reveal' ? <span /> : <Logo onDark className="origin-left max-sm:scale-75" />}
            <Link
              href="/settings/greetings"
              onClick={leave}
              className="shrink-0 rounded-md text-sm font-semibold underline underline-offset-4"
            >
              Greeting settings
            </Link>
          </div>
          <div aria-hidden className="h-1 shrink-0 bg-white/20">
            <div className="greet-time h-full bg-white" />
          </div>
        </D.Content>
      </D.Portal>
    </D.Root>
  );
}

/** A small card in the corner. It takes no focus and waits while it is being read. */
function Card({ g, onDone }: { g: Greeting; onDone: () => void }) {
  const { leaving, leave, hold } = useLeave(CARD, onDone);
  return (
    <section
      role="status"
      aria-label="Greeting"
      data-testid="greeting"
      data-kind={g.kind}
      data-scene={g.scene}
      data-sky={g.sky}
      data-leaving={leaving || undefined}
      onMouseEnter={() => hold(true)}
      onMouseLeave={() => hold(false)}
      onFocus={() => hold(true)}
      onBlur={() => hold(false)}
      className="greet-card sky fixed right-4 bottom-4 z-40 w-[min(23rem,calc(100vw-2rem))] overflow-hidden rounded-2xl text-white shadow-2xl"
      style={{ '--long': `${CARD}ms`, '--ring': '#fff' } as CSSProperties}
    >
      <div className="h-32 overflow-hidden">
        <Scene scene={g.scene} sky={g.sky} className="mx-auto mt-2 h-32 w-auto" />
      </div>
      <button
        onClick={leave}
        aria-label="Close the greeting"
        className="absolute top-2.5 right-2.5 grid size-8 place-items-center rounded-full bg-black/35 hover:bg-black/55"
      >
        <X className="size-4" />
      </button>
      <div className="relative bg-[var(--s1)] px-5 pt-3 pb-4">
        <p className="text-lg leading-snug font-bold text-balance">{g.title}</p>
        {g.line && <p className="mt-0.5 text-sm">{g.line}</p>}
        <Link
          href="/settings/greetings"
          onClick={leave}
          className="mt-2 inline-block rounded text-xs font-semibold underline underline-offset-4"
        >
          Greeting settings
        </Link>
      </div>
      <div aria-hidden className="h-1 bg-[var(--s1)]">
        <div className="greet-time h-full bg-white/80" />
      </div>
    </section>
  );
}

/** Shows one greeting, as a film or as a card. */
export default function GreetingView({
  greeting: g,
  volume,
  onDone,
}: {
  greeting: Greeting;
  /** 0 is silent. */
  volume: number;
  onDone: () => void;
}) {
  const { kind } = g;
  useEffect(() => chime(kind, volume), [kind, volume]);
  return g.film ? <Film g={g} onDone={onDone} /> : <Card g={g} onDone={onDone} />;
}
