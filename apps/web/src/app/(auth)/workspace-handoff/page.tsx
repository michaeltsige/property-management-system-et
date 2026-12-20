'use client';

/**
 * The workspace handoff receiver: the main site redirects here (with a one-time
 * ticket in the URL) right after a signup or login whose session must live on
 * this host. The ticket is traded for a session cookie set on exactly this
 * workspace host — the browser never sees a token — and then the visitor
 * continues where they meant to go (`?next=`, defaulting to the dashboard).
 *
 * The ticket is single-use and lives two minutes; an expired or replayed one
 * simply lands on this host's sign-in page. In development the same browser
 * reaches `slug.localhost` directly, so the flow is exercised end to end.
 */

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';

import { api } from '@/lib/api';
import { usePreferences } from '@/lib/preferences';

import { Logo } from '@/components/logo';
import { Alert, Button, Card, CardContent } from '@/components/ui';

export default function WorkspaceHandoffPage() {
  const router = useRouter();
  const { signIn, t } = usePreferences();
  const [error, setError] = useState<string | null>(null);
  const started = useRef(false);

  useEffect(() => {
    // React 18 double-invokes effects in development; the ticket is single-use,
    // so the second attempt must never fire.
    if (started.current) return;
    started.current = true;

    const params = new URLSearchParams(window.location.search);
    const ticket = params.get('ticket');
    const next = params.get('next');
    const destination = next && next.startsWith('/') ? next : '/dashboard';

    if (!ticket) {
      setError(t('workspace.handoff_invalid'));
      return;
    }

    api
      .redeemWorkspaceHandoff(ticket)
      .then((result) => {
        signIn({
          user: result.user,
          organization: result.organization,
          role: result.role ?? result.memberships[0]?.role ?? '',
        });
        router.replace(destination);
      })
      .catch((cause) => {
        setError(cause instanceof Error ? cause.message : t('workspace.handoff_invalid'));
      });
  }, [router, signIn, t]);

  return (
    <div className="flex min-h-[100dvh] items-center justify-center bg-canvas px-4 py-8">
      <div className="w-full max-w-sm">
        <div className="mb-5 text-center">
          <Logo size={56} className="mx-auto mb-2" />
          <h1 className="text-lg font-semibold tracking-tight text-strong sm:text-xl">
            {t('workspace.handoff_title')}
          </h1>
        </div>
        <Card>
          <CardContent className="space-y-3">
            {error ? (
              <>
                <Alert tone="danger">{error}</Alert>
                <Button asChild className="w-full">
                  <Link href="/login">{t('auth.sign_in')}</Link>
                </Button>
              </>
            ) : (
              <p className="text-sm text-muted">{t('workspace.handoff_pending')}</p>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
