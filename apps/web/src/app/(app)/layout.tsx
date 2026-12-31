import type { ReactNode } from 'react';
import { SessionGate } from '@/components/session';
import { AppShell } from '@/components/shell/app-shell';
import { serverMe } from '@/lib/server-me';

export default async function AppLayout({ children }: { children: ReactNode }) {
  return (
    <SessionGate initial={await serverMe()}>
      <AppShell>{children}</AppShell>
    </SessionGate>
  );
}
