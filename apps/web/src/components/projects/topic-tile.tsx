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
  [/health|medicine/i, HeartPulse, 'bg-red-600'],
  [/coffee|tea/i, Coffee, 'bg-orange-700'],
  [/alcohol|drinks/i, Wine, 'bg-rose-700'],
  [/grocery|shopping/i, ShoppingBasket, 'bg-teal-600'],
  [/eating|food|snack/i, Utensils, 'bg-rose-500'],
  [/beauty/i, Sparkles, 'bg-rose-500'],
  [/home|clean/i, House, 'bg-blue-600'],
  [/cars?\b|driving/i, Car, 'bg-slate-700'],
  [/streaming|tv|gaming/i, Tv, 'bg-indigo-700'],
  [/music/i, Music, 'bg-blue-600'],
  [/media|advert/i, Megaphone, 'bg-orange-600'],
  [/phone|internet/i, Smartphone, 'bg-blue-700'],
  [/technology|artificial/i, Cpu, 'bg-teal-700'],
  [/bank|money|insurance|invest/i, Banknote, 'bg-green-700'],
  [/travel/i, Plane, 'bg-cyan-600'],
  [/fashion/i, Shirt, 'bg-pink-600'],
  [/sport|fitness/i, Dumbbell, 'bg-red-600'],
  [/pets/i, PawPrint, 'bg-yellow-700'],
  [/family|children/i, Baby, 'bg-blue-500'],
  [/education/i, GraduationCap, 'bg-blue-700'],
  [/work|career|business/i, Briefcase, 'bg-slate-700'],
  [/energy|environment/i, Leaf, 'bg-emerald-700'],
];

/** A coloured picture of the project's topic, so that projects are told apart at a glance. */
export function TopicTile({ name, className }: { name: string; className?: string }) {
  const [, Icon, tint] = LOOKS.find(([re]) => re.test(name)) ?? [null, MessagesSquare, 'bg-blue-600'];
  return (
    <span
      aria-hidden
      className={cn('grid size-11 shrink-0 place-items-center rounded-full text-white [&_svg]:size-5', tint, className)}
    >
      <Icon />
    </span>
  );
}
