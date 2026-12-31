import '@fontsource-variable/plus-jakarta-sans';
import { GeistMono } from 'geist/font/mono';
import { GeistSans } from 'geist/font/sans';
import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import { connection } from 'next/server';
import type { CSSProperties, ReactNode } from 'react';
import { Providers } from '@/components/providers';
import { DEFAULT_LOOK, LOOK_COOKIE, lookVars, MODE_COOKIE, parseLook, type Mode } from '@/lib/look';
import './globals.css';

export const metadata: Metadata = {
  title: { default: 'Samp360 DIY', template: '%s · Samp360 DIY' },
  description: 'Human sample supply and fieldwork automation',
};

export default async function RootLayout({ children }: { children: ReactNode }) {
  // Render per request so Next can stamp the CSP nonce from src/proxy.ts on its scripts.
  await connection();
  const jar = await cookies();
  const saved = parseLook(jar.get(LOOK_COOKIE)?.value);
  const look = saved ?? DEFAULT_LOOK;
  // The server cannot see what the device prefers; the cookie remembers what it was last time.
  const mode: Mode = look.mode === 'system' ? (jar.get(MODE_COOKIE)?.value === 'dark' ? 'dark' : 'light') : look.mode;
  return (
    <html
      lang="en"
      data-theme={look.theme}
      data-mode={mode}
      data-motion={look.motion ? 'on' : 'off'}
      data-cards={look.cards}
      data-background={look.background}
      style={lookVars(look, mode) as CSSProperties}
      className={`${GeistSans.variable} ${GeistMono.variable}`}
      suppressHydrationWarning
    >
      <body className="font-sans">
        <Providers initial={saved} initialMode={mode}>
          {children}
        </Providers>
      </body>
    </html>
  );
}
