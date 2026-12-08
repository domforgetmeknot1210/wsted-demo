import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'WSTED',
    short_name: 'WSTED',
    description: 'Report, clean and track dog waste in Williamsburg, Brooklyn.',
    start_url: '/',
    display: 'standalone',
    background_color: '#F7F6F2',
    theme_color: '#F7F6F2',
    icons: [{ src: '/favicon.ico', sizes: 'any', type: 'image/x-icon' }],
  };
}
