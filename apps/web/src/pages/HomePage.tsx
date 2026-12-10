import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  formatKstKoreanDate,
  getCourseLabel,
  getCurrentWeekDatesKST,
  getDueCards,
  getEffectiveStreakCount,
  isKstWeekend,
  toKstDateKey,
  type ContentStatus,
} from '@routine/core';
import {
  Badge,
  Button,
  Card,
  FeedbackBanner,
  IconFlame,
  IconHeadphones,
  IconMic,
  Skeleton,
} from '@routine/ui';
import { DateEpisodeNavigator } from '../components/DateEpisodeNavigator';
import { useActiveContent } from '../hooks/useActiveContent';
import { useRoutineStore } from '../store/useRoutineStore';
import styles from './Pages.module.css';

const WEEKDAY_LABELS = ['월', '화', '수', '목', '금', '토', '일'] as const;

function formatYmdKo(yyyymmdd: string): string {
  return `${yyyymmdd.slice(0, 4)}.${yyyymmdd.slice(4, 6)}.${yyyymmdd.slice(6, 8)}`;
}

export const HomePage: React.FC = () => {
  const navigate = useNavigate();
  const profile = useRoutineStore((s) => s.profile);
  const contents = useRoutineStore((s) => s.contents);
  const cards = useRoutineStore((s) => s.cards);
  const progress = useRoutineStore((s) => s.progress);
  const setCourse = useRoutineStore((s) => s.setCourse);
  const setSelectedDate = useRoutineStore((s) => s.setSelectedDate);
  const { course, content, courseHistory } = useActiveContent();

  const [statusPreview, setStatusPreview] = useState<ContentStatus | null>(null);

  const now = new Date();
  const todayKey = toKstDateKey(now);
  const week = getCurrentWeekDatesKST(now);
  const weekend = isKstWeekend(now);
  const effectiveStreak = getEffectiveStreakCount(profile.streak, now);
  const dueInfo = getDueCards(cards, now);

  const ipteuCount = contents.filter((c) => c.course === 'ipteu').length;
  const gwiteuCount = contents.filter((c) => c.course === 'gwiteu').length;

  const courseLabel = getCourseLabel(course);
  const displayStatus: ContentStatus = statusPreview ?? content?.status ?? 'collecting';

  const completedDates = new Set(
    progress.filter((p) => p.course === course && p.completed).map((p) => p.date),
  );
  const yesterdayContent = courseHistory.find((c) => c.date !== content?.date);

  const renderStatusBadge = (status: ContentStatus) => {
    switch (status) {
      case 'collecting':
        return <Badge tone="warn">수집 중 · 06:40 공개 예정</Badge>;
      case 'ai_draft':
        return <Badge tone="neutral">AI 초안 — 자동 검수 대기</Badge>;
      case 'verified':
        return (
          <Badge tone="success">
            ✓ AI 강사 검수 완료 {content?.review.verifiedAt ? `(${content.review.verifiedAt})` : ''}
          </Badge>
        );
      case 'no_broadcast':
        return <Badge tone="neutral">방송 휴일</Badge>;
      case 'failed':
        return <Badge tone="danger">✕ 준비 오류</Badge>;
    }
  };

  return (
    <div className={styles.stack}>
      {/* Refined Gradient Hero Header */}
      <section className={styles.heroCard} aria-label="오늘의 학습 요약">
        <div className={styles.heroTop}>
          <div>
            <div className={styles.heroDate}>{formatKstKoreanDate(now)}</div>
            <h1 className={styles.heroTitle}>English Daily</h1>
          </div>
          <div className={styles.heroPills}>
            <span className={styles.heroPill} aria-label={`연속 학습 ${effectiveStreak}일`}>
              <IconFlame size={16} />
              {effectiveStreak}일 연속
            </span>
            <Link to="/flashcards" className={styles.heroPill}>
              오늘 복습 {dueInfo.dueCards.length}개
              {dueInfo.overflowCount > 0 ? ` (+${dueInfo.overflowCount})` : ''}
            </Link>
          </div>
        </div>
        <div style={{ fontSize: 13, opacity: 0.92 }}>
          입트영(말하기·출력)과 귀트영(고급 청취·받아쓰기) 원문 스크립트·노트·퀴즈를 매일 15분으로 완주하세요.
        </div>
      </section>

      {/* Differentiated 2-Program Cards (Difficulty + Purpose + Quiz style clearly visible) */}
      <div className={styles.programSwitch} role="tablist" aria-label="프로그램 선택">
        <button
          type="button"
          role="tab"
          aria-selected={course === 'ipteu'}
          className={`${styles.programCardBtn} ${course === 'ipteu' ? styles.programCardBtnActive : ''}`}
          onClick={() => void setCourse('ipteu')}
        >
          <div className={styles.rowBetween} style={{ width: '100%' }}>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontWeight: 700, fontSize: 15 }}>
              <IconMic size={18} />
              입이 트이는 영어
            </span>
            <Badge tone={course === 'ipteu' ? 'accent' : 'neutral'}>B1–B2 · {ipteuCount}회차</Badge>
          </div>
          <span style={{ fontSize: 12, color: 'var(--muted)' }}>
            주제 에세이 6문장 + 실전 대화 4턴 · 청크 말하기·어순·쉐도잉·작문
          </span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={course === 'gwiteu'}
          className={`${styles.programCardBtn} ${course === 'gwiteu' ? styles.programCardBtnListen : ''}`}
          onClick={() => void setCourse('gwiteu')}
        >
          <div className={styles.rowBetween} style={{ width: '100%' }}>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontWeight: 700, fontSize: 15 }}>
              <IconHeadphones size={18} />
              귀가 트이는 영어
            </span>
            <Badge tone={course === 'gwiteu' ? 'success' : 'neutral'}>B2–C1 · {gwiteuCount}회차</Badge>
          </div>
          <span style={{ fontSize: 12, color: 'var(--muted)' }}>
            확장 청취 원문 8문장 + 연음 IPA · 3단계 블라인드 듣기·빈칸·받아쓰기
          </span>
        </button>
      </div>

      {/* Year/Month/Day Episode Navigator right on Home */}
      <DateEpisodeNavigator showCourseToggle={false} />

      {/* Main Selected Episode Card */}
      <Card>
        <div className={styles.rowBetween} style={{ marginBottom: 12 }}>
          <div className={styles.rowWrap}>
            <Badge tone={course === 'ipteu' ? 'accent' : 'success'}>{courseLabel.name}</Badge>
            {content && (
              <>
                <Badge tone="neutral">
                  {formatYmdKo(content.date)} · Day {content.dayNo}
                </Badge>
                <Badge tone="neutral">{content.topicCategory}</Badge>
              </>
            )}
          </div>
          {renderStatusBadge(displayStatus)}
        </div>

        {displayStatus === 'collecting' && (
          <div className={styles.stack}>
            <h2 className="type-title">오늘 방송 수집 중… 06:40 공개 예정</h2>
            <p className={styles.mutedText}>
              스크립트·학습노트·퀴즈 생성 및 AI 강사 자동 검수를 진행하고 있습니다.
            </p>
            <Skeleton height={24} width="75%" />
            <Skeleton height={18} width="55%" />
            <div className={styles.rowWrap}>
              {yesterdayContent && (
                <Button
                  variant="primary"
                  onClick={() => {
                    setSelectedDate(yesterdayContent.date);
                    navigate('/script');
                  }}
                >
                  이전 회차 복습하기
                </Button>
              )}
              <Button variant="secondary" onClick={() => navigate('/flashcards')}>
                SRS 복습 먼저 하기
              </Button>
            </div>
          </div>
        )}

        {displayStatus === 'no_broadcast' && (
          <div className={styles.stack}>
            <h2 className="type-title">오늘은 방송 휴일입니다</h2>
            <p className={styles.mutedText}>
              루틴이 끊기지 않도록 주말 복습이나 주제별 표현 아카이브를 복습해 보세요.
            </p>
            <Button variant="primary" fullWidth onClick={() => navigate('/weekend')}>
              주말·보충 복습 시작
            </Button>
          </div>
        )}

        {displayStatus === 'failed' && (
          <div className={styles.stack}>
            <FeedbackBanner tone="danger" title="콘텐츠 준비에 문제가 있어요">
              운영 알림이 발송되었습니다. 날짜 선택기에서 다른 회차를 학습하거나 복습 모드로 이어갈 수 있습니다.
            </FeedbackBanner>
            <Button variant="primary" fullWidth onClick={() => navigate('/flashcards')}>
              복습 모드로 전환
            </Button>
          </div>
        )}

        {(displayStatus === 'verified' || displayStatus === 'ai_draft') && content && (
          <div className={styles.stack}>
            <div>
              <h2 className="type-display">{content.title}</h2>
              <p className={styles.mutedText} style={{ marginTop: 4 }}>
                {content.titleKo}
              </p>
            </div>

            {content.note && <p style={{ margin: 0, fontSize: 14 }}>{content.note.summaryKo}</p>}

            <div className={styles.rowWrap}>
              <Badge tone="neutral">원문 {content.script.length}문장</Badge>
              <Badge tone="neutral">핵심표현 {content.note?.keyExpressions.length ?? 0}개</Badge>
              <Badge tone="neutral">
                {course === 'ipteu' ? '말하기 퀴즈 6문항' : '청취 퀴즈 7문항'}
              </Badge>
              {content.ebsUrl && (
                <a
                  href={content.ebsUrl}
                  target="_blank"
                  rel="noreferrer"
                  style={{ fontSize: 12, marginLeft: 'auto' }}
                >
                  EBS 공식 페이지 ↗
                </a>
              )}
            </div>

            {/* Single Primary CTA Principle */}
            <Button
              variant="primary"
              fullWidth
              onClick={() => {
                setSelectedDate(content.date);
                navigate('/script');
              }}
            >
              {course === 'ipteu' ? '말하기 학습 시작' : '청취 학습 시작'}
            </Button>
          </div>
        )}
      </Card>

      {/* Weekly Progress Strip */}
      <Card>
        <div className={styles.rowBetween} style={{ marginBottom: 12 }}>
          <span className="type-caption">이번 주 학습 스트립 ({courseLabel.shortName})</span>
          <Link to={weekend ? '/weekend' : '/vault'} style={{ fontSize: 13, fontWeight: 600 }}>
            {weekend ? '주말 복습 시작 →' : '주제별 표현 아카이브 →'}
          </Link>
        </div>
        <div className={styles.weekStrip} role="list" aria-label="주간 학습 진행">
          {week.dates.map((dateKey, idx) => {
            const isWeekendCol = idx >= 5;
            const isDone = completedDates.has(dateKey);
            const isToday = dateKey === todayKey;
            return (
              <div
                key={dateKey}
                role="listitem"
                className={`${styles.weekDay} ${isToday ? styles.weekDayToday : ''}`}
              >
                <span>{WEEKDAY_LABELS[idx]}</span>
                <span
                  className={`${styles.weekCircle} ${
                    isDone
                      ? styles.weekCircleDone
                      : isWeekendCol
                        ? styles.weekCircleReview
                        : ''
                  }`}
                >
                  {isDone ? '✓' : isWeekendCol ? 'R' : idx + 1}
                </span>
              </div>
            );
          })}
        </div>
      </Card>

      {/* Lightweight Status Preview for QA (QA-CT-02) */}
      <details style={{ fontSize: 12, color: 'var(--muted)' }}>
        <summary style={{ cursor: 'pointer', minHeight: 40, display: 'flex', alignItems: 'center' }}>
          콘텐츠 수집 상태 미리보기 (QA)
        </summary>
        <div className={styles.rowWrap} style={{ marginTop: 8 }}>
          {(
            [
              ['실제 상태', null],
              ['collecting', 'collecting'],
              ['ai_draft', 'ai_draft'],
              ['verified', 'verified'],
              ['no_broadcast', 'no_broadcast'],
              ['failed', 'failed'],
            ] as Array<[string, ContentStatus | null]>
          ).map(([label, val]) => (
            <Button
              key={label}
              variant={statusPreview === val ? 'primary' : 'secondary'}
              onClick={() => setStatusPreview(val)}
            >
              {label}
            </Button>
          ))}
        </div>
      </details>
    </div>
  );
};
