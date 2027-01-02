import type { NextConfig } from 'next';

const api = process.env.S360_API_URL ?? 'http://localhost:4000';
// Pages are made ahead of time, so they cannot carry a fresh nonce; there is no sign-in and no visitor's text on them.
// Google's hosts are only ever used after a visitor agrees to statistics.
const dev = process.env.NODE_ENV === 'development';
const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline' https://www.googletagmanager.com${dev ? " 'unsafe-eval'" : ''}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: https://www.googletagmanager.com https://*.google-analytics.com",
  "font-src 'self'",
  "media-src 'self'",
  `connect-src 'self' https://www.googletagmanager.com https://*.google-analytics.com https://*.analytics.google.com${dev ? ' ws:' : ''}`,
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ');
const keep = (source: string, age: number) => ({
  source,
  headers: [{ key: 'Cache-Control', value: `public, max-age=${age}, stale-while-revalidate=86400` }],
});

const config: NextConfig = {
  output: 'standalone',
  poweredByHeader: false,
  // The website shares its address with the app, which has files of its own under /_next (deploy/nginx).
  assetPrefix: dev ? undefined : '/site-assets',
  transpilePackages: ['@s360/brand'],
  // Only the contact form speaks to the API from the browser.
  async rewrites() {
    return [
      { source: '/api/v1/site/enquiries', destination: `${api}/api/v1/site/enquiries` },
      // The start page for people who are signed in, whom "/" leads to the app.
      { source: '/home', destination: '/' },
    ];
  },
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'Content-Security-Policy', value: csp },
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
        ],
      },
      keep('/media/:path*', 604800),
      keep('/film/:path*', 604800),
      keep('/social/:path*', 86400),
      keep('/brands/:path*', 604800),
    ];
  },
};
export default config;
