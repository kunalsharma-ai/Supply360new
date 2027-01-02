import type { IconName } from '@s360/brand/icons';

/** The colours of a page: one of the app's own section colours, so that the website and the product belong together. */
export type Hue = 'royal' | 'navy' | 'violet' | 'teal' | 'rust' | 'green' | 'plum' | 'slate';
export type Shot =
  | 'home'
  | 'projects'
  | 'find-people'
  | 'launch'
  | 'soft-launch'
  | 'automation'
  | 'reports'
  | 'home-dark'
  | 'settings'
  | 'phone-home'
  | 'phone-projects';
export interface Faq {
  q: string;
  a: string;
}
/** A part of a page. Text may hold links as [words](/path). */
export interface Part {
  title: string;
  text: string[];
  list?: [what: string, text: string][];
  shot?: Shot;
}
export interface Feature {
  path: string;
  hue: Hue;
  icon: IconName;
  h1: string;
  lead: string;
  shot: Shot;
  /** What it does, how it works, what it solves and what it gives. */
  card: { does: string; solves: string; gives: string };
  parts: Part[];
  faqs: Faq[];
  related: string[];
}
export interface Solution {
  path: string;
  hue: Hue;
  icon: IconName;
  h1: string;
  lead: string;
  short: string;
  shot: Shot;
  days: [when: string, text: string][];
  parts: Part[];
  faqs: Faq[];
  related: string[];
}
export interface Guide {
  path: string;
  hue: Hue;
  icon: IconName;
  minutes: number;
  h1: string;
  lead: string;
  /** The answer in two lines, for people in a hurry and for search results that quote one. */
  short: string;
  parts: (Part & { table?: { head: string[]; rows: string[][] }; sum?: string })[];
  faqs: Faq[];
  related: string[];
}
