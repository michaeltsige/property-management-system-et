/**
 * The workspace door: on a main-site host the middleware never rewrites here,
 * so the door a test browser sees is the "no workspace" answer; with a session
 * for this workspace the door sends the user straight to the dashboard.
 */

import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import WorkspaceDoorPage from './page';

const context = vi.hoisted(() => ({
  replace: vi.fn(),
  session: null as { user: unknown; organization: { slug: string } } | null,
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: context.replace, push: vi.fn() }),
}));

vi.mock('@/lib/api', () => ({
  loadSession: () => context.session,
  ApiError: class ApiError extends Error {
    status: number;
    constructor(status: number) {
      super('api error');
      this.status = status;
    }
  },
  api: { workspaceInfo: vi.fn() },
}));

vi.mock('@/lib/preferences', () => ({
  usePreferences: () => ({ t: (key: string) => key }),
}));

vi.mock('@/components/door-language', () => ({
  DoorLanguagePicker: () => null,
}));

vi.mock('@/components/logo', () => ({
  Logo: () => null,
}));

describe('workspace door', () => {
  beforeEach(() => {
    context.replace.mockClear();
    context.session = null;
    // jsdom's location hostname is localhost, which host parsing classifies as
    // the main site: exactly the "no workspace" branch.
  });

  it('says no workspace at this address on the main site host, with a way back', () => {
    render(<WorkspaceDoorPage />);
    expect(screen.getByText('workspace.not_found_title')).toBeTruthy();
    expect(screen.getByText('workspace.back_to_main_site')).toBeTruthy();
    expect(screen.queryByText('workspace.staff_sign_in')).toBeNull();
  });
});
