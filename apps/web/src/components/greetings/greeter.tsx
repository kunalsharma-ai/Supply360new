'use client';
import type { Greeting, GreetingMoment, GreetingPrefs } from '@s360/contracts';
import dynamic from 'next/dynamic';
import { usePathname } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '@/lib/api';
import { askGreeting, GREET, takeGreeting, type Asked } from './ask';

/** Only loaded by people who are greeted. */
const GreetingView = dynamic(() => import('./greeting-view'), { ssr: false });
/** Later than this after signing in, people are at work already, and nothing may cover it. */
const LATE = 2500;

const busy = () =>
  !!document.querySelector('[role=dialog], [role=alertdialog], [role=menu]') ||
  (document.activeElement instanceof HTMLElement &&
    ['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement.tagName));
const PROJECT = /^\/projects\/([0-9a-f-]{36})$/;

/**
 * Asks the server whether this moment deserves a greeting, once the page is quiet, and shows it. One at a time: a
 * greeting never comes over a window, over a form that is being filled in, or over another greeting.
 */
export function Greeter({ example, onExampleDone }: { example: Greeting | null; onExampleDone: () => void }) {
  const path = usePathname();
  const [shown, setShown] = useState<Asked | null>(null);
  const signedIn = useRef<boolean | null>(null);
  const [volume, setVolume] = useState(0);

  useEffect(() => {
    const first = signedIn.current === null;
    const pending = first ? takeGreeting() : null;
    signedIn.current = true;
    let gone = false;
    const show = (a: Asked | null) => {
      if (!gone && a?.greeting && !busy()) setShown((now) => now ?? a);
    };
    if (pending) {
      const late = new Promise<null>((r) => setTimeout(() => r(null), LATE));
      void Promise.race([pending, late]).then(show);
      return () => {
        gone = true;
      };
    }
    const project = path.match(PROJECT)?.[1];
    if (path !== '/dashboard' && !project) return;
    const moment: Pick<GreetingMoment, 'at' | 'projectId'> = project
      ? { at: 'project', projectId: project }
      : { at: 'open' };
    // After the page itself, so that it costs the page nothing.
    const t = setTimeout(() => !busy() && void askGreeting(moment).then(show), 1800);
    return () => {
      gone = true;
      clearTimeout(t);
    };
  }, [path]);

  // Something was just done here that may deserve one, such as a launch.
  useEffect(() => {
    const project = path.match(PROJECT)?.[1];
    if (!project) return;
    const on = () =>
      setTimeout(
        () =>
          void askGreeting({ at: 'project', projectId: project }).then((a) => a?.greeting && setShown((x) => x ?? a)),
        500,
      );
    window.addEventListener(GREET, on);
    return () => window.removeEventListener(GREET, on);
  }, [path]);

  // The sound of an example follows the same choice.
  useEffect(() => {
    if (!example) return;
    void api<GreetingPrefs>('/greetings/mine')
      .then((p) => setVolume(p.sound ? p.volume : 0))
      .catch(() => {});
  }, [example]);

  const done = useCallback(() => setShown(null), []);
  if (example) return <GreetingView key={example.key} greeting={example} volume={volume} onDone={onExampleDone} />;
  if (!shown?.greeting) return null;
  return <GreetingView greeting={shown.greeting} volume={shown.volume} onDone={done} />;
}
