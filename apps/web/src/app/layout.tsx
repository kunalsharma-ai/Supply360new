import type { Metadata } from 'next';
import localFont from 'next/font/local';
import { cookies } from 'next/headers';
import { connection } from 'next/server';
import type { CSSProperties, ReactNode } from 'react';
import { Providers } from '@/components/providers';
import { DEFAULT_LOOK, LOOK_COOKIE, lookVars, MODE_COOKIE, parseLook, type Mode } from '@/lib/look';
import './globals.css';

/** One family for everything: normal width for reading, wide for titles. */
const app = localFont({
  src: '../fonts/anek-latin-wdth-normal.woff2',
  variable: '--font-app',
  weight: '100 800',
  declarations: [
    { prop: 'font-stretch', value: '75% 125%' },
    // Its letters are drawn a little small.
    { prop: 'size-adjust', value: '104%' },
  ],
  adjustFontFallback: 'Arial',
});
/** For codes and keys, where 0 and O must not look the same. */
const code = localFont({
  src: '../fonts/red-hat-mono-latin-wght-normal.woff2',
  variable: '--font-code',
  weight: '300 700',
  preload: false,
});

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
      className={`${app.variable} ${code.variable}`}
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
