import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'WSTED',
    short_name: 'WSTED',
    description: 'Report, clean and track dog waste in Williamsburg and Greenpoint, Brooklyn.',
    start_url: '/',
    display: 'standalone',
    background_color: '#000000', // matches the opening screen, so launch doesn't flash light first
    theme_color: '#F4F4F6',
    // The WSTED mark in white on black, like the opening screen, with room around it so round icons (Android "maskable") never cut it.
    // iPhones use app/apple-icon.png instead.
    icons: (['any', 'maskable'] as const).flatMap((purpose) => [192, 512].map((s) => (
      { src: `/brand/icon-${s}.png`, sizes: `${s}x${s}`, type: 'image/png', purpose }
    ))),
  };
}
