import { cache } from 'react';
import { DEFAULT_SITE, type PublicPlans, SITE_IMAGES, type SiteSettings, sitePage } from '@s360/contracts';

/** The public address, without a slash at the end. Until it is set, search engines are kept out (robots.ts). */
export const SITE_URL = (process.env.SITE_URL || '').replace(/\/$/, '');
export const ORIGIN = SITE_URL || 'http://localhost:3100';
/** The application people sign in to. */
export const APP_URL = (process.env.APP_URL || 'https://samp360.sampledge.com').replace(/\/$/, '');
const API = process.env.S360_API_URL ?? 'http://localhost:4000';

export async function readSettings(revalidate?: number): Promise<SiteSettings> {
  const r = await fetch(`${API}/api/v1/site`, {
    signal: AbortSignal.timeout(3000),
    ...(revalidate ? { next: { revalidate } } : { cache: 'no-store' }),
  });
  if (!r.ok) throw new Error(`The API answered ${r.status} for the website settings`);
  return { ...DEFAULT_SITE, ...((await r.json()) as SiteSettings) };
}

/**
 * Tag Manager runs whatever its account holder puts in. On the address of the app that code could act as the person who
 * is signed in, so there only Analytics is loaded.
 */
export const trackers = ({ tracking: { ga4, gtm } }: SiteSettings) => ({
  ga4,
  gtm: SITE_URL === APP_URL ? undefined : gtm,
});

/** What an admin set on the Website page of the app. The website builds and runs without the API too. */
export const getSite = cache(async (): Promise<SiteSettings> => {
  try {
    return await readSettings(300);
  } catch (e) {
    // At build time there is no API. Later, an error keeps the page that is already there.
    if (process.env.NEXT_PHASE === 'phase-production-build' || process.env.SITE_OFFLINE) return DEFAULT_SITE;
    console.error(JSON.stringify({ level: 'error', msg: 'website settings', error: String(e) }));
    throw e;
  }
});

const FREE: PublicPlans = { subscriptions: false, per: '', currencies: [], yearlyByMonth: false, plans: [] };
/** The plans and prices that the Samp360 DIY team set, or none while the app is free. No price is ever written here. */
export const getPlans = cache(async (): Promise<PublicPlans> => {
  const building = process.env.NEXT_PHASE === 'phase-production-build' || process.env.SITE_OFFLINE;
  try {
    const r = await fetch(`${API}/api/v1/site/plans`, {
      signal: AbortSignal.timeout(3000),
      next: { revalidate: 300 },
    });
    if (!r.ok) throw new Error(`The API answered ${r.status} for the plans`);
    return (await r.json()) as PublicPlans;
  } catch (e) {
    if (building) return FREE;
    console.error(JSON.stringify({ level: 'error', msg: 'plans', error: String(e) }));
    throw e;
  }
});

export async function getPage(path: string) {
  const p = sitePage(path);
  if (!p) throw new Error(`${path} is missing in SITE_PAGES`);
  const site = await getSite();
  const own = site.pages[path] ?? {};
  const index = own.robots ? own.robots === 'index' : !p.noindex;
  return {
    ...p,
    ...Object.fromEntries(Object.entries(own).filter(([, v]) => v !== undefined && v !== '')),
    index: index && !!SITE_URL,
    listed: index && own.sitemap !== false && !own.canonical,
    main: own.canonical ? (own.canonical.startsWith('/') ? ORIGIN + own.canonical : own.canonical) : address(path),
    social: own.socialImage ?? `/social/${path === '/' ? 'home' : path.slice(1).replaceAll('/', '-')}.jpg`,
    intro: own.intro,
    socialTitle: own.socialTitle,
    socialDescription: own.socialDescription,
    schema: own.schema !== false,
  };
}
export const address = (path: string) => (path === '/' ? ORIGIN + '/' : ORIGIN + path);
export const altOf = (site: SiteSettings, shot: string) => site.images[shot] || SITE_IMAGES[shot] || '';
