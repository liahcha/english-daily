import { addDaysKST, startOfDayKST } from './date';
import type {
  ArchiveItemType,
  Course,
  DailyProgress,
  ErrorTag,
  KeyExpression,
  MistakeRecord,
  QuizItem,
  SrsCard,
  SrsCardState,
  SrsGrade,
} from './schemas';

export const SRS_INTERVALS = [1, 3, 7, 16, 35] as const;
export const DAILY_REVIEW_LIMIT = 40;
export const INITIAL_EASE = 2.0;
export const MIN_EASE = 1.3;
export const MAX_EASE = 2.8;

export interface ScheduleResult {
  card: SrsCard;
  nextIntervalDays: number;
  requeueToday: boolean;
}

export function deriveCardState(box: number): SrsCardState {
  if (box >= 4) return 'mastered';
  if (box <= 0) return 'learning';
  return 'review';
}

export function inferArchiveItemType(expr: string): ArchiveItemType {
  const trimmed = expr.trim();
  if (trimmed.includes('___') || trimmed.includes('~')) return 'pattern';
  const words = trimmed.split(/\s+/).filter(Boolean);
  if (words.length <= 1) return 'word';
  if (words.length <= 3) return 'idiom';
  return 'expression';
}

/**
 * Creates a brand-new SRS card from a saved expression (Box 0, ease 2.0, due today).
 */
export function createSrsCard(params: {
  id: string;
  expr: string;
  meaningKo: string;
  nuanceKo?: string;
  example: string;
  audioRef?: string;
  sourceContentId: string;
  sourceDate: string;
  course: Course;
  itemType?: ArchiveItemType;
  topic?: string;
  tags?: string[];
  now?: Date;
}): SrsCard {
  const now = params.now ?? new Date();
  const nowMs = now.getTime();
  return {
    id: params.id,
    expr: params.expr.trim(),
    meaningKo: params.meaningKo.trim(),
    nuanceKo: params.nuanceKo,
    example: params.example.trim(),
    audioRef: params.audioRef,
    sourceContentId: params.sourceContentId,
    sourceDate: params.sourceDate,
    course: params.course,
    itemType: params.itemType ?? inferArchiveItemType(params.expr),
    topic: params.topic ?? '일상·루틴',
    tags: (params.tags ?? []).slice(0, 10),
    box: 0,
    ease: INITIAL_EASE,
    reps: 0,
    lapses: 0,
    dueAt: startOfDayKST(now).getTime(),
    lastAt: null,
    createdAt: nowMs,
    updatedAt: nowMs,
    state: 'learning',
  };
}

export function createCardFromExpression(
  exp: KeyExpression,
  meta: {
    sourceContentId: string;
    sourceDate: string;
    course: Course;
    topic?: string;
    audioRef?: string;
    now?: Date;
  },
): SrsCard {
  return createSrsCard({
    id: `${meta.sourceContentId}_${exp.id}`,
    expr: exp.expr,
    meaningKo: exp.meaningKo,
    nuanceKo: exp.nuanceKo,
    example: exp.examples[0] ?? exp.expr,
    audioRef: meta.audioRef,
    sourceContentId: meta.sourceContentId,
    sourceDate: meta.sourceDate,
    course: meta.course,
    itemType: inferArchiveItemType(exp.expr),
    topic: meta.topic ?? '일상·루틴',
    tags: [exp.level],
    now: meta.now,
  });
}

/**
 * Leitner 5-step + lightweight SM-2 difficulty weighting (Spec F6).
 */
export function scheduleCard(
  card: SrsCard,
  grade: SrsGrade,
  now: Date = new Date(),
): ScheduleResult {
  let box = card.box;
  let ease = card.ease;
  let lapses = card.lapses;

  if (grade === 'again') {
    box = 0;
    ease = Math.max(MIN_EASE, round2(ease - 0.2));
    lapses += 1;
  } else {
    if (grade !== 'hard') {
      box = Math.min(4, box + 1);
    }
    if (grade === 'easy') {
      ease = Math.min(MAX_EASE, round2(ease + 0.15));
    } else if (grade === 'hard') {
      ease = Math.max(MIN_EASE, round2(ease - 0.1));
    }
  }

  const baseInterval = SRS_INTERVALS[box] ?? 1;
  const days = Math.max(1, Math.round((baseInterval * ease) / 2.0));
  const dueAt = addDaysKST(startOfDayKST(now), days).getTime();
  const nowMs = now.getTime();

  const updated: SrsCard = {
    ...card,
    box,
    ease,
    lapses,
    reps: card.reps + 1,
    dueAt,
    lastAt: nowMs,
    updatedAt: nowMs,
    state: deriveCardState(box),
  };

  return {
    card: updated,
    nextIntervalDays: days,
    requeueToday: grade === 'again',
  };
}

/**
 * Preview next interval days for all 4 self-assessment buttons (다시/어려움/보통/쉬움).
 */
