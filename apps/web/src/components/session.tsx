'use client';
import type { FeatureKey, Me, Permission } from '@s360/contracts';
import { useQuery } from '@tanstack/react-query';
import { usePathname, useRouter } from 'next/navigation';
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { api, ApiError } from '@/lib/api';
import { useLook } from './providers';
import { LogoMark } from './shell/logo';

const SessionCtx = createContext<Me | null>(null);

export function useSession(): Me {
  const s = useContext(SessionCtx);
  if (!s) throw new Error('useSession outside SessionGate');
  return s;
}
export function useCan(p: Permission): boolean {
  return useSession().permissions.includes(p);
}

/** Whether the workspace's plan has a feature. */
export function useHas(f: FeatureKey): boolean {
  return !useSession().featuresOff.includes(f);
}

/** True once this tab has opened the app. */
let opened = false;

/**
 * Knows who is signed in; on 401 sends the person to sign in and comes back afterwards. The page brings the answer
 * with it (`initial`). That one is used only when the app opens: after signing out in the same tab, a page kept by the
 * browser's Back button could still carry the last person's.
 */
export function SessionGate({ children, initial }: { children: ReactNode; initial: Me | null }) {
  const router = useRouter();
  const path = usePathname();
  const [first] = useState(() => (opened ? undefined : (initial ?? undefined)));
  useEffect(() => {
    opened = true;
  }, []);
  const q = useQuery({ queryKey: ['me'], queryFn: () => api<Me>('/auth/me'), retry: false, initialData: first });
  const { adopt } = useLook();
  const me = q.data;
  const known = useRef(false);
  useEffect(() => {
    if (!me || known.current) return;
    known.current = true;
    adopt(me.look, me.defaultTheme);
  }, [me, adopt]);
  const unauth = q.error instanceof ApiError && q.error.status === 401;
  useEffect(() => {
    if (unauth) router.replace(`/login?next=${encodeURIComponent(path)}`);
  }, [unauth, router, path]);
  if (q.data) return <SessionCtx.Provider value={q.data}>{children}</SessionCtx.Provider>;
  if (q.error && !unauth)
    return (
      <div className="grid min-h-screen place-items-center p-6 text-center text-sm text-muted">
        The Samp360 DIY API is not reachable. Check that it is running, then reload.
      </div>
    );
  return (
    <div role="status" className="grid min-h-screen place-content-center justify-items-center gap-4 text-sm text-muted">
      <LogoMark live className="size-20" />
      Opening Samp360 DIY…
    </div>
  );
}
