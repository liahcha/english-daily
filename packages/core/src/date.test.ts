import { describe, expect, it } from 'vitest';
import {
  addDaysKST,
  diffDaysKstKeys,
  formatKstKoreanDate,
  getCurrentWeekDatesKST,
  getKstParts,
  getKstWeekKey,
  getLastNWeeksDatesKST,
  isBeforeReleaseTimeKST,
  isKstWeekend,
  parseKstDateKey,
  startOfDayKST,
  toKstDateKey,
  toKstIsoDate,
  toKstMonthKey,
} from './date';

describe('KST Date utilities (QA-SR-03, QA-SR-04)', () => {
  it('handles KST midnight boundary 23:59 vs 00:01 accurately regardless of local TZ', () => {
    // 2026-12-09 23:59 KST = 2026-12-09 14:59 UTC
    const beforeMidnight = new Date('2026-12-09T14:59:00.000Z');
    // 2026-12-10 00:01 KST = 2026-12-09 15:01 UTC
    const afterMidnight = new Date('2026-12-09T15:01:00.000Z');

    expect(toKstDateKey(beforeMidnight)).toBe('20261209');
    expect(toKstDateKey(afterMidnight)).toBe('20261210');
    expect(toKstIsoDate(afterMidnight)).toBe('2026-12-10');
    expect(toKstMonthKey(afterMidnight)).toBe('202612');
    expect(diffDaysKstKeys('20261209', '20261210')).toBe(1);
    expect(parseKstDateKey('20261210').toISOString()).toBe('2026-12-09T15:00:00.000Z');
    expect(startOfDayKST(afterMidnight).toISOString()).toBe('2026-12-09T15:00:00.000Z');
  });

  it('identifies KST release time before/after 06:40 (QA-CT-01)', () => {
    // 06:39 KST = 21:39 UTC prev day
    expect(isBeforeReleaseTimeKST(new Date('2026-12-09T21:39:00.000Z'))).toBe(true);
    // 06:40 KST = 21:40 UTC prev day
    expect(isBeforeReleaseTimeKST(new Date('2026-12-09T21:40:00.000Z'))).toBe(false);
    // 05:50 KST
    expect(isBeforeReleaseTimeKST(new Date('2026-12-09T20:50:00.000Z'))).toBe(true);
  });

  it('computes KST week dates, weekend detection, week key, and 12-week heatmap range', () => {
    // 2026-12-12 is Saturday KST
    const sat = new Date('2026-12-12T01:00:00.000Z');
    // 2026-12-13 is Sunday KST
    const sun = new Date('2026-12-13T01:00:00.000Z');
    // 2026-12-10 is Thursday KST
    const thu = new Date('2026-12-10T01:00:00.000Z');

    expect(isKstWeekend(sat)).toBe(true);
    expect(isKstWeekend(sun)).toBe(true);
    expect(isKstWeekend(thu)).toBe(false);

    const week = getCurrentWeekDatesKST(sun);
    expect(week.dates).toHaveLength(7);
    expect(week.weekdays).toEqual(['20261207', '20261208', '20261209', '20261210', '20261211']);
    expect(week.weekend).toEqual(['20261212', '20261213']);

    expect(getKstWeekKey(thu)).toMatch(/^2026W\d{2}$/);
    expect(getLastNWeeksDatesKST(12, thu)).toHaveLength(84);
    expect(formatKstKoreanDate(thu)).toBe('2026년 12월 10일 (목)');
    expect(getKstParts(addDaysKST(startOfDayKST(thu), 1)).day).toBe(11);
  });
});
