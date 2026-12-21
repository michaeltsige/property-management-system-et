import type { Metadata, Viewport } from 'next';
import localFont from 'next/font/local';

import { PreferencesProvider } from '@/lib/preferences';
import { OrgSettingsProvider } from '@/lib/org-settings';
import { rootDomain } from '@/lib/host';
import { PwaRegister } from '@/components/pwa-register';

import './globals.css';

/**
 * The whole app renders per request because the layout below publishes the
 * deployment's configured ROOT_DOMAIN into the page (the <meta> tag under
 * <body>, hoisted to <head>): no host heuristic can tell the apex
 * `rentalo.addiskart.com` from a workspace under `addiskart.com`, so the
 * browser needs the server's own answer for the signup suffix and the
 * workspace-address display. Reading it per request keeps the domain out of
 * the client bundle (moving to another domain stays an env-only change) and
 * keeps the served pages from baking in whatever environment built the image.
 */
export const dynamic = 'force-dynamic';

/**
 * Applies the device theme class before first paint: an explicit choice wins,
 * otherwise the OS preference. Kept tiny and dependency-free on purpose — it
 * runs synchronously before any markup paints, so there is no light flash on
 * a dark reload. lib/theme.ts owns everything after hydration.
 */
const THEME_BOOTSTRAP = `(function(){try{var s=localStorage.getItem('pms.theme');var d=s==='dark'||(s!=='light'&&window.matchMedia('(prefers-color-scheme: dark)').matches);if(d)document.documentElement.classList.add('dark');}catch(e){}})();`;

/**
 * Plus Jakarta Sans is the one UI face — the owner picked it from the sidebar
 * typeface trial (the "Properties" entry). Both faces are SELF-HOSTED from
 * src/fonts (ADR-0012): the build never touches fonts.googleapis.com, so
 * `pnpm dev:all` and Docker builds succeed on any network, and the running
 * app makes no third-party font request. Ge'ez script has no glyphs in
 * Jakarta, so the stack in globals.css falls through to Noto Sans Ethiopic;
 * Amharic and Tigrinya still render everywhere.
 */
const jakarta = localFont({
  src: '../fonts/PlusJakartaSans-Variable-latin.woff2',
  weight: '200 800',
  variable: '--font-jakarta',
  display: 'swap',
});

/** Self-hosted Ge'ez face — variable weight 100–900, Ethiopic subset. */
const ethiopic = localFont({
  src: '../fonts/NotoSansEthiopic-Variable-ethiopic.woff2',
  weight: '100 900',
  variable: '--font-ethiopic',
  display: 'swap',
});

/*
 * The marketing page's faces (same ADR-0012 rule: self-hosted, no network at
 * build or runtime). IBM Plex Sans and Source Serif 4 are variable woff2s
 * (latin subsets, full weight axis); Noto Serif Ethiopic 600 covers the Ge'ez
 * month names in the exhibits. OFL texts sit next to the files in src/fonts.
 */
const plex = localFont({
  src: '../fonts/IBMPlexSans-Variable-latin.woff2',
  weight: '400 600',
  variable: '--font-plex',
  display: 'swap',
});
const sourceSerif = localFont({
  src: '../fonts/SourceSerif4-Variable-latin.woff2',
  weight: '500 600',
  variable: '--font-serif4',
  display: 'swap',
});
const serifEthiopic = localFont({
  src: '../fonts/NotoSerifEthiopic-600-ethiopic.woff2',
  weight: '600',
  variable: '--font-serif-ethiopic',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'Property Management',
  description: 'Commercial property management for property owners and landlords in Ethiopia',
  applicationName: 'Property Management',
  manifest: '/manifest.webmanifest',
  appleWebApp: {
    capable: true,
    title: 'Property',
    statusBarStyle: 'default',
  },
  icons: {
    icon: [
      { url: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
      { url: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
    ],
    apple: [{ url: '/icons/apple-touch-icon.png', sizes: '512x512', type: 'image/png' }],
  },
};

/**
 * Zooming is never disabled (WCAG 1.4.4); `viewportFit: cover` lets the app use
 * the full screen on phones with a notch.
 */
export const viewport: Viewport = {
  themeColor: '#1d6753',
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    // suppressHydrationWarning: the bootstrap script may add `.dark` to <html>
    // before React hydrates — that attribute difference is the one we want.
    // Font variables live on <html>: Tailwind sets the font stack on <html>
    // from --font-sans, which reads --font-jakarta / --font-ethiopic. On <body>
    // they resolve too late and the whole app falls back to system fonts.
    <html lang="en" suppressHydrationWarning className={`${jakarta.variable} ${ethiopic.variable} ${plex.variable} ${sourceSerif.variable} ${serifEthiopic.variable}`}>
      <body className="font-sans">
        {/* The deployment's real root domain, read by lib/host.ts (displayRootDomain
            and the door's host classification). Rendered here, per request — never
            inlined into the client bundle, never baked at build time. */}
        <meta name="root-domain" content={rootDomain(process.env as Record<string, string | undefined>)} />
        <script dangerouslySetInnerHTML={{ __html: THEME_BOOTSTRAP }} />
        <PreferencesProvider>
          <OrgSettingsProvider>{children}</OrgSettingsProvider>
        </PreferencesProvider>
        <PwaRegister />
      </body>
    </html>
  );
}
