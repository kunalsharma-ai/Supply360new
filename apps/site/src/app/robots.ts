import type { MetadataRoute } from 'next';
import { ORIGIN, SITE_URL } from '@/lib/site';

/** Open to everybody once the website has its public address (SITE_URL). Until then it stays out of search. */
export default function robots(): MetadataRoute.Robots {
  if (!SITE_URL) return { rules: { userAgent: '*', disallow: '/' } };
  return { rules: { userAgent: '*', allow: '/', disallow: '/api/' }, sitemap: `${ORIGIN}/sitemap.xml` };
}
