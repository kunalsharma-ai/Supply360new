'use client';
import { ArrowRight, Pause, Play, RotateCcw, Volume2, VolumeX } from 'lucide-react';
import Link from 'next/link';
import { Dialog as D } from 'radix-ui';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useFunMotion } from '../fun/use-fun-motion';
import { Logo } from '../shell/logo';
import './greetings.css';

/**
 * The Samp360 film over the whole screen: after signing in, from Help, and on the sign-in page. It can be left at any
 * moment. It starts by itself only where motion is welcome, and with sound only where somebody asked for sound.
 */
export default function Story({
  title,
  line,
  sound,
  leaveText,
  settings,
  onDone,
}: {
  title: string;
  line: string;
  sound: boolean;
  /** What the way out is called: where it leads. */
  leaveText: string;
  /** With the way to the greeting settings, for a film that came by itself. */
  settings?: boolean;
  onDone: () => void;
}) {
  const move = useFunMotion();
  const video = useRef<HTMLVideoElement>(null);
  // The window is put on the page a moment after this component, and the film can only start then.
  const [ready, setReady] = useState(false);
  const go = useRef<HTMLButtonElement>(null);
  const bar = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<'wait' | 'play' | 'pause' | 'end'>('wait');
  const [loud, setLoud] = useState(sound);
  const [leaving, setLeaving] = useState(false);
  const leave = useCallback(() => {
    video.current?.pause();
    setLeaving(true);
  }, []);
  useEffect(() => {
    if (!leaving) return;
    const t = setTimeout(onDone, move ? 400 : 0);
    return () => clearTimeout(t);
  }, [leaving, move, onDone]);
  useEffect(() => {
    const v = video.current;
    if (!v || !ready || !move) return;
    // A browser that refuses sound without a press may still play in silence.
    v.play().catch(() => {
      v.muted = true;
      setLoud(false);
      v.play().catch(() => setState('pause'));
    });
  }, [move, ready]);
  const toggle = () => {
    const v = video.current!;
    if (v.paused) void v.play();
    else v.pause();
  };
  const button =
    'inline-flex h-12 items-center gap-2 rounded-full border-2 border-white/50 px-5 font-bold text-white transition-colors hover:bg-white hover:text-[#0b1240] [&_svg]:size-5';
  return (
    <D.Root open onOpenChange={(o) => !o && leave()}>
      <D.Portal>
        <D.Content
          data-testid="greeting"
          data-kind="story"
          data-scene="reveal"
          data-leaving={leaving || undefined}
          onOpenAutoFocus={(e) => {
            e.preventDefault();
            go.current?.focus();
          }}
          onInteractOutside={(e) => e.preventDefault()}
          className="greet-film fixed inset-0 z-[70] flex flex-col overflow-y-auto bg-[#070b22] text-white"
          style={{ '--ring': '#fff', '--hot': '#ffd23f' } as React.CSSProperties}
        >
          <div className="flex shrink-0 flex-wrap items-center justify-between gap-x-8 gap-y-3 px-5 pt-5 sm:px-10">
            <Logo onDark className="origin-left max-sm:scale-90" />
            <div className="min-w-0">
              <D.Title className="font-display text-xl font-extrabold sm:text-2xl">{title}</D.Title>
              <D.Description className="text-sm sm:text-base">{line}</D.Description>
            </div>
          </div>
          <div className="my-4 grid min-h-40 flex-1 place-items-center overflow-hidden px-5 sm:px-10">
            <video
              ref={(v) => {
                video.current = v;
                setReady(!!v);
              }}
              playsInline
              muted={!loud}
              preload="auto"
              poster="/film/samp360-film-poster.webp"
              aria-label="The Samp360 film. Its words stand on the screen."
              className="max-h-full min-h-0 w-full rounded-2xl object-contain"
              onPlay={() => setState('play')}
              onPause={() => setState((s) => (s === 'end' ? s : 'pause'))}
              onEnded={() => setState('end')}
              onTimeUpdate={(e) => {
                const v = e.currentTarget;
                if (bar.current && v.duration) bar.current.style.transform = `scaleX(${v.currentTime / v.duration})`;
              }}
            >
              <source src="/film/samp360-film-small.mp4" type="video/mp4" media="(max-width: 800px)" />
              <source src="/film/samp360-film.webm" type='video/webm; codecs="av01.0.08M.08, opus"' />
              {/* Nothing here can be played: the work matters more. */}
              <source src="/film/samp360-film.mp4" type="video/mp4" onError={leave} />
            </video>
          </div>
          <div className="flex shrink-0 flex-wrap items-center gap-3 px-5 pb-5 sm:px-10 sm:pb-7">
            <button type="button" onClick={toggle} className={button}>
              {state === 'play' ? (
                <Pause aria-hidden />
              ) : state === 'end' ? (
                <RotateCcw aria-hidden />
              ) : (
                <Play aria-hidden />
              )}
              {state === 'play' ? 'Pause' : state === 'end' ? 'Play again' : 'Play'}
            </button>
            <button type="button" aria-pressed={loud} onClick={() => setLoud(!loud)} className={button}>
              {loud ? <Volume2 aria-hidden /> : <VolumeX aria-hidden />} {loud ? 'Sound on' : 'Sound off'}
            </button>
            {settings && (
              <Link
                href="/settings/greetings"
                onClick={leave}
                className="rounded-md text-sm font-semibold underline underline-offset-4"
              >
                Greeting settings
              </Link>
            )}
            <button
              ref={go}
              type="button"
              onClick={leave}
              className="ml-auto inline-flex h-14 items-center gap-2 rounded-full bg-hot px-8 text-lg font-extrabold text-[#0b1240] transition-colors hover:bg-white"
            >
              {leaveText} <ArrowRight className="size-5" aria-hidden />
            </button>
          </div>
          <div aria-hidden className="h-1 shrink-0 bg-white/20">
            <div ref={bar} className="h-full origin-left bg-hot" style={{ transform: 'scaleX(0)' }} />
          </div>
        </D.Content>
      </D.Portal>
    </D.Root>
  );
}
