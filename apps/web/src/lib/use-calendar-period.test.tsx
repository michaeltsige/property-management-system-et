import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { todayIn, type CalendarKind } from '@pms/calendar';
import { useCalendarPeriod } from './use-calendar-period';
import { formatPeriodKey } from './format';
describe('calendar-owned period state', () => {
  it('folds a Pagume key onto the Nehasse period its days ride with', () => {
    const { result } = renderHook(() => useCalendarPeriod('ethiopian'));
    act(() => result.current[1]('2018-13'));
    expect(result.current[0]).toBe('2018-12');
    expect(() => formatPeriodKey(result.current[0], 'ethiopian')).not.toThrow();
  });

  it('keeps each calendar’s own selection across switches', () => {
    const { result, rerender } = renderHook(
      ({ calendar }: { calendar: CalendarKind }) => useCalendarPeriod(calendar),
      { initialProps: { calendar: 'ethiopian' as CalendarKind } },
    );
    const today = todayIn('gregorian');
    // An unselected calendar falls back to today's billed period.
    expect(result.current[0]).toMatch(/^\d{4}-(0[1-9]|1[0-2])$/);
    act(() => result.current[1]('2018-04'));
    rerender({ calendar: 'gregorian' });
    expect(result.current[0]).toBe(`${today.year}-${String(today.month).padStart(2, '0')}`);
    act(() => result.current[1]('2026-02'));
    rerender({ calendar: 'ethiopian' });
    expect(result.current[0]).toBe('2018-04');
    rerender({ calendar: 'gregorian' });
    expect(result.current[0]).toBe('2026-02');
  });
});

it('reproduces why a Pagume key must never be relabeled Gregorian by the format layer', () => {
  // The hook folds month-13 keys before they are stored, but the format layer
  // keeps its own guard: a Pagume key is only ever meaningful in its own
  // calendar, so rendering it as a Gregorian month must throw rather than lie.
  expect(() => formatPeriodKey('2018-13', 'gregorian')).toThrow();
  expect(() => formatPeriodKey('2018-13', 'ethiopian')).not.toThrow();
});
