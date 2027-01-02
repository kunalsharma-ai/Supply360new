import type { MetadataRoute } from 'next';
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Samp360 DIY',
    short_name: 'Samp360',
    start_url: '/',
    display: 'browser',
    background_color: '#ffffff',
    theme_color: '#1537f5',
    icons: [192, 512].map((s) => ({ src: `/icon-${s}.png`, sizes: `${s}x${s}`, type: 'image/png' })),
  };
}
