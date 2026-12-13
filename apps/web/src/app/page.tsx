'use client';

import { useRouter } from 'next/navigation';
import { useEffect } from 'react';

import { loadSession } from '@/lib/api';
import { usePreferences } from '@/lib/preferences';

/** Send the visitor to the right place: the dashboard, the sign-in screen, or
 *  the SaaS console for a platform-only operator. */
export default function HomePage() {
  const router = useRouter();
  const { ready, session } = usePreferences();

  useEffect(() => {
    if (!ready) return;
    const active = session ?? loadSession();
    if (!active) {
      router.replace('/login');
      return;
    }
    // A platform-only operator has no organization surface: straight to /platform.
    router.replace(active.platformOnly === true ? '/platform' : '/dashboard');
  }, [ready, session, router]);

  return <div className="flex min-h-screen items-center justify-center text-sm text-muted">Loading…</div>;
}
