import React, { useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  DAILY_REVIEW_LIMIT,
  getDueCards,
  previewScheduleIntervals,
  scheduleCard,
  type Course,
  type SrsCard,
  type SrsGrade,
} from '@routine/core';
import { Badge, Button, Card, EmptyState, MasteryDots } from '@routine/ui';
import { audioEngine } from '../services/audioEngine';
import { useRoutineStore } from '../store/useRoutineStore';
import styles from './Pages.module.css';

type DirectionMode = 'en-ko' | 'ko-en' | 'audio-ko';
type SessionSize = 10 | 20 | 999;
type CardFilter = 'due' | 'all' | 'unmastered' | 'lapsed';

export const FlashcardPage: React.FC = () => {
  const navigate = useNavigate();
  const cards = useRoutineStore((s) => s.cards);
  const commitSrsSession = useRoutineStore((s) => s.commitSrsSession);
  const recordStudyActivity = useRoutineStore((s) => s.recordStudyActivity);
  const activeCourse = useRoutineStore((s) => s.profile.course);
  const showToast = useRoutineStore((s) => s.showToast);

  const [courseFilter, setCourseFilter] = useState<'all' | Course>('all');
  const [filterMode, setFilterMode] = useState<CardFilter>('due');
  const [tagFilter, setTagFilter] = useState<string>('all');
  const [direction, setDirection] = useState<DirectionMode>('en-ko');
  const [sessionSize, setSessionSize] = useState<SessionSize>(10);

  const [sessionQueue, setSessionQueue] = useState<SrsCard[] | null>(null);
  const [flipped, setFlipped] = useState(false);
  const [reviewedMap, setReviewedMap] = useState<Record<string, SrsCard>>({});
  const [evaluatedCount, setEvaluatedCount] = useState(0);
  const [sessionDone, setSessionDone] = useState(false);
  const sessionStartRef = useRef<number>(Date.now());
  const touchStartXRef = useRef<number | null>(null);

  const allTags = useMemo(() => {
    const s = new Set<string>();
    for (const c of cards) {
      for (const t of c.tags) s.add(t);
    }
    return Array.from(s);
  }, [cards]);

  const filteredPool = useMemo(() => {
    let pool = cards;
    if (courseFilter !== 'all') {
      pool = pool.filter((c) => c.course === courseFilter);
    }
    if (tagFilter !== 'all') {
      pool = pool.filter((c) => c.tags.includes(tagFilter));
    }
    if (filterMode === 'due') {
      return getDueCards(pool, new Date(), DAILY_REVIEW_LIMIT);
    }
    if (filterMode === 'unmastered') {
      const list = pool.filter((c) => c.state !== 'mastered');
      return { dueCards: list, totalDue: list.length, overflowCount: 0 };
    }
    if (filterMode === 'lapsed') {
      const list = pool.filter((c) => c.lapses > 0);
      return { dueCards: list, totalDue: list.length, overflowCount: 0 };
    }
    return { dueCards: pool, totalDue: pool.length, overflowCount: 0 };
  }, [cards, courseFilter, filterMode, tagFilter]);

  const startSession = () => {
    const picked = filteredPool.dueCards.slice(0, sessionSize);
    if (picked.length === 0) {
      showToast('선택한 조건에 복습할 카드가 없습니다.');
      return;
    }
    setSessionQueue(picked);
    setReviewedMap({});
    setEvaluatedCount(0);
    setFlipped(false);
    setSessionDone(false);
    sessionStartRef.current = Date.now();
  };

  const finishSession = async (finalReviewedMap: Record<string, SrsCard>) => {
    const updatedList = Object.values(finalReviewedMap);
    // Spec 3.3: Batch commit all evaluated cards once at session end!
    await commitSrsSession(updatedList);
    await recordStudyActivity({
      course: activeCourse,
      date: new Date().toISOString().slice(0, 10).replace(/-/g, ''),
      minutesDelta: Math.max(1, Math.round((Date.now() - sessionStartRef.current) / 60000)),
    });
    setSessionDone(true);
    setSessionQueue(null);
  };

  const handleGrade = async (grade: SrsGrade) => {
    if (!sessionQueue || sessionQueue.length === 0) return;
    const current = sessionQueue[0]!;
    const res = scheduleCard(current, grade, new Date());

    const nextReviewedMap = { ...reviewedMap, [res.card.id]: res.card };
    setReviewedMap(nextReviewedMap);
    setEvaluatedCount((c) => c + 1);
    setFlipped(false);

    const remaining = sessionQueue.slice(1);
    // Spec F6: Box 0 ('again') requeues inside the same day session + 1 day later
    if (res.requeueToday) {
      remaining.push(res.card);
    }

    if (remaining.length === 0) {
      await finishSession(nextReviewedMap);
    } else {
      setSessionQueue(remaining);
    }
  };

  const avgSec =
    evaluatedCount > 0
      ? Math.max(1, Math.round((Date.now() - sessionStartRef.current) / 1000 / evaluatedCount))
      : 0;

  if (cards.length === 0) {
    return (
      <EmptyState
        icon="🗂"
        title="저장된 암기 카드가 아직 없습니다"
        description="스크립트에서 단어를 더블클릭하거나 학습노트에서 ⭐ 저장을 누르면 SRS 복습 큐에 자동으로 추가됩니다."
        action={
          <Button variant="primary" onClick={() => navigate('/note')}>
            학습노트에서 표현 담기
          </Button>
        }
      />
    );
  }

  if (sessionDone) {
    const count = Object.keys(reviewedMap).length;
    return (
      <Card>
        <div className={styles.ringWrap}>
          <div className={styles.ringCircle}>
            <span style={{ fontSize: 26 }}>✓</span>
            <span>{count}개</span>
          </div>
          <h1 className="type-display">암기 세션 완료!</h1>
          <p className={styles.mutedText}>
            총 {count}개 표현의 간격반복(SRS) 일정을 한 번에 일괄 저장했습니다. (평균 카드당{' '}
            {avgSec}초)
          </p>
          <div className={styles.rowWrap}>
            <Button variant="primary" onClick={() => setSessionDone(false)}>
              암기 홈으로
            </Button>
            <Button variant="secondary" onClick={() => navigate('/vault')}>
              내 표현함 보기
            </Button>
          </div>
        </div>
      </Card>
    );
  }

  // Active Flashcard Session View
  if (sessionQueue && sessionQueue.length > 0) {
    const card = sessionQueue[0]!;
    const preview = previewScheduleIntervals(card, new Date());

    const renderFront = () => {
      if (direction === 'ko-en') {
        return (
          <>
            <span className="type-caption">한 → 영 (영어로 말해 보세요)</span>
            <h2 className="type-display">{card.meaningKo}</h2>
          </>
        );
      }
      if (direction === 'audio-ko') {
        return (
          <>
            <span className="type-caption">오디오 → 의미 (듣고 뜻을 떠올려 보세요)</span>
            <Button
              variant="primary"
              onClick={(e) => {
                e.stopPropagation();
                audioEngine.speakSnippet(card.expr, 0.95);
              }}
            >
              🔊 표현 다시 듣기
            </Button>
          </>
        );
      }
      return (
        <>
          <span className="type-caption">영 → 한 (탭하여 뜻 확인)</span>
          <h2 className="type-display">{card.expr}</h2>
        </>
      );
    };

    return (
      <div className={styles.stack}>
        <div className={styles.rowBetween}>
          <div className={styles.rowWrap}>
            <Badge tone="accent">남은 카드 {sessionQueue.length}장</Badge>
            <MasteryDots box={card.box} />
            {evaluatedCount > 0 && <Badge tone="neutral">평균 {avgSec}초/장</Badge>}
          </div>
          <Button variant="ghost" onClick={() => void finishSession(reviewedMap)}>
            세션 저장 후 종료
          </Button>
        </div>

        <Card
          className={styles.flashcard}
          role="button"
          tabIndex={0}
          aria-label={flipped ? '카드 앞면 보기' : '카드 뒤집어 정답 보기'}
          onClick={() => setFlipped((f) => !f)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.code === 'Space') {
              e.preventDefault();
              setFlipped((f) => !f);
            }
          }}
          onTouchStart={(e) => {
            touchStartXRef.current = e.touches[0]?.clientX ?? null;
          }}
          onTouchEnd={(e) => {
            const startX = touchStartXRef.current;
            const endX = e.changedTouches[0]?.clientX ?? null;
            if (startX !== null && endX !== null && Math.abs(endX - startX) > 60 && flipped) {
              void handleGrade(endX > startX ? 'good' : 'again');
            }
            touchStartXRef.current = null;
          }}
        >
          {!flipped ? (
            renderFront()
          ) : (
            <>
              <span className="type-caption">정답 및 예문</span>
              <h2 className="type-display">{card.expr}</h2>
              <strong style={{ fontSize: 18 }}>{card.meaningKo}</strong>
              {card.nuanceKo && <p className={styles.mutedText}>{card.nuanceKo}</p>}
              <p className="type-script-en" style={{ margin: 0 }}>
                &ldquo;{card.example}&rdquo;
              </p>
              <Button
                variant="secondary"
                onClick={(e) => {
                  e.stopPropagation();
                  audioEngine.speakSnippet(`${card.expr}. ${card.example}`, 0.95);
                }}
              >
                🔊 표현·예문 듣기
              </Button>
            </>
          )}
        </Card>

        {/* 4 Self-Assessment Buttons (Spec F5 & F6) */}
        {flipped ? (
          <div className={styles.gradeBar} role="group" aria-label="자기 평가">
            <button
              type="button"
              className={styles.gradeBtn}
              onClick={() => void handleGrade('again')}
            >
              <span style={{ color: 'var(--danger-text)' }}>다시</span>
              <span className={styles.gradeSub}>오늘 재등장</span>
            </button>
            <button
              type="button"
              className={styles.gradeBtn}
              onClick={() => void handleGrade('hard')}
            >
              <span style={{ color: 'var(--warn-text)' }}>어려움</span>
              <span className={styles.gradeSub}>{preview.hard}일 후</span>
            </button>
            <button
              type="button"
              className={styles.gradeBtn}
              onClick={() => void handleGrade('good')}
            >
              <span style={{ color: 'var(--accent)' }}>보통</span>
              <span className={styles.gradeSub}>{preview.good}일 후</span>
            </button>
            <button
              type="button"
              className={styles.gradeBtn}
              onClick={() => void handleGrade('easy')}
            >
              <span style={{ color: 'var(--success-text)' }}>쉬움</span>
              <span className={styles.gradeSub}>{preview.easy}일 후</span>
            </button>
          </div>
        ) : (
          <Button variant="primary" fullWidth onClick={() => setFlipped(true)}>
            정답 확인하기 (탭 또는 Enter)
          </Button>
        )}
      </div>
    );
  }

  // Flashcard Setup / Filter Dashboard
  return (
    <div className={styles.stack}>
      <div className={styles.rowBetween}>
        <div>
          <span className="type-caption">간격반복(SRS) 플래시카드</span>
          <h1 className="type-display">암기 모드</h1>
        </div>
        <Badge tone="accent">일 상한 {DAILY_REVIEW_LIMIT}개</Badge>
      </div>

      <Card>
        <div className={styles.stack}>
          <div className={styles.rowBetween}>
            <div>
              <h2 className="type-title">
                복습 대기 카드 {filteredPool.dueCards.length}개
              </h2>
              <p className={styles.mutedText} style={{ fontSize: 13 }}>
                오답 횟수 많은 순 → 오래된 복습일 순으로 자동 정렬됩니다.
                {filteredPool.overflowCount > 0 &&
                  ` (오늘 상한 초과 ${filteredPool.overflowCount}개는 내일로 이월)`}
              </p>
            </div>
            <Button
              variant="primary"
              disabled={filteredPool.dueCards.length === 0}
              onClick={startSession}
            >
              암기 시작하기
            </Button>
          </div>

          <div className={styles.rowWrap}>
            <label>
              <span className="type-caption" style={{ display: 'block', marginBottom: 4 }}>
                필터
              </span>
              <select
                className={styles.select}
                value={filterMode}
                onChange={(e) => setFilterMode(e.target.value as CardFilter)}
              >
                <option value="due">오늘 복습 대상</option>
                <option value="lapsed">오답 이력만</option>
                <option value="unmastered">미암기만</option>
                <option value="all">전체 카드</option>
              </select>
            </label>

            <label>
              <span className="type-caption" style={{ display: 'block', marginBottom: 4 }}>
                과정
              </span>
              <select
                className={styles.select}
                value={courseFilter}
                onChange={(e) => setCourseFilter(e.target.value as 'all' | Course)}
              >
                <option value="all">전체 트랙</option>
                <option value="gwiteu">Listening</option>
                <option value="ipteu">Speaking</option>
              </select>
            </label>

            <label>
              <span className="type-caption" style={{ display: 'block', marginBottom: 4 }}>
                방향
              </span>
              <select
                className={styles.select}
                value={direction}
                onChange={(e) => setDirection(e.target.value as DirectionMode)}
              >
                <option value="en-ko">영 → 한</option>
                <option value="ko-en">한 → 영</option>
                <option value="audio-ko">오디오 → 의미</option>
              </select>
            </label>

            <label>
              <span className="type-caption" style={{ display: 'block', marginBottom: 4 }}>
                세션 단위
              </span>
              <select
                className={styles.select}
                value={sessionSize}
                onChange={(e) => setSessionSize(Number(e.target.value) as SessionSize)}
              >
                <option value={10}>10장</option>
                <option value={20}>20장</option>
                <option value={999}>전체</option>
              </select>
            </label>

            {allTags.length > 0 && (
              <label>
                <span className="type-caption" style={{ display: 'block', marginBottom: 4 }}>
                  태그
                </span>
                <select
                  className={styles.select}
                  value={tagFilter}
                  onChange={(e) => setTagFilter(e.target.value)}
                >
                  <option value="all">전체 태그</option>
                  {allTags.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </label>
            )}
          </div>
        </div>
      </Card>
    </div>
  );
};
