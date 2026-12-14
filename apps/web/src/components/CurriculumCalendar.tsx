import React, { useEffect, useMemo, useState } from 'react';
import { Badge, Button, IconChevronLeft, IconChevronRight } from '@routine/ui';
import type { Course, DailyContent } from '@routine/core';
import styles from './CurriculumCalendar.module.css';

const DOW_LABELS = ['일', '월', '화', '수', '목', '금', '토'] as const;
const ALL_MONTHS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] as const;
const KNOWN_YEARS = ['2026', '2025', '2024', '2023', '2022', '2021', '2020'] as const;

type DayStatusFilter = 'all' | 'todo' | 'done';

export interface CurriculumCalendarProps {
  course: Course;
  episodes: DailyContent[];
  completedDates: Set<string>;
  selectedDateKey: string;
  onSelectDate: (dateKey: string) => void;
  onOpenStudy: (dateKey: string) => void;
  onRequestYear?: (year: string) => void;
  loadingYear?: string | null;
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
  onRequestYear,
  loadingYear,
}) => {
  const isListening = course === 'gwiteu';
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<DayStatusFilter>('all');

  const episodeByDate = useMemo(() => {
    const map = new Map<string, DailyContent>();
    for (const ep of episodes) map.set(ep.date, ep);
    return map;
  }, [episodes]);

  const yearsMap = useMemo(() => {
    const map = new Map<string, DailyContent[]>();
    for (const y of KNOWN_YEARS) map.set(y, []);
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

  // Ensure if activeYear finishes loading and activeYm has no episodes, snap to a valid month in that year
  useEffect(() => {
    const curList = monthBuckets.get(activeYm);
    if (curList && curList.length > 0) return;
    const ymsInYear = sortedYms.filter((ym) => ym.startsWith(activeYear));
    const fallback = ymsInYear[ymsInYear.length - 1];
    if (fallback && fallback !== activeYm) {
      setActiveYm(fallback);
    }
  }, [activeYear, activeYm, monthBuckets, sortedYms]);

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
    const digits = q.replace(/[.-]/g, '');
    return episodes
      .filter((ep) => {
        if (statusFilter === 'done' && !completedDates.has(ep.date)) return false;
        if (statusFilter === 'todo' && completedDates.has(ep.date)) return false;
        return (
          ep.title.toLowerCase().includes(q) ||
          ep.titleKo.toLowerCase().includes(q) ||
          ep.topicCategory.toLowerCase().includes(q) ||
          (digits.length >= 2 && ep.date.includes(digits))
        );
      })
      .slice(0, 30);
  }, [completedDates, episodes, query, statusFilter]);

  const selectYear = (yr: string) => {
    onRequestYear?.(yr);
    const sameMonth = `${yr}${pad2(monthNum)}`;
    if (monthBuckets.has(sameMonth)) {
      setActiveYm(sameMonth);
      return;
    }
    const ymsInYear = sortedYms.filter((ym) => ym.startsWith(yr));
    const pick = ymsInYear[ymsInYear.length - 1] ?? `${yr}${pad2(monthNum)}`;
    setActiveYm(pick);
  };

  const activeMonthEpisodes = monthBuckets.get(activeYm) ?? [];
  const activeMonthDone = activeMonthEpisodes.filter((e) => completedDates.has(e.date)).length;

  return (
    <section className={styles.calCard} aria-label="2020-2026 연도별 학습 달력">
      {/* Header: Active Year/Month Summary + Quick Navigation */}
      <div className={styles.calHeader}>
        <div>
          <span className="type-caption">
            {isListening ? 'Listening' : 'Speaking'} · {yearNum}년 {monthNum}월 ({activeMonthDone}/
            {activeMonthEpisodes.length} 완료)
          </span>
          <h2 className={styles.monthTitle}>
            {yearNum}년 {monthNum}월
          </h2>
        </div>

        <div className={styles.headerControls}>
          {nextUncompleted && nextUncompleted.date !== selectedDateKey && (
            <Button variant="secondary" onClick={() => onOpenStudy(nextUncompleted.date)}>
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

      {/* 7-Year Overview Grid (2026 ~ 2020) with Mini Progress Bars */}
      <div className={styles.yearGrid} role="tablist" aria-label="연도 선택">
        {yearsMap.map(([yr, list]) => {
          const done = list.filter((e) => completedDates.has(e.date)).length;
          const pct = list.length > 0 ? Math.round((done / list.length) * 100) : 0;
          const isActive = yr === activeYear;
          return (
            <button
              key={yr}
              type="button"
              role="tab"
              aria-selected={isActive}
              className={`${styles.yearCard} ${
                isActive ? (isListening ? styles.yearCardListen : styles.yearCardActive) : ''
              }`}
              onClick={() => selectYear(yr)}
            >
              <span className={styles.yearLabel}>{yr}</span>
              <span className={styles.yearStat}>
                {list.length > 0 ? `${done}/${list.length}` : '불러오기'}
              </span>
              <div className={styles.yearBarTrack}>
                <div
                  className={`${styles.yearBarFill} ${isActive ? styles.yearBarFillInverse : ''}`}
                  style={{ width: `${pct}%` }}
                />
              </div>
            </button>
          );
        })}
      </div>

      {/* Search + Status Filter Toolbar */}
      <div className={styles.toolbarRow}>
        <input
          type="search"
          className={styles.searchInput}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="7년 전체 검색 (예: 202105, AI, 여행, 커피)..."
          aria-label="전체 회차 검색"
        />
        <div className={styles.filterGroup} role="tablist" aria-label="완료 상태 필터">
          {(
            [
              ['all', '전체'],
              ['todo', '미완료'],
              ['done', '완료'],
            ] as Array<[DayStatusFilter, string]>
          ).map(([val, label]) => (
            <button
              key={val}
              type="button"
              role="tab"
              aria-selected={statusFilter === val}
              className={`${styles.filterBtn} ${statusFilter === val ? styles.filterBtnActive : ''}`}
              onClick={() => setStatusFilter(val)}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {query.trim() ? (
        <div className={styles.searchResults}>
          {searchHits.length === 0 ? (
            <div className={styles.loadingNote}>일치하는 회차가 없습니다.</div>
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
      ) : loadingYear === activeYear && activeMonthEpisodes.length === 0 ? (
        <div className={styles.loadingNote}>
          {activeYear}년 회차를 DB에서 불러오는 중입니다…
        </div>
      ) : (
        <>
          {/* 12-Month Matrix for Active Year */}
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
                    {isEmpty ? '·' : `${done}/${list.length}`}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Day of Week Row (Weekends subtly dimmed for weekday clarity) */}
          <div className={styles.dowRow} aria-hidden="true">
            {DOW_LABELS.map((d, idx) => (
              <div key={d} className={idx === 0 || idx === 6 ? styles.dowWeekend : ''}>
                {d}
              </div>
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
                    <span className={styles.dayNumber} style={{ opacity: 0.25 }}>
                      {cell.day}
                    </span>
                  </div>
                );
              }

              const isDone = completedDates.has(ep.date);
              const isSelected = ep.date === selectedDateKey;
              const dimmedByFilter =
                (statusFilter === 'done' && !isDone) || (statusFilter === 'todo' && isDone);

              const cellClass = [
                styles.dayCell,
                styles.dayCellHasEp,
                dimmedByFilter ? styles.dayCellDimmed : '',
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
                <span
                  className={`${styles.legendSwatch} ${isListening ? styles.swatchTodoListen : styles.swatchTodo}`}
                />{' '}
                학습 회차
              </span>
              <span className={styles.legendItem}>
                <span className={`${styles.legendSwatch} ${styles.swatchDone}`} /> 완료
              </span>
            </div>
            <span>총 {episodes.length}회차 로드됨 · 날짜 탭 시 즉시 열림</span>
          </div>
        </>
      )}
    </section>
  );
};
