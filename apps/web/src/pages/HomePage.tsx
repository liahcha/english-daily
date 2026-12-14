import React, { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  formatKstKoreanDate,
  getCourseLabel,
  getDueCards,
  getEffectiveStreakCount,
  getKstParts,
  parseKstDateKey,
} from '@routine/core';
import {
  Badge,
  Button,
  Card,
  IconFlame,
  IconHeadphones,
  IconMic,
  Skeleton,
} from '@routine/ui';
import { useActiveContent } from '../hooks/useActiveContent';
import { useRoutineStore } from '../store/useRoutineStore';
import styles from './Pages.module.css';

const DOW_KO = ['일', '월', '화', '수', '목', '금', '토'] as const;

function formatDateDot(yyyymmdd: string): string {
  return `${yyyymmdd.slice(0, 4)}.${yyyymmdd.slice(4, 6)}.${yyyymmdd.slice(6, 8)}`;
}

export const HomePage: React.FC = () => {
  const navigate = useNavigate();
  const profile = useRoutineStore((s) => s.profile);
  const contents = useRoutineStore((s) => s.contents);
  const loadingContents = useRoutineStore((s) => s.loadingContents);
  const cards = useRoutineStore((s) => s.cards);
  const progress = useRoutineStore((s) => s.progress);
  const setCourse = useRoutineStore((s) => s.setCourse);
  const setSelectedDate = useRoutineStore((s) => s.setSelectedDate);
  const refreshContentsFromFirestore = useRoutineStore((s) => s.refreshContentsFromFirestore);
  const { course, content, courseHistory } = useActiveContent();

  const now = useMemo(() => new Date(), []);
  const effectiveStreak = getEffectiveStreakCount(profile.streak, now);
  const dueInfo = getDueCards(cards, now);

  // Chronological order (Jan -> Jun) for natural past-curriculum progression
  const episodesAsc = useMemo(
    () => [...courseHistory].sort((a, b) => a.date.localeCompare(b.date)),
    [courseHistory],
  );

  const completedDates = useMemo(
    () => new Set(progress.filter((p) => p.course === course && p.completed).map((p) => p.date)),
    [course, progress],
  );

  // Group available episodes by YYYYMM (202601 .. 202606)
  const months = useMemo(() => {
    const map = new Map<string, typeof episodesAsc>();
    for (const ep of episodesAsc) {
      const ym = ep.date.slice(0, 6);
      const list = map.get(ym) ?? [];
      list.push(ep);
      map.set(ym, list);
    }
    return Array.from(map.entries()).sort((a, b) => a[0].localeCompare(b[0]));
  }, [episodesAsc]);

  const activeMonthDefault = content?.date.slice(0, 6) ?? months[months.length - 1]?.[0] ?? '202606';
  const [selectedMonth, setSelectedMonth] = useState<string>(activeMonthDefault);

  useEffect(() => {
    if (content?.date) {
      setSelectedMonth(content.date.slice(0, 6));
    }
  }, [content?.date]);

  const monthEpisodes = useMemo(
    () => months.find(([ym]) => ym === selectedMonth)?.[1] ?? episodesAsc,
    [episodesAsc, months, selectedMonth],
  );

  const nextUncompleted = useMemo(
    () => episodesAsc.find((ep) => !completedDates.has(ep.date)) ?? episodesAsc[0] ?? null,
    [completedDates, episodesAsc],
  );

  const ipteuTotal = contents.filter((c) => c.course === 'ipteu').length;
  const gwiteuTotal = contents.filter((c) => c.course === 'gwiteu').length;
  const ipteuDone = progress.filter((p) => p.course === 'ipteu' && p.completed).length;
  const gwiteuDone = progress.filter((p) => p.course === 'gwiteu' && p.completed).length;

  const resumeTarget = content ?? nextUncompleted;
  const courseLabel = getCourseLabel(course);

  const openStudy = (dateKey: string) => {
    setSelectedDate(dateKey);
    navigate('/study');
  };

  return (
    <div className={styles.stack}>
      {/* Clean Hero Header */}
      <section className={styles.heroCard} aria-label="English Daily 학습 현황">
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
              복습 {dueInfo.dueCards.length}개
            </Link>
          </div>
        </div>
        <div style={{ fontSize: 13, opacity: 0.92 }}>
          지난 2026년 1~6월 EBS 교재를 내 속도에 맞춰 이어서 학습하세요. 완료한 날짜와 상관없이 오늘 공부한 기록이 스트릭·히트맵에 쌓입니다.
        </div>
      </section>

      {/* 2-Program Selector (귀트영 vs 입트영 with live progress) */}
      <div className={styles.programSwitch} role="tablist" aria-label="프로그램 선택">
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
            <Badge tone={course === 'gwiteu' ? 'success' : 'neutral'}>
              {gwiteuDone}/{gwiteuTotal}
            </Badge>
          </div>
          <span style={{ fontSize: 12, color: 'var(--muted)' }}>
            B2–C1 청취 · 2026.01~06 PDF 원문 · 체크업(T/F)·이해·받아쓰기
          </span>
        </button>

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
            <Badge tone={course === 'ipteu' ? 'accent' : 'neutral'}>
              {ipteuDone}/{ipteuTotal}
            </Badge>
          </div>
          <span style={{ fontSize: 12, color: 'var(--muted)' }}>
            B1–B2 말하기 · 청크 끊어읽기·어순·쉐도잉 녹음·영작 첨삭
          </span>
        </button>
      </div>

      {/* Focused Resume Study Card (Single Primary CTA) */}
      <Card>
        {loadingContents && !resumeTarget ? (
          <div className={styles.stack}>
            <Skeleton height={22} width="40%" />
            <Skeleton height={28} width="80%" />
            <Skeleton height={44} />
          </div>
        ) : resumeTarget ? (
          <div className={styles.stack}>
            <div className={styles.rowBetween}>
              <div className={styles.rowWrap}>
                <Badge tone={course === 'gwiteu' ? 'success' : 'accent'}>
                  {completedDates.has(resumeTarget.date) ? '✓ 학습 완료 회차' : '이어서 학습하기'}
                </Badge>
                <Badge tone="neutral">
                  {formatDateDot(resumeTarget.date)} · {Number(resumeTarget.date.slice(4, 6))}월 Day{' '}
                  {resumeTarget.dayNo}
                </Badge>
                <Badge tone="neutral">{resumeTarget.topicCategory}</Badge>
              </div>
              {resumeTarget.replayUrl && (
                <a
                  href={resumeTarget.replayUrl}
                  target="_blank"
                  rel="noreferrer"
                  style={{ fontSize: 12, fontWeight: 600 }}
                >
                  🎧 EBS 다시듣기 ↗
                </a>
              )}
            </div>

            <div>
              <h2 className="type-display">{resumeTarget.title}</h2>
              <p className={styles.mutedText} style={{ marginTop: 4 }}>
                {resumeTarget.titleKo}
              </p>
            </div>

            <div className={styles.rowWrap}>
              <Badge tone="neutral">원문 {resumeTarget.script.length}문장</Badge>
              <Badge tone="neutral">
                핵심표현 {resumeTarget.note?.keyExpressions.length ?? 0}개
              </Badge>
              <Badge tone="neutral">퀴즈 {resumeTarget.quiz.length}문항</Badge>
            </div>

            <Button variant="primary" fullWidth onClick={() => openStudy(resumeTarget.date)}>
              이 회차 바로 공부하기 →
            </Button>
          </div>
        ) : (
          <div className={styles.stack}>
            <h2 className="type-title">학습 콘텐츠를 불러오는 중입니다</h2>
            <p className={styles.mutedText}>
              Firestore DB에서 2026년 1~6월 학습 회차를 동기화할 수 있습니다.
            </p>
            <Button variant="primary" onClick={() => void refreshContentsFromFirestore()}>
              Firestore에서 회차 불러오기
            </Button>
          </div>
        )}
      </Card>

      {/* 2026 Jan-Jun Monthly Curriculum Browser (Only dates with actual PDFs) */}
      <Card>
        <div className={styles.rowBetween} style={{ marginBottom: 12 }}>
          <div>
            <span className="type-caption">
              {courseLabel.name} · 2026년 1~6월 커리큘럼 ({episodesAsc.length}회차)
            </span>
            <h3 className="type-title" style={{ marginTop: 2 }}>
              월별 학습일 선택
            </h3>
          </div>
          <Button variant="ghost" onClick={() => void refreshContentsFromFirestore()}>
            ↻ 동기화
          </Button>
        </div>

        {/* 6-Month Pills */}
        {months.length > 0 && (
          <div className={styles.monthPillGrid} role="tablist" aria-label="월 선택">
            {months.map(([ym, eps]) => {
              const done = eps.filter((e) => completedDates.has(e.date)).length;
              const isSelected = ym === selectedMonth;
              return (
                <button
                  key={ym}
                  type="button"
                  role="tab"
                  aria-selected={isSelected}
                  className={`${styles.monthPill} ${isSelected ? styles.monthPillActive : ''}`}
                  onClick={() => setSelectedMonth(ym)}
                >
                  <span>{Number(ym.slice(4, 6))}월</span>
                  <span style={{ fontSize: 11, color: 'var(--muted)' }}>
                    {done}/{eps.length}
                  </span>
                </button>
              );
            })}
          </div>
        )}

        {/* Selected Month Lesson List (1-tap directly into Study Studio) */}
        <div className={styles.lessonList} style={{ marginTop: 14 }}>
          {monthEpisodes.map((ep) => {
            const isSelected = ep.id === resumeTarget?.id;
            const isDone = completedDates.has(ep.date);
            const dow = DOW_KO[getKstParts(parseKstDateKey(ep.date)).dayOfWeek] ?? '';
            return (
              <button
                key={ep.id}
                type="button"
                className={`${styles.lessonRow} ${isSelected ? styles.lessonRowActive : ''}`}
                onClick={() => openStudy(ep.date)}
              >
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontSize: 12, color: 'var(--muted)', fontWeight: 600 }}>
                    {ep.date.slice(4, 6)}.{ep.date.slice(6, 8)} ({dow}) · Day {ep.dayNo} ·{' '}
                    {ep.topicCategory}
                  </div>
                  <div style={{ fontWeight: 700, fontSize: 14, marginTop: 2 }}>{ep.titleKo}</div>
                  <div
                    style={{
                      fontSize: 12,
                      color: 'var(--muted)',
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                    }}
                  >
                    {ep.title}
                  </div>
                </div>
                <Badge tone={isDone ? 'success' : 'neutral'}>{isDone ? '✓ 완료' : '학습 →'}</Badge>
              </button>
            );
          })}
        </div>
      </Card>
    </div>
  );
};
