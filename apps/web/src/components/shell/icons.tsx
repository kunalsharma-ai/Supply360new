import { cn } from '@/lib/cn';
import {
  Activity,
  BarChart3,
  Bell,
  Bot,
  BrainCircuit,
  CalendarClock,
  ClipboardCheck,
  Cloud,
  Code2,
  FolderKanban,
  Gift,
  UserRoundSearch,
  House,
  Layers,
  ListChecks,
  Mail,
  MessageCircleQuestion,
  MousePointerClick,
  Network,
  PieChart,
  Radar,
  Repeat,
  Route,
  Settings,
  Share2,
  ShieldCheck,
  Shuffle,
  Sparkles,
  Timer,
  Users,
  Workflow,
  ScrollText,
  Crown,
  FlaskConical,
  Database,
  type LucideProps,
} from 'lucide-react';

const MAP: Record<string, (p: LucideProps) => React.ReactNode> = {
  'command-centre': House,
  'super-admin': Crown,
  samptrek: Network,
  sampcode: Cloud,
  madp: Database,
  execution: FolderKanban,
  'audience-finder': UserRoundSearch,
  segments: Layers,
  'audience-ai': BrainCircuit,
  'delivery-ai': Radar,
  allocation: Shuffle,
  quotas: PieChart,
  invitations: Mail,
  reminders: Repeat,
  scheduling: CalendarClock,
  router: Route,
  participation: MousePointerClick,
  redirects: Share2,
  live: Activity,
  ir: Sparkles,
  loi: Timer,
  quality: ClipboardCheck,
  copilot: Bot,
  automation: Workflow,
  sampintel: FlaskConical,
  reconciliation: ListChecks,
  rewards: Gift,
  reports: BarChart3,
  notifications: Bell,
  api: Code2,
  users: Users,
  security: ShieldCheck,
  audit: ScrollText,
  settings: Settings,
  'survey-questions': MessageCircleQuestion,
};

export function ModuleIcon({ k, ...p }: { k: string } & LucideProps) {
  const I = MAP[k] ?? House;
  return <I {...p} />;
}

/** Each menu entry has its own colour, the same wherever its icon stands on a tile. */
const TILE: Record<string, string> = {
  'command-centre': 'from-sky-400 to-blue-600',
  execution: 'from-orange-400 to-rose-500',
  'audience-finder': 'from-emerald-400 to-teal-600',
  'survey-questions': 'from-amber-300 to-orange-500',
  automation: 'from-cyan-400 to-sky-600',
  reports: 'from-pink-400 to-rose-600',
  settings: 'from-slate-400 to-slate-600',
};

/** The module's icon on a small coloured tile. */
export function ModuleTile({ k, className }: { k: string; className?: string }) {
  return (
    <span
      aria-hidden
      className={cn(
        'grid size-8 shrink-0 place-items-center rounded-lg bg-gradient-to-br text-white [&_svg]:size-[1.1rem]',
        TILE[k] ?? 'from-sky-400 to-blue-600',
        className,
      )}
    >
      <ModuleIcon k={k} />
    </span>
  );
}
