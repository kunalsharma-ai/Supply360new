'use client';
import { useSyncExternalStore } from 'react';

/** A page somebody opened or pinned: its address, its name, and the module whose icon it wears. */
export interface Place {
  href: string;
  title: string;
  key: string;
}
interface Memory {
  pins: Place[];
  recent: Place[];
  /** The page that is open, by its own title, for the trail at the top. */
  here: Place | null;
}

const KEY = 's360-places';
const EMPTY: Memory = { pins: [], recent: [], here: null };
let memory: Memory | null = null;
const listeners = new Set<() => void>();

function read(): Memory {
  if (memory) return memory;
  try {
    memory = { ...EMPTY, ...(JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Memory>), here: null };
  } catch {
    memory = EMPTY;
  }
  return memory;
}
function write(next: Memory) {
  memory = next;
  try {
    localStorage.setItem(KEY, JSON.stringify({ pins: next.pins, recent: next.recent }));
  } catch {
    /* storage unavailable: it lasts until the page closes */
  }
  for (const l of listeners) l();
}
const others = (list: Place[], p: Place) => list.filter((x) => x.href !== p.href);

/** Called by every page header. Home is always one press away, so it is not worth a line. */
export function visit(p: Place) {
  const m = read();
  write({ ...m, here: p, recent: p.href === '/dashboard' ? m.recent : [p, ...others(m.recent, p)].slice(0, 6) });
}
export function togglePin(p: Place) {
  const m = read();
  write({ ...m, pins: m.pins.some((x) => x.href === p.href) ? others(m.pins, p) : [...m.pins, p].slice(-6) });
}
/** Signing out leaves nothing behind for the next person on this computer. */
export const forgetPlaces = () => write(EMPTY);

export const usePlaces = () =>
  useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    read,
    () => EMPTY,
  );
