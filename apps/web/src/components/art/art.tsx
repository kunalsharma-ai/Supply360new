'use client';
import {
  BarChart3,
  Bell,
  Check,
  CircleHelp,
  FolderKanban,
  House,
  Mail,
  Network,
  Rocket,
  Search,
  Settings,
  ShieldCheck,
  TriangleAlert,
  Users,
  Workflow,
  type LucideIcon,
} from 'lucide-react';
import { cn } from '@/lib/cn';
import type { ArtName } from '@/lib/sections';
import { Dots } from '../dots/dots';

const ICON: Record<ArtName, LucideIcon> = {
  home: House,
  live: Rocket,
  projects: FolderKanban,
  people: Users,
  questions: CircleHelp,
  automation: Workflow,
  reports: BarChart3,
  settings: Settings,
  help: CircleHelp,
  security: ShieldCheck,
  invitations: Mail,
  connect: Network,
  empty: Search,
  success: Check,
  bell: Bell,
  trouble: TriangleAlert,
};

/** The same picture as a small sign. */
export function ArtIcon({ name, className }: { name: ArtName; className?: string }) {
  const Icon = ICON[name];
  return <Icon className={className} aria-hidden />;
}

/** A picture for an empty list or a short message, made of the same dots as the board. */
export function Art({ name, className }: { name: ArtName; className?: string }) {
  const Icon = ICON[name];
  return (
    <Dots
      pictures={[{ id: name, icon: <Icon /> }]}
      travel="magnet"
      className={cn('aspect-square w-40 text-m1', className)}
    />
  );
}
