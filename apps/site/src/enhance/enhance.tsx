'use client';
import { useEffect } from 'react';

/** The only script of the pages: everything can be read and used without it. */
export function Enhance() {
  useEffect(() => {
    let off: (() => void) | undefined;
    let gone = false;
    void import('./mount').then((m) => {
      if (!gone) off = m.mount(document);
    });
    return () => {
      gone = true;
      off?.();
    };
  }, []);
  return null;
}