export function previewScheduleIntervals(
  card: SrsCard,
  now: Date = new Date(),
): Record<SrsGrade, number> {
  return {
    again: scheduleCard(card, 'again', now).nextIntervalDays,
    hard: scheduleCard(card, 'hard', now).nextIntervalDays,
    good: scheduleCard(card, 'good', now).nextIntervalDays,
    easy: scheduleCard(card, 'easy', now).nextIntervalDays,
  };
}

export interface DueQueueResult {
  dueCards: SrsCard[];
  totalDue: number;
  overflowCount: number;
}

/**
 * Selects cards due on or before today (KST midnight boundary).
 * Priority: lapses DESC -> dueAt ASC -> createdAt ASC (Spec F6).
 * Enforces daily cap (default 40); excess rolls over to the next day.
 */
export function getDueCards(
  cards: SrsCard[],
  now: Date = new Date(),
  limit: number = DAILY_REVIEW_LIMIT,
): DueQueueResult {
  const todayStartMs = startOfDayKST(now).getTime();
  const eligible = cards.filter((c) => c.dueAt <= todayStartMs);

  eligible.sort((a, b) => {
    if (b.lapses !== a.lapses) return b.lapses - a.lapses;
    if (a.dueAt !== b.dueAt) return a.dueAt - b.dueAt;
    return a.createdAt - b.createdAt;
  });

  const capped = eligible.slice(0, limit);
  return {
    dueCards: capped,
    totalDue: eligible.length,
    overflowCount: Math.max(0, eligible.length - capped.length),
  };
}

export interface WeekendReviewSet {
  cards: SrsCard[];
  quizzes: QuizItem[];
  mistakes: MistakeRecord[];
}

/**
 * Assembles the Saturday/Sunday review set from Mon-Fri study material:
 * up to 30 key expressions + up to 10 quiz items + all unresolved mistakes (QA-SR-05).
 */
export function buildWeekendReviewSet(params: {
  cards: SrsCard[];
  weekdayQuizzes: QuizItem[];
  mistakes: MistakeRecord[];
  weekdayDateKeys: string[];
}): WeekendReviewSet {
  const dateSet = new Set(params.weekdayDateKeys);

  // Cards from Mon-Fri, prioritized by lapses and low box, capped at 30
  const weekCards = params.cards
    .filter((c) => dateSet.has(c.sourceDate))
    .sort((a, b) => b.lapses - a.lapses || a.box - b.box)
    .slice(0, 30);

  // All unresolved mistakes (plus any mistakes from this week)
  const unresolvedMistakes = params.mistakes.filter(
    (m) => !m.resolved || dateSet.has(m.sourceDate),
  );

  // Up to 10 quizzes from Mon-Fri contents
  const selectedQuizzes = params.weekdayQuizzes.slice(0, 10);

  return {
    cards: weekCards,
    quizzes: selectedQuizzes,
    mistakes: unresolvedMistakes,
  };
}

export const ERROR_TAG_LABELS_KO: Record<ErrorTag, string> = {
  vocab: '어휘',
  preposition: '전치사',
  tense: '시제',
  wordorder: '어순',
  listening: '듣기 누락',
  pronunciation: '발음',
};

export interface WeeklyReportSummary {
  studyDays: number;
  newExpressions: number;
  masteredExpressions: number;
  weakTags: Array<{ tag: ErrorTag; labelKo: string; count: number }>;
  reportKo: string;
}

export function computeWeeklyReport(params: {
  progressList: DailyProgress[];
  cards: SrsCard[];
  mistakes: MistakeRecord[];
  weekdayDateKeys: string[];
}): WeeklyReportSummary {
  const weekDates = new Set(params.weekdayDateKeys);
  const studiedDateSet = new Set(
    params.progressList
      .filter((p) => p.completed && weekDates.has(p.date))
      .map((p) => p.date),
  );

  const newExpressions = params.cards.filter((c) => weekDates.has(c.sourceDate)).length;
  const masteredExpressions = params.cards.filter((c) => c.state === 'mastered').length;

  const tagCounts = new Map<ErrorTag, number>();
  for (const m of params.mistakes) {
    if (!m.resolved || weekDates.has(m.sourceDate)) {
      tagCounts.set(m.errorTag, (tagCounts.get(m.errorTag) ?? 0) + 1);
    }
  }

  const weakTags = Array.from(tagCounts.entries())
    .map(([tag, count]) => ({ tag, labelKo: ERROR_TAG_LABELS_KO[tag], count }))
    .sort((a, b) => b.count - a.count);

  const topWeak = weakTags[0];
  const recommendation = topWeak
    ? `다음 주에는 '${topWeak.labelKo}' 유형(${topWeak.count}건)을 집중 복습해 보세요.`
    : '오답 없이 탄탄한 한 주였습니다! 다음 주에도 같은 리듬을 유지해 보세요.';

  const reportKo = `이번 주 ${studiedDateSet.size}일 학습을 완료했고, 신규 표현 ${newExpressions}개를 담았습니다(총 숙달 ${masteredExpressions}개). ${recommendation}`;

  return {
    studyDays: studiedDateSet.size,
    newExpressions,
    masteredExpressions,
    weakTags,
    reportKo,
  };
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}
