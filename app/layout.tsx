import type { Metadata, Viewport } from 'next';
import { Instrument_Sans, Space_Mono } from 'next/font/google';
import './globals.css';

const instrumentSans = Instrument_Sans({ variable: '--font-instrument-sans', subsets: ['latin'] });
const spaceMono = Space_Mono({ variable: '--font-space-mono', subsets: ['latin'], weight: ['400', '700'] });

export const metadata: Metadata = {
  title: { default: 'WSTED', template: '%s · WSTED' },
  description: 'WSTED Pet Waste demo: report, clean and track dog waste in Williamsburg and Greenpoint, Brooklyn.',
};

export const viewport: Viewport = { themeColor: '#F4F4F6' };

export default function RootLayout({ children }: LayoutProps<'/'>) {
  return (
    <html lang="en" className={`${instrumentSans.variable} ${spaceMono.variable} h-full antialiased`}>
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
