'use client';
import { CircleHelp, Palette, Pause, Play } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import { cn } from '@/lib/cn';
import { sectionVars } from '@/lib/look';
import type { ArtName } from '@/lib/sections';
import { useFunMotion } from '../fun/use-fun-motion';
import { LookPanel } from '../look/look-panel';
import { useLook } from '../providers';
import { Scene } from '../scene/scene';
import { Logo } from '../shell/logo';

/** What Samp360 DIY does, in the order it happens. */
const STORY: { art: ArtName; title: string; text: string }[] = [
  {
    art: 'connect',
    title: 'A survey project arrives',
    text: 'It comes in from SampTrek or SampCode by itself. Nobody types it in.',
  },
  {
    art: 'people',
    title: 'The right people are found',
    text: 'Samp360 DIY reads the brief and finds matching panel members in MADP.',
  },
  {
    art: 'projects',
    title: 'You press Launch',
    text: 'You see who will be asked and how many. One button starts the project.',
  },
  {
    art: 'invitations',
    title: 'Invitations go out in batches',
    text: 'Enough for the target, spread over the days you have, with reminders.',
  },
  {
    art: 'reports',
    title: 'Answers come in',
    text: 'Watch the completes grow, check the quality and download the results.',
  },
];

/** Which step of the story is on, moving by itself until a person takes over. */
function useStory() {
  const move = useFunMotion();
  const [i, setI] = useState(0);
  const [stopped, setStopped] = useState(false);
  const running = move && !stopped;
  useEffect(() => {
    if (!running) return;
    const t = setTimeout(() => setI((n) => (n + 1) % STORY.length), 5000);
    return () => clearTimeout(t);
  }, [i, running]);
  const go = (k: number) => {
    setI(k);
    setStopped(true);
  };
  return { i, s: STORY[i]!, go, move, stopped, setStopped };
}

/** The same story where there is no room beside the form. */
function ShortStory() {
  const { i, s, go } = useStory();
  return (
    <aside
      aria-label="What Samp360 DIY does"
      className="film relative mx-4 overflow-hidden rounded-3xl text-white sm:mx-8 lg:hidden"
    >
      <div aria-hidden className="film-sky absolute inset-0" />
      <button
        type="button"
        aria-label="Next step"
        onClick={() => go((i + 1) % STORY.length)}
        className="relative flex min-h-28 w-full items-center gap-4 px-5 py-3 text-left"
      >
        <Scene name={s.art} className="aspect-[25/21] w-28 shrink-0" />
        <span key={i} className="fun-pop">
          <span className="font-display block text-lg leading-tight font-bold">
            {i + 1}. {s.title}
          </span>
          <span className="mt-1 block text-sm">{s.text}</span>
        </span>
      </button>
    </aside>
  );
}

function Story() {
  const { i, s, go, move, stopped, setStopped } = useStory();
  // The logo comes first, and then the story it stands for.
  const [intro, setIntro] = useState(true);
  useEffect(() => {
    const t = setTimeout(() => setIntro(false), 3200);
    return () => clearTimeout(t);
  }, []);
  return (
    <div className="relative flex h-full flex-col justify-between gap-6 px-10 py-9 xl:px-14">
      <h2 className="film-up max-w-xl text-4xl leading-[1.1] font-extrabold tracking-tight xl:text-5xl">
        From a new project to finished answers.
      </h2>
      <Scene
        name={intro ? 'logo' : s.art}
        bleed={0.6}
        particles={150}
        className="mx-auto aspect-[25/21] w-[min(66vh,44vw)]"
      />
      <div>
        <div key={i} className="fun-pop min-h-24" aria-live="off">
          <p className="font-display text-2xl font-bold">
            {i + 1}. {s.title}
          </p>
          <p className="mt-1.5 max-w-lg text-lg">{s.text}</p>
        </div>
        <div className="mt-3 flex items-center gap-1.5">
          {STORY.map((x, k) => (
            <button
              key={x.title}
              type="button"
              aria-label={`${k + 1}. ${x.title}`}
              aria-current={k === i ? 'step' : undefined}
              onClick={() => {
                setIntro(false);
                go(k);
              }}
              className="grid h-8 place-items-center px-0.5"
            >
              <span
                className={cn(
                  'block h-2 rounded-full transition-[width,background-color] duration-300',
                  k === i ? 'w-10 bg-white' : 'w-6 bg-white/45',
                )}
              />
            </button>
          ))}
          {move && (
            <button
              type="button"
              onClick={() => setStopped((x) => !x)}
              aria-label={stopped ? 'Play the story' : 'Pause the story'}
              className="ml-2 grid size-8 place-items-center rounded-full border border-white/50 bg-black/20"
            >
              {stopped ? <Play className="size-3.5" /> : <Pause className="size-3.5" />}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

export type Mood = 'calm' | 'bad' | 'good';

/** Every page before signing in: the story on one side, the form on the other, colours and help always at hand. */
export function AuthFrame({
  children,
  mood = 'calm',
  shakes = 0,
  wide,
}: {
  children: ReactNode;
  mood?: Mood;
  shakes?: number;
  wide?: boolean;
}) {
  const { look, mode } = useLook();
  const [open, setOpen] = useState(false);
  const top =
    'inline-flex h-10 items-center gap-2 rounded-xl border border-border bg-surface px-3.5 text-sm font-semibold text-text transition-[border-color,transform] hover:-translate-y-px hover:border-accent/60 [&_svg]:size-4 [&_svg]:text-accent';
  return (
    <div
      className="grid min-h-screen grid-cols-1 lg:grid-cols-[1.08fr_1fr]"
      style={sectionVars('home', look, mode) as CSSProperties}
    >
      <aside
        aria-label="What Samp360 DIY does"
        className="film sticky top-0 hidden h-screen overflow-hidden text-white lg:block"
      >
        <div aria-hidden className="film-sky absolute inset-0" />
        <Story />
      </aside>
      <div className="relative flex min-w-0 flex-col">
        <header className="flex items-center justify-between gap-3 px-5 py-4 sm:px-8">
          <Link href="/login" aria-label="Samp360 DIY, sign in" className="rounded-lg">
            <Logo />
          </Link>
          <div className="flex gap-2">
            <button type="button" onClick={() => setOpen(true)} className={top} aria-label="Colours and style">
              <Palette /> <span className="hidden sm:inline">Colours</span>
            </button>
            <Link href="/guide" className={top} aria-label="Help">
              <CircleHelp /> <span className="hidden sm:inline">Help</span>
            </Link>
          </div>
        </header>
        <ShortStory />
        <main className="grid flex-1 place-items-center px-4 pt-5 pb-10 lg:pt-2 sm:px-8">
          <div
            data-mood={mood}
            className={cn(
              'auth-card fun-pop relative w-full rounded-3xl p-6 sm:p-9',
              wide ? 'max-w-xl' : 'max-w-md',
              shakes > 0 && (shakes % 2 ? 'shake' : 'shake-again'),
            )}
          >
            {children}
          </div>
        </main>
      </div>
      <LookPanel open={open} onOpenChange={setOpen} />
    </div>
  );
}
