import React, { useMemo, useState } from 'react';
import {
  buildWeekendReviewSet,
  computeWeeklyReport,
  getCurrentWeekDatesKST,
  getKstWeekKey,
  gradeQuizItem,
  type WeeklyReview,
} from '@routine/core';
import { Badge, Button, Card, EmptyState, FeedbackBanner } from '@routine/ui';
import { useRoutineStore } from '../store/useRoutineStore';
import styles from './Pages.module.css';

export const WeekendReviewPage: React.FC = () => {
  const contents = useRoutineStore((s) => s.contents);
  const cards = useRoutineStore((s) => s.cards);
  const mistakes = useRoutineStore((s) => s.mistakes);
  const progress = useRoutineStore((s) => s.progress);
  const weeklyReviews = useRoutineStore((s) => s.weeklyReviews);
  const completeWeekendReview = useRoutineStore((s) => s.completeWeekendReview);

  const now = new Date();
  const weekKey = getKstWeekKey(now);
  const weekDates = getCurrentWeekDatesKST(now);
  const existingReview = weeklyReviews.find((w) => w.id === weekKey);

  const weekdayQuizzes = useMemo(() => {
    const set = new Set(weekDates.weekdays);
    const matched = contents
      .filter((c) => set.has(c.date))
      .flatMap((c) => c.quiz);
    // Fallback to recent quizzes if early in week
    return matched.length > 0 ? matched : contents.flatMap((c) => c.quiz);
  }, [contents, weekDates.weekdays]);

  const reviewSet = useMemo(
    () =>
      buildWeekendReviewSet({
        cards,
        weekdayQuizzes,
        mistakes,
        weekdayDateKeys: weekDates.weekdays,
      }),
    [cards, mistakes, weekDates.weekdays, weekdayQuizzes],
  );

  const reportSummary = useMemo(
    () =>
      computeWeeklyReport({
        progressList: progress,
        cards,
        mistakes,
        weekdayDateKeys: weekDates.weekdays,
      }),
    [cards, mistakes, progress, weekDates.weekdays],
  );

  const [quizIndex, setQuizIndex] = useState(0);
  const [answer, setAnswer] = useState('');
  const [score, setScore] = useState(0);
  const [inProgress, setInProgress] = useState(false);
  const [doneThisRun, setDoneThisRun] = useState(false);

  const activeQuiz = reviewSet.quizzes[quizIndex];

  const handleSubmitStep = async () => {
    if (!activeQuiz) return;
    const res = gradeQuizItem(activeQuiz, answer);
    const nextScore = score + (res.correct ? 1 : 0);
    setScore(nextScore);
    setAnswer('');

    if (quizIndex + 1 >= reviewSet.quizzes.length) {
      const nowMs = Date.now();
      const weeklyRecord: WeeklyReview = {
        id: weekKey,
        rangeStart: weekDates.weekdays[0] ?? weekDates.dates[0]!,
        rangeEnd: weekDates.weekdays[4] ?? weekDates.dates[4]!,
        cardIds: reviewSet.cards.map((c) => c.id),
        quizIds: reviewSet.quizzes.map((q) => q.id),
        mistakeIds: reviewSet.mistakes.map((m) => m.id),
        completed: true,
        score: nextScore,
        total: reviewSet.quizzes.length,
        weakTags: reportSummary.weakTags.map((t) => ({ tag: t.tag, count: t.count })),
        reportKo: reportSummary.reportKo,
        createdAt: nowMs,
        updatedAt: nowMs,
      };
      await completeWeekendReview(weeklyRecord);
      setInProgress(false);
      setDoneThisRun(true);
    } else {
      setQuizIndex((i) => i + 1);
    }
  };

  return (
    <div className={styles.stack}>
      <div className={styles.rowBetween}>
        <div>
          <span className="type-caption">토·일 전용 복습 · {weekKey}</span>
          <h1 className="type-display">주말 통합 복습</h1>
        </div>
        {(existingReview?.completed || doneThisRun) && (
          <Badge tone="success">✓ 이번 주 복습 완료 · 스트릭 보호됨</Badge>
        )}
      </div>

      {/* Overview Stats */}
      <Card>
        <div className={styles.statsGrid}>
          <div className={styles.statCard}>
            <span className="type-caption">월~금 핵심표현</span>
            <span className={styles.statValue}>{reviewSet.cards.length}개</span>
          </div>
          <div className={styles.statCard}>
            <span className="type-caption">주간 통합 퀴즈</span>
            <span className={styles.statValue}>{reviewSet.quizzes.length}문항</span>
          </div>
          <div className={styles.statCard}>
            <span className="type-caption">오답 전량</span>
            <span className={styles.statValue}>{reviewSet.mistakes.length}건</span>
          </div>
        </div>

        {!inProgress && reviewSet.quizzes.length > 0 && (
          <div style={{ marginTop: 16 }}>
            <Button
              variant="primary"
              fullWidth
              onClick={() => {
                setInProgress(true);
                setQuizIndex(0);
                setScore(0);
                setAnswer('');
                setDoneThisRun(false);
              }}
            >
              주말 통합 퀴즈 시작 ({reviewSet.quizzes.length}문항)
            </Button>
          </div>
        )}
      </Card>

      {/* Active Weekend Quiz */}
      {inProgress && activeQuiz && (
        <Card>
          <div className={styles.stack}>
            <div className={styles.rowBetween}>
              <Badge tone="accent">
                {quizIndex + 1} / {reviewSet.quizzes.length} · {activeQuiz.type}
              </Badge>
              <Badge tone="neutral">현재 정답 {score}개</Badge>
            </div>
            <p className="type-script-en" style={{ margin: 0 }}>
              {activeQuiz.prompt}
            </p>
            {activeQuiz.options ? (
              <div className={styles.optionGrid}>
                {activeQuiz.options.map((opt, idx) => (
                  <button
                    key={idx}
                    type="button"
                    className={`${styles.optionBtn} ${answer === opt ? styles.optionBtnSelected : ''}`}
                    onClick={() => setAnswer(opt)}
                  >
                    <Badge tone="neutral">{idx + 1}</Badge>
                    <span>{opt}</span>
                  </button>
                ))}
              </div>
            ) : (
              <input
                type="text"
                className={styles.input}
                value={answer}
                onChange={(e) => setAnswer(e.target.value)}
                placeholder="정답을 입력하세요"
                autoComplete="off"
              />
            )}
            <Button
              variant="primary"
              disabled={!answer.trim()}
              onClick={() => void handleSubmitStep()}
            >
              {quizIndex + 1 >= reviewSet.quizzes.length ? '완료 및 주간 리포트 생성' : '다음 →'}
            </Button>
          </div>
        </Card>
      )}

      {/* Weekly Report */}
      <Card>
        <span className="type-caption">주간 학습 리포트</span>
        <h2 className="type-title" style={{ marginTop: 6 }}>
          이번 주 한눈에 보기
        </h2>
        <p style={{ marginTop: 8 }}>{reportSummary.reportKo}</p>

        <div className={styles.statsGrid} style={{ marginTop: 12 }}>
          <div className={styles.statCard}>
            <span className="type-caption">주간 학습일</span>
            <span className={styles.statValue}>{reportSummary.studyDays}일</span>
          </div>
          <div className={styles.statCard}>
            <span className="type-caption">신규 표현</span>
            <span className={styles.statValue}>{reportSummary.newExpressions}개</span>
          </div>
          <div className={styles.statCard}>
            <span className="type-caption">누적 숙달</span>
            <span className={styles.statValue}>{reportSummary.masteredExpressions}개</span>
          </div>
        </div>

        {reportSummary.weakTags.length > 0 ? (
          <div style={{ marginTop: 14 }}>
            <span className="type-caption">취약 오류 유형</span>
            <div className={styles.rowWrap} style={{ marginTop: 6 }}>
              {reportSummary.weakTags.map((wt) => (
                <Badge key={wt.tag} tone="warn">
                  {wt.labelKo} {wt.count}건
                </Badge>
              ))}
            </div>
          </div>
        ) : (
          <div style={{ marginTop: 12 }}>
            <FeedbackBanner tone="success" title="취약 유형 없음">
              이번 주에는 미해결 오답이 없습니다.
            </FeedbackBanner>
          </div>
        )}
      </Card>

      {reviewSet.cards.length === 0 && reviewSet.mistakes.length === 0 && (
        <EmptyState
          icon="📅"
          title="주간 복습할 표현을 모아보세요"
          description="평일 스크립트와 노트에서 표현을 ⭐ 저장하고 퀴즈를 풀면 주말 복습 세트가 자동으로 채워집니다."
        />
      )}
    </div>
  );
};
