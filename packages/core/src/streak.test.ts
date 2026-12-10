import { describe, expect, it } from 'vitest';
import {
  applyMistakeRetryResult,
  computeHeatmapLevel,
  createInitialStreak,
  getEffectiveStreakCount,
  mergeByUpdatedAt,
  recordStudyForStreak,
  activateManualStreakFreeze,
} from './streak';
import type { DailyProgress, MistakeRecord } from './schemas';

describe('Streak, Freeze, Mistake Graduation & LWW Sync (QA-RC-01 ~ QA-RC-03)', () => {
  it('increments streak on consecutive days, ignores same-day dupes, and auto-uses freeze on 1-day gap', () => {
    const d1 = new Date('2026-12-01T01:00:00.000Z');
    const d2 = new Date('2026-12-02T01:00:00.000Z');
    const d4 = new Date('2026-12-04T01:00:00.000Z'); // missed d3 (1 day gap)
    const d8 = new Date('2026-12-08T01:00:00.000Z'); // missed 3 days -> reset

    const streak = createInitialStreak(d1);
    let r = recordStudyForStreak(streak, d1);
    expect(r.streak.current).toBe(1);
    expect(r.incremented).toBe(true);

    // Same day does not double-increment
    r = recordStudyForStreak(r.streak, d1);
    expect(r.streak.current).toBe(1);
    expect(r.incremented).toBe(false);

    // Consecutive day increments
    r = recordStudyForStreak(r.streak, d2);
    expect(r.streak.current).toBe(2);
    expect(r.streak.best).toBe(2);
    expect(getEffectiveStreakCount(r.streak, d2)).toBe(2);
    expect(getEffectiveStreakCount(r.streak, d4)).toBe(2); // protected by freezeLeft > 0

    // 1-day gap consumes 1 monthly freeze
    r = recordStudyForStreak(r.streak, d4);
    expect(r.usedFreeze).toBe(true);
    expect(r.streak.current).toBe(3);
    expect(r.streak.freezeLeft).toBe(1);

    // Long gap resets current to 1, preserves best=3
    expect(getEffectiveStreakCount(r.streak, d8)).toBe(0);
    r = recordStudyForStreak(r.streak, d8);
    expect(r.streak.current).toBe(1);
    expect(r.streak.best).toBe(3);
  });

  it('supports manual streak freeze up to 2 times per month and refreshes next month', () => {
    const dec10 = new Date('2026-12-10T01:00:00.000Z');
    const dec11 = new Date('2026-12-11T01:00:00.000Z');
    const dec12 = new Date('2026-12-12T01:00:00.000Z');
    const jan01 = new Date('2027-01-01T01:00:00.000Z');

    const s = createInitialStreak(dec10);
    const f1 = activateManualStreakFreeze(s, dec10);
    expect(f1.applied).toBe(true);
    expect(f1.streak.freezeLeft).toBe(1);

    const dup = activateManualStreakFreeze(f1.streak, dec10);
    expect(dup.applied).toBe(false);

    const f2 = activateManualStreakFreeze(f1.streak, dec11);
    expect(f2.applied).toBe(true);
    expect(f2.streak.freezeLeft).toBe(0);

    const f3 = activateManualStreakFreeze(f2.streak, dec12);
    expect(f3.applied).toBe(false);

    // New month resets allowance to 2 -> using 1 leaves 1
    const janFreeze = activateManualStreakFreeze(f2.streak, jan01);
    expect(janFreeze.applied).toBe(true);
    expect(janFreeze.streak.freezeLeft).toBe(1);
  });

  it('resolves multi-device conflicts by latest updatedAt (QA-RC-03)', () => {
    const local = [
      { id: 'a', value: 'local-new', updatedAt: 200 },
      { id: 'b', value: 'local-old', updatedAt: 100 },
    ];
    const remote = [
      { id: 'a', value: 'remote-old', updatedAt: 150 },
      { id: 'b', value: 'remote-new', updatedAt: 300 },
      { id: 'c', value: 'remote-only', updatedAt: 50 },
    ];
    const merged = mergeByUpdatedAt(local, remote);
    const map = Object.fromEntries(merged.map((m) => [m.id, m.value]));
    expect(map).toEqual({ a: 'local-new', b: 'remote-new', c: 'remote-only' });
  });

  it('graduates a mistake after 2 consecutive correct retries (Spec F7)', () => {
    const m: MistakeRecord = {
      id: 'm1',
      quizId: 'q1',
      type: 'Q3',
      prompt: 'p',
      myAnswer: 'wrong',
      correctAnswer: 'right',
      explanationKo: 'exp',
      errorTag: 'vocab',
      contentId: 'ipteu_20261210',
      course: 'ipteu',
      sourceDate: '20261210',
      createdAt: 1000,
      updatedAt: 1000,
      retryCount: 0,
      consecutiveCorrect: 0,
      resolved: false,
    };
    const r1 = applyMistakeRetryResult(m, true);
    expect(r1.consecutiveCorrect).toBe(1);
    expect(r1.resolved).toBe(false);

    const fail = applyMistakeRetryResult(r1, false);
    expect(fail.consecutiveCorrect).toBe(0);
    expect(fail.resolved).toBe(false);

    const pass1 = applyMistakeRetryResult(fail, true);
    const pass2 = applyMistakeRetryResult(pass1, true);
    expect(pass2.consecutiveCorrect).toBe(2);
    expect(pass2.resolved).toBe(true);
  });

  it('computes heatmap intensity levels 0..4 accurately (QA-RC-02)', () => {
    const base: DailyProgress = {
      id: 'ipteu_20261210',
      date: '20261210',
      course: 'ipteu',
      completed: false,
      completedAt: null,
      minutes: 0,
      quizScore: 0,
      quizTotal: 0,
      shadowCount: 0,
      modesUsed: [],
      personalMemo: '',
      updatedAt: 1,
    };
    expect(computeHeatmapLevel([])).toBe(0);
    expect(computeHeatmapLevel([{ ...base, minutes: 5 }])).toBe(1);
    expect(computeHeatmapLevel([{ ...base, minutes: 10, completed: true }])).toBe(2);
    expect(computeHeatmapLevel([{ ...base, minutes: 20, completed: true }])).toBe(3);
    expect(computeHeatmapLevel([{ ...base, minutes: 35, completed: true }])).toBe(4);
  });
});
