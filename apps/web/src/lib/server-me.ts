import type { Me } from '@s360/contracts';
import { headers } from 'next/headers';

/**
 * Who is signed in, asked while the page is being made, so the browser does not have to load the app first and only
 * then ask. Null for anyone not signed in and when the API is slow or away: the browser then asks as it always did.
 */
export async function serverMe(): Promise<Me | null> {
  const h = await headers();
  const cookie = h.get('cookie')?.match(/(?:^|;\s*)(s360_session=[^;]+)/)?.[1];
  if (!cookie) return null;
  const from = h.get('x-forwarded-for');
  try {
    const res = await fetch(`${process.env.S360_API_URL}/api/v1/auth/me`, {
      cache: 'no-store',
      signal: AbortSignal.timeout(1500),
      // The browser's address goes along, so the API's limit per address counts the person and not this server.
      headers: { cookie, ...(from ? { 'x-forwarded-for': from } : {}) },
    });
    return res.ok ? ((await res.json()) as Me) : null;
  } catch {
    return null;
  }
}
