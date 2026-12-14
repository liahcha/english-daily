import React, { useEffect, useMemo, useState } from 'react';
import { Badge, Button, IconChevronLeft, IconChevronRight } from '@routine/ui';
import type { Course, DailyContent } from '@routine/core';
import styles from './CurriculumCalendar.module.css';

const DOW_LABELS = ['일', '월', '화', '수', '목', '금', '토'] as const;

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

  const episodeByDate = useMemo(() => {
    const map = new Map<string, DailyContent>();
    for (const ep of episodes) map.set(ep.date, ep);
    return map;
  }, [episodes]);

  const months = useMemo(() => {
    const map = new Map<string, DailyContent[]>();
    for (const ep of episodes) {
      const ym = ep.date.slice(0, 6);
      const list = map.get(ym) ?? [];
      list.push(ep);
      map.set(ym, list);
    }
    return Array.from(map.entries()).sort((a, b) => a[0].localeCompare(b[0]));
  }, [episodes]);

  const defaultYm =
    episodeByDate.get(selectedDateKey)?.date.slice(0, 6) ??
    months[months.length - 1]?.[0] ??
    '202606';

  const [activeYm, setActiveYm] = useState<string>(defaultYm);

  useEffect(() => {
    const found = episodeByDate.get(selectedDateKey);
    if (found) setActiveYm(found.date.slice(0, 6));
  }, [episodeByDate, selectedDateKey]);

  const year = Number(activeYm.slice(0, 4)) || 2026;
  const month = Number(activeYm.slice(4, 6)) || 6; // 1..12

  const calendarCells = useMemo(() => {
    const firstDow = new Date(Date.UTC(year, month - 1, 1)).getUTCDay();
    const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
    const cells: Array<{ day: number | null; dateKey: string | null }> = [];
    for (let i = 0; i < firstDow; i++) cells.push({ day: null, dateKey: null });
    for (let d = 1; d <= daysInMonth; d++) {
      cells.push({ day: d, dateKey: `${year}${pad2(month)}${pad2(d)}` });
    }
    return cells;
  }, [month, year]);

  const monthIdx = months.findIndex(([ym]) => ym === activeYm);
  const prevYm = monthIdx > 0 ? months[monthIdx - 1]?.[0] : null;
  const nextYm = monthIdx >= 0 && monthIdx < months.length - 1 ? months[monthIdx + 1]?.[0] : null;

  const selectedEp = episodeByDate.get(selectedDateKey) ?? null;

  return (
    <section className={styles.calCard} aria-label="월별 학습 달력">
      <div className={styles.calHeader}>
        <div>
          <span className="type-caption">
            {isListening ? 'Listening' : 'Speaking'} 학습 달력
          </span>
          <h2 className={styles.monthTitle}>
            {year}년 {month}월
          </h2>
        </div>

        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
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

      {/* 6-Month Quick Tabs */}
      {months.length > 0 && (
        <div className={styles.monthTabs} role="tablist" aria-label="월 선택">
          {months.map(([ym, list]) => {
            const done = list.filter((e) => completedDates.has(e.date)).length;
            const isActive = ym === activeYm;
            return (
              <button
                key={ym}
                type="button"
                role="tab"
                aria-selected={isActive}
                className={`${styles.monthTab} ${
                  isActive ? (isListening ? styles.monthTabListen : styles.monthTabActive) : ''
                }`}
                onClick={() => setActiveYm(ym)}
              >
                <span>{Number(ym.slice(4, 6))}월</span>
                <span className={styles.monthCount}>
                  {done}/{list.length}
                </span>
              </button>
            );
          })}
        </div>
      )}

      {/* Day of Week Row */}
      <div className={styles.dowRow} aria-hidden="true">
        {DOW_LABELS.map((d) => (
          <div key={d}>{d}</div>
        ))}
      </div>

      {/* 7-Column Calendar Grid */}
      <div className={styles.daysGrid} role="grid" aria-label={`${year}년 ${month}월 달력`}>
        {calendarCells.map((cell, idx) => {
          if (!cell.day || !cell.dateKey) {
            return <div key={`empty_${idx}`} className={styles.dayCell} aria-hidden="true" />;
          }
          const ep = episodeByDate.get(cell.dateKey);
          if (!ep) {
            return (
              <div key={cell.dateKey} className={styles.dayCell} aria-label={`${cell.day}일 휴강`}>
                <span className={styles.dayNumber} style={{ opacity: 0.35 }}>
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
              title={`${month}/${cell.day} ${ep.titleKo}`}
              aria-pressed={isSelected}
              aria-label={`${month}월 ${cell.day}일 ${ep.titleKo} ${isDone ? '완료됨' : '미학습'}`}
              onClick={() => onSelectDate(ep.date)}
              onDoubleClick={() => onOpenStudy(ep.date)}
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
        <span className={styles.legendItem}>
          <span className={`${styles.legendSwatch} ${styles.swatchTodo}`} /> 학습 가능 회차
        </span>
        <span className={styles.legendItem}>
          <span className={`${styles.legendSwatch} ${styles.swatchDone}`} /> 완료한 회차
        </span>
      </div>

      {/* Selected Calendar Day Preview & Instant Launch */}
      {selectedEp && (
        <div className={styles.previewBox}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              <Badge tone={isListening ? 'success' : 'accent'}>
                {selectedEp.date.slice(0, 4)}.{selectedEp.date.slice(4, 6)}.
                {selectedEp.date.slice(6, 8)} · Day {selectedEp.dayNo}
              </Badge>
              <Badge tone="neutral">{selectedEp.topicCategory}</Badge>
              {completedDates.has(selectedEp.date) && <Badge tone="success">✓ 완료</Badge>}
            </div>
            {selectedEp.replayUrl && (
              <a
                href={selectedEp.replayUrl}
                target="_blank"
                rel="noreferrer"
                style={{ fontSize: 12, fontWeight: 600 }}
              >
                🎧 원음 다시듣기 ↗
              </a>
            )}
          </div>

          <div>
            <strong style={{ fontSize: 16 }}>{selectedEp.title}</strong>
            <div style={{ fontSize: 13, color: 'var(--muted)', marginTop: 2 }}>
              {selectedEp.titleKo}
            </div>
          </div>

          <Button variant="primary" fullWidth onClick={() => onOpenStudy(selectedEp.date)}>
            {completedDates.has(selectedEp.date) ? '이 날짜 다시 복습하기 →' : '이 날짜 학습 시작하기 →'}
          </Button>
        </div>
      )}
    </section>
  );
};
