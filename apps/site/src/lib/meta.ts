import type { Metadata } from 'next';
import { address, getPage } from './site';

export async function metaOf(path: string): Promise<Metadata> {
  const p = await getPage(path);
  const images = [{ url: p.social, width: 1200, height: 630, alt: p.title }];
  const [title, description] = [p.socialTitle ?? p.title, p.socialDescription ?? p.description];
  const guide = path.startsWith('/guides/');
  return {
    title: p.title,
    description: p.description,
    keywords: p.keywords.length ? [p.focus, ...p.keywords] : undefined,
    alternates: { canonical: p.main },
    robots: p.index
      ? { index: true, follow: true, 'max-image-preview': 'large', 'max-snippet': -1, 'max-video-preview': -1 }
      : { index: false, follow: true },
    openGraph: {
      title,
      description,
      url: address(path),
      siteName: 'Samp360 DIY',
      locale: 'en_US',
      type: guide ? 'article' : 'website',
      images,
    },
    twitter: { card: 'summary_large_image', title, description, images: [p.social] },
  };
}
