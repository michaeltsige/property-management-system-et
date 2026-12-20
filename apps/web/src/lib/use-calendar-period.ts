'use client';
import { useState } from 'react';
import { billedPeriodForDate, parsePeriodKey, todayIn, toBilledPeriod, type CalendarKind } from '@pms/calendar';

/**
 * Calendar-owned period state, one selection per calendar (switching calendars
 * keeps each calendar's own selection instead of relabelling the key).
 *
 * The schedule is the twelve **billed** months: a key for Pagume (ET month 13)
 * can never be selected — the pickers stopped offering it, and a stale key
 * folds back onto the Nehasse period its days ride with.
 */
export function useCalendarPeriod(calendar: CalendarKind) {
  const [selected, setSelected] = useState<Partial<Record<CalendarKind, string>>>({});
  const today = todayIn(calendar);
  const fallback = billedPeriodForDate(today).key;
  const periodKey = selected[calendar] ?? fallback;
  const setPeriodKey = (key: string) =>
    setSelected((current) => ({
      ...current,
      [calendar]: toBilledPeriod(parsePeriodKey(key, calendar)).key,
    }));
  return [periodKey, setPeriodKey] as const;
}
