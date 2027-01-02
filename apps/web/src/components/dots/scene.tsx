'use client';
import { usePathname } from 'next/navigation';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { moduleForPath } from '@/lib/modules';
import type { Section } from '@/lib/look';
import { usePlace } from '../section';
import { ModuleIcon } from '../shell/icons';
import type { Travel } from '@s360/brand/engine';
import { Dots, type Picture } from './dots';

/** One picture of the scene and the words below it. `module` is the icon of a page. */
export type Shot = (Exclude<Picture, { icon: unknown }> | { module: string }) & { say: string };

/** The page that is open may put its own pictures on the board of the menu, such as its real numbers. */
let own: { path: string; shots: Shot[] } | null = null;
const listeners = new Set<() => void>();
const put = (v: typeof own) => {
  own = v;
  listeners.forEach((l) => l());
};
const listen = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};

/** Shows these on the board for as long as the page is open. Nothing changes while `shots` is null. */
export function useScene(shots: Shot[] | null) {
  const path = usePathname();
  const key = JSON.stringify(shots);
  useEffect(() => {
    const s = JSON.parse(key) as Shot[] | null;
    if (!s?.length) return;
    put({ path, shots: s });
    return () => put(null);
  }, [key, path]);
}

/** Every section moves its dots in its own way. */
export const TRAVEL: Record<Section, Travel> = {
  home: 'fly',
  projects: 'march',
  people: 'swirl',
  questions: 'rain',
  automation: 'burst',
  reports: 'wave',
  settings: 'magnet',
  help: 'swirl',
};

/** The scene of the open page: its own pictures, or the picture of its menu icon. */
export function Scene({ className, words = true }: { className?: string; words?: boolean }) {
  const path = usePathname();
  const { section } = usePlace();
  const mod = moduleForPath(path);
  const set = useSyncExternalStore(
    listen,
    () => own,
    () => null,
  );
  const [i, setI] = useState(0);
  const k = mod?.key ?? 'command-centre';
  const shots: Shot[] = set?.path === path ? set.shots : [{ module: k, say: mod?.summary ?? '' }];
  const pictures = shots.map((s): Picture => ('module' in s ? { id: s.module, icon: <ModuleIcon k={s.module} /> } : s));
  return (
    <>
      <Dots pictures={pictures} travel={TRAVEL[section]} className={className} onShape={setI} />
      {words && (
        <p key={`${path}${i}`} className="scene-say" aria-live="off">
          {(shots[i] ?? shots[0])!.say}
        </p>
      )}
    </>
  );
}
