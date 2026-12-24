/**
 * The email-era auth doors: login's verification gate, verify-email, and the
 * password-reset pair — link-token mode (the emailed button) and code mode
 * (the manual fallback).
 *
 * The harness mirrors the other page tests: preferences and the API client are
 * mocked, jsdom renders the real pages, and every flow is driven end to end.
 */

import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EN_CATALOG } from '@pms/i18n';

import LoginPage from '@/app/(auth)/login/page';
import VerifyEmailPage from '@/app/(auth)/verify-email/page';
import ForgotPasswordPage from '@/app/(auth)/forgot-password/page';
import ResetPasswordPage from '@/app/(auth)/reset-password/page';
import RegisterPage from '@/app/(auth)/register/page';
import { passwordMeetsRules } from '@/components/password-rules';
import { api, ApiError } from '@/lib/api';
import type * as ApiModule from '@/lib/api';
import type * as HostModule from '@/lib/host';

const context = vi.hoisted(() => ({ replace: vi.fn(), push: vi.fn(), signIn: vi.fn() }));

// Which host the page thinks it is on: 'main' by default, individual tests
// move it to the console's door (admin.ROOT_DOMAIN) or a workspace host.
const hostContext = vi.hoisted(() => ({ kind: 'main' as 'main' | 'workspace' | 'platform' }));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: context.replace, push: context.push }),
}));

vi.mock('@/lib/host', async (importOriginal) => {
  const original = await importOriginal<typeof HostModule>();
  return {
    ...original,
    currentHost: () =>
      hostContext.kind === 'platform'
        ? { kind: 'platform' }
        : hostContext.kind === 'workspace'
          ? { kind: 'workspace', slug: 'rentalo-hq' }
          : { kind: 'main' },
  };
});

vi.mock('@/lib/preferences', () => ({
  usePreferences: () => ({
    t: (key: keyof typeof EN_CATALOG, values?: Record<string, string>) => {
      let text: string = EN_CATALOG[key] ?? (key as string);
      for (const [name, value] of Object.entries(values ?? {})) {
        text = text.replaceAll(`{${name}}`, String(value));
      }
      return text;
    },
    language: 'en',
    session: { role: 'owner_admin' },
    signIn: context.signIn,
  }),
  LANGUAGES: [{ code: 'en', label: 'English' }],
  CALENDARS: [{ code: 'ethiopian', label: 'Ethiopian' }],
}));

vi.mock('@/lib/api', async (importOriginal) => {
  const original = await importOriginal<typeof ApiModule>();
  return {
    ...original,
    api: {
      ...original.api,
      login: vi.fn(),
      verifyEmail: vi.fn(),
      resendVerification: vi.fn(),
      forgotPassword: vi.fn(),
      resetPassword: vi.fn(),
      register: vi.fn(),
      workspaceAvailability: vi.fn(),
      createWorkspaceHandoff: vi.fn(),
    },
  };
});

