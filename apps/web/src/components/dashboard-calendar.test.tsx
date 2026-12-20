import { act, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import type { CalendarKind, LanguageCode } from '@pms/calendar';
import { createTranslator } from '@pms/i18n';
import DashboardPage from '@/app/(app)/dashboard/page';
import { api } from '@/lib/api';
import { OrgSettingsProvider } from '@/lib/org-settings';

const prefs = vi.hoisted(() => ({ calendar: 'ethiopian' as CalendarKind, language: 'en' as LanguageCode }));
vi.mock('@/lib/preferences', () => ({
  usePreferences: () => ({ ...prefs, t: createTranslator({ language: prefs.language }).t, session: null }),
}));
vi.mock('@/components/app-shell', () => ({
  PageHeader: ({ description }: { description: string }) => <p>{description}</p>,
}));
vi.mock('@/components/charts', () => ({
  CollectionsChart: ({ labels }: { labels: string[] }) => (
    <div data-testid="collections">{labels.join(' | ')}</div>
  ),
  ChargesByStatusChart: () => null,
  OccupancyChart: () => null,
  ArrearsChart: () => null,
}));
vi.mock('@/lib/api', () => ({
  api: { summary: vi.fn(), collections: vi.fn(), occupancy: vi.fn(), arrears: vi.fn(), settings: vi.fn() },
}));
function collection(calendar: CalendarKind) {
  return {
    calendar,
    rows: [
      {
        // The collections series runs over the twelve billed months — a
        // Pagume key can never come back from the API any more.
        periodKey: calendar === 'ethiopian' ? '2018-12' : '2026-09',
        totalMinor: '10000',
        paymentCount: 1,
        byMethod: {},
      },
    ],
  } as Awaited<ReturnType<typeof api.collections>>;
}
beforeEach(() => {
  vi.clearAllMocks();
  prefs.calendar = 'ethiopian';
  prefs.language = 'en';
  vi.mocked(api.summary).mockResolvedValue({
    organization: { currency: 'ETB' },
    portfolio: { properties: 1 },
    money: {},
  } as never);
  vi.mocked(api.occupancy).mockResolvedValue({
    period: '2018-12',
    calendar: 'ethiopian',
    rows: [],
    totals: { totalUnits: 0, occupiedUnits: 0, vacantUnits: 0, occupancyRate: 0 },
  } as never);
  vi.mocked(api.arrears).mockResolvedValue({ buckets: [] } as never);
});
it('renders the billed Nehase period in Amharic, then switches calendar while old collections are retained', async () => {
  let resolveGregorian!: (v: Awaited<ReturnType<typeof api.collections>>) => void;
  vi.mocked(api.collections).mockImplementation((query) =>
    query?.includes('gregorian')
      ? new Promise((resolve) => {
          resolveGregorian = resolve;
        })
      : Promise.resolve(collection('ethiopian')),
  );
  const view = render(
    <OrgSettingsProvider>
      <DashboardPage />
    </OrgSettingsProvider>,
  );
  expect(await screen.findByTestId('collections')).toHaveTextContent('Nehase 2018');
  prefs.language = 'am';
  view.rerender(
    <OrgSettingsProvider>
      <DashboardPage />
    </OrgSettingsProvider>,
  );
  expect(screen.getByTestId('collections')).toHaveTextContent('ነሐሴ 2018');
  prefs.calendar = 'gregorian';
  view.rerender(
    <OrgSettingsProvider>
      <DashboardPage />
    </OrgSettingsProvider>,
  );
  expect(screen.queryByTestId('collections')).toBeNull();
  await waitFor(() => expect(api.collections).toHaveBeenCalledWith('?calendar=gregorian&months=12'));
  await act(async () => resolveGregorian(collection('gregorian')));
  expect(await screen.findByTestId('collections')).toHaveTextContent('ሴፕቴምበር 2026');
  expect(screen.getByTestId('collections')).not.toHaveTextContent('ጳጉሜን');
  prefs.calendar = 'ethiopian';
  view.rerender(
    <OrgSettingsProvider>
      <DashboardPage />
    </OrgSettingsProvider>,
  );
  expect(await screen.findByTestId('collections')).toHaveTextContent('ነሐሴ 2018');
  // The twelve-month series never carries a Pagume bar.
  expect(screen.getByTestId('collections')).not.toHaveTextContent('Pagume');
});
it('ignores a late previous-calendar response after switching to Gregorian', async () => {
  let resolveEthiopian!: (v: Awaited<ReturnType<typeof api.collections>>) => void;
  vi.mocked(api.collections).mockImplementation((query) =>
    query?.includes('ethiopian')
      ? new Promise((resolve) => {
          resolveEthiopian = resolve;
        })
      : Promise.resolve(collection('gregorian')),
  );
  const view = render(
    <OrgSettingsProvider>
      <DashboardPage />
    </OrgSettingsProvider>,
  );
  prefs.language = 'am';
  prefs.calendar = 'gregorian';
  view.rerender(
    <OrgSettingsProvider>
      <DashboardPage />
    </OrgSettingsProvider>,
  );
  expect(await screen.findByTestId('collections')).toHaveTextContent('ሴፕቴምበር');
  await act(async () => resolveEthiopian(collection('ethiopian')));
  expect(screen.getByTestId('collections')).not.toHaveTextContent('ጳጉሜን');
  expect(screen.getByTestId('collections')).toHaveTextContent('ሴፕቴምበር');
});

it('scopes every report request to the sidebar "Property scope" selection', async () => {
  const propertyId = '1b6f2ff2-6db2-4bf5-9be2-2f6f2ff26db2';
  // The switcher persists its selection in localStorage; the dashboard must
  // forward it to every report call (regression: the scope used to be ignored
  // here, so the numbers stayed organization-wide).
  window.localStorage.setItem('pms.property-context.v1', propertyId);
  try {
    vi.mocked(api.collections).mockImplementation(() => Promise.resolve(collection('ethiopian')));
    render(
      <OrgSettingsProvider>
        <DashboardPage />
      </OrgSettingsProvider>,
    );
    await waitFor(() => expect(api.summary).toHaveBeenCalled());
    expect(api.summary).toHaveBeenCalledWith(expect.stringContaining(`propertyId=${propertyId}`));
    expect(api.collections).toHaveBeenCalledWith(`?calendar=ethiopian&months=12&propertyId=${propertyId}`);
    expect(api.occupancy).toHaveBeenCalledWith(expect.stringContaining(`propertyId=${propertyId}`));
    expect(api.arrears).toHaveBeenCalledWith(`?propertyId=${propertyId}`);
  } finally {
    window.localStorage.removeItem('pms.property-context.v1');
  }
});
