import type { AudienceCategory, PanelCode } from '@s360/contracts';
import {
  Briefcase,
  Gift,
  GraduationCap,
  HandHeart,
  HeartPulse,
  House,
  MapPin,
  MessagesSquare,
  ShoppingBag,
  Stethoscope,
  Tag,
  UserRound,
  type LucideIcon,
} from 'lucide-react';
import { groupOf } from '@/lib/audience';

export interface Look {
  icon: LucideIcon;
  tint: string;
}
export const PANEL_LOOK: Record<PanelCode, Look> = {
  t2o: { icon: MessagesSquare, tint: 'from-violet-500 to-fuchsia-600' },
  mfr: { icon: Gift, tint: 'from-amber-500 to-orange-600' },
  mho: { icon: HeartPulse, tint: 'from-emerald-500 to-teal-600' },
};
export const CATEGORY_LOOK: Record<AudienceCategory, Look> = {
  consumer: { icon: ShoppingBag, tint: 'from-violet-500 to-fuchsia-600' },
  business_professional: { icon: Briefcase, tint: 'from-amber-500 to-orange-600' },
  healthcare_professional: { icon: Stethoscope, tint: 'from-emerald-500 to-teal-600' },
  patient: { icon: HeartPulse, tint: 'from-rose-500 to-red-600' },
  caregiver: { icon: HandHeart, tint: 'from-pink-500 to-rose-600' },
};
const OTHER: Look = { icon: Tag, tint: 'from-slate-400 to-slate-600' };
const TOPIC_LOOK: Record<string, Look> = {
  'About the person': { icon: UserRound, tint: 'from-violet-500 to-fuchsia-600' },
  'Healthcare work': { icon: Stethoscope, tint: 'from-emerald-500 to-teal-600' },
  'Job and company': { icon: Briefcase, tint: 'from-amber-500 to-orange-600' },
  'Home and family': { icon: House, tint: 'from-pink-500 to-rose-600' },
  'Where they live': { icon: MapPin, tint: 'from-sky-500 to-indigo-600' },
  'Education and lifestyle': { icon: GraduationCap, tint: 'from-fuchsia-500 to-pink-600' },
};
export const topicLook = (title: string): Look => TOPIC_LOOK[title] ?? OTHER;
export const attributeLook = (key: string): Look => topicLook(groupOf(key));
