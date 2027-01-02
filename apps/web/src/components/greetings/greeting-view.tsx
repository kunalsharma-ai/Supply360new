'use client';
import type { Greeting } from '@s360/contracts';
import { ArrowRight, X } from 'lucide-react';
import Link from 'next/link';
import { Dialog as D } from 'radix-ui';
import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react';
import { sectionVars } from '@/lib/look';
import { useFunMotion } from '../fun/use-fun-motion';
import { useLook } from '../providers';
import { Logo } from '../shell/logo';
import { Scene } from './scenes';
import { chime } from './sound';
import Story from './story';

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
  // The theme a person picked for greetings wins over the colour of the greeting.
  const v = look.welcomeTheme && sectionVars('home', { ...look, theme: look.welcomeTheme }, 'light');
  const own = v ? { '--s1': v['--panel'], '--hot': v['--panel-hot'] } : {};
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
          <div className="flex shrink-0 items-center justify-between gap-4 px-6 pt-6 sm:px-12 sm:pt-9">
            <Logo onDark className="origin-left max-sm:scale-90" />
            <Link
              href="/settings/greetings"
              onClick={leave}
              className="shrink-0 rounded-md text-sm font-semibold underline underline-offset-4"
            >
              Greeting settings
            </Link>
          </div>
          <Scene scene={g.scene} sky={g.sky} className="my-6 min-h-24 w-full flex-1" />
          <div className="flex shrink-0 flex-wrap items-end justify-between gap-x-10 gap-y-6 px-6 pb-9 sm:px-12 sm:pb-12">
            <div className="max-w-5xl min-w-0">
              <D.Title
                className="greet-word font-display text-4xl leading-[0.98] font-extrabold text-balance sm:text-6xl xl:text-7xl"
                style={d(350)}
              >
                {g.title}
              </D.Title>
              <D.Description className="greet-word mt-4 text-lg font-medium sm:text-2xl" style={d(550)}>
                {g.line || 'Samp360 DIY'}
              </D.Description>
            </div>
            <button
              ref={go}
              onClick={leave}
              className="greet-word inline-flex h-14 items-center gap-2 rounded-full bg-hot px-8 text-lg font-extrabold text-[#0b1240] transition-colors hover:bg-white"
              style={d(700)}
            >
              Go to my work <ArrowRight className="size-5" aria-hidden />
            </button>
          </div>
          <div aria-hidden className="h-1 shrink-0 bg-white/20">
            <div className="greet-time h-full bg-hot" />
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
      className="greet-card sky fixed right-4 bottom-4 z-40 w-[min(23rem,calc(100vw-2rem))] overflow-hidden rounded-3xl shadow-2xl"
      style={{ '--long': `${CARD}ms`, '--ring': '#fff' } as CSSProperties}
    >
      <Scene scene={g.scene} sky={g.sky} className="mx-auto mt-5 h-32 w-full" />
      <button
        onClick={leave}
        aria-label="Close the greeting"
        className="absolute top-2.5 right-2.5 grid size-8 place-items-center rounded-full bg-black/35 hover:bg-black/55"
      >
        <X className="size-4" />
      </button>
      <div className="relative px-5 pt-3 pb-4">
        <p className="font-display text-xl leading-tight font-extrabold text-balance">{g.title}</p>
        {g.line && <p className="mt-0.5 text-sm">{g.line}</p>}
        <Link
          href="/settings/greetings"
          onClick={leave}
          className="mt-2 inline-block rounded text-xs font-semibold underline underline-offset-4"
        >
          Greeting settings
        </Link>
      </div>
      <div aria-hidden className="h-1">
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
  // The film has its own music.
  useEffect(() => (kind === 'story' ? undefined : chime(kind, volume)), [kind, volume]);
  if (kind === 'story')
    return (
      <Story title={g.title} line={g.line} sound={volume > 0} leaveText="Go to my work" settings onDone={onDone} />
    );
  return g.film ? <Film g={g} onDone={onDone} /> : <Card g={g} onDone={onDone} />;
}
