import type { Metadata, Viewport } from 'next';
import localFont from 'next/font/local';
import type { ReactNode } from 'react';
import { Enhance } from '@/enhance/enhance';
import { getSite, ORIGIN } from '@/lib/site';
import './site.css';

const jost = localFont({
  src: '../fonts/jost-latin-wght-normal.woff2',
  weight: '100 900',
  variable: '--jost',
  display: 'swap',
});

export async function generateMetadata(): Promise<Metadata> {
  const { tracking } = await getSite();
  return {
    metadataBase: new URL(ORIGIN),
    applicationName: 'Samp360 DIY',
    formatDetection: { telephone: false },
    verification: {
      ...(tracking.google && { google: tracking.google }),
      ...(tracking.bing && { other: { 'msvalidate.01': tracking.bing } }),
    },
  };
}
export const viewport: Viewport = { themeColor: '#1537f5', width: 'device-width', initialScale: 1 };
export const revalidate = 300;

export default function Layout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={jost.variable}>
      <body>
        {children}
        <Enhance />
      </body>
    </html>
  );
}
