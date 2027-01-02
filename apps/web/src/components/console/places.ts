import type { ConsolePermission } from '@s360/contracts';
import {
  BadgeIndianRupee,
  Blocks,
  Building2,
  Gauge,
  Inbox,
  Layers,
  LifeBuoy,
  LogIn,
  Mail,
  ScrollText,
  Settings,
  ShieldCheck,
  Users,
  type LucideIcon,
} from 'lucide-react';
import type { Section } from '@/lib/look';

/** The pages of the Console, in the order of the menu. Each has one of the section colours of the app. */
export interface ConsolePlace {
  href: string;
  name: string;
  group: string;
  icon: LucideIcon;
  section: Section;
  permission: ConsolePermission;
  say: string;
}
export const PLACES: ConsolePlace[] = [
  {
    href: '/console',
    name: 'Overview',
    group: '',
    icon: Gauge,
    section: 'home',
    permission: 'workspaces.read',
    say: 'How all workspaces are doing, and what waits for you.',
  },
  {
    href: '/console/workspaces',
    name: 'Workspaces',
    group: 'Clients',
    icon: Building2,
    section: 'projects',
    permission: 'workspaces.read',
    say: 'Every client organisation, with its people.',
  },
  {
    href: '/console/people',
    name: 'People',
    group: 'Clients',
    icon: Users,
    section: 'people',
    permission: 'users.read',
    say: 'Everybody who can sign in to a workspace.',
  },
  {
    href: '/console/prices',
    name: 'Prices',
    group: 'Clients',
    icon: BadgeIndianRupee,
    section: 'projects',
    permission: 'prices.read',
    say: 'Clients describe a project and ask what it costs. You send each price, and they decide about the launch.',
  },
  {
    href: '/console/plans',
    name: 'Plans',
    group: 'Product',
    icon: Layers,
    section: 'automation',
    permission: 'plans.read',
    say: 'What a workspace gets, for how many people, and for how much.',
  },
  {
    href: '/console/features',
    name: 'Features',
    group: 'Product',
    icon: Blocks,
    section: 'automation',
    permission: 'plans.read',
    say: 'The parts of Samp360 DIY that can be switched on and off.',
  },
  {
    href: '/console/tickets',
    name: 'Tickets',
    group: 'Help',
    icon: LifeBuoy,
    section: 'questions',
    permission: 'tickets.read',
    say: 'Questions from workspace admins to your team.',
  },
  {
    href: '/console/enquiries',
    name: 'Enquiries',
    group: 'Help',
    icon: Inbox,
    section: 'help',
    permission: 'enquiries.read',
    say: 'What people wrote on the public website.',
  },
  {
    href: '/console/admins',
    name: 'Console admins',
    group: 'Console',
    icon: ShieldCheck,
    section: 'settings',
    permission: 'admins.read',
    say: 'Who may open this Console, and what they may do.',
  },
  {
    href: '/console/mail',
    name: 'Mail',
    group: 'Console',
    icon: Mail,
    section: 'settings',
    permission: 'settings.manage',
    say: 'The mail server, and the mails that go out by themselves.',
  },
  {
    href: '/console/client-sign-in',
    name: 'Client sign-in',
    group: 'Console',
    icon: LogIn,
    section: 'settings',
    permission: 'settings.manage',
    say: 'One Sampledge account for all applications. Direct sign-in with a password keeps working.',
  },
  {
    href: '/console/settings',
    name: 'Settings',
    group: 'Console',
    icon: Settings,
    section: 'settings',
    permission: 'settings.manage',
    say: 'Accounts, subscriptions, support and the rules for signing in here.',
  },
  {
    href: '/console/log',
    name: 'Log',
    group: 'Console',
    icon: ScrollText,
    section: 'reports',
    permission: 'audit.read',
    say: 'Every change made here, with who made it and why.',
  },
];
export const placeAt = (path: string) =>
  [...PLACES]
    .reverse()
    .sort((a, b) => b.href.length - a.href.length)
    .find((p) => path === p.href || path.startsWith(`${p.href}/`)) ?? PLACES[0]!;
