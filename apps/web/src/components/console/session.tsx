'use client';
import type { ConsoleMe, ConsolePermission } from '@s360/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { usePathname, useRouter } from 'next/navigation';
import { createContext, useContext, useEffect, type ReactNode } from 'react';
import { toast } from 'sonner';
import { api, ApiError } from '@/lib/api';
import { LogoMark } from '../shell/logo';
import { Empty } from '../ui/states';

const Ctx = createContext<ConsoleMe | null>(null);
export function useAdmin(): ConsoleMe {
  const a = useContext(Ctx);
  if (!a) throw new Error('useAdmin outside ConsoleGate');
  return a;
}
/** Whether plans, trials and limits count at the moment. While they do not, the Console shows them only where they are prepared. */
export const useSubscriptions = () => useAdmin().subscriptions;
export const useMay = (p: ConsolePermission) => useAdmin().permissions.includes(p);

/** Something the Console reads. Every key starts the same, so one change refreshes whatever is open. */
export const useConsole = <T,>(path: string, enabled = true) =>
  useQuery({ queryKey: ['console', path], queryFn: () => api<T>(`/console${path}`), enabled });

type Act = { path: string; method?: string; body?: unknown; done?: string };
/** Something the Console changes: says what happened and reads everything again. */
export function useAct<R = unknown>(after?: (r: R) => void) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ path, method = 'POST', body }: Act) => api<R>(`/console${path}`, { method, body }),
    onSuccess: (r, { done }) => {
      if (done) toast.success(done);
      void qc.invalidateQueries({ queryKey: ['console'] });
      after?.(r);
    },
    onError: (e) => toast.error(whatIsWrong(e)),
  });
}
export const whatIsWrong = (e: unknown) =>
  e instanceof ApiError
    ? (e.problem.errors?.map((x) => x.message).join('. ') ?? e.problem.detail ?? e.message)
    : 'Samp360 DIY cannot be reached right now. Try again.';

/** Knows who is signed in to the Console. Its session is apart from the one of the app. */
export function ConsoleGate({ children }: { children: ReactNode }) {
  const router = useRouter();
  const path = usePathname();
  const q = useQuery({
    queryKey: ['console', '/auth/me'],
    queryFn: () => api<ConsoleMe>('/console/auth/me'),
    retry: false,
  });
  const status = q.error instanceof ApiError ? q.error.status : 0;
  useEffect(() => {
    if (status === 401) router.replace(`/console/login?next=${encodeURIComponent(path)}`);
  }, [status, router, path]);
  if (q.data && status !== 401) return <Ctx.Provider value={q.data}>{children}</Ctx.Provider>;
  if (q.error && status !== 401)
    return (
      <main className="grid min-h-screen place-items-center">
        <Empty
          title={status === 404 ? 'The Console is not switched on' : 'The Console cannot be reached'}
          art="trouble"
        >
          {status === 404
            ? 'It starts once the server has its settings for it. The steps are in docs/console.md.'
            : 'Check that the API is running, then load the page again.'}
        </Empty>
      </main>
    );
  return (
    <div role="status" className="grid min-h-screen place-content-center justify-items-center gap-4 text-sm text-muted">
      <LogoMark live className="size-20" />
      Opening the Console…
    </div>
  );
}
