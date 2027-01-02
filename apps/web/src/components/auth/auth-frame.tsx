'use client';
import { CircleHelp, Clapperboard, Globe, Mail, Network, Palette, Pause, Play, Rocket, Users } from 'lucide-react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import { cn } from '@/lib/cn';
import { sectionVars } from '@/lib/look';
import type { Travel } from '@s360/brand/engine';
import { Dots, type Picture } from '../dots/dots';
import { useFunMotion } from '../fun/use-fun-motion';
import { LookPanel } from '../look/look-panel';
import { useLook } from '../providers';
import { Logo } from '../shell/logo';

const Story = dynamic(() => import('../greetings/story'), { ssr: false });
/** The public website, when this installation has one. */
const SITE = process.env.SITE_URL;

type Shot = { p: Picture; say: string };
/** A greeting, and then what Samp360 DIY does, in the order it happens. */
const STORY: Shot[] = [
  { p: { text: 'Hello' }, say: 'From a new project to finished answers.' },
  { p: { text: 'नमस्ते' }, say: 'Find people for a survey, anywhere in the world.' },
  { p: { map: true }, say: 'Find people for a survey, anywhere in the world.' },
  { p: { id: 'arrive', icon: <Network /> }, say: 'A survey project arrives by itself.' },
  { p: { id: 'people', icon: <Users /> }, say: 'The right people are found for it.' },
  { p: { id: 'launch', icon: <Rocket /> }, say: 'You press Launch. One button.' },
  { p: { id: 'mail', icon: <Mail /> }, say: 'Invitations go out in batches.' },
  { p: { text: '100%' }, say: 'Answers come in until the target is full.' },
];

/** The dots with their words, and a button that stops them. */
function Wall({ shots, travel, className }: { shots: Shot[]; travel: Travel; className?: string }) {
  const move = useFunMotion();
  const [i, setI] = useState(0);
  const [held, setHeld] = useState<number | null>(null);
  const key = JSON.stringify(shots.map((s) => s.say));
  useEffect(() => setHeld(null), [key]);
  const shown = held === null ? shots : [shots[held] ?? shots[0]!];
  return (
    <div className={cn('flex min-h-0 min-w-0 flex-col', className)}>
      <Dots
        pictures={shown.map((s) => s.p)}
        travel={travel}
        rounds={1}
        className="min-h-0 w-full flex-1"
        onShape={(n) => held === null && setI(n)}
      />
      <div className="mt-3 flex min-h-12 shrink-0 items-center gap-4">
        <p
          key={(shots[i] ?? shots[0])!.say}
          className="fade-in font-display text-lg font-extrabold text-balance sm:text-2xl"
          aria-live="off"
        >
          {(shots[i] ?? shots[0])!.say}
        </p>
        {move && shots.length > 1 && (
          <button
            type="button"
            onClick={() => setHeld(held === null ? i : null)}
            aria-label={held === null ? 'Pause the story' : 'Play the story'}
            className="ml-auto grid size-10 shrink-0 place-items-center rounded-full border-2 border-current [&_svg]:size-4"
          >
            {held === null ? <Pause /> : <Play />}
          </button>
        )}
      </div>
    </div>
  );
}

export type Mood = 'calm' | 'bad' | 'good';

/**
 * Every page before signing in. Signing in is a yellow wall of dots above a white door; asking for an account is a dark
 * room where the dots write what is being typed, beside a tall form. The other pages use the wall in blue.
 */
export function AuthFrame({
  children,
  mood = 'calm',
  shakes = 0,
  room,
  tone = 'yellow',
  picture,
}: {
  children: ReactNode;
  mood?: Mood;
  shakes?: number;
  /** The dark room with the tall form, and what its dots show. */
  room?: { p: Picture; say: string };
  tone?: 'yellow' | 'blue';
  /** In place of the story. */
  picture?: { p: Picture; say: string };
}) {
  const { look, mode } = useLook();
  const [open, setOpen] = useState(false);
  const [film, setFilm] = useState(false);
  const top =
    'inline-flex h-11 items-center gap-2 rounded-full border-2 border-current px-3 sm:px-4 text-sm font-bold transition-opacity hover:opacity-75 [&_svg]:size-4.5';
  const card = cn('auth-card', shakes > 0 && (shakes % 2 ? 'shake' : 'shake-again'));
  const dark = !!room || tone === 'blue';
  const head = (
    <header className="flex shrink-0 flex-wrap items-center justify-between gap-3">
      <Link href="/login" aria-label="Samp360 DIY, sign in" className="rounded-lg">
        <Logo onDark={dark} />
      </Link>
      <div className="flex gap-1.5 sm:gap-2">
        {SITE && (
          <a href={`${SITE}/home`} className={top} aria-label="Website">
            <Globe /> <span className="hidden md:inline">Website</span>
          </a>
        )}
        <button type="button" onClick={() => setFilm(true)} className={top} aria-label="Watch the film">
          <Clapperboard /> <span className="hidden md:inline">Watch the film</span>
        </button>
        <button type="button" onClick={() => setOpen(true)} className={top} aria-label="Colours and style">
          <Palette /> <span className="hidden sm:inline">Colours</span>
        </button>
        <Link href="/guide" className={top} aria-label="Help">
          <CircleHelp /> <span className="hidden sm:inline">Help</span>
        </Link>
      </div>
    </header>
  );
  return (
    <div style={sectionVars('home', look, mode) as CSSProperties}>
      {room ? (
        <div className="auth-room grid min-h-screen grid-cols-1 lg:grid-cols-[minmax(0,1fr)_minmax(28rem,38rem)]">
          <aside className="flex flex-col gap-4 px-5 pt-5 pb-6 sm:px-8 lg:sticky lg:top-0 lg:h-screen lg:px-12 lg:py-8">
            {head}
            <Wall shots={[room]} travel="swirl" className="h-56 flex-none sm:h-72 lg:h-auto lg:flex-1" />
          </aside>
          <main className="flex lg:min-h-screen lg:py-5 lg:pr-5">
            <div data-mood={mood} className={cn(card, 'w-full p-6 sm:p-10 lg:my-auto lg:rounded-[2rem]')}>
              {children}
            </div>
          </main>
        </div>
      ) : (
        <div className="auth-wall flex min-h-screen flex-col" data-tone={tone}>
          <div className="flex min-h-[19rem] flex-1 flex-col gap-4 px-5 pt-5 pb-6 sm:px-10 lg:px-14 lg:pt-7">
            {head}
            <Wall
              shots={
                mood === 'bad'
                  ? [{ p: { text: '!' }, say: 'That did not work. Look at the red words below.' }]
                  : picture
                    ? [picture]
                    : STORY
              }
              travel="fly"
              className="flex-1"
            />
          </div>
          <main>
            <div data-mood={mood} className={cn(card, 'px-5 pt-7 pb-8 sm:px-10 lg:px-14')}>
              {tone === 'blue' ? <div className="mx-auto max-w-xl">{children}</div> : children}
            </div>
          </main>
        </div>
      )}
      {film && (
        <Story
          title="This is Samp360 DIY"
          line="Who we are and how we help, in one minute."
          sound
          leaveText="Back"
          onDone={() => setFilm(false)}
        />
      )}
      <LookPanel open={open} onOpenChange={setOpen} />
    </div>
  );
}