describe('login page', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    hostContext.kind = 'main';
  });

  // The handoff tests stub the whole location object (jsdom's real one cannot
  // be spied); later describes read the real window.location, so restore it.
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('offers the verify-email door when the API reports an unverified address', async () => {
    const user = userEvent.setup();
    vi.mocked(api.login).mockRejectedValue(
      new ApiError(403, 'EMAIL_NOT_VERIFIED', 'Verify your email address before signing in.'),
    );
    render(<LoginPage />);
    await user.type(screen.getByLabelText('Email'), 'pending@example.test');
    await user.type(screen.getByLabelText('Password'), 'StrongPass123');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));

    expect(await screen.findByText(EN_CATALOG['auth.email_not_verified'])).toBeInTheDocument();
    const verifyLink = screen.getByRole('link', { name: EN_CATALOG['auth.verify_title'] });
    expect(verifyLink).toHaveAttribute('href', '/verify-email?email=pending%40example.test');
    expect(context.signIn).not.toHaveBeenCalled();
  });

  it('links to forgot-password', () => {
    render(<LoginPage />);
    expect(screen.getByRole('link', { name: 'Forgot password?' })).toHaveAttribute(
      'href',
      '/forgot-password',
    );
  });

  it('signs in as before when the account is fine', async () => {
    const user = userEvent.setup();
    vi.mocked(api.login).mockResolvedValue({
      user: { id: 'u1', email: 'a@b.test', fullName: 'A', language: 'en' } as never,
      organization: { id: 'o1', name: 'O', slug: 'o', currency: 'ETB' } as never,
      role: 'owner_admin',
      memberships: [],
    });
    render(<LoginPage />);
    await user.type(screen.getByLabelText('Email'), 'a@b.test');
    await user.type(screen.getByLabelText('Password'), 'StrongPass123');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));

    await waitFor(() => expect(context.signIn).toHaveBeenCalled());
    expect(context.replace).toHaveBeenCalledWith('/dashboard');
  });

  it('shows only operator credentials on the console host — no register door, no tenant portal', () => {
    // admin.ROOT_DOMAIN is the console's door: the marketing signup and the
    // tenant portal belong to the main site and workspace hosts.
    hostContext.kind = 'platform';
    render(<LoginPage />);
    expect(screen.getByRole('button', { name: 'Sign in' })).toBeInTheDocument();
    expect(
      screen.queryByRole('link', { name: EN_CATALOG['auth.register_organization'] }),
    ).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: EN_CATALOG['auth.tenant_portal'] })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Forgot password?' })).toBeInTheDocument();
  });

  it('signs a platform admin straight into the console on the console host, membership or not', async () => {
    // The owner's accounts are platform admins WITH a membership (option C):
    // on admin.rentalo.addiskart.com the console is the door they walked
    // through — no workspace handoff, the session presents platform-only.
    hostContext.kind = 'platform';
    const user = userEvent.setup();
    vi.mocked(api.login).mockResolvedValue({
      user: { id: 'u1', email: 'owner@example.test', fullName: 'O', language: 'en', isPlatformAdmin: true } as never,
      organization: {
        id: 'o1',
        name: 'Rentalo HQ',
        slug: 'rentalo-hq',
        currency: 'ETB',
        workspaceUrl: 'https://rentalo-hq.rentalo.addiskart.com',
      } as never,
      role: 'owner_admin',
      memberships: [],
    });
    render(<LoginPage />);
    await user.type(screen.getByLabelText('Email'), 'owner@example.test');
    await user.type(screen.getByLabelText('Password'), 'StrongPass123');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));

    await waitFor(() => expect(context.signIn).toHaveBeenCalled());
    expect(context.signIn.mock.calls[0][0].platformOnly).toBe(true);
    expect(context.replace).toHaveBeenCalledWith('/platform');
    expect(api.createWorkspaceHandoff).not.toHaveBeenCalled();
  });

  // jsdom's real location cannot be spied (non-configurable), so the whole
  // object is stubbed for the handoff tests — the page only calls assign().
  function stubLocationAssign(): ReturnType<typeof vi.fn> {
    const assign = vi.fn();
    vi.stubGlobal('location', {
      assign,
      hostname: 'localhost',
      origin: 'http://localhost:3000',
      href: 'http://localhost:3000/login',
    });
    return assign;
  }

  it('hands a stray member off to their workspace when they use the console host', async () => {
    // A non-admin has no business in the console: from admin.ROOT_DOMAIN they
    // are sent to their own workspace exactly as from the main site.
    hostContext.kind = 'platform';
    const user = userEvent.setup();
    const assign = stubLocationAssign();
    vi.mocked(api.login).mockResolvedValue({
      user: { id: 'u2', email: 'staff@example.test', fullName: 'S', language: 'en' } as never,
      organization: {
        id: 'o1',
        name: 'Rentalo HQ',
        slug: 'rentalo-hq',
        currency: 'ETB',
        workspaceUrl: 'https://rentalo-hq.rentalo.addiskart.com',
      } as never,
      role: 'manager',
      memberships: [],
    });
    vi.mocked(api.createWorkspaceHandoff).mockResolvedValue({ ticket: 'ticket-123' });
    render(<LoginPage />);
    await user.type(screen.getByLabelText('Email'), 'staff@example.test');
    await user.type(screen.getByLabelText('Password'), 'StrongPass123');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));

    await waitFor(() => expect(assign).toHaveBeenCalled());
    expect(assign.mock.calls[0][0]).toContain(
      'https://rentalo-hq.rentalo.addiskart.com/workspace-handoff?ticket=ticket-123',
    );
    expect(context.signIn.mock.calls[0][0].platformOnly).toBeFalsy();
  });

  it('still hands a platform admin off to their workspace from the main site', async () => {
    // Unchanged legacy behavior: the main site is the marketing + signup
    // door; even an operator with the platform flag lands in their org app
    // when they sign in there.
    hostContext.kind = 'main';
    const user = userEvent.setup();
    const assign = stubLocationAssign();
    vi.mocked(api.login).mockResolvedValue({
      user: { id: 'u1', email: 'owner@example.test', fullName: 'O', language: 'en', isPlatformAdmin: true } as never,
      organization: {
        id: 'o1',
        name: 'Rentalo HQ',
        slug: 'rentalo-hq',
        currency: 'ETB',
        workspaceUrl: 'https://rentalo-hq.rentalo.addiskart.com',
      } as never,
      role: 'owner_admin',
      memberships: [],
    });
    vi.mocked(api.createWorkspaceHandoff).mockResolvedValue({ ticket: 'ticket-456' });
    render(<LoginPage />);
    await user.type(screen.getByLabelText('Email'), 'owner@example.test');
    await user.type(screen.getByLabelText('Password'), 'StrongPass123');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));

    await waitFor(() => expect(assign).toHaveBeenCalled());
    expect(assign.mock.calls[0][0]).toContain('workspace-handoff?ticket=ticket-456');
    expect(context.replace).not.toHaveBeenCalledWith('/platform');
  });
});

