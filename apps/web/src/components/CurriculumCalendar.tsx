import React, { useEffect, useMemo, useState } from 'react';
import { Badge, Button, IconChevronLeft, IconChevronRight } from '@routine/ui';
import type { Course, DailyContent } from '@routine/core';
import styles from './CurriculumCalendar.module.css';

const DOW_LABELS = ['일', '월', '화', '수', '목', '금', '토'] as const;
const ALL_MONTHS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] as const;

export interface CurriculumCalendarProps {
  course: Course;
  episodes: DailyContent[];
  completedDates: Set<string>;
  selectedDateKey: string;
  onSelectDate: (dateKey: string) => void;
  onOpenStudy: (dateKey: string) => void;
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

export const CurriculumCalendar: React.FC<CurriculumCalendarProps> = ({
  course,
  episodes,
  completedDates,
  selectedDateKey,
  onSelectDate,
  onOpenStudy,
}) => {
  const isListening = course === 'gwiteu';
  const [query, setQuery] = useState('');

  const episodeByDate = useMemo(() => {
    const map = new Map<string, DailyContent>();
    for (const ep of episodes) map.set(ep.date, ep);
    return map;
  }, [episodes]);

  // Multi-year grouping (scales seamlessly from 2020 to 2026+)
  const yearsData = useMemo(() => {
    const map = new Map<string, DailyContent[]>();
    for (const ep of episodes) {
      const y = ep.date.slice(0, 4);
      const list = map.get(y) ?? [];
      list.push(ep);
      map.set(y, list);
    }
    return Array.from(map.entries()).sort((a, b) => b[0].localeCompare(a[0]));
  }, [episodes]);

  const monthBuckets = useMemo(() => {
    const map = new Map<string, DailyContent[]>();
    for (const ep of episodes) {
      const ym = ep.date.slice(0, 6);
      const list = map.get(ym) ?? [];
      list.push(ep);
      map.set(ym, list);
    }
    return map;
  }, [episodes]);

  const sortedYms = useMemo(
    () => Array.from(monthBuckets.keys()).sort((a, b) => a.localeCompare(b)),
    [monthBuckets],
  );

  const defaultYm =
    episodeByDate.get(selectedDateKey)?.date.slice(0, 6) ??
    sortedYms[sortedYms.length - 1] ??
    '202606';

  const [activeYm, setActiveYm] = useState<string>(defaultYm);

  useEffect(() => {
    const found = episodeByDate.get(selectedDateKey);
    if (found) setActiveYm(found.date.slice(0, 6));
  }, [episodeByDate, selectedDateKey]);

  const activeYear = activeYm.slice(0, 4);
  const yearNum = Number(activeYear) || 2026;
  const monthNum = Number(activeYm.slice(4, 6)) || 6;

  const calendarCells = useMemo(() => {
    const firstDow = new Date(Date.UTC(yearNum, monthNum - 1, 1)).getUTCDay();
    const daysInMonth = new Date(Date.UTC(yearNum, monthNum, 0)).getUTCDate();
    const cells: Array<{ day: number | null; dateKey: string | null }> = [];
    for (let i = 0; i < firstDow; i++) cells.push({ day: null, dateKey: null });
    for (let d = 1; d <= daysInMonth; d++) {
      cells.push({ day: d, dateKey: `${yearNum}${pad2(monthNum)}${pad2(d)}` });
    }
    return cells;
  }, [monthNum, yearNum]);

  const ymIdx = sortedYms.indexOf(activeYm);
  const prevYm = ymIdx > 0 ? sortedYms[ymIdx - 1] ?? null : null;
  const nextYm = ymIdx >= 0 && ymIdx < sortedYms.length - 1 ? sortedYms[ymIdx + 1] ?? null : null;

  const nextUncompleted = useMemo(
    () => episodes.find((ep) => !completedDates.has(ep.date)) ?? null,
    [completedDates, episodes],
  );

  const searchHits = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    return episodes
      .filter(
        (ep) =>
          ep.title.toLowerCase().includes(q) ||
          ep.titleKo.toLowerCase().includes(q) ||
          ep.topicCategory.toLowerCase().includes(q) ||
          ep.date.includes(q.replace(/[.-]/g, '')),
      )
      .slice(0, 24);
  }, [episodes, query]);

  const selectYear = (yr: string) => {
    const sameMonth = `${yr}${pad2(monthNum)}`;
    if (monthBuckets.has(sameMonth)) {
      setActiveYm(sameMonth);
      return;
    }
    const ymsInYear = sortedYms.filter((ym) => ym.startsWith(yr));
    const pick = ymsInYear[ymsInYear.length - 1];
    if (pick) setActiveYm(pick);
  };

  return (
    <section className={styles.calCard} aria-label="연도·월·일 학습 달력">
      {/* Header: Active Year/Month + Quick Actions */}
      <div className={styles.calHeader}>
        <div>
          <span className="type-caption">
            {isListening ? 'Listening' : 'Speaking'} · 총 {episodes.length}회차
          </span>
          <h2 className={styles.monthTitle}>
            {yearNum}년 {monthNum}월
          </h2>
        </div>

        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
          {nextUncompleted && nextUncompleted.date !== selectedDateKey && (
            <Button
              variant="secondary"
              onClick={() => onOpenStudy(nextUncompleted.date)}
            >
              다음 미완료 ({nextUncompleted.date.slice(2, 4)}.{nextUncompleted.date.slice(4, 6)}.
              {nextUncompleted.date.slice(6, 8)})
            </Button>
          )}
          <Button
            variant="secondary"
            disabled={!prevYm}
            onClick={() => prevYm && setActiveYm(prevYm)}
            aria-label="이전 달"
          >
            <IconChevronLeft size={16} />
          </Button>
          <Button
            variant="secondary"
            disabled={!nextYm}
            onClick={() => nextYm && setActiveYm(nextYm)}
            aria-label="다음 달"
          >
            <IconChevronRight size={16} />
          </Button>
        </div>
      </div>

      {/* Multi-Year Selector (Scales smoothly from 2020 ~ 2026+) */}
      {yearsData.length > 0 && (
        <div className={styles.yearRow} role="tablist" aria-label="연도 선택">
          {yearsData.map(([yr, list]) => {
            const done = list.filter((e) => completedDates.has(e.date)).length;
            const isActive = yr === activeYear;
            return (
              <button
                key={yr}
                type="button"
                role="tab"
                aria-selected={isActive}
                className={`${styles.yearPill} ${
                  isActive ? (isListening ? styles.yearPillListen : styles.yearPillActive) : ''
                }`}
                onClick={() => selectYear(yr)}
              >
                <span>{yr}년</span>
                <span className={styles.monthCount}>
                  {done}/{list.length}
                </span>
              </button>
            );
          })}
        </div>
      )}

      {/* Quick Search by Title / Topic / Date (YYYYMMDD) */}
      <input
        type="search"
        className={styles.searchInput}
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="날짜(예: 202503), 제목 또는 주제로 빠르게 찾기..."
        aria-label="회차 빠른 검색"
      />

      {query.trim() ? (
        <div className={styles.searchResults}>
          {searchHits.length === 0 ? (
            <div style={{ fontSize: 13, color: 'var(--muted)', padding: '12px 4px' }}>
              일치하는 회차가 없습니다.
            </div>
          ) : (
            searchHits.map((ep) => {
              const isDone = completedDates.has(ep.date);
              return (
                <button
                  key={ep.id}
                  type="button"
                  className={styles.searchRow}
                  onClick={() => {
                    onSelectDate(ep.date);
                    onOpenStudy(ep.date);
                    setQuery('');
                  }}
                >
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: 11, color: 'var(--muted)', fontWeight: 600 }}>
                      {ep.date.slice(0, 4)}.{ep.date.slice(4, 6)}.{ep.date.slice(6, 8)} ·{' '}
                      {ep.topicCategory}
                    </div>
                    <div
                      style={{
                        fontSize: 13,
                        fontWeight: 700,
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                      }}
                    >
                      {ep.titleKo}
                    </div>
                  </div>
                  <Badge tone={isDone ? 'success' : 'neutral'}>{isDone ? '✓' : '열기'}</Badge>
                </button>
              );
            })
          )}
        </div>
      ) : (
        <>
          {/* 12-Month Grid for Selected Year */}
          <div className={styles.monthTabs} role="tablist" aria-label={`${yearNum}년 월 선택`}>
            {ALL_MONTHS.map((m) => {
              const ym = `${activeYear}${pad2(m)}`;
              const list = monthBuckets.get(ym) ?? [];
              const done = list.filter((e) => completedDates.has(e.date)).length;
              const isActive = ym === activeYm;
              const isEmpty = list.length === 0;
              return (
                <button
                  key={ym}
                  type="button"
                  role="tab"
                  disabled={isEmpty}
                  aria-selected={isActive}
                  className={`${styles.monthTab} ${isEmpty ? styles.monthTabEmpty : ''} ${
                    isActive ? (isListening ? styles.monthTabListen : styles.monthTabActive) : ''
                  }`}
                  onClick={() => !isEmpty && setActiveYm(ym)}
                >
                  <span>{m}월</span>
                  <span className={styles.monthCount}>
                    {isEmpty ? '-' : `${done}/${list.length}`}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Day of Week Row */}
          <div className={styles.dowRow} aria-hidden="true">
            {DOW_LABELS.map((d) => (
              <div key={d}>{d}</div>
            ))}
          </div>

          {/* 7-Column Calendar Grid — 1-Tap Instant Lesson Load */}
          <div className={styles.daysGrid} role="grid" aria-label={`${yearNum}년 ${monthNum}월 달력`}>
            {calendarCells.map((cell, idx) => {
              if (!cell.day || !cell.dateKey) {
                return <div key={`empty_${idx}`} className={styles.dayCell} aria-hidden="true" />;
              }
              const ep = episodeByDate.get(cell.dateKey);
              if (!ep) {
                return (
                  <div key={cell.dateKey} className={styles.dayCell} aria-label={`${cell.day}일 휴강`}>
                    <span className={styles.dayNumber} style={{ opacity: 0.3 }}>
                      {cell.day}
                    </span>
                  </div>
                );
              }

              const isDone = completedDates.has(ep.date);
              const isSelected = ep.date === selectedDateKey;
              const cellClass = [
                styles.dayCell,
                styles.dayCellHasEp,
                isDone && !isSelected ? styles.dayCellDone : '',
                isSelected
                  ? isListening
                    ? styles.dayCellSelectedListen
                    : styles.dayCellSelected
                  : '',
              ]
                .filter(Boolean)
                .join(' ');

              return (
                <button
                  key={ep.date}
                  type="button"
                  className={cellClass}
                  title={`${yearNum}.${pad2(monthNum)}.${pad2(cell.day)} ${ep.titleKo}`}
                  aria-pressed={isSelected}
                  aria-label={`${yearNum}년 ${monthNum}월 ${cell.day}일 ${ep.titleKo} ${isDone ? '완료됨' : '미학습'}`}
                  onClick={() => {
                    onSelectDate(ep.date);
                    onOpenStudy(ep.date);
                  }}
                >
                  <span className={styles.dayNumber}>{cell.day}</span>
                  {isDone ? (
                    <span className={styles.dayMark}>✓</span>
                  ) : (
                    <span
                      className={`${styles.dayDot} ${
                        isSelected
                          ? styles.dayDotInverse
                          : isListening
                            ? styles.dayDotListen
                            : ''
                      }`}
                    />
                  )}
                </button>
              );
            })}
          </div>

          <div className={styles.legend}>
            <div style={{ display: 'inline-flex', gap: 14 }}>
              <span className={styles.legendItem}>
                <span className={`${styles.legendSwatch} ${styles.swatchTodo}`} /> 학습 회차
              </span>
              <span className={styles.legendItem}>
                <span className={`${styles.legendSwatch} ${styles.swatchDone}`} /> 완료
              </span>
            </div>
            <span>날짜를 탭하면 바로 학습이 열립니다</span>
          </div>
        </>
      )}
    </section>
  );
};
