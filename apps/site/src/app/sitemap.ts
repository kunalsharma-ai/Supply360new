import type { MetadataRoute } from 'next';
import { SITE_PAGES } from '@s360/contracts';
import { FEATURES } from '@/content/features';
import { FILM } from '@/content/film';
import { SOLUTIONS } from '@/content/solutions';
import SHOTS from '@/content/shots.json';
import { STEPS, TOUR } from '@/content/words';
import { address, getPage, ORIGIN } from '@/lib/site';

export const revalidate = 300;
const shotsOf = (path: string): (keyof typeof SHOTS)[] => {
  const x = [...FEATURES, ...SOLUTIONS].find((f) => f.path === path);
  if (x) return [x.shot, ...x.parts.flatMap((p) => p.shot ?? [])];
  if (path === '/')
    return [
      'home',
      'projects',
      'find-people',
      'launch',
      'soft-launch',
      'automation',
      'reports',
      'home-dark',
      'settings',
      'phone-home',
      'phone-projects',
    ];
  if (path === '/how-it-works') return STEPS.map((s) => s.shot);
  if (path === '/demo') return TOUR.map((s) => s.shot);
  return [];
};

/** Pages with their pictures and the film. A page that an admin takes out of search leaves this list too. */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const pages = await Promise.all(SITE_PAGES.map((p) => getPage(p.path)));
  return pages
    .filter((p) => p.listed)
    .map((p) => {
      const images = [...new Set(shotsOf(p.path))].map(
        (s) => `${ORIGIN}/media/${SHOTS[s].file}-${SHOTS[s].sizes.at(-1)}.webp`,
      );
      return {
        url: address(p.path),
        lastModified: p.changed,
        ...(images.length && { images }),
        ...(p.path === '/film' && {
          videos: [
            {
              title: FILM.title,
              thumbnail_loc: `${ORIGIN}/film/samp360-film-poster.webp`,
              description: FILM.about,
              content_loc: `${ORIGIN}/film/samp360-film.mp4`,
              duration: FILM.seconds,
              publication_date: FILM.day,
            },
          ],
        }),
      };
    });
}