describe('verify-email page', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('redeems the code, starts the session and follows ?next', async () => {
    window.history.replaceState(null, '', '/verify-email?email=new@org.test&next=/onboarding');
    const user = userEvent.setup();
    vi.mocked(api.verifyEmail).mockResolvedValue({
      user: { id: 'u1', email: 'new@org.test', fullName: 'N', language: 'en' } as never,
      organization: { id: 'o1', name: 'O', slug: 'o', currency: 'ETB' } as never,
      role: 'owner_admin',
      memberships: [],
      emailVerified: true,
    });
    render(<VerifyEmailPage />);
    expect(await screen.findByDisplayValue('new@org.test')).toBeInTheDocument();
    await user.type(screen.getByLabelText('Verification code*'), '123456');
    await user.click(screen.getByRole('button', { name: 'Verify and continue' }));

    await waitFor(() =>
      expect(api.verifyEmail).toHaveBeenCalledWith({ email: 'new@org.test', code: '123456' }),
    );
    await waitFor(() => expect(context.signIn).toHaveBeenCalled());
    expect(context.replace).toHaveBeenCalledWith('/onboarding');
  });

  it('asks for a fresh code and shows the development echo', async () => {
    window.history.replaceState(null, '', '/verify-email');
    const user = userEvent.setup();
    vi.mocked(api.resendVerification).mockResolvedValue({ ok: true, devVerificationCode: '654321' });
    render(<VerifyEmailPage />);
    await user.type(screen.getByLabelText('Email'), 'pending@example.test');
    await user.click(screen.getByRole('button', { name: 'Resend code' }));

    expect(await screen.findByText(EN_CATALOG['auth.verify_resent'])).toBeInTheDocument();
    expect(screen.getByText('Development only — your code is 654321')).toBeInTheDocument();
    expect(api.resendVerification).toHaveBeenCalledWith({ email: 'pending@example.test' });
  });
});

