import { isSitePath } from '@s360/contracts';
import { NextResponse, type NextRequest } from 'next/server';

/** The server of the public website (apps/site). It runs beside this one, in the same container. */
const SITE = process.env.SITE_SERVER ?? 'http://127.0.0.1:3100';
let seen = 0;
/** Asks at most every ten seconds whether the website answers. */
async function siteUp() {
  if (Date.now() - seen < 10_000) return true;
  const ok = await fetch(`${SITE}/icon-192.png`, { method: 'HEAD', signal: AbortSignal.timeout(1500) }).then(
    (r) => r.ok,
    () => false,
  );
  if (ok) seen = Date.now();
  return ok;
}

/**
 * Everybody who opens the address sees the website, signed in or not; the app begins at /login and /dashboard.
 *
 * The app's own pages get a Content-Security-Policy with a fresh nonce per request. Next reads the nonce from the request's CSP header and
 * puts it on its own scripts, so no inline script runs without it. The API is same-origin through the rewrite, so
 * connect-src stays 'self'. HSTS and upgrade-insecure-requests are only sent when the request came over https.
 */
export async function proxy(req: NextRequest) {
  const { pathname, search } = req.nextUrl;
  if (isSitePath(pathname)) {
    if (await siteUp()) return NextResponse.rewrite(new URL(pathname + search, SITE));
    // Without the website the way in must still be found.
    // A full address, because Next reads it. It sends the browser only the path, so no internal host gets out.
    if (pathname === '/') return NextResponse.redirect(new URL('/login', req.nextUrl));
  }
  const nonce = Buffer.from(crypto.randomUUID()).toString('base64');
  const dev = process.env.NODE_ENV !== 'production';
  // Behind the TLS-terminating proxy the request arrives as http with x-forwarded-proto=https.
  const https = req.nextUrl.protocol === 'https:' || req.headers.get('x-forwarded-proto') === 'https';
  const csp = [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${dev ? " 'unsafe-eval'" : ''}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self'",
    `connect-src 'self'${dev ? ' ws:' : ''}`,
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    ...(https ? ['upgrade-insecure-requests'] : []),
  ].join('; ');
  const headers = new Headers(req.headers);
  headers.set('x-nonce', nonce);
  headers.set('Content-Security-Policy', csp);
  const res = NextResponse.next({ request: { headers } });
  res.headers.set('Content-Security-Policy', csp);
  // The website is for search engines; of the app only the way in.
  if (pathname !== '/login') res.headers.set('X-Robots-Tag', 'noindex');
  if (https) res.headers.set('Strict-Transport-Security', 'max-age=63072000; includeSubDomains');
  return res;
}

export const config = {
  // Static assets and the API rewrite don't need a page policy.
  matcher: [
    {
      source: '/((?!api/|_next/static|_next/image|favicon.ico).*)',
      missing: [{ type: 'header', key: 'next-router-prefetch' }],
    },
  ],
};
