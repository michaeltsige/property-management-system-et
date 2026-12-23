import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { EN_CATALOG } from '@pms/i18n';

import { TranslationManager } from '@/components/translation-manager';
import { api } from '@/lib/api';
import type * as ApiModule from '@/lib/api';
import type { TranslationRow } from '@/lib/types';

vi.mock('@/lib/preferences', () => ({
  // The component renders its own language Select from LANGUAGES and reads
  // t/language/refreshOverrides from the context; the translator itself is
  // not under test here.
  LANGUAGES: [
    { code: 'en', label: 'English' },
    { code: 'am', label: 'አማርኛ' },
  ],
  usePreferences: () => ({
    t: (key: keyof typeof EN_CATALOG) => EN_CATALOG[key] ?? key,
    language: 'en',
    calendar: 'ethiopian',
    refreshOverrides: vi.fn(async () => undefined),
  }),
}));

vi.mock('@/lib/api', async (importOriginal) => {
  const original = await importOriginal<typeof ApiModule>();
  return {
    ...original,
    api: {
      ...original.api,
      translations: vi.fn(),
      saveTranslation: vi.fn(),
      exportTranslations: vi.fn(),
      importTranslations: vi.fn(),
    },
  };
});

beforeEach(() => {
  vi.clearAllMocks();
});

const rows: TranslationRow[] = [
  {
    key: 'unit.detail',
    english: EN_CATALOG['unit.detail'],
    current: 'የክፍል ዝርዝሮች (የተሻሻለ)',
    language: 'am',
    status: 'reviewed',
    source: 'global_override',
    hasOverride: true,
  },
  {
    key: 'unit.not_found',
    english: EN_CATALOG['unit.not_found'],
    current: EN_CATALOG['unit.not_found'],
    language: 'am',
    status: 'missing',
    source: 'english_fallback',
    hasOverride: false,
  },
];

describe('translation manager (platform console tab)', () => {
  it('renders the global-scope hint and the rows the platform endpoint returns', async () => {
    vi.mocked(api.translations).mockResolvedValue({
      rows,
      coverage: { am: { translated: 1, total: 2, percent: 50 } },
    });

    render(<TranslationManager />);

    // The scope promise is explicit: overrides here serve every organization.
    expect(await screen.findByText(EN_CATALOG['platform.translations.hint'])).toBeTruthy();

    // Rows came from the platform endpoint (default target for an English
    // operator is Amharic).
    expect(api.translations).toHaveBeenCalledWith('am');
    expect(screen.getByText('unit.detail')).toBeTruthy();
    expect(screen.getByText('unit.not_found')).toBeTruthy();

    // The overridden row carries the override marker; the catalog row shows
    // where its text came from instead.
    const overriddenRow = screen.getByText('unit.detail').closest('tr') as HTMLElement;
    expect(within(overriddenRow).getByText(EN_CATALOG['translation.override'])).toBeTruthy();
    expect(screen.getByText('english_fallback')).toBeTruthy();

    // Coverage line renders.
    expect(screen.getByText(/1\/2 \(50%\)/)).toBeTruthy();
  });

  it('saves an edited row as a reviewed global override through the platform endpoint', async () => {
    vi.mocked(api.translations).mockResolvedValue({ rows, coverage: {} });
    vi.mocked(api.saveTranslation).mockResolvedValue({ override: {} });
    const user = userEvent.setup();

    render(<TranslationManager />);

    const field = await screen.findByLabelText(
      `${EN_CATALOG['translation.current']} — unit.not_found`,
    );
    await user.clear(field);
    await user.type(field, 'ይህ ክፍል አልተገኘም።');
    await user.click(
      screen.getByRole('button', { name: `${EN_CATALOG['common.save']} unit.not_found` }),
    );

    expect(api.saveTranslation).toHaveBeenCalledWith('unit.not_found', {
      key: 'unit.not_found',
      language: 'am',
      text: 'ይህ ክፍል አልተገኘም።',
      status: 'reviewed',
    });
  });

  it('filters to overridden rows only, using hasOverride (not the dead pre-2026-12-23 field)', async () => {
    vi.mocked(api.translations).mockResolvedValue({ rows, coverage: {} });
    const user = userEvent.setup();

    render(<TranslationManager />);
    await screen.findByText('unit.detail');

    // The override filter keeps the overridden row and drops the catalog row.
    await user.click(screen.getByRole('button', { name: EN_CATALOG['translation.override'] }));
    expect(screen.getByText('unit.detail')).toBeTruthy();
    expect(screen.queryByText('unit.not_found')).toBeNull();
  });
});
