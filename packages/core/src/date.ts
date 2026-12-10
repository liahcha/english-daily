export const KST_OFFSET_MS = 9 * 60 * 60 * 1000;
export const DAY_MS = 24 * 60 * 60 * 1000;

export interface KstDateParts {
  year: number;
  month: number; // 1..12
  day: number; // 1..31
  dayOfWeek: number; // 0=Sun..6=Sat
  hours: number;
  minutes: number;
}

/**
 * Extracts KST (UTC+9) calendar parts independently of the host OS timezone.
 */
export function getKstParts(date: Date = new Date()): KstDateParts {
  const shifted = new Date(date.getTime() + KST_OFFSET_MS);
  return {
    year: shifted.getUTCFullYear(),
    month: shifted.getUTCMonth() + 1,
    day: shifted.getUTCDate(),
    dayOfWeek: shifted.getUTCDay(),
    hours: shifted.getUTCHours(),
    minutes: shifted.getUTCMinutes(),
  };
}

export function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

export function toKstDateKey(date: Date = new Date()): string {
  const { year, month, day } = getKstParts(date);
  return `${year}${pad2(month)}${pad2(day)}`;
}

export function toKstMonthKey(date: Date = new Date()): string {
  const { year, month } = getKstParts(date);
  return `${year}${pad2(month)}`;
}

export function toKstIsoDate(date: Date = new Date()): string {
  const { year, month, day } = getKstParts(date);
  return `${year}-${pad2(month)}-${pad2(day)}`;
}

export function parseKstDateKey(key: string): Date {
  const year = Number(key.slice(0, 4));
  const month = Number(key.slice(4, 6));
  const day = Number(key.slice(6, 8));
  // 00:00:00 KST in UTC epoch ms
  return new Date(Date.UTC(year, month - 1, day, 0, 0, 0, 0) - KST_OFFSET_MS);
}

/**
 * Returns a Date representing 00:00:00.000 KST for the KST calendar date of `date`.
 */
export function startOfDayKST(date: Date = new Date()): Date {
  const { year, month, day } = getKstParts(date);
  return new Date(Date.UTC(year, month - 1, day, 0, 0, 0, 0) - KST_OFFSET_MS);
}

export function addDaysKST(date: Date, days: number): Date {
  return new Date(date.getTime() + days * DAY_MS);
}

export function diffDaysKstKeys(fromKey: string, toKey: string): number {
  const a = parseKstDateKey(fromKey).getTime();
  const b = parseKstDateKey(toKey).getTime();
  return Math.round((b - a) / DAY_MS);
}

export function isKstWeekend(date: Date = new Date()): boolean {
  const dow = getKstParts(date).dayOfWeek;
  return dow === 0 || dow === 6;
}

export function formatKstKoreanDate(date: Date = new Date()): string {
  const parts = getKstParts(date);
  const weekdays = ['일', '월', '화', '수', '목', '금', '토'];
  return `${parts.year}년 ${parts.month}월 ${parts.day}일 (${weekdays[parts.dayOfWeek]})`;
}

/**
 * ISO-like KST week identifier: YYYY'W'WW (Monday-based week)
 */
export function getKstWeekKey(date: Date = new Date()): string {
  const shifted = new Date(startOfDayKST(date).getTime() + KST_OFFSET_MS);
  const dayNum = shifted.getUTCDay() || 7; // Mon=1..Sun=7
  shifted.setUTCDate(shifted.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(shifted.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((shifted.getTime() - yearStart.getTime()) / DAY_MS + 1) / 7);
  return `${shifted.getUTCFullYear()}W${pad2(weekNo)}`;
}

/**
 * Returns the Monday..Sunday date keys for the KST week containing `date`.
 */
export function getCurrentWeekDatesKST(date: Date = new Date()): {
  dates: string[]; // Mon..Sun (7 items)
  weekdays: string[]; // Mon..Fri (5 items)
  weekend: string[]; // Sat..Sun (2 items)
} {
  const todayStart = startOfDayKST(date);
  const dow = getKstParts(date).dayOfWeek;
  const mondayOffset = dow === 0 ? -6 : 1 - dow;
  const monday = addDaysKST(todayStart, mondayOffset);

  const dates: string[] = [];
  for (let i = 0; i < 7; i++) {
    dates.push(toKstDateKey(addDaysKST(monday, i)));
  }
  return {
    dates,
    weekdays: dates.slice(0, 5),
    weekend: dates.slice(5, 7),
  };
}

/**
 * Returns the last `weeks * 7` KST date keys ending today (inclusive), oldest first.
 */
export function getLastNWeeksDatesKST(weeks: number = 12, referenceDate: Date = new Date()): string[] {
  const totalDays = weeks * 7;
  const todayStart = startOfDayKST(referenceDate);
  const start = addDaysKST(todayStart, -(totalDays - 1));
  const out: string[] = [];
  for (let i = 0; i < totalDays; i++) {
    out.push(toKstDateKey(addDaysKST(start, i)));
  }
  return out;
}

/**
 * Determines if KST clock is before 06:40 (broadcast release SLA).
 */
export function isBeforeReleaseTimeKST(date: Date = new Date()): boolean {
  const { hours, minutes } = getKstParts(date);
  return hours < 6 || (hours === 6 && minutes < 40);
}
