import React, { useMemo } from 'react';
import { getKstParts, parseKstDateKey } from '@routine/core';
import { IconChevronLeft, IconChevronRight } from '@routine/ui';
import { useActiveContent } from '../hooks/useActiveContent';
import { useRoutineStore } from '../store/useRoutineStore';
import styles from './DateEpisodeNavigator.module.css';

const DOW_KO = ['일', '월', '화', '수', '목', '금', '토'] as const;

export const DateEpisodeNavigator: React.FC<{ showCourseToggle?: boolean }> = ({
  showCourseToggle = true,
}) => {
  const { course, content, courseHistory } = useActiveContent();
  const progress = useRoutineStore((s) => s.progress);
  const setCourse = useRoutineStore((s) => s.setCourse);
  const setSelectedDate = useRoutineStore((s) => s.setSelectedDate);

  // Ascending chronological order for natural calendar browsing
  const episodesAsc = useMemo(
    () => [...courseHistory].sort((a, b) => a.date.localeCompare(b.date)),
    [courseHistory],
  );

  const years = useMemo(
    () => Array.from(new Set(episodesAsc.map((e) => e.date.slice(0, 4)))),
    [episodesAsc],
  );

  const activeDate = content?.date ?? episodesAsc[episodesAsc.length - 1]?.date ?? '20261130';
  const activeYear = activeDate.slice(0, 4);
  const activeMonth = activeDate.slice(4, 6);

  const monthsForYear = useMemo(
    () =>
      Array.from(
        new Set(
          episodesAsc.filter((e) => e.date.startsWith(activeYear)).map((e) => e.date.slice(4, 6)),
        ),
      ),
    [activeYear, episodesAsc],
  );

  const monthEpisodes = useMemo(
    () => episodesAsc.filter((e) => e.date.startsWith(`${activeYear}${activeMonth}`)),
    [activeMonth, activeYear, episodesAsc],
  );

  const completedDates = useMemo(
    () => new Set(progress.filter((p) => p.course === course && p.completed).map((p) => p.date)),
    [course, progress],
  );

  const currentIdx = episodesAsc.findIndex((e) => e.date === activeDate);
  const prevEp = currentIdx > 0 ? episodesAsc[currentIdx - 1] : null;
  const nextEp =
    currentIdx >= 0 && currentIdx < episodesAsc.length - 1 ? episodesAsc[currentIdx + 1] : null;

  return (
    <section className={styles.navWrap} aria-label="연/월/일 회차 탐색">
      <div className={styles.topBar}>
        {showCourseToggle && (
          <div className={styles.courseTabs} role="tablist" aria-label="학습 프로그램 전환">
            <button
              type="button"
              role="tab"
              aria-selected={course === 'ipteu'}
              className={`${styles.coursePill} ${course === 'ipteu' ? styles.coursePillSpeak : ''}`}
              onClick={() => void setCourse('ipteu')}
            >
              입트영 · 말하기
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={course === 'gwiteu'}
              className={`${styles.coursePill} ${course === 'gwiteu' ? styles.coursePillListen : ''}`}
              onClick={() => void setCourse('gwiteu')}
            >
              귀트영 · 청취
            </button>
          </div>
        )}

        <div className={styles.dateControls}>
          <select
            className={styles.miniSelect}
            value={activeYear}
            aria-label="연도 선택"
            onChange={(e) => {
              const target = episodesAsc.find((ep) => ep.date.startsWith(e.target.value));
              if (target) setSelectedDate(target.date);
            }}
          >
            {years.map((y) => (
              <option key={y} value={y}>
                {y}년
              </option>
            ))}
          </select>

          <select
            className={styles.miniSelect}
            value={activeMonth}
            aria-label="월 선택"
            onChange={(e) => {
              const target = episodesAsc.find((ep) =>
                ep.date.startsWith(`${activeYear}${e.target.value}`),
              );
              if (target) setSelectedDate(target.date);
            }}
          >
            {monthsForYear.map((m) => (
              <option key={m} value={m}>
                {Number(m)}월
              </option>
            ))}
          </select>

          <select
            className={styles.miniSelect}
            value={activeDate}
            aria-label="일 선택"
            onChange={(e) => setSelectedDate(e.target.value)}
          >
            {monthEpisodes.map((ep) => (
              <option key={ep.id} value={ep.date}>
                {Number(ep.date.slice(6, 8))}일 (Day {ep.dayNo})
              </option>
            ))}
          </select>

          <button
            type="button"
            className={styles.arrowBtn}
            disabled={!prevEp}
            onClick={() => prevEp && setSelectedDate(prevEp.date)}
            aria-label="이전 날짜 회차"
          >
            <IconChevronLeft size={16} />
          </button>
          <button
            type="button"
            className={styles.arrowBtn}
            disabled={!nextEp}
            onClick={() => nextEp && setSelectedDate(nextEp.date)}
            aria-label="다음 날짜 회차"
          >
            <IconChevronRight size={16} />
          </button>
        </div>
      </div>

      {/* Scrollable Day Strip */}
      <div className={styles.dayStrip} role="listbox" aria-label="날짜별 회차 선택">
        {monthEpisodes.map((ep) => {
          const isSelected = ep.date === activeDate;
          const isDone = completedDates.has(ep.date);
          const dow = DOW_KO[getKstParts(parseKstDateKey(ep.date)).dayOfWeek] ?? '';
          const dayNum = ep.date.slice(6, 8);
          return (
            <button
              key={ep.id}
              type="button"
              role="option"
              aria-selected={isSelected}
              title={`Day ${ep.dayNo} · ${ep.titleKo}`}
              className={`${styles.dayPill} ${
                isSelected
                  ? course === 'gwiteu'
                    ? styles.dayPillActiveListen
                    : styles.dayPillActive
                  : ''
              }`}
              onClick={() => setSelectedDate(ep.date)}
            >
              <span className={styles.dayNum}>{dayNum}</span>
              <span className={styles.daySub}>
                {dow}
                {isDone && <span className={styles.doneDot} aria-label="완료됨" />}
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
};
