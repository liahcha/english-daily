import { diffDaysKstKeys, toKstDateKey, toKstMonthKey } from './date';
import type { DailyProgress, MistakeRecord, SrsCard, StreakInfo } from './schemas';

export const MONTHLY_FREEZE_ALLOWANCE = 2;

export function createInitialStreak(now: Date = new Date()): StreakInfo {
  return {
    current: 0,
    best: 0,
    lastStudyDate: null,
    freezeLeft: MONTHLY_FREEZE_ALLOWANCE,
    freezeMonth: toKstMonthKey(now),
    frozenDates: [],
  };
}

/**
 * Refreshes monthly freeze allowance (2/month) when entering a new KST month.
 */
export function normalizeStreakMonth(streak: StreakInfo, now: Date = new Date()): StreakInfo {
  const currentMonth = toKstMonthKey(now);
  if (streak.freezeMonth === currentMonth) return streak;
  return {
    ...streak,
    freezeLeft: MONTHLY_FREEZE_ALLOWANCE,
    freezeMonth: currentMonth,
  };
}

export interface StreakUpdateResult {
  streak: StreakInfo;
  usedFreeze: boolean;
  incremented: boolean;
}

/**
 * Updates study streak for a completed study session or weekend review (QA-RC-01).
 * - Same day: no double increment.
 * - Next day (gap 1): current + 1.
 * - Missed 1 day (gap 2) and freezeLeft > 0: consumes 1 freeze to preserve streak and increments.
 * - Otherwise resets streak to 1.
 */
export function recordStudyForStreak(
  rawStreak: StreakInfo,
  studyDate: Date = new Date(),
): StreakUpdateResult {
  const streak = normalizeStreakMonth(rawStreak, studyDate);
  const todayKey = toKstDateKey(studyDate);

  if (!streak.lastStudyDate) {
    return {
      streak: {
        ...streak,
        current: 1,
        best: Math.max(streak.best, 1),
        lastStudyDate: todayKey,
      },
      usedFreeze: false,
      incremented: true,
    };
  }

  const gap = diffDaysKstKeys(streak.lastStudyDate, todayKey);

  if (gap <= 0) {
    return { streak, usedFreeze: false, incremented: false };
  }

  if (gap === 1) {
    const nextCurrent = streak.current + 1;
    return {
      streak: {
        ...streak,
        current: nextCurrent,
        best: Math.max(streak.best, nextCurrent),
        lastStudyDate: todayKey,
      },
      usedFreeze: false,
      incremented: true,
    };
  }

  if (gap === 2 && streak.freezeLeft > 0) {
    // Auto-protect the missed single day using a streak freeze
    const nextCurrent = streak.current + 1;
    return {
      streak: {
        ...streak,
        current: nextCurrent,
        best: Math.max(streak.best, nextCurrent),
        lastStudyDate: todayKey,
        freezeLeft: streak.freezeLeft - 1,
        frozenDates: [...streak.frozenDates, todayKey],
      },
      usedFreeze: true,
      incremented: true,
    };
  }

  // Gap > 2 or no freezes left -> reset streak
  return {
    streak: {
      ...streak,
      current: 1,
      best: Math.max(streak.best, 1),
      lastStudyDate: todayKey,
    },
    usedFreeze: false,
    incremented: true,
  };
}

/**
 * Manually activates a streak freeze for today when user is sick/busy (Spec F8).
 */
export function activateManualStreakFreeze(
  rawStreak: StreakInfo,
  now: Date = new Date(),
): { streak: StreakInfo; applied: boolean; reason?: string } {
  const streak = normalizeStreakMonth(rawStreak, now);
  const todayKey = toKstDateKey(now);

  if (streak.freezeLeft <= 0) {
    return { streak, applied: false, reason: '이번 달 스트릭 프리즈를 모두 사용했습니다.' };
  }
  if (streak.lastStudyDate === todayKey || streak.frozenDates.includes(todayKey)) {
    return { streak, applied: false, reason: '오늘은 이미 학습 또는 프리즈 처리되었습니다.' };
  }

  return {
    streak: {
      ...streak,
      lastStudyDate: todayKey,
      freezeLeft: streak.freezeLeft - 1,
      frozenDates: [...streak.frozenDates, todayKey],
    },
    applied: true,
  };
}

/**
 * Evaluates display streak taking into account whether it has already expired as of `now`.
 */
export function getEffectiveStreakCount(rawStreak: StreakInfo, now: Date = new Date()): number {
  const streak = normalizeStreakMonth(rawStreak, now);
  if (!streak.lastStudyDate || streak.current === 0) return 0;
  const gap = diffDaysKstKeys(streak.lastStudyDate, toKstDateKey(now));
  if (gap <= 1) return streak.current;
  if (gap === 2 && streak.freezeLeft > 0) return streak.current;
  return 0;
}

/**
 * Last-Write-Wins conflict resolution by `updatedAt` timestamp (Spec 3.5 & QA-RC-03).
 */
export function mergeByUpdatedAt<T extends { id: string; updatedAt: number }>(
  localItems: T[],
  remoteItems: T[],
): T[] {
  const map = new Map<string, T>();
  for (const item of remoteItems) {
    map.set(item.id, item);
  }
  for (const item of localItems) {
    const existing = map.get(item.id);
    if (!existing || item.updatedAt >= existing.updatedAt) {
      map.set(item.id, item);
    }
  }
  return Array.from(map.values());
}

/**
 * Updates a mistake record after a retry attempt:
 * 2 consecutive correct answers graduates (resolves) the mistake (Spec F7).
 */
export function applyMistakeRetryResult(
  mistake: MistakeRecord,
  correct: boolean,
  now: Date = new Date(),
): MistakeRecord {
  const consecutiveCorrect = correct ? mistake.consecutiveCorrect + 1 : 0;
  const resolved = consecutiveCorrect >= 2;
  return {
    ...mistake,
    retryCount: mistake.retryCount + 1,
    consecutiveCorrect,
    resolved,
    updatedAt: now.getTime(),
  };
}

/**
 * Computes heatmap intensity level (0..4) for a given day's progress records (QA-RC-02).
 */
export function computeHeatmapLevel(dayRecords: DailyProgress[]): 0 | 1 | 2 | 3 | 4 {
  if (dayRecords.length === 0) return 0;
  const totalMinutes = dayRecords.reduce((acc, r) => acc + r.minutes, 0);
  const completedCount = dayRecords.filter((r) => r.completed).length;
  const totalScore = totalMinutes + completedCount * 10;
  if (totalScore <= 0) return 0;
  if (totalScore < 12) return 1;
  if (totalScore < 25) return 2;
  if (totalScore < 40) return 3;
  return 4;
}

export type SyncableRecord = DailyProgress | SrsCard | MistakeRecord;
