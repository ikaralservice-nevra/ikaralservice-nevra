import type { Metadata, Viewport } from 'next';
import { Inter, Poppins } from 'next/font/google';
import './globals.css';
import { Providers } from '@/providers';

const inter = Inter({
  subsets: ['latin'],
  variable: '--font-inter',
  display: 'swap',
});

const poppins = Poppins({
  subsets: ['latin'],
  variable: '--font-poppins',
  weight: ['400', '500', '600', '700'],
  display: 'swap',
});

export const metadata: Metadata = {
  title: {
    default: 'iKaral Store - Aksesori & Sparepart Ponsel',
    template: '%s | iKaral Store',
  },
  description:
    'Toko online terpercaya untuk aksesori dan sparepart ponsel. Temukan LCD, baterai, charger, casing, dan berbagai perlengkapan ponsel berkualitas.',
  keywords: [
    'sparepart ponsel',
    'aksesori hp',
    'LCD iPhone',
    'baterai Samsung',
    'charger type-c',
    'casing hp',
    'tempered glass',
    'service ponsel',
    'toko sparepart',
  ],
  authors: [{ name: 'iKaral Store' }],
  creator: 'iKaral Store',
  publisher: 'iKaral Store',
  robots: {
    index: true,
    follow: true,
  },
  openGraph: {
    type: 'website',
    locale: 'id_ID',
    url: 'https://ikaral-store.com',
    siteName: 'iKaral Store',
    title: 'iKaral Store - Aksesori & Sparepart Ponsel',
    description:
      'Toko online terpercaya untuk aksesori dan sparepart ponsel. Temukan LCD, baterai, charger, casing, dan berbagai perlengkapan ponsel berkualitas.',
    images: [
      {
        url: '/images/og-image.jpg',
        width: 1200,
        height: 630,
        alt: 'iKaral Store - Aksesori & Sparepart Ponsel',
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'iKaral Store - Aksesori & Sparepart Ponsel',
    description:
      'Toko online terpercaya untuk aksesori dan sparepart ponsel. Temukan LCD, baterai, charger, casing, dan berbagai perlengkapan ponsel berkualitas.',
    images: ['/images/og-image.jpg'],
  },
  icons: {
    icon: [
      { url: '/favicon.ico' },
      { url: '/icons/icon-32x32.png', sizes: '32x32', type: 'image/png' },
      { url: '/icons/icon-16x16.png', sizes: '16x16', type: 'image/png' },
    ],
    apple: '/icons/apple-touch-icon.png',
  },
  manifest: '/manifest.json',
};

export const viewport: Viewport = {
  themeColor: '#10b981',
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="id" suppressHydrationWarning>
      <body
        className={`${inter.variable} ${poppins.variable} font-sans antialiased`}
      >
        <Providers>
          {children}
        </Providers>
      </body>
    </html>
  );
}