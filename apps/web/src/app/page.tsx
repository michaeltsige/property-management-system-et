'use client';

import { useRouter } from 'next/navigation';
import { useEffect } from 'react';

import { loadSession } from '@/lib/api';
import { usePreferences } from '@/lib/preferences';

import { LandingPage } from '@/components/landing-page';

/** Send the visitor to the right place: the dashboard, the platform console, the
 *  marketing page (new visitors), or the sign-in screen. */
export default function HomePage() {
  const router = useRouter();
  const { ready, session } = usePreferences();

  useEffect(() => {
    if (!ready) return;
    const active = session ?? loadSession();
    if (!active) return; // no session: stay on the marketing page
    // A platform-only operator lands in the console, everyone else in the app.
    router.replace(active.platformOnly === true ? '/platform' : '/dashboard');
  }, [ready, session, router]);

  return <LandingPage />;
}
