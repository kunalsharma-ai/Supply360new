'use client';
import { SkipForward } from 'lucide-react';
import { Dialog as D } from 'radix-ui';
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { cn } from '@/lib/cn';
import { mix } from '@/lib/colour';
import { sectionVars, themeOf, THEMES } from '@/lib/look';
import { Art } from '../art/art';
import { World } from '../art/world';
import { useFunMotion } from '../fun/use-fun-motion';
import { useLook } from '../providers';
import { LogoMark } from '../shell/logo';

const SECONDS = 6.5;
const d = (s: number) => ({ '--d': `${s * 1000}ms` }) as CSSProperties;

/**
 * The film after signing in. The app loads and works underneath it, so it delays nothing; Skip and Escape end it at
 * once. Without motion it is one still picture with the same words.
 */
export default function Welcome({ name, onDone }: { name: string; onDone: () => void }) {
  const { look, setLook } = useLook();
  const move = useFunMotion();
  const [leaving, setLeaving] = useState(false);
  const skip = useRef<HTMLButtonElement>(null);
  const theme = themeOf(look.welcomeTheme ?? look.theme);
  const vars = sectionVars('home', { ...look, theme: theme.id }, 'dark') as CSSProperties;

  useEffect(() => {
    const t = setTimeout(() => setLeaving(true), SECONDS * 1000);
    return () => clearTimeout(t);
  }, []);
  useEffect(() => {
    if (!leaving) return;
    const t = setTimeout(onDone, move ? 520 : 0);
    return () => clearTimeout(t);
  }, [leaving, move, onDone]);

  return (
    <D.Root open onOpenChange={(o) => !o && setLeaving(true)}>
      <D.Portal>
        <D.Content
          data-testid="welcome"
          onOpenAutoFocus={(e) => {
            e.preventDefault();
            skip.current?.focus();
          }}
          onInteractOutside={(e) => e.preventDefault()}
          className={cn('film fixed inset-0 z-[70] overflow-hidden text-white', leaving && 'film-out')}
          style={{ ...vars, '--film': `${SECONDS}s`, '--ring': '#fff' } as CSSProperties}
        >
          <div aria-hidden className="film-sky absolute inset-0" />
          <div className="relative flex h-full flex-col overflow-y-auto p-5 sm:p-8">
            <div className="flex shrink-0 justify-end">
              <button
                ref={skip}
                onClick={() => setLeaving(true)}
                className="inline-flex h-11 items-center gap-2 rounded-full border border-white/50 bg-black/30 px-5 text-sm font-semibold transition-colors hover:bg-black/50"
              >
                Skip intro <SkipForward className="size-4" />
              </button>
            </div>
            <div className="mx-auto grid w-full max-w-7xl flex-1 content-center items-center gap-x-10 gap-y-4 lg:grid-cols-[1.05fr_1fr]">
              <div className="order-2 text-center lg:order-1 lg:text-left">
                <div className="film-up flex justify-center lg:justify-start" style={d(0.1)}>
                  <LogoMark onDark live={move} className="size-16 sm:size-20" />
                </div>
                <D.Title className="mt-5 text-4xl leading-[1.08] font-extrabold tracking-tight sm:text-6xl xl:text-7xl">
                  <span className="film-up block" style={d(0.5)}>
                    Welcome, {name}
                  </span>
                  <span className="film-up mt-2 block text-2xl font-bold sm:text-4xl" style={d(1.3)}>
                    This is Supply360
                  </span>
                </D.Title>
                <D.Description asChild>
                  <p className="mt-5 flex flex-wrap justify-center gap-x-3 gap-y-1 text-lg font-semibold sm:text-2xl lg:justify-start">
                    {['Connecting projects.', 'Finding people.', 'Delivering answers.'].map((t, i) => (
                      <span key={t} className="film-up" style={d(2.2 + i * 0.7)}>
                        {t}
                      </span>
                    ))}
                  </p>
                </D.Description>
              </div>
              <div className="order-1 mx-auto grid w-[min(46vh,78vw)] gap-3 lg:order-2 lg:w-[min(66vh,38vw)]">
                <World className="film-globe" routes={[mix(theme.g[1], '#ffffff', 0.35), '#ffd166']} />
                <div className="hidden justify-center gap-6 sm:flex">
                  {(['projects', 'people', 'reports'] as const).map((a, i) => (
                    <div key={a} className="film-up" style={d(2.2 + i * 0.7)}>
                      <Art name={a} eager className="h-auto w-24 drop-shadow-2xl xl:w-28" />
                    </div>
                  ))}
                </div>
              </div>
            </div>
            <div className="mx-auto w-full max-w-7xl shrink-0 pt-4">
              <div
                className="flex flex-wrap items-center justify-center gap-2 lg:justify-start"
                role="group"
                aria-label="Colours of this film"
              >
                {THEMES.map((t) => (
                  <button
                    key={t.id}
                    onClick={() => setLook({ ...look, welcomeTheme: t.id })}
                    aria-label={t.name}
                    title={t.name}
                    aria-pressed={theme.id === t.id}
                    className="size-7 rounded-full border-2 border-white/60 transition-transform hover:scale-110 aria-pressed:scale-110 aria-pressed:border-white aria-pressed:ring-2 aria-pressed:ring-white"
                    style={{ background: `linear-gradient(135deg, ${t.g.join(', ')})` }}
                  />
                ))}
              </div>
              <div aria-hidden className="mt-4 h-1 overflow-hidden rounded-full bg-white/25">
                <div className="film-bar h-full rounded-full bg-white" />
              </div>
            </div>
          </div>
        </D.Content>
      </D.Portal>
    </D.Root>
  );
}
