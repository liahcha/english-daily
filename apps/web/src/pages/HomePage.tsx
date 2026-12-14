import React, { useMemo, useState } from 'react';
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
  IconCalendar,
  IconFlame,
  IconHeadphones,
  IconMic,
  Skeleton,
} from '@routine/ui';
import { CurriculumCalendar } from '../components/CurriculumCalendar';
import { useActiveContent } from '../hooks/useActiveContent';
import { useAudioSnapshot } from '../hooks/useAudioSnapshot';
import { audioEngine } from '../services/audioEngine';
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
  const snap = useAudioSnapshot();

  const [viewMode, setViewMode] = useState<'calendar' | 'list'>('calendar');
  const [listMonth, setListMonth] = useState<string>('202606');

  const now = useMemo(() => new Date(), []);
  const effectiveStreak = getEffectiveStreakCount(profile.streak, now);
  const dueInfo = getDueCards(cards, now);

  const episodesAsc = useMemo(
    () => [...courseHistory].sort((a, b) => a.date.localeCompare(b.date)),
    [courseHistory],
  );

  const completedDates = useMemo(
    () => new Set(progress.filter((p) => p.course === course && p.completed).map((p) => p.date)),
    [course, progress],
  );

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

  const monthEpisodes = useMemo(
    () => months.find(([ym]) => ym === listMonth)?.[1] ?? episodesAsc,
    [episodesAsc, listMonth, months],
  );

  const nextUncompleted = useMemo(
    () => episodesAsc.find((ep) => !completedDates.has(ep.date)) ?? episodesAsc[0] ?? null,
    [completedDates, episodesAsc],
  );

  const speakingTotal = contents.filter((c) => c.course === 'ipteu').length;
  const listeningTotal = contents.filter((c) => c.course === 'gwiteu').length;
  const speakingDone = progress.filter((p) => p.course === 'ipteu' && p.completed).length;
  const listeningDone = progress.filter((p) => p.course === 'gwiteu' && p.completed).length;

  const resumeTarget = content ?? nextUncompleted;
  const courseLabel = getCourseLabel(course);
  const isListening = course === 'gwiteu';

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
          2026년 1~6월 Listening · Speaking 커리큘럼을 달력에서 골라 원하는 속도로 학습하세요. 완료한 날짜와 관계없이 오늘 공부한 기록이 스트릭과 히트맵에 누적됩니다.
        </div>
      </section>

      {/* Compact Listening vs Speaking Progress Summary (Synced with Fixed Nav Switcher) */}
      <div className={styles.programSwitch} role="tablist" aria-label="트랙 진행 현황">
        <button
          type="button"
          role="tab"
          aria-selected={isListening}
          className={`${styles.programCardBtn} ${isListening ? styles.programCardBtnListen : ''}`}
          onClick={() => void setCourse('gwiteu')}
        >
          <div className={styles.rowBetween} style={{ width: '100%' }}>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontWeight: 700, fontSize: 15 }}>
              <IconHeadphones size={18} />
              Listening
            </span>
            <Badge tone={isListening ? 'success' : 'neutral'}>
              {listeningDone}/{listeningTotal}
            </Badge>
          </div>
          <span style={{ fontSize: 12, color: 'var(--muted)' }}>
            B2–C1 청취 집중 · T/F 체크업 · Part 1~3 원문 · 이해 &amp; 받아쓰기
          </span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={!isListening}
          className={`${styles.programCardBtn} ${!isListening ? styles.programCardBtnActive : ''}`}
          onClick={() => void setCourse('ipteu')}
        >
          <div className={styles.rowBetween} style={{ width: '100%' }}>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontWeight: 700, fontSize: 15 }}>
              <IconMic size={18} />
              Speaking
            </span>
            <Badge tone={!isListening ? 'accent' : 'neutral'}>
              {speakingDone}/{speakingTotal}
            </Badge>
          </div>
          <span style={{ fontSize: 12, color: 'var(--muted)' }}>
            B1–B2 발화 집중 · 에세이 · 패턴 연습 · 실전 대화 · 쉐도잉 &amp; 영작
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
                <Badge tone={isListening ? 'success' : 'accent'}>
                  {completedDates.has(resumeTarget.date) ? '✓ 학습 완료 회차' : '이어서 학습하기'}
                </Badge>
                <Badge tone="neutral">
                  {formatDateDot(resumeTarget.date)} · {Number(resumeTarget.date.slice(4, 6))}월 Day{' '}
                  {resumeTarget.dayNo}
                </Badge>
                <Badge tone="neutral">{resumeTarget.topicCategory}</Badge>
              </div>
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

            <div className={styles.rowWrap}>
              <Button variant="primary" onClick={() => openStudy(resumeTarget.date)}>
                이 회차 바로 공부하기 →
              </Button>
              <Button
                variant="secondary"
                onClick={() => {
                  if (snap.isPlaying && snap.contentId === resumeTarget.id) {
                    audioEngine.pause();
                  } else {
                    audioEngine.playAllFromStart(resumeTarget);
                  }
                }}
              >
                {snap.isPlaying && snap.contentId === resumeTarget.id
                  ? `❚❚ 전체 듣기 중지 (${snap.activeLineIdx + 1}/${resumeTarget.script.length})`
                  : '▶ 오늘의 전체 듣기'}
              </Button>
            </div>
          </div>
        ) : (
          <div className={styles.stack}>
            <h2 className="type-title">학습 콘텐츠를 불러오는 중입니다</h2>
            <p className={styles.mutedText}>
              Firestore DB에서 2026년 1~6월 학습 회차를 동기화할 수 있습니다.
            </p>
            <Button variant="primary" onClick={() => void refreshContentsFromFirestore()}>
              DB에서 회차 불러오기
            </Button>
          </div>
        )}
      </Card>

      {/* View Switcher & Sync Bar */}
      <div className={styles.rowBetween}>
        <div className={styles.rowWrap}>
          <Button
            variant={viewMode === 'calendar' ? 'primary' : 'secondary'}
            onClick={() => setViewMode('calendar')}
          >
            <IconCalendar size={15} />
            달력 보기
          </Button>
          <Button
            variant={viewMode === 'list' ? 'primary' : 'secondary'}
            onClick={() => {
              if (resumeTarget) setListMonth(resumeTarget.date.slice(0, 6));
              setViewMode('list');
            }}
          >
            ☰ 목록 보기
          </Button>
        </div>
        <Button variant="ghost" onClick={() => void refreshContentsFromFirestore()}>
          ↻ DB 동기화
        </Button>
      </div>

      {/* Primary 7-Column Calendar View */}
      {viewMode === 'calendar' ? (
        <CurriculumCalendar
          course={course}
          episodes={episodesAsc}
          completedDates={completedDates}
          selectedDateKey={resumeTarget?.date ?? ''}
          onSelectDate={(dateKey) => setSelectedDate(dateKey)}
          onOpenStudy={openStudy}
        />
      ) : (
        <Card>
          <div className={styles.rowBetween} style={{ marginBottom: 12 }}>
            <div>
              <span className="type-caption">
                {courseLabel.name} · 2026년 1~6월 전체 목록 ({episodesAsc.length}회차)
              </span>
              <h3 className="type-title" style={{ marginTop: 2 }}>
                월별 회차 목록
              </h3>
            </div>
          </div>

          {months.length > 0 && (
            <div className={styles.monthPillGrid} role="tablist" aria-label="월 선택">
              {months.map(([ym, eps]) => {
                const done = eps.filter((e) => completedDates.has(e.date)).length;
                const isSelected = ym === listMonth;
                return (
                  <button
                    key={ym}
                    type="button"
                    role="tab"
                    aria-selected={isSelected}
                    className={`${styles.monthPill} ${isSelected ? styles.monthPillActive : ''}`}
                    onClick={() => setListMonth(ym)}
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
      )}
    </div>
  );
};
