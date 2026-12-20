'use client';

/**
 * The workspace door: what `/` renders on an organization's host
 * (`slug.ROOT_DOMAIN`, rewritten here by the middleware). A visitor sees the
 * organization's name with the two doors into it — staff sign-in and the
 * tenant portal — and never the marketing page.
 *
 * The public directory endpoint answers with the display name only; anything
 * unknown, suspended or closed is "no workspace at this address" with a way
 * back to the main site.
 */

import Link from 'next/link';
import { useEffect, useState } from 'react';

import { api, loadSession } from '@/lib/api';
import { currentHost } from '@/lib/host';
import { usePreferences } from '@/lib/preferences';

import { Logo } from '@/components/logo';
import { DoorLanguagePicker } from '@/components/door-language';
import { Alert, Button, Card, CardContent } from '@/components/ui';

export default function WorkspaceDoorPage() {
  const { t } = usePreferences();
  const parsed = currentHost();
  const slug = parsed.kind === 'workspace' ? parsed.slug : null;
  const [name, setName] = useState<string | null>(null);
  const [missing, setMissing] = useState(false);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    // Already signed into THIS workspace: go straight to work.
    const session = loadSession();
    if (session && slug && session.organization?.slug === slug) {
      window.location.replace('/dashboard');
      return;
    }
    if (!slug) {
      setMissing(true);
      setReady(true);
      return;
    }
    let cancelled = false;
    api
      .workspaceInfo(slug)
      .then((info) => {
        if (!cancelled) {
          setName(info.name);
          setMissing(false);
        }
      })
      .catch(() => {
        // Unknown, suspended, closed: the door shows the same "no workspace"
        // answer the API gives, and never explains the organization's state.
        if (!cancelled) setMissing(true);
      })
      .finally(() => {
        if (!cancelled) setReady(true);
      });
    return () => {
      cancelled = true;
    };
  }, [slug]);

  return (
    <div className="relative flex min-h-[100dvh] items-center justify-center overflow-y-auto px-4 py-6">
      <div
        aria-hidden="true"
        className="fixed inset-0 bg-cover bg-center"
        style={{ backgroundImage: "url('/images/login-hero.jpg')" }}
      />
      <div aria-hidden="true" className="fixed inset-0 bg-ink-950/60" />
      <DoorLanguagePicker />
      <div className="relative w-full max-w-sm">
        <div className="mb-5 text-center">
          <Logo size={72} onDark className="mx-auto mb-2" />
          {!ready ? (
            <p className="text-xs text-white/70">{t('app.loading')}</p>
          ) : missing || !name ? (
            <>
              <h1 className="text-lg font-semibold tracking-tight text-white sm:text-xl">
                {t('workspace.not_found_title')}
              </h1>
              <p className="mt-1 text-xs text-white/70">{t('workspace.not_found_body')}</p>
            </>
          ) : (
            <>
              <h1 className="text-lg font-semibold tracking-tight text-white sm:text-xl">{name}</h1>
              <p className="mt-1 text-xs text-white/70">{t('workspace.door_hint')}</p>
            </>
          )}
        </div>

        <Card className="shadow-float">
          <CardContent className="space-y-3 py-2">
            {!ready ? null : missing || !name ? (
              <>
                <Alert tone="danger">{t('workspace.not_found_alert')}</Alert>
                <Button asChild className="w-full">
                  <Link href="/">{t('workspace.back_to_main_site')}</Link>
                </Button>
              </>
            ) : (
              <>
                <Button asChild className="w-full">
                  <Link href="/login">{t('workspace.staff_sign_in')}</Link>
                </Button>
                <Button asChild variant="secondary" className="w-full">
                  <Link href="/portal/login">{t('workspace.tenant_portal')}</Link>
                </Button>
              </>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
