'use client';

/**
 * Tenant portal sign-in: phone number -> one-time code.
 *
 * There is no password anywhere in this flow. An unregistered phone number
 * gets a plain "not registered" message (server 404, code NOT_FOUND) — the
 * owner prefers honest feedback over enumeration-avoidance.
 *
 * The resend button runs a visible 60-second countdown (like every standard
 * OTP screen) instead of the server replying with a vague "you recently asked"
 * message; if the server does answer 429 (fresh page load mid-cooldown), the
 * countdown restarts from its `retryAfterSeconds` instead of showing text.
 */

import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';

import { Logo } from '@/components/logo';
import OtpInput from '@/components/otp-input';
import { DoorLanguagePicker } from '@/components/door-language';
import { api, ApiError } from '@/lib/api';
import { usePreferences } from '@/lib/preferences';

import { Alert, Button, Card, CardContent, Input, Label } from '@/components/ui';

/** Must match the API's OTP_RESEND_COOLDOWN_SECONDS. */
const RESEND_COOLDOWN_SECONDS = 60;

export default function PortalLoginPage() {
  const router = useRouter();
  const { signIn, t } = usePreferences();
  const [phone, setPhone] = useState('');
  const [code, setCode] = useState('');
  const [step, setStep] = useState<'phone' | 'code'>('phone');
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [resendIn, setResendIn] = useState(0);

  // Tick the countdown while it is running; zero disables itself.
  useEffect(() => {
    if (resendIn <= 0) return;
    const timer = setInterval(() => setResendIn((seconds) => Math.max(0, seconds - 1)), 1000);
    return () => clearInterval(timer);
  }, [resendIn]);

  async function requestCode(event: React.FormEvent) {
    event.preventDefault();
    setPending(true);
    setError(null);
    try {
      const result = await api.portalRequestCode({ phone: phone.trim() });
      if (result.delivered === false) {
        // The provider refused the send (bad key, whitelist, balance...). Say
        // so instead of walking the tenant to a code step that never rings.
        setError(t('portal.sms_failed'));
        return;
      }
      setStep('code');
      setCode('');
      setResendIn(RESEND_COOLDOWN_SECONDS);
    } catch (cause) {
      if (cause instanceof ApiError && cause.status === 404) {
        setError(t('portal.phone_not_registered'));
      } else if (cause instanceof ApiError && cause.status === 429) {
        // A code was requested moments ago and is still valid — act like the
        // resend timer: show the code step and count down what is left.
        const details = cause.details as { retryAfterSeconds?: number } | undefined;
        const seconds = Number(details?.retryAfterSeconds ?? RESEND_COOLDOWN_SECONDS);
        setStep('code');
        setResendIn(Number.isFinite(seconds) && seconds > 0 ? Math.ceil(seconds) : RESEND_COOLDOWN_SECONDS);
      } else {
        setError(cause instanceof Error ? cause.message : String(cause));
      }
    } finally {
      setPending(false);
    }
  }

  async function resendCode() {
    setPending(true);
    setError(null);
    try {
      const result = await api.portalRequestCode({ phone: phone.trim() });
      if (result.delivered === false) {
        setError(t('portal.sms_failed'));
        return;
      }
      setCode('');
      setResendIn(RESEND_COOLDOWN_SECONDS);
    } catch (cause) {
      if (cause instanceof ApiError && cause.status === 429) {
        // Still inside the server's cooldown: restart the countdown, say nothing.
        const details = cause.details as { retryAfterSeconds?: number } | undefined;
        const seconds = Number(details?.retryAfterSeconds ?? RESEND_COOLDOWN_SECONDS);
        setResendIn(Number.isFinite(seconds) && seconds > 0 ? Math.ceil(seconds) : RESEND_COOLDOWN_SECONDS);
      } else {
        setError(cause instanceof Error ? cause.message : String(cause));
      }
    } finally {
      setPending(false);
    }
  }

  async function verify(event: React.FormEvent) {
    event.preventDefault();
    setPending(true);
    setError(null);
    try {
      const result = await api.portalVerify({ phone: phone.trim(), code });
      // Identity only; the tokens stayed server-side in HttpOnly cookies.
      signIn({ user: result.user, organization: result.organization, role: result.role });
      router.replace('/portal');
    } catch (cause) {
      // The phone was already validated at request time, so only the code can
      // be wrong here — say exactly that (expired codes get their own line).
      if (cause instanceof ApiError && cause.status === 401) {
        setError(
          typeof cause.message === 'string' && cause.message.toLowerCase().includes('expired')
            ? t('auth.code_expired')
            : t('auth.code_incorrect'),
        );
      } else {
        setError(cause instanceof Error ? cause.message : String(cause));
      }
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="relative flex min-h-[100dvh] items-center justify-center overflow-y-auto px-4 py-6">
      {/* Same hero treatment as the staff sign-in: one photograph, one flat
          overlay, one card — no decorative chrome. */}
      <div
        aria-hidden="true"
        className="fixed inset-0 bg-cover bg-center"
        style={{ backgroundImage: "url('/images/login-hero.jpg')" }}
      />
      <div aria-hidden="true" className="fixed inset-0 bg-ink-950/60" />
      {/* Door language is a device choice, always one tap away (see door-language.tsx). */}
      <DoorLanguagePicker />
      <div className="relative w-full max-w-sm">
        <div className="mb-5 text-center">
          <Logo size={64} onDark className="mx-auto mb-2" />
          <h1 className="text-lg font-semibold tracking-tight text-white sm:text-xl">{t('portal.title')}</h1>
          <p className="mt-1 text-xs text-white/70">{t('portal.login_hint')}</p>
        </div>

        <Card className="shadow-float">
          <CardContent className="py-2">
            {step === 'phone' ? (
              <form className="space-y-3 sm:space-y-4" onSubmit={requestCode}>
                <div className="space-y-1">
                  <Label htmlFor="portal-phone">{t('portal.phone')}</Label>
                  <Input
                    id="portal-phone"
                    type="tel"
                    inputMode="tel"
                    autoComplete="tel"
                    placeholder="0911234567"
                    required
                    value={phone}
                    onChange={(event) => setPhone(event.target.value)}
                  />
                </div>
                {error ? <Alert tone="danger">{error}</Alert> : null}
                <Button type="submit" className="w-full" disabled={pending}>
                  {pending ? t('app.loading') : t('portal.send_code')}
                </Button>
              </form>
            ) : (
              <form className="space-y-3 sm:space-y-4" onSubmit={verify}>
                <Alert tone="info">{t('portal.code_sent')}</Alert>
                <div className="space-y-1">
                  <Label htmlFor="portal-code">{t('portal.code')}</Label>
                  {/* Six boxes, one per digit: the input should look like the
                      code that just arrived by SMS. The sanitizer here strips
                      non-digits and caps at six, whatever lands in the boxes. */}
                  <OtpInput
                    id="portal-code"
                    value={code}
                    onChange={(next) => setCode(next.replace(/\D/g, '').slice(0, 6))}
                    autoFocus
                    disabled={pending}
                  />
                  <p className="text-xs text-muted">{t('portal.otp_hint')}</p>
                </div>
                {error ? <Alert tone="danger">{error}</Alert> : null}
                <Button type="submit" className="w-full" disabled={pending || code.length !== 6}>
                  {pending ? t('app.loading') : t('portal.verify')}
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  className="w-full"
                  disabled={pending || resendIn > 0}
                  onClick={() => void resendCode()}
                >
                  {resendIn > 0 ? t('auth.resend_in', { seconds: resendIn }) : t('portal.resend')}
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  className="w-full"
                  disabled={pending}
                  onClick={() => {
                    setStep('phone');
                    setCode('');
                    setError(null);
                    setResendIn(0);
                  }}
                >
                  {t('auth.change_number')}
                </Button>
              </form>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
