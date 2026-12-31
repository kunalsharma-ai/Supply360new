'use client';
import { CircleHelp, Palette, Pause, Play } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import { mix } from '@/lib/colour';
import { cn } from '@/lib/cn';
import { sectionVars, themeOf } from '@/lib/look';
import type { ArtName } from '@/lib/sections';
import { Art } from '../art/art';
import { World } from '../art/world';
import { useFunMotion } from '../fun/use-fun-motion';
import { LookPanel } from '../look/look-panel';
import { useLook } from '../providers';
import { Logo } from '../shell/logo';

/** What Supply360 does, in the order it happens. */
const STORY: { art: ArtName; title: string; text: string }[] = [
  {
    art: 'connect',
    title: 'A survey project arrives',
    text: 'It comes in from SampTrek or SampCode by itself. Nobody types it in.',
  },
  {
    art: 'people',
    title: 'The right people are found',
    text: 'Supply360 reads the brief and finds matching panel members in MADP.',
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
      aria-label="What Supply360 does"
      className="film relative mx-4 overflow-hidden rounded-3xl text-white sm:mx-8 lg:hidden"
    >
      <div aria-hidden className="film-sky absolute inset-0" />
      <button
        type="button"
        aria-label="Next step"
        onClick={() => go((i + 1) % STORY.length)}
        className="relative flex min-h-28 w-full items-center gap-4 px-5 py-3 text-left"
      >
        <Art key={s.art} name={s.art} eager className="art-in h-auto w-24 shrink-0 drop-shadow-xl" />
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
  const { look } = useLook();
  const { i, s, go, move, stopped, setStopped } = useStory();
  const theme = themeOf(look.theme);
  return (
    <div className="relative flex h-full flex-col justify-between gap-6 px-10 py-9 xl:px-14">
      <h2 className="film-up max-w-xl text-4xl leading-[1.1] font-extrabold tracking-tight xl:text-5xl">
        From a new project to finished answers.
      </h2>
      <div className="relative mx-auto grid w-[min(50vh,34vw)] place-items-center">
        <World className="film-globe" routes={[mix(theme.g[1], '#ffffff', 0.35), '#ffd166']} />
        <div key={s.art} className="absolute -right-[12%] -bottom-[4%] w-[52%]">
          <Art name={s.art} eager className="art-in h-auto w-full drop-shadow-2xl" />
        </div>
      </div>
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
              onClick={() => go(k)}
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
        aria-label="What Supply360 does"
        className="film sticky top-0 hidden h-screen overflow-hidden text-white lg:block"
      >
        <div aria-hidden className="film-sky absolute inset-0" />
        <Story />
      </aside>
      <div className="relative flex min-w-0 flex-col">
        <header className="flex items-center justify-between gap-3 px-5 py-4 sm:px-8">
          <Link href="/login" aria-label="Supply360, sign in" className="rounded-lg">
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
