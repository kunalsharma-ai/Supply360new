import type { MetadataRoute } from 'next';

/** What a phone or a computer shows when Samp360 DIY is added to its home screen. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Samp360 DIY',
    short_name: 'Samp360 DIY',
    start_url: '/dashboard',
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
