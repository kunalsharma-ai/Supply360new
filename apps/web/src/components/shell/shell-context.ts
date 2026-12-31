'use client';
import type { Greeting } from '@s360/contracts';
import { createContext, useContext } from 'react';

/** Windows of the frame that pages may open. */
export const ShellCtx = createContext<{
  openLook: () => void;
  openHow: () => void;
  /** Shows a greeting now, as an example. */
  playGreeting: (g: Greeting) => void;
}>({
  openLook: () => {},
  openHow: () => {},
  playGreeting: () => {},
});
export const useShell = () => useContext(ShellCtx);
