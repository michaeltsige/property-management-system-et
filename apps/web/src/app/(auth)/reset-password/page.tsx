'use client';

/**
 * The second half of password reset, in two shapes:
 *
 * - Link mode (`?token=…`): the emailed button carried a single-use token, so
 *   the visitor has already proven inbox control — ask for nothing but the new
 *   password. No email, no code: entering those again is exactly the double
 *   challenge that made the old flow painful.
 * - Code mode (no token, optionally `?email=…`): the manual fallback for
 *   clients that mangle links. Email + the 6-digit code from the email.
 *
 * Success revokes every existing session, so the user signs in with the new
 * password afterwards. There is no way to reach the submit button without one
 * of the two emailed proofs.
 */

import Link from 'next/link';
import { useEffect, useState } from 'react';

import { api } from '@/lib/api';
import { usePreferences } from '@/lib/preferences';

import { PasswordRules, passwordMeetsRules } from '@/components/password-rules';

import { Logo } from '@/components/logo';
import { Alert, Button, Card, CardContent, Input, Label } from '@/components/ui';

export default function ResetPasswordPage() {
  const { t } = usePreferences();
  const [mounted, setMounted] = useState(false);
  const [token, setToken] = useState<string | null>(null);
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const fromUrl = params.get('token');
    if (fromUrl) setToken(fromUrl.trim());
    else setEmail(params.get('email') ?? '');
    setMounted(true);
  }, []);

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    // Same live rules as signup (PasswordRules below): refuse locally instead
    // of learning the rule from a rejected request.
    if (!passwordMeetsRules(password)) {
      setError('Enter a stronger password: at least 10 characters with at least one letter and one number.');
      return;
    }
    if (password !== confirm) {
      setError(t('auth.reset_password_mismatch'));
      return;
    }
    setPending(true);
    try {
      await api.resetPassword(
        token ? { token, password } : { email: email.trim(), code: code.trim(), password },
      );
      setDone(true);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="relative flex min-h-[100dvh] items-center justify-center overflow-y-auto px-4 py-6">
      <div
        aria-hidden="true"
        className="fixed inset-0 bg-cover bg-center"
        style={{ backgroundImage: "url('/images/login-hero.jpg')" }}
      />
      <div aria-hidden="true" className="fixed inset-0 bg-ink-950/60" />
      <div className="relative w-full max-w-sm">
        <div className="mb-5 text-center">
          <Logo size={72} onDark className="mx-auto mb-2" />
          <h1 className="text-lg font-semibold tracking-tight text-white sm:text-xl">
            {token ? t('auth.reset_title') : t('auth.reset_code_title')}
          </h1>
          <p className="mt-1 text-xs text-white/70">{t('app.tagline')}</p>
        </div>

        <Card className="shadow-float">
          <CardContent className="py-2">
            {done ? (
              <div className="space-y-4 py-2">
                <Alert tone="success">{t('auth.reset_done')}</Alert>
                <Button asChild className="w-full">
                  <Link href="/login">{t('auth.sign_in')}</Link>
                </Button>
              </div>
            ) : !mounted ? (
              <p className="py-6 text-center text-sm text-muted">{t('app.loading')}</p>
            ) : (
              <form className="space-y-4" onSubmit={onSubmit}>
                {token ? (
                  <p className="text-xs text-muted">{t('auth.reset_link_hint')}</p>
                ) : (
                  <>
                    <div className="space-y-1">
                      <Label htmlFor="email" required>
                        {t('auth.email')}
                      </Label>
                      <Input
                        id="email"
                        type="email"
                        autoComplete="email"
                        required
                        value={email}
                        onChange={(event) => setEmail(event.target.value)}
                      />
                    </div>
                    <div className="space-y-1">
                      <Label htmlFor="code" required>
                        {t('auth.reset_code')}
                      </Label>
                      <Input
                        id="code"
                        inputMode="numeric"
                        autoComplete="one-time-code"
                        pattern="\d{6}"
                        maxLength={6}
                        placeholder="123456"
                        required
                        value={code}
                        onChange={(event) => setCode(event.target.value.replace(/\D/g, ''))}
                      />
                    </div>
                  </>
                )}
                <div className="space-y-1">
                  <Label htmlFor="password" required>
                    {t('auth.reset_new_password')}
                  </Label>
                  <Input
                    id="password"
                    type="password"
                    autoComplete="new-password"
                    minLength={10}
                    required
                    aria-describedby="password-hint password-rules"
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                  />
                  <p id="password-hint" className="text-[11px] text-muted">
                    At least 10 characters, including at least one letter and one number.
                  </p>
                  <PasswordRules value={password} />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="confirm" required>
                    {t('auth.reset_confirm')}
                  </Label>
                  <Input
                    id="confirm"
                    type="password"
                    autoComplete="new-password"
                    minLength={10}
                    required
                    value={confirm}
                    onChange={(event) => setConfirm(event.target.value)}
                  />
                </div>
                {error ? (
                  <div className="space-y-1">
                    <Alert tone="danger">{error}</Alert>
                    <p className="text-xs">
                      <Link href="/forgot-password" className="text-brand-700 underline underline-offset-2">
                        {t('auth.reset_try_again')}
                      </Link>
                    </p>
                  </div>
                ) : null}
                <Button type="submit" className="w-full" disabled={pending}>
                  {pending ? t('app.loading') : t('auth.reset_submit')}
                </Button>
              </form>
            )}
          </CardContent>
        </Card>

        <p className="mt-4 text-center text-xs text-white/80">
          <Link href="/login" className="underline-offset-2 hover:underline">
            {t('auth.sign_in')}
          </Link>
        </p>
      </div>
    </div>
  );
}
