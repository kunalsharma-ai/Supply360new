'use client';
import type { LookTheme } from '@s360/contracts';
import { FormErrors } from '@/components/ui/form-errors';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Toaster } from 'sonner';
import { api, ApiError } from '@/lib/api';
import { DEFAULT_LOOK, LOOK_COOKIE, lookVars, MODE_COOKIE, sameLook, type Look, type Mode } from '@/lib/look';

interface LookState {
  look: Look;
  /** What `system` comes down to right now. */
  mode: Mode;
  /** Changes the look here at once, and keeps it with the account when signed in. */
  setLook: (l: Look) => void;
  /** Called once the account is known: its own look wins, unless one was just chosen on the sign-in page. */
  adopt: (account: Look | null, workspace: LookTheme) => void;
  motion: boolean;
}
const Ctx = createContext<LookState>({
  look: DEFAULT_LOOK,
  mode: 'light',
  setLook: () => {},
  adopt: () => {},
  motion: true,
});
export const useLook = () => useContext(Ctx);

const YEAR = 31_536_000;
const setCookie = (k: string, v: string) => {
  document.cookie = `${k}=${encodeURIComponent(v)}; path=/; max-age=${YEAR}; samesite=lax`;
};
/** Set when somebody picks a look before signing in, so that signing in does not undo it. */
const FRESH = 's360-look-fresh';
const session = {
  get: () => {
    try {
      return sessionStorage.getItem(FRESH);
    } catch {
      return null;
    }
  },
  set: (v: string | null) => {
    try {
      if (v) sessionStorage.setItem(FRESH, v);
      else sessionStorage.removeItem(FRESH);
    } catch {
      /* storage unavailable */
    }
  },
};
const keep = (l: Look) => api('/auth/me/look', { method: 'PUT', body: l });

export function Providers({
  children,
  initial,
  initialMode,
}: {
  children: ReactNode;
  /** From the cookie, or null on a first visit. */
  initial: Look | null;
  initialMode: Mode;
}) {
  const [client] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 15_000,
            retry: (n, e) => !(e instanceof ApiError && e.status < 500) && n < 2,
          },
        },
      }),
  );
  const [look, setState] = useState<Look>(initial ?? DEFAULT_LOOK);
  const [account, setAccount] = useState(false);
  const [systemDark, setSystemDark] = useState(initialMode === 'dark');
  const mode: Mode = look.mode === 'system' ? (systemDark ? 'dark' : 'light') : look.mode;

  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const on = () => setSystemDark(mq.matches);
    on();
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);

  useEffect(() => {
    const el = document.documentElement;
    for (const [k, v] of Object.entries(lookVars(look, mode))) el.style.setProperty(k, v);
    Object.assign(el.dataset, {
      theme: look.theme,
      mode,
      motion: look.motion ? 'on' : 'off',
      cards: look.cards,
      background: look.background,
    });
    setCookie(MODE_COOKIE, mode);
  }, [look, mode]);

  const show = useCallback((l: Look) => {
    setState(l);
    setCookie(LOOK_COOKIE, JSON.stringify(l));
  }, []);
  const setLook = useCallback(
    (l: Look) => {
      show(l);
      if (account) void keep(l).catch(() => {});
      else session.set('1');
    },
    [account, show],
  );
  const adopt = useCallback(
    (saved: Look | null, workspace: LookTheme) => {
      setAccount(true);
      if (session.get()) {
        session.set(null);
        void keep(look).catch(() => {});
      } else if (saved) {
        if (!sameLook(saved, look)) show(saved);
      } else if (!initial && workspace !== look.theme) show({ ...look, theme: workspace });
    },
    [initial, look, show],
  );
  const value = useMemo(() => ({ look, mode, setLook, adopt, motion: look.motion }), [look, mode, setLook, adopt]);
  return (
    <Ctx.Provider value={value}>
      <QueryClientProvider client={client}>
        {children}
        <FormErrors />
        <Toaster theme={mode} position="bottom-right" richColors closeButton />
      </QueryClientProvider>
    </Ctx.Provider>
  );
}
