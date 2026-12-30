import {
  Baby,
  Banknote,
  Briefcase,
  Car,
  Coffee,
  Cpu,
  Dumbbell,
  GraduationCap,
  HeartPulse,
  House,
  Leaf,
  Megaphone,
  MessagesSquare,
  Music,
  PawPrint,
  Plane,
  Shirt,
  ShoppingBasket,
  Smartphone,
  Sparkles,
  Tv,
  Utensils,
  Wine,
  type LucideIcon,
} from 'lucide-react';
import { cn } from '@/lib/cn';

/** The first word that fits the topic decides the picture. Topics are the fixed names in apps/api ingestion/topic.ts. */
const LOOKS: [RegExp, LucideIcon, string][] = [
  [/health|medicine/i, HeartPulse, 'from-rose-400 to-red-600'],
  [/coffee|tea/i, Coffee, 'from-amber-500 to-orange-700'],
  [/alcohol|drinks/i, Wine, 'from-pink-500 to-rose-700'],
  [/grocery|shopping/i, ShoppingBasket, 'from-emerald-400 to-teal-600'],
  [/eating|food|snack/i, Utensils, 'from-orange-400 to-rose-500'],
  [/beauty/i, Sparkles, 'from-pink-400 to-rose-500'],
  [/home|clean/i, House, 'from-sky-400 to-blue-600'],
  [/cars?\b|driving/i, Car, 'from-slate-500 to-slate-700'],
  [/streaming|tv|gaming/i, Tv, 'from-blue-500 to-indigo-700'],
  [/music/i, Music, 'from-cyan-500 to-blue-600'],
  [/media|advert/i, Megaphone, 'from-amber-400 to-orange-600'],
  [/phone|internet/i, Smartphone, 'from-sky-500 to-blue-700'],
  [/technology|artificial/i, Cpu, 'from-cyan-500 to-teal-700'],
  [/bank|money|insurance|invest/i, Banknote, 'from-emerald-500 to-green-700'],
  [/travel/i, Plane, 'from-sky-400 to-cyan-600'],
  [/fashion/i, Shirt, 'from-fuchsia-500 to-pink-600'],
  [/sport|fitness/i, Dumbbell, 'from-orange-500 to-red-600'],
  [/pets/i, PawPrint, 'from-amber-500 to-yellow-700'],
  [/family|children/i, Baby, 'from-sky-400 to-blue-500'],
  [/education/i, GraduationCap, 'from-blue-500 to-blue-700'],
  [/work|career|business/i, Briefcase, 'from-slate-500 to-slate-700'],
  [/energy|environment/i, Leaf, 'from-green-500 to-emerald-700'],
];

/** A coloured picture of the project's topic, so that projects are told apart at a glance. */
export function TopicTile({ name, className }: { name: string; className?: string }) {
  const [, Icon, tint] = LOOKS.find(([re]) => re.test(name)) ?? [null, MessagesSquare, 'from-sky-400 to-blue-600'];
  return (
    <span
      aria-hidden
      className={cn(
        'grid size-11 shrink-0 place-items-center rounded-xl bg-gradient-to-br text-white [&_svg]:size-5',
        tint,
        className,
      )}
    >
      <Icon />
    </span>
  );
}
