import type { SiteSettings } from '@s360/contracts';
import { FEATURES } from '@/content/features';
import { GUIDES } from '@/content/guides';
import { FILM } from '@/content/film';
import { SOLUTIONS } from '@/content/solutions';
import { FAQ, WORDS } from '@/content/words';
import { address, APP_URL, ORIGIN, type getPage } from './site';
import { crumbs } from './crumbs';

type Page = Awaited<ReturnType<typeof getPage>>;
const bare = (s: string) => s.replace(/\[([^\]]+)\]\([^)]+\)/g, '$1');
const ORG = { '@id': `${ORIGIN}/#organization` };

/** Schema.org data of a page. Only what the page itself shows: no ratings, no prices, no awards. */
export function schemaOf(p: Page, site: SiteSettings) {
  const c = site.company;
  const url = address(p.path);
  const kind =
    {
      '/about': 'AboutPage',
      '/contact': 'ContactPage',
      '/platform': 'CollectionPage',
      '/guides': 'CollectionPage',
      '/solutions': 'CollectionPage',
    }[p.path] ?? 'WebPage';
  const graph: Record<string, unknown>[] = [
    {
      '@type': 'Organization',
      ...ORG,
      name: 'Samp360 DIY',
      ...(c.legalName && { legalName: c.legalName }),
      url: address('/'),
      logo: { '@type': 'ImageObject', url: `${ORIGIN}/icon-512.png`, width: 512, height: 512 },
      ...(c.profiles.length && { sameAs: c.profiles }),
      ...(c.address && { address: c.address }),
      contactPoint: {
        '@type': 'ContactPoint',
        contactType: 'customer support',
        url: address('/contact'),
        ...(c.email && { email: c.email }),
        ...(c.phone && { telephone: c.phone }),
      },
    },
    {
      '@type': 'WebSite',
      '@id': `${ORIGIN}/#website`,
      url: address('/'),
      name: 'Samp360 DIY',
      alternateName: 'Samp360',
      inLanguage: 'en',
      publisher: ORG,
    },
    {
      '@type': kind,
      '@id': `${url}#page`,
      url,
      name: p.title,
      description: p.description,
      inLanguage: 'en',
      dateModified: p.changed,
      isPartOf: { '@id': `${ORIGIN}/#website` },
      about: ORG,
      primaryImageOfPage: ORIGIN + p.social,
    },
  ];
  const trail = crumbs(p.path);
  if (trail.length > 1)
    graph.push({
      '@type': 'BreadcrumbList',
      itemListElement: trail.map((t, i) => ({
        '@type': 'ListItem',
        position: i + 1,
        name: t.name,
        item: address(t.path),
      })),
    });
  if (p.path === '/' || p.path === '/platform')
    graph.push({
      '@type': 'SoftwareApplication',
      name: 'Samp360 DIY',
      applicationCategory: 'BusinessApplication',
      operatingSystem: 'Web browser',
      url: APP_URL,
      publisher: ORG,
      featureList: FEATURES.map((f) => f.card.does),
    });
  const service = [...FEATURES, ...SOLUTIONS].find((x) => x.path === p.path);
  if (service)
    graph.push({
      '@type': 'Service',
      name: service.h1,
      description: service.lead,
      url,
      provider: ORG,
      serviceType: 'Market research fieldwork',
    });
  const guide = GUIDES.find((x) => x.path === p.path);
  if (guide)
    graph.push({
      '@type': 'Article',
      headline: guide.h1,
      description: bare(guide.short),
      image: ORIGIN + p.social,
      datePublished: '2027-01-02',
      dateModified: p.changed,
      author: ORG,
      publisher: ORG,
      mainEntityOfPage: { '@id': `${url}#page` },
      inLanguage: 'en',
    });
  if (p.path === '/film' || p.path === '/')
    graph.push({
      '@type': 'VideoObject',
      name: FILM.title,
      description: FILM.about,
      thumbnailUrl: [`${ORIGIN}/film/samp360-film-poster.webp`, `${ORIGIN}/social/film.jpg`],
      uploadDate: FILM.day,
      duration: `PT${FILM.seconds}S`,
      contentUrl: `${ORIGIN}/film/samp360-film.mp4`,
      embedUrl: address('/film'),
      transcript: FILM.lines.map(([, t]) => t).join(' '),
      inLanguage: 'en',
      publisher: ORG,
    });
  if (p.path === '/faq')
    graph.push({
      '@type': 'FAQPage',
      mainEntity: FAQ.flatMap((g) => g.items).map((f) => ({
        '@type': 'Question',
        name: f.q,
        acceptedAnswer: { '@type': 'Answer', text: bare(f.a) },
      })),
    });
  if (p.path === '/glossary')
    graph.push({
      '@type': 'DefinedTermSet',
      name: 'Market research fieldwork glossary',
      hasDefinedTerm: WORDS.map((w) => ({ '@type': 'DefinedTerm', name: w.word, description: w.means })),
    });
  if (p.path === '/tools/survey-sample-calculator')
    graph.push({
      '@type': 'WebApplication',
      name: 'Survey sample calculator',
      url,
      applicationCategory: 'UtilitiesApplication',
      operatingSystem: 'Web browser',
      isAccessibleForFree: true,
      publisher: ORG,
    });
  return { '@context': 'https://schema.org', '@graph': graph };
}
