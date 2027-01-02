import { NextResponse, type NextRequest } from 'next/server';
import { SITE_PAGES } from '@s360/contracts';
import { readSettings, SITE_URL } from './lib/site';

const own = new Set(SITE_PAGES.map((p) => p.path));
let known = new Map<string, string>();
let until = 0;

/** Old addresses lead to their page of today (301). The list comes from the Website page of the app. */
export async function proxy(req: NextRequest) {
  const path = req.nextUrl.pathname;
  if (own.has(path)) return NextResponse.next();
  if (Date.now() > until) {
    until = Date.now() + 60_000;
    await readSettings().then(
      (s) => (known = new Map(s.redirects.map((r) => [r.from.toLowerCase(), r.to]))),
      () => {},
    );
  }
  const to = known.get(path.toLowerCase().replace(/(.)\/$/, '$1'));
  if (to) return NextResponse.redirect(new URL(to, SITE_URL || req.nextUrl), 301);
  return NextResponse.next();
}
export const config = {
  matcher: '/((?!_next/|site-assets/|api/|media/|film/|social/|brands/|.*\\.(?:png|svg|ico|xml|txt|webmanifest)$).*)',
};