describe('forgot-password page', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('asks to check the inbox and offers the code form — never a password door', async () => {
    const user = userEvent.setup();
    vi.mocked(api.forgotPassword).mockResolvedValue({
      ok: true,
      devResetCode: '111222',
      devResetToken: 'T'.repeat(43),
    });
    render(<ForgotPasswordPage />);
    await user.type(screen.getByLabelText('Email*'), 'staff@example.test');
    await user.click(screen.getByRole('button', { name: 'Send reset link' }));

    expect(await screen.findByText(EN_CATALOG['auth.forgot_sent'])).toBeInTheDocument();
    expect(api.forgotPassword).toHaveBeenCalledWith({ email: 'staff@example.test' });
    expect(screen.getByText('Development only — your code is 111222')).toBeInTheDocument();
    expect(screen.getByText(EN_CATALOG['auth.forgot_check_inbox'])).toBeInTheDocument();
    // The only onward path is the code form — there is NO “choose a new
    // password” action that does not require an emailed proof.
    expect(screen.queryByRole('link', { name: EN_CATALOG['auth.reset_title'] })).not.toBeInTheDocument();
    const codeForm = screen.getByRole('link', { name: EN_CATALOG['auth.reset_code_title'] });
    expect(codeForm).toHaveAttribute('href', '/reset-password?email=staff%40example.test');
    expect(screen.getByRole('link', { name: EN_CATALOG['auth.dev_link'] })).toHaveAttribute(
      'href',
      `/reset-password?token=${'T'.repeat(43)}`,
    );
  });

  it('shows the same success text when the address is unknown (no enumeration)', async () => {
    const user = userEvent.setup();
    vi.mocked(api.forgotPassword).mockResolvedValue({ ok: true });
    render(<ForgotPasswordPage />);
    await user.type(screen.getByLabelText('Email*'), 'ghost@example.test');
    await user.click(screen.getByRole('button', { name: 'Send reset link' }));

    expect(await screen.findByText(EN_CATALOG['auth.forgot_sent'])).toBeInTheDocument();
    expect(screen.queryByText(/your code is/)).not.toBeInTheDocument();
  });
});

describe('register page', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.history.replaceState({}, '', '/register');
  });

  it('mirrors the server password schema rule for rule', () => {
    // The three live rules must accept and reject exactly what the server's
    // passwordSchema does, or the checklist would teach a lie.
    expect(passwordMeetsRules('karibu2024aa')).toBe(true);
    expect(passwordMeetsRules('short1')).toBe(false);
    expect(passwordMeetsRules('onlylettershere')).toBe(false);
    expect(passwordMeetsRules('1234567890')).toBe(false);
    expect(passwordMeetsRules('')).toBe(false);
  });

  it('marks each password rule live while typing', async () => {
    const user = userEvent.setup();
    render(<RegisterPage />);
    const password = screen.getByLabelText('Password');

    // Empty field: the checklist stays hidden; the static hint is the teacher.
    expect(screen.queryByLabelText('Password requirements')).not.toBeInTheDocument();
    await user.type(password, 'longenough');
    const list = screen.getByLabelText('Password requirements');
    expect(list).toBeInTheDocument();
    // 'longenough': 10 characters met, a letter met, a number missing.
    expect(screen.getByText('At least 10 characters').closest('li')).toHaveClass('text-brand-700');
    expect(screen.getByText('At least one letter').closest('li')).toHaveClass('text-brand-700');
    expect(screen.getByText('At least one number').closest('li')).toHaveClass('text-danger');

    await user.type(password, '7');
    expect(screen.getByText('At least one number').closest('li')).toHaveClass('text-brand-700');
  });

  it('refuses the final submit with a weak password instead of calling the API', async () => {
    const user = userEvent.setup();
    render(<RegisterPage />);
    await user.type(screen.getByLabelText('Organization'), 'Test Org');
    await user.type(screen.getByLabelText('Full name'), 'Test Owner');
    await user.type(screen.getByLabelText('Phone'), '+251911223344');
    await user.type(screen.getByLabelText('Email'), 'owner@example.test');
    // Letters only: fails the number rule, would fail the server schema too.
    await user.type(screen.getByLabelText('Password'), 'onlylettershere');

    await user.click(screen.getByRole('button', { name: 'Next' }));
    await user.click(screen.getByRole('button', { name: 'Next' }));
    await user.click(screen.getByRole('button', { name: 'Create' }));

    expect(
      await screen.findByText(
        'Enter a stronger password: at least 10 characters with at least one letter and one number.',
      ),
    ).toBeInTheDocument();
    // The wasted request is the point: the API must never hear about it.
    expect(api.register).not.toHaveBeenCalled();
    // And the form returns to the step where the password field lives.
    expect(screen.getByLabelText('Password')).toBeInTheDocument();
  });
});

