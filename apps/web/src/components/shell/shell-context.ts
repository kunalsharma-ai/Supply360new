'use client';
import { createContext, useContext } from 'react';

/** Windows of the frame that pages may open. */
export const ShellCtx = createContext<{ openLook: () => void; openHow: () => void; playWelcome: () => void }>({
  openLook: () => {},
  openHow: () => {},
  playWelcome: () => {},
});
export const useShell = () => useContext(ShellCtx);
