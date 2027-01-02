'use client';
import type { Greeting, GreetingScene } from '@s360/contracts';
import { BadgeCheck, Cake, Flame, Moon, PartyPopper, Rocket, Route, Sun } from 'lucide-react';
import { cn } from '@/lib/cn';
import { Dots, type Picture } from '../dots/dots';
import type { Travel } from '@s360/brand/engine';
import './greetings.css';

type Sky = Greeting['sky'];
const icon = (id: string, el: React.ReactNode): Picture => ({ id, icon: el });
const SUN = icon('sun', <Sun />);

/** What the dots of each scene turn into, one after the other, and how they get there. */
const SCENES: Record<GreetingScene, { travel: Travel; pictures: Picture[] }> = {
  reveal: { travel: 'swirl', pictures: [{ rings: true }, { text: '360' }] },
  sunrise: { travel: 'wave', pictures: [SUN] },
  path: { travel: 'march', pictures: [icon('path', <Route />)] },
  confetti: { travel: 'burst', pictures: [icon('confetti', <PartyPopper />), { rings: true }] },
  cake: { travel: 'rain', pictures: [icon('cake', <Cake />)] },
  lights: { travel: 'magnet', pictures: [icon('light', <Flame />), { rings: true }] },
  launch: { travel: 'fly', pictures: [icon('rocket', <Rocket />)] },
  seal: { travel: 'burst', pictures: [icon('seal', <BadgeCheck />)] },
};
const MOON: Picture[] = [icon('moon', <Moon />)];

/** The picture of a greeting, made of the same dots as the board of the app. Give it a size. */
export function Scene({ scene, sky, className }: { scene: GreetingScene; sky: Sky; className?: string }) {
  const s = SCENES[scene];
  const dark = scene === 'sunrise' && (sky === 'evening' || sky === 'night');
  return (
    <Dots
      pictures={dark ? MOON : s.pictures}
      travel={s.travel}
      hold={2000}
      rounds={1}
      className={cn('scene', className)}
    />
  );
}
