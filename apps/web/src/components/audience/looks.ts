import type { AudienceCategory, DeviceKind, PanelCode, SurveyAudience } from '@s360/contracts';
import {
  Briefcase,
  Gift,
  GraduationCap,
  HandHeart,
  HeartPulse,
  House,
  Laptop,
  MapPin,
  MessagesSquare,
  Monitor,
  ShoppingBag,
  Smartphone,
  Stethoscope,
  Tablet,
  Tag,
  UserRound,
  UsersRound,
  type LucideIcon,
} from 'lucide-react';
import { groupOf } from '@/lib/audience';

export interface Look {
  icon: LucideIcon;
  tint: string;
}
export const PANEL_LOOK: Record<PanelCode, Look> = {
  t2o: { icon: MessagesSquare, tint: 'bg-fuchsia-600' },
  mfr: { icon: Gift, tint: 'bg-orange-600' },
  mho: { icon: HeartPulse, tint: 'bg-teal-600' },
};
export const CATEGORY_LOOK: Record<AudienceCategory, Look> = {
  consumer: { icon: ShoppingBag, tint: 'bg-fuchsia-600' },
  business_professional: { icon: Briefcase, tint: 'bg-orange-600' },
  healthcare_professional: { icon: Stethoscope, tint: 'bg-teal-600' },
  patient: { icon: HeartPulse, tint: 'bg-red-600' },
  caregiver: { icon: HandHeart, tint: 'bg-rose-600' },
};
export const AUDIENCE_LOOK: Record<SurveyAudience, Look> = {
  adults: { icon: UserRound, tint: 'bg-indigo-600' },
  parents: { icon: UsersRound, tint: 'bg-rose-600' },
  teens: { icon: GraduationCap, tint: 'bg-teal-600' },
};
export const DEVICE_LOOK: Record<DeviceKind, Look> = {
  mobile: { icon: Smartphone, tint: 'bg-fuchsia-600' },
  tablet: { icon: Tablet, tint: 'bg-orange-600' },
  laptop: { icon: Laptop, tint: 'bg-indigo-600' },
  desktop: { icon: Monitor, tint: 'bg-teal-600' },
};
const OTHER: Look = { icon: Tag, tint: 'bg-slate-600' };
const TOPIC_LOOK: Record<string, Look> = {
  'About the person': { icon: UserRound, tint: 'bg-fuchsia-600' },
  'Healthcare work': { icon: Stethoscope, tint: 'bg-teal-600' },
  'Job and company': { icon: Briefcase, tint: 'bg-orange-600' },
  'Home and family': { icon: House, tint: 'bg-rose-600' },
  'Where they live': { icon: MapPin, tint: 'bg-indigo-600' },
  'Education and lifestyle': { icon: GraduationCap, tint: 'bg-pink-600' },
};
export const topicLook = (title: string): Look => TOPIC_LOOK[title] ?? OTHER;
export const attributeLook = (key: string): Look => topicLook(groupOf(key));
