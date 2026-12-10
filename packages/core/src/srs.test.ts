import { describe, expect, it } from 'vitest';
import { addDaysKST, startOfDayKST } from './date';
import {
  DAILY_REVIEW_LIMIT,
  MAX_EASE,
  MIN_EASE,
  buildWeekendReviewSet,
  computeWeeklyReport,
  createCardFromExpression,
  createSrsCard,
  deriveCardState,
  getDueCards,
  previewScheduleIntervals,
  scheduleCard,
} from './srs';
import type { DailyProgress, MistakeRecord, QuizItem, SrsCard } from './schemas';

const BASE_NOW = new Date('2026-12-10T01:00:00.000Z'); // 2026-12-10 10:00 KST

function makeCard(overrides: Partial<SrsCard> = {}): SrsCard {
  return {
    ...createSrsCard({
      id: 'c1',
      expr: 'stick to',
      meaningKo: '꾸준히 지키다',
      example: 'Stick to the plan.',
      sourceContentId: 'ipteu_20261210',
      sourceDate: '20261210',
      course: 'ipteu',
      now: BASE_NOW,
    }),
    ...overrides,
  };
}

describe('SRS Engine (QA-SR-01 ~ QA-SR-05)', () => {
  it('computes exact next review intervals for again / hard / good / easy (QA-SR-01)', () => {
    const c0 = makeCard({ box: 0, ease: 2.0 });

    const good1 = scheduleCard(c0, 'good', BASE_NOW);
    expect(good1.card.box).toBe(1);
    expect(good1.nextIntervalDays).toBe(3); // INTERVALS[1]=3 * 2.0/2.0
    expect(good1.card.state).toBe('review');
    expect(good1.requeueToday).toBe(false);

    const easy2 = scheduleCard(good1.card, 'easy', BASE_NOW);
    expect(easy2.card.box).toBe(2);
    expect(easy2.card.ease).toBe(2.15);
    expect(easy2.nextIntervalDays).toBe(Math.round((7 * 2.15) / 2.0)); // 8 days

    const hard = scheduleCard(easy2.card, 'hard', BASE_NOW);
    expect(hard.card.box).toBe(2); // stays in box 2
    expect(hard.card.ease).toBe(2.05);

    const again = scheduleCard(hard.card, 'again', BASE_NOW);
    expect(again.card.box).toBe(0);
    expect(again.card.lapses).toBe(1);
    expect(again.card.ease).toBe(1.85);
    expect(again.requeueToday).toBe(true);
    expect(again.nextIntervalDays).toBe(1);
    expect(again.card.state).toBe('learning');
  });

  it('clamps ease within [1.3, 2.8] and reaches mastered state at Box 4', () => {
    let c = makeCard({ box: 3, ease: 2.75 });
    const res = scheduleCard(c, 'easy', BASE_NOW);
    expect(res.card.box).toBe(4);
    expect(res.card.ease).toBe(MAX_EASE);
    expect(res.card.state).toBe('mastered');
    expect(deriveCardState(4)).toBe('mastered');

    c = makeCard({ box: 1, ease: 1.35 });
    const again = scheduleCard(c, 'again', BASE_NOW);
    expect(again.card.ease).toBe(MIN_EASE);

    const previews = previewScheduleIntervals(c, BASE_NOW);
    expect(previews.again).toBe(1);
    expect(previews.easy).toBeGreaterThanOrEqual(previews.good);
  });

  it('enforces daily review cap of 40 and sorts by lapses DESC -> dueAt ASC -> createdAt ASC (QA-SR-02)', () => {
    const todayStart = startOfDayKST(BASE_NOW).getTime();
    const cards: SrsCard[] = [];
    for (let i = 0; i < 45; i++) {
      cards.push(
        makeCard({
          id: `card_${i}`,
          lapses: i === 42 ? 5 : i === 41 ? 2 : 0,
          dueAt: i === 40 ? todayStart - 86400_000 * 3 : todayStart,
          createdAt: todayStart + i,
        }),
      );
    }
    // Add 1 future card that should NOT be due yet
    cards.push(
      makeCard({
        id: 'future_card',
        dueAt: addDaysKST(startOfDayKST(BASE_NOW), 2).getTime(),
      }),
    );

    const res = getDueCards(cards, BASE_NOW, DAILY_REVIEW_LIMIT);
    expect(res.totalDue).toBe(45);
    expect(res.dueCards).toHaveLength(40);
    expect(res.overflowCount).toBe(5);
    expect(res.dueCards[0]?.id).toBe('card_42'); // highest lapses
    expect(res.dueCards[1]?.id).toBe('card_41'); // second highest lapses
    expect(res.dueCards[2]?.id).toBe('card_40'); // oldest dueAt
  });

  it('builds weekend review set with Mon-Fri expressions, up to 10 quizzes, and all unresolved mistakes (QA-SR-05)', () => {
    const weekdays = ['20261207', '20261208', '20261209', '20261210', '20261211'];
    const cards = [
      createCardFromExpression(
        {
          id: 'e1',
          expr: 'wrap up',
          meaningKo: '마무리하다',
          nuanceKo: '끝낼 때',
          examples: ['Wrap it up.'],
          level: 'B1',
        },
        { sourceContentId: 'ipteu_20261210', sourceDate: '20261210', course: 'ipteu', now: BASE_NOW },
      ),
      makeCard({ id: 'old_card', sourceDate: '20261101' }),
    ];
    const quizzes: QuizItem[] = Array.from({ length: 12 }, (_, i) => ({
      id: `q_${i}`,
      type: 'Q1',
      prompt: `Q ${i}`,
      options: ['a', 'b', 'c', 'd'],
      answer: 'a',
      explanationKo: '설명',
    }));
    const mistakes: MistakeRecord[] = [
      {
        id: 'm1',
        quizId: 'q_0',
        type: 'Q3',
        prompt: 'p',
        myAnswer: 'in',
        correctAnswer: 'on',
        explanationKo: 'exp',
        errorTag: 'preposition',
        contentId: 'ipteu_20261210',
        course: 'ipteu',
        sourceDate: '20261210',
        createdAt: BASE_NOW.getTime(),
        updatedAt: BASE_NOW.getTime(),
        retryCount: 1,
        consecutiveCorrect: 0,
        resolved: false,
      },
    ];

    const set = buildWeekendReviewSet({
      cards,
      weekdayQuizzes: quizzes,
      mistakes,
      weekdayDateKeys: weekdays,
    });
    expect(set.cards).toHaveLength(1);
    expect(set.quizzes).toHaveLength(10);
    expect(set.mistakes).toHaveLength(1);

    const progress: DailyProgress[] = [
      {
        id: 'ipteu_20261210',
        date: '20261210',
        course: 'ipteu',
        completed: true,
        completedAt: BASE_NOW.getTime(),
        minutes: 15,
        quizScore: 5,
        quizTotal: 6,
        shadowCount: 2,
        modesUsed: ['read', 'shadow'],
        personalMemo: '',
        updatedAt: BASE_NOW.getTime(),
      },
    ];

    const report = computeWeeklyReport({
      progressList: progress,
      cards,
      mistakes,
      weekdayDateKeys: weekdays,
    });
    expect(report.studyDays).toBe(1);
    expect(report.newExpressions).toBe(1);
    expect(report.weakTags[0]?.tag).toBe('preposition');
    expect(report.reportKo).toContain('전치사');

    const cleanReport = computeWeeklyReport({
      progressList: progress,
      cards,
      mistakes: [],
      weekdayDateKeys: weekdays,
    });
    expect(cleanReport.weakTags).toHaveLength(0);
    expect(cleanReport.reportKo).toContain('오답 없이');
  });
});
