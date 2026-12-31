import type { MetadataRoute } from 'next';

/** What a phone or a computer shows when Supply360 is added to its home screen. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Supply360',
    short_name: 'Supply360',
    start_url: '/',
    display: 'standalone',
    background_color: '#edf5ff',
    theme_color: '#0a0f33',
    icons: [
      { src: '/icons/192.png', sizes: '192x192', type: 'image/png' },
      { src: '/icons/512.png', sizes: '512x512', type: 'image/png' },
      { src: '/icons/maskable.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  };
}
