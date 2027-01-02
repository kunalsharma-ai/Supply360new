import type { NextConfig } from 'next';

const api = process.env.S360_API_URL ?? 'http://localhost:4000';

const config: NextConfig = {
  output: 'standalone',
  poweredByHeader: false,
  // Baked in at build time, like the rewrite below, for the server's own calls (lib/server-me.ts).
  // SITE_URL is the public website, for the link to it on the sign-in page.
  env: { S360_API_URL: api, SITE_URL: process.env.SITE_URL ?? '' },
  transpilePackages: ['@s360/brand'],
  // Same-origin API: the session cookie is SameSite=Strict and httpOnly.
  async rewrites() {
    return [{ source: '/api/v1/:path*', destination: `${api}/api/v1/:path*` }];
  },
  async headers() {
    return [
      // Pictures change with a release at most, so browsers may keep them for a day.
      { source: '/flags/:path*', headers: [{ key: 'Cache-Control', value: 'public, max-age=86400' }] },
      { source: '/icons/:path*', headers: [{ key: 'Cache-Control', value: 'public, max-age=86400' }] },
      { source: '/film/:path*', headers: [{ key: 'Cache-Control', value: 'public, max-age=86400' }] },
      { source: '/help/:file(.*\\.webp)', headers: [{ key: 'Cache-Control', value: 'public, max-age=86400' }] },
      {
        source: '/:path*',
        headers: [
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
        ],
      },
    ];
  },
};
export default config;
