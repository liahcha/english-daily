import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ERROR_TAG_LABELS_KO,
  computeHeatmapLevel,
  getEffectiveStreakCount,
  getLastNWeeksDatesKST,
  toKstMonthKey,
  type Course,
  type ErrorTag,
} from '@routine/core';
import { Badge, Button, Card } from '@routine/ui';
import { useRoutineStore } from '../store/useRoutineStore';
import styles from './Pages.module.css';

export const RecordsPage: React.FC = () => {
  const navigate = useNavigate();
  const profile = useRoutineStore((s) => s.profile);
  const progress = useRoutineStore((s) => s.progress);
  const cards = useRoutineStore((s) => s.cards);
  const mistakes = useRoutineStore((s) => s.mistakes);
  const offlineQueueCount = useRoutineStore((s) => s.offlineQueueCount);
  const isOnline = useRoutineStore((s) => s.isOnline);
  const applyManualFreeze = useRoutineStore((s) => s.applyManualFreeze);
  const syncNow = useRoutineStore((s) => s.syncNow);
  const setSelectedDate = useRoutineStore((s) => s.setSelectedDate);
  const showToast = useRoutineStore((s) => s.showToast);

  const [courseFilter, setCourseFilter] = useState<'all' | Course>('all');

  const now = useMemo(() => new Date(), []);
  const currentMonth = toKstMonthKey(now);
  const heatmapDates = useMemo(() => getLastNWeeksDatesKST(12, now), [now]);

  const filteredProgress = useMemo(
    () => (courseFilter === 'all' ? progress : progress.filter((p) => p.course === courseFilter)),
    [courseFilter, progress],
  );

  const filteredCards = useMemo(
    () => (courseFilter === 'all' ? cards : cards.filter((c) => c.course === courseFilter)),
    [cards, courseFilter],
  );

  const monthlyStats = useMemo(() => {
    const monthList = filteredProgress.filter((p) =>
      (p.studiedDate ?? p.date).startsWith(currentMonth),
    );
    const studiedDays = new Set(
      monthList.filter((p) => p.completed).map((p) => p.studiedDate ?? p.date),
    ).size;
    const totalCompletedEpisodes = filteredProgress.filter((p) => p.completed).length;
    const totalMinutes = monthList.reduce((acc, p) => acc + p.minutes, 0);
    const quizScore = monthList.reduce((acc, p) => acc + p.quizScore, 0);
    const quizTotal = monthList.reduce((acc, p) => acc + p.quizTotal, 0);
    const accuracy = quizTotal > 0 ? Math.round((quizScore / quizTotal) * 100) : 0;
    const masteredCount = filteredCards.filter((c) => c.state === 'mastered').length;
    return {
      studiedDays,
      totalCompletedEpisodes,
      totalMinutes,
      savedExpressions: filteredCards.length,
      accuracy,
      masteredCount,
    };
  }, [currentMonth, filteredCards, filteredProgress]);

  // Aggregate monthly mistake error tags (Spec F7)
  const errorTagBreakdown = useMemo(() => {
    const counts = new Map<ErrorTag, number>();
    for (const m of mistakes) {
      if (courseFilter !== 'all' && m.course !== courseFilter) continue;
      counts.set(m.errorTag, (counts.get(m.errorTag) ?? 0) + 1);
    }
    return Array.from(counts.entries()).sort((a, b) => b[1] - a[1]);
  }, [courseFilter, mistakes]);

  // Group 84 days into 12 columns of 7 days
  const heatmapColumns = useMemo(() => {
    const cols: string[][] = [];
    for (let w = 0; w < 12; w++) {
      cols.push(heatmapDates.slice(w * 7, w * 7 + 7));
    }
    return cols;
  }, [heatmapDates]);

  const effectiveStreak = getEffectiveStreakCount(profile.streak, now);

  const heatClass = (level: 0 | 1 | 2 | 3 | 4) =>
    level === 4
      ? styles.heat4
      : level === 3
        ? styles.heat3
        : level === 2
          ? styles.heat2
          : level === 1
            ? styles.heat1
            : styles.heat0;

  return (
    <div className={styles.stack}>
      <div className={styles.rowBetween}>
        <div>
          <span className="type-caption">F8 · 학습 기록 &amp; 통계</span>
          <h1 className="type-display">내 학습 기록</h1>
        </div>
        <div className={styles.rowWrap}>
          {(['all', 'ipteu', 'gwiteu'] as const).map((c) => (
            <Button
              key={c}
              variant={courseFilter === c ? 'primary' : 'secondary'}
              onClick={() => setCourseFilter(c)}
            >
              {c === 'all' ? '전체' : c === 'ipteu' ? 'Speaking' : 'Listening'}
            </Button>
          ))}
        </div>
      </div>

      {/* Streak & Monthly Freeze Card */}
      <Card>
        <div className={styles.rowBetween}>
          <div className={styles.rowWrap}>
            <div>
              <span className="type-caption">현재 스트릭</span>
              <div className={styles.statValue}>🔥 {effectiveStreak}일</div>
            </div>
            <div style={{ marginLeft: 16 }}>
              <span className="type-caption">최고 기록</span>
              <div className={styles.statValue}>{profile.streak.best}일</div>
            </div>
            <div style={{ marginLeft: 16 }}>
              <span className="type-caption">이번 달 프리즈</span>
              <div className={styles.statValue}>❄️ {profile.streak.freezeLeft} / 2회</div>
            </div>
          </div>
          <Button
            variant="secondary"
            disabled={profile.streak.freezeLeft <= 0}
            onClick={() => void applyManualFreeze()}
          >
            오늘 스트릭 프리즈 사용
          </Button>
        </div>
      </Card>

      {/* 12-Week Heatmap Calendar (Tap day -> jump to that day's content) */}
      <Card>
        <div className={styles.rowBetween} style={{ marginBottom: 12 }}>
          <span className="type-caption">최근 12주 학습 히트맵 (날짜 탭 → 해당 회차 이동)</span>
          <span style={{ fontSize: 12, color: 'var(--muted)' }}>적음 ■■■■■ 많음</span>
        </div>
        <div className={styles.heatmapGrid} role="grid" aria-label="최근 12주 학습 히트맵">
          {heatmapColumns.map((col, colIdx) => (
            <div key={colIdx} className={styles.heatmapCol} role="row">
              {col.map((dateKey) => {
                const dayRecords = filteredProgress.filter(
                  (p) => (p.studiedDate ?? p.date) === dateKey,
                );
                const level = computeHeatmapLevel(dayRecords);
                const linkedEpisodeDate = dayRecords[0]?.date;
                return (
                  <button
                    key={dateKey}
                    type="button"
                    className={`${styles.heatCell} ${heatClass(level)}`}
                    title={`${dateKey.slice(0, 4)}-${dateKey.slice(4, 6)}-${dateKey.slice(6, 8)} (레벨 ${level})`}
                    aria-label={`${dateKey} 학습 강도 ${level}`}
                    onClick={() => {
                      if (linkedEpisodeDate) {
                        setSelectedDate(linkedEpisodeDate);
                        navigate('/study');
                      }
                    }}
                  />
                );
              })}
            </div>
          ))}
        </div>
      </Card>

      {/* Monthly Summary */}
      <Card>
        <span className="type-caption">월간 요약 ({currentMonth.slice(0, 4)}년 {Number(currentMonth.slice(4))}월)</span>
        <div className={styles.statsGrid} style={{ marginTop: 12 }}>
          <div className={styles.statCard}>
            <span className="type-caption">학습일</span>
            <span className={styles.statValue}>{monthlyStats.studiedDays}일</span>
          </div>
          <div className={styles.statCard}>
            <span className="type-caption">총 학습시간</span>
            <span className={styles.statValue}>{monthlyStats.totalMinutes}분</span>
          </div>
          <div className={styles.statCard}>
            <span className="type-caption">저장 표현</span>
            <span className={styles.statValue}>{monthlyStats.savedExpressions}개</span>
          </div>
          <div className={styles.statCard}>
            <span className="type-caption">퀴즈 정답률</span>
            <span className={styles.statValue}>{monthlyStats.accuracy}%</span>
          </div>
          <div className={styles.statCard}>
            <span className="type-caption">숙달 표현 (Box 4)</span>
            <span className={styles.statValue}>{monthlyStats.masteredCount}개</span>
          </div>
        </div>
      </Card>

      {/* Mistake Tag Breakdown + Vault Shortcut */}
      <Card>
        <div className={styles.rowBetween} style={{ marginBottom: 10 }}>
          <span className="type-caption">오류 유형 누적 분석</span>
          <Button variant="secondary" onClick={() => navigate('/vault')}>
            오답노트·표현함 열기 →
          </Button>
        </div>
        {errorTagBreakdown.length === 0 ? (
          <p className={styles.mutedText}>아직 집계된 오답 유형이 없습니다.</p>
        ) : (
          <div className={styles.rowWrap}>
            {errorTagBreakdown.map(([tag, count]) => (
              <Badge key={tag} tone="warn">
                {ERROR_TAG_LABELS_KO[tag]} {count}건
              </Badge>
            ))}
          </div>
        )}
      </Card>

      {/* Offline Sync Queue Status */}
      <Card subtle>
        <div className={styles.rowBetween}>
          <div>
            <span className="type-caption">클라우드 동기화 상태</span>
            <div style={{ marginTop: 4 }}>
              {isOnline ? '온라인 연결됨' : '오프라인 (로컬 IndexedDB 저장 중)'} · 대기 중 큐{' '}
              <strong>{offlineQueueCount}건</strong>
            </div>
          </div>
          <Button
            variant="secondary"
            disabled={!isOnline}
            onClick={async () => {
              const flushed = await syncNow();
              showToast(
                flushed > 0
                  ? `${flushed}건의 오프라인 학습 기록을 동기화했습니다.`
                  : '모든 기록이 최신 상태입니다.',
              );
            }}
          >
            지금 동기화
          </Button>
        </div>
      </Card>
    </div>
  );
};
