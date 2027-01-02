import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { ConsoleGate } from '@/components/console/session';
import { ConsoleShell } from '@/components/console/shell';

export const metadata: Metadata = { title: 'Console' };

export default function ConsoleLayout({ children }: { children: ReactNode }) {
  return (
    <ConsoleGate>
      <ConsoleShell>{children}</ConsoleShell>
    </ConsoleGate>
  );
}
