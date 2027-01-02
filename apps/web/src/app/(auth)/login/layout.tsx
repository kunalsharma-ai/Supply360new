import { redirect } from 'next/navigation';
import type { ReactNode } from 'react';
import { serverMe } from '@/lib/server-me';

/** "Log in" on the website leads here. Whoever is signed in already goes straight to work. */
export default async function LoginLayout({ children }: { children: ReactNode }) {
  if (await serverMe()) redirect('/dashboard');
  return children;
}