describe('reset-password page', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.history.replaceState({}, '', '/reset-password');
  });

  it('rejects mismatched passwords without calling the API', async () => {
    const user = userEvent.setup();
    render(<ResetPasswordPage />);
    await user.type(screen.getByLabelText('Email*'), 'staff@example.test');
    await user.type(screen.getByLabelText('Reset code*'), '123456');
    await user.type(screen.getByLabelText('New password*'), 'NewPass123');
    await user.type(screen.getByLabelText('Confirm new password*'), 'Different123');
    await user.click(screen.getByRole('button', { name: 'Reset password' }));

    expect(await screen.findByText(EN_CATALOG['auth.reset_password_mismatch'])).toBeInTheDocument();
    expect(api.resetPassword).not.toHaveBeenCalled();
  });

  it('submits the code and offers sign-in afterwards', async () => {
    const user = userEvent.setup();
    vi.mocked(api.resetPassword).mockResolvedValue({ ok: true });
    render(<ResetPasswordPage />);
    await user.type(screen.getByLabelText('Email*'), 'staff@example.test');
    await user.type(screen.getByLabelText('Reset code*'), '123456');
    await user.type(screen.getByLabelText('New password*'), 'NewPass123');
    await user.type(screen.getByLabelText('Confirm new password*'), 'NewPass123');
    await user.click(screen.getByRole('button', { name: 'Reset password' }));

    expect(await screen.findByText(EN_CATALOG['auth.reset_done'])).toBeInTheDocument();
    expect(api.resetPassword).toHaveBeenCalledWith({
      email: 'staff@example.test',
      code: '123456',
      password: 'NewPass123',
    });
    // Both the success-screen button and the page footer link back to sign-in.
    const signInLinks = screen.getAllByRole('link', { name: 'Sign in' });
    expect(signInLinks.length).toBeGreaterThanOrEqual(1);
    for (const link of signInLinks) expect(link).toHaveAttribute('href', '/login');
  });

  it('link mode (?token=…) asks for the new password only and submits the token', async () => {
    const token = 'L'.repeat(43);
    window.history.replaceState({}, '', `/reset-password?token=${token}`);
    const user = userEvent.setup();
    vi.mocked(api.resetPassword).mockResolvedValue({ ok: true });
    render(<ResetPasswordPage />);

    // The link already proved inbox control: no email field, no code field.
    expect(screen.queryByLabelText('Email*')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Reset code*')).not.toBeInTheDocument();
    expect(screen.getByText(EN_CATALOG['auth.reset_link_hint'])).toBeInTheDocument();

    await user.type(screen.getByLabelText('New password*'), 'LinkMode123');
    await user.type(screen.getByLabelText('Confirm new password*'), 'LinkMode123');
    await user.click(screen.getByRole('button', { name: 'Reset password' }));

    expect(await screen.findByText(EN_CATALOG['auth.reset_done'])).toBeInTheDocument();
    expect(api.resetPassword).toHaveBeenCalledWith({ token, password: 'LinkMode123' });
  });

  it('link mode with a dead token offers a fresh reset link on failure', async () => {
    const token = 'D'.repeat(43);
    window.history.replaceState({}, '', `/reset-password?token=${token}`);
    const user = userEvent.setup();
    vi.mocked(api.resetPassword).mockRejectedValue(
      new ApiError(401, 'UNAUTHENTICATED', 'This reset link or code is not valid. Request a new one.'),
    );
    render(<ResetPasswordPage />);
    await user.type(screen.getByLabelText('New password*'), 'DeadLink123');
    await user.type(screen.getByLabelText('Confirm new password*'), 'DeadLink123');
    await user.click(screen.getByRole('button', { name: 'Reset password' }));

    expect(
      await screen.findByText('This reset link or code is not valid. Request a new one.'),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: EN_CATALOG['auth.reset_try_again'] })).toHaveAttribute(
      'href',
      '/forgot-password',
    );
  });
});
