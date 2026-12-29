import type { Metadata } from 'next';
import { Inter } from 'next/font/google';
import './globals.css';
import { AuthProvider } from '@/context/AuthContext';
import { NotificationsProvider } from '@/context/NotificationsContext';
import { ThemeProvider } from '@/context/ThemeContext';
import { SITE_URL } from '@/lib/site-config';
import { appearanceCssVars, loadSiteAppearance } from '@/lib/site-appearance';
import { THEME_BOOT_SCRIPT } from '@/lib/theme';

// Шрифт макета. Next.js вбудовує файли у збірку, тож браузер не звертається до Google (CSP font-src 'self').
const inter = Inter({ subsets: ['latin', 'cyrillic'], display: 'swap', variable: '--font-inter' });

const BASE_URL = SITE_URL;

export const metadata: Metadata = {
  metadataBase: new URL(BASE_URL),
  title: {
    default: 'INRIUM — платформа для настільних рольових ігор',
    template: '%s — INRIUM',
  },
  description: 'INRIUM — знаходь ігри, ігрові системи та матеріали для настільних рольових ігор.',
  openGraph: {
    siteName: 'INRIUM',
    type: 'website',
    locale: 'uk_UA',
    url: BASE_URL,
  },
  twitter: {
    card: 'summary_large_image',
  },
  robots: { index: true, follow: true },
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const appearance = await loadSiteAppearance();

  return (
    <html lang="uk" className={inter.variable} style={appearanceCssVars(appearance)} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_BOOT_SCRIPT }} />
      </head>
      <body>
        <ThemeProvider>
          <AuthProvider>
            <NotificationsProvider>
              <div className="site-frame">{children}</div>
            </NotificationsProvider>
          </AuthProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
