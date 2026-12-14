import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ARCHIVE_TOPICS,
  ERROR_TAG_LABELS_KO,
  normalizeEnglish,
  type ArchiveItemType,
  type Course,
  type ErrorTag,
  type MistakeRecord,
  type SrsCard,
} from '@routine/core';
import { Badge, Button, Card, EmptyState, FeedbackBanner, MasteryDots } from '@routine/ui';
import { audioEngine } from '../services/audioEngine';
import { useRoutineStore } from '../store/useRoutineStore';
import styles from './Pages.module.css';

type VaultTab = 'expressions' | 'mistakes';
type ViewMode = 'topic' | 'alpha' | 'list';

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');

const ITEM_TYPE_LABELS: Record<ArchiveItemType, string> = {
  word: '단어',
  idiom: '숙어',
  expression: '표현',
  pattern: '패턴',
};

function formatStudyDate(yyyymmdd: string): string {
  if (!/^\d{8}$/.test(yyyymmdd)) return yyyymmdd;
  return `${yyyymmdd.slice(0, 4)}.${yyyymmdd.slice(4, 6)}.${yyyymmdd.slice(6, 8)}`;
}

function getAlphaBucket(expr: string): string {
  const m = expr.trim().match(/[A-Za-z]/);
  return m ? m[0].toUpperCase() : '#';
}

export const VaultPage: React.FC = () => {
  const navigate = useNavigate();
  const cards = useRoutineStore((s) => s.cards);
  const mistakes = useRoutineStore((s) => s.mistakes);
  const activeCourse = useRoutineStore((s) => s.profile.course);
  const setCourse = useRoutineStore((s) => s.setCourse);
  const setSelectedDate = useRoutineStore((s) => s.setSelectedDate);
  const recordMistakeRetry = useRoutineStore((s) => s.recordMistakeRetry);
  const addCustomArchiveCard = useRoutineStore((s) => s.addCustomArchiveCard);
  const updateCardMeta = useRoutineStore((s) => s.updateCardMeta);
  const deleteCard = useRoutineStore((s) => s.deleteCard);
  const showToast = useRoutineStore((s) => s.showToast);

  const [tab, setTab] = useState<VaultTab>('expressions');
  const [viewMode, setViewMode] = useState<ViewMode>('topic');
  const [search, setSearch] = useState('');
  const [courseFilter, setCourseFilter] = useState<'all' | Course>('all');
  const [topicFilter, setTopicFilter] = useState<string>('all');
  const [alphaFilter, setAlphaFilter] = useState<string>('all');
  const [typeFilter, setTypeFilter] = useState<'all' | ArchiveItemType>('all');
  const [errorTagFilter, setErrorTagFilter] = useState<'all' | ErrorTag>('all');
  const [showAddForm, setShowAddForm] = useState(false);
  const [editingCardId, setEditingCardId] = useState<string | null>(null);

  // Add custom expression form state
  const [newExpr, setNewExpr] = useState('');
  const [newMeaning, setNewMeaning] = useState('');
  const [newExample, setNewExample] = useState('');
  const [newType, setNewType] = useState<ArchiveItemType>('expression');
  const [newTopic, setNewTopic] = useState<string>(ARCHIVE_TOPICS[0]);
  const [newCourse, setNewCourse] = useState<Course>(activeCourse);

  const [retestQueue, setRetestQueue] = useState<MistakeRecord[] | null>(null);
  const [retestAnswer, setRetestAnswer] = useState('');
  const [retestFeedback, setRetestFeedback] = useState<{ correct: boolean; expected: string } | null>(
    null,
  );
  const [tagDrafts, setTagDrafts] = useState<Record<string, string>>({});

  // Base list filtered by course + search + type (used to compute live topic & A-Z counts)
  const baseCards = useMemo(() => {
    const q = search.trim().toLowerCase();
    return cards.filter((c) => {
      if (courseFilter !== 'all' && c.course !== courseFilter) return false;
      const cardType = c.itemType || 'expression';
      if (typeFilter !== 'all' && cardType !== typeFilter) return false;
      if (!q) return true;
      const cardTopic = c.topic || '일상·루틴';
      return (
        c.expr.toLowerCase().includes(q) ||
        c.meaningKo.toLowerCase().includes(q) ||
        cardTopic.toLowerCase().includes(q) ||
        c.sourceDate.includes(q.replace(/[.-]/g, '')) ||
        c.tags.some((t) => t.toLowerCase().includes(q))
      );
    });
  }, [cards, courseFilter, search, typeFilter]);

  const topicCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const t of ARCHIVE_TOPICS) map.set(t, 0);
    for (const c of baseCards) {
      const topic = c.topic || '일상·루틴';
      map.set(topic, (map.get(topic) ?? 0) + 1);
    }
    return map;
  }, [baseCards]);

  const alphaCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const c of baseCards) {
      const letter = getAlphaBucket(c.expr);
      map.set(letter, (map.get(letter) ?? 0) + 1);
    }
    return map;
  }, [baseCards]);

  const filteredCards = useMemo(() => {
    return baseCards.filter((c) => {
      if (viewMode === 'topic' && topicFilter !== 'all' && (c.topic || '일상·루틴') !== topicFilter) {
        return false;
      }
      if (viewMode === 'alpha' && alphaFilter !== 'all' && getAlphaBucket(c.expr) !== alphaFilter) {
        return false;
      }
      return true;
    });
  }, [alphaFilter, baseCards, topicFilter, viewMode]);

  const groupedByTopic = useMemo(() => {
    const groups = new Map<string, SrsCard[]>();
    for (const c of filteredCards) {
      const topic = c.topic || '일상·루틴';
      const list = groups.get(topic) ?? [];
      list.push(c);
      groups.set(topic, list);
    }
    return Array.from(groups.entries());
  }, [filteredCards]);

  const groupedByAlpha = useMemo(() => {
    const sorted = [...filteredCards].sort((a, b) =>
      a.expr.localeCompare(b.expr, 'en', { sensitivity: 'base' }),
    );
    const groups = new Map<string, SrsCard[]>();
    for (const c of sorted) {
      const letter = getAlphaBucket(c.expr);
      const list = groups.get(letter) ?? [];
      list.push(c);
      groups.set(letter, list);
    }
    return Array.from(groups.entries()).sort(([a], [b]) => {
      if (a === '#') return 1;
      if (b === '#') return -1;
      return a.localeCompare(b);
    });
  }, [filteredCards]);

  const sortedRecentCards = useMemo(
    () => [...filteredCards].sort((a, b) => b.createdAt - a.createdAt),
    [filteredCards],
  );

  const unresolvedMistakes = useMemo(
    () =>
      mistakes.filter((m) => {
        if (m.resolved) return false;
        if (errorTagFilter !== 'all' && m.errorTag !== errorTagFilter) return false;
        return true;
      }),
    [errorTagFilter, mistakes],
  );

  const handleOpenSourceEpisode = async (card: SrsCard) => {
    if (card.course !== activeCourse) {
      await setCourse(card.course);
    }
    setSelectedDate(card.sourceDate);
    navigate('/');
  };

  const handleExportCsv = () => {
    const header = ['주제', '유형', '표현', '뜻', '예문', '트랙', '학습일', '숙달도(Box)', '태그'];
    const rows = cards.map((c) => [
      csvEscape(c.topic || '일상·루틴'),
      csvEscape(ITEM_TYPE_LABELS[c.itemType || 'expression']),
      csvEscape(c.expr),
      csvEscape(c.meaningKo),
      csvEscape(c.example),
      c.course === 'ipteu' ? 'Speaking' : 'Listening',
      formatStudyDate(c.sourceDate),
      String(c.box),
      csvEscape(c.tags.join(';')),
    ]);
    const csv = '\uFEFF' + [header.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `english-daily-archive-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('표현 아카이브를 CSV로 내보냈습니다.');
  };

  const handleAddCustom = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newExpr.trim() || !newMeaning.trim()) {
      showToast('표현과 뜻을 모두 입력해 주세요.');
      return;
    }
    await addCustomArchiveCard({
      expr: newExpr.trim(),
      meaningKo: newMeaning.trim(),
      example: newExample.trim() || newExpr.trim(),
      itemType: newType,
      topic: newTopic,
      course: newCourse,
      tags: [],
    });
    setNewExpr('');
    setNewMeaning('');
    setNewExample('');
    setShowAddForm(false);
  };

  const handleStartRetest = () => {
    if (unresolvedMistakes.length === 0) return;
    setRetestQueue([...unresolvedMistakes]);
    setRetestAnswer('');
    setRetestFeedback(null);
  };

  const handleRetestSubmit = async () => {
    if (!retestQueue || retestQueue.length === 0) return;
    const target = retestQueue[0]!;
    const normExpected = normalizeEnglish(target.correctAnswer);
    const correct =
      retestAnswer.trim().toLowerCase() === target.correctAnswer.trim().toLowerCase() ||
      (normExpected.length > 0 && normalizeEnglish(retestAnswer) === normExpected);

    await recordMistakeRetry(target.id, correct);
    setRetestFeedback({ correct, expected: target.correctAnswer });
  };

  const handleNextRetest = () => {
    if (!retestQueue) return;
    const rest = retestQueue.slice(1);
    setRetestQueue(rest.length > 0 ? rest : null);
    setRetestAnswer('');
    setRetestFeedback(null);
  };

  const renderCardItem = (card: SrsCard) => {
    const isEditing = editingCardId === card.id;
    const isListeningCard = card.course === 'gwiteu';

    return (
      <Card key={card.id}>
        <div className={styles.stack} style={{ gap: 10 }}>
          {/* Row 1: Expression + Mastery + Compact Actions */}
          <div className={styles.rowBetween}>
            <div className={styles.rowWrap}>
              <strong className="type-script-en">{card.expr}</strong>
              <MasteryDots box={card.box} />
            </div>
            <div className={styles.rowWrap} style={{ gap: 4 }}>
              <Button
                variant="ghost"
                onClick={() => audioEngine.speakSnippet(card.expr)}
                aria-label={`${card.expr} 듣기`}
              >
                🔊
              </Button>
              <Button
                variant={isEditing ? 'secondary' : 'ghost'}
                onClick={() => setEditingCardId(isEditing ? null : card.id)}
                aria-expanded={isEditing}
              >
                {isEditing ? '완료' : '편집'}
              </Button>
              <Button
                variant="ghost"
                onClick={() => void deleteCard(card.id)}
                aria-label={`${card.expr} 삭제`}
              >
                삭제
              </Button>
            </div>
          </div>

          {/* Row 2: Meaning + Example */}
          <div>
            <div style={{ fontWeight: 600, fontSize: 15 }}>{card.meaningKo}</div>
            {card.example && card.example !== card.expr && (
              <p className={styles.mutedText} style={{ fontSize: 13, marginTop: 3 }}>
                {card.example}
              </p>
            )}
          </div>

          {/* Row 3: Concise Info Tag Strip (Listening/Speaking · Study Date · Topic · Type · Custom Tags) */}
          <div className={styles.rowWrap} style={{ gap: 6 }}>
            <Badge tone={isListeningCard ? 'success' : 'accent'}>
              {isListeningCard ? 'Listening' : 'Speaking'}
            </Badge>
            <button
              type="button"
              className={styles.dateTagBtn}
              title="이 회차 학습 화면으로 이동"
              onClick={() => void handleOpenSourceEpisode(card)}
            >
              {formatStudyDate(card.sourceDate)}
            </button>
            <Badge tone="neutral">{card.topic || '일상·루틴'}</Badge>
            <Badge tone="neutral">{ITEM_TYPE_LABELS[card.itemType || 'expression']}</Badge>
            {card.tags.map((t) => (
              <Badge key={t} tone="neutral">
                #{t}
                {isEditing && (
                  <button
                    type="button"
                    style={{
                      border: 'none',
                      background: 'none',
                      padding: '0 0 0 4px',
                      color: 'inherit',
                    }}
                    aria-label={`${t} 태그 제거`}
                    onClick={() =>
                      void updateCardMeta(card.id, { tags: card.tags.filter((x) => x !== t) })
                    }
                  >
                    ×
                  </button>
                )}
              </Badge>
            ))}
          </div>

          {/* Optional Compact Inline Metadata Editor (Opens only when '편집' is tapped) */}
          {isEditing && (
            <div
              className={styles.rowWrap}
              style={{
                paddingTop: 10,
                borderTop: '1px solid var(--line)',
              }}
            >
              <select
                className={styles.select}
                style={{ minHeight: 38, fontSize: 12 }}
                value={card.topic || '일상·루틴'}
                aria-label={`${card.expr} 주제 변경`}
                onChange={(e) => void updateCardMeta(card.id, { topic: e.target.value })}
              >
                {ARCHIVE_TOPICS.map((t) => (
                  <option key={t} value={t}>
                    주제: {t}
                  </option>
                ))}
              </select>

              <select
                className={styles.select}
                style={{ minHeight: 38, fontSize: 12 }}
                value={card.itemType || 'expression'}
                aria-label={`${card.expr} 유형 변경`}
                onChange={(e) =>
                  void updateCardMeta(card.id, { itemType: e.target.value as ArchiveItemType })
                }
              >
                {(Object.keys(ITEM_TYPE_LABELS) as ArchiveItemType[]).map((tp) => (
                  <option key={tp} value={tp}>
                    유형: {ITEM_TYPE_LABELS[tp]}
                  </option>
                ))}
              </select>

              {card.tags.length < 10 && (
                <form
                  style={{ display: 'inline-flex', gap: 6 }}
                  onSubmit={(e) => {
                    e.preventDefault();
                    const val = (tagDrafts[card.id] ?? '').trim();
                    if (!val) return;
                    void updateCardMeta(card.id, { tags: [...card.tags, val] });
                    setTagDrafts((prev) => ({ ...prev, [card.id]: '' }));
                  }}
                >
                  <input
                    type="text"
                    className={styles.input}
                    style={{ width: 120, minHeight: 38, padding: '4px 10px', fontSize: 12 }}
                    value={tagDrafts[card.id] ?? ''}
                    onChange={(e) =>
                      setTagDrafts((prev) => ({ ...prev, [card.id]: e.target.value }))
                    }
                    placeholder="+ 태그 입력"
                    aria-label={`${card.expr} 태그 추가`}
                  />
                </form>
              )}
            </div>
          )}
        </div>
      </Card>
    );
  };

  return (
    <div className={styles.stack}>
      <div className={styles.rowBetween}>
        <div>
          <span className="type-caption">아카이브 · 복습</span>
          <h1 className="type-display">표현함 &amp; 오답노트</h1>
        </div>
        <div className={styles.rowWrap}>
          <Button
            variant={tab === 'expressions' ? 'primary' : 'secondary'}
            onClick={() => setTab('expressions')}
          >
            표현함 ({cards.length})
          </Button>
          <Button
            variant={tab === 'mistakes' ? 'primary' : 'secondary'}
            onClick={() => setTab('mistakes')}
          >
            오답노트 ({mistakes.filter((m) => !m.resolved).length})
          </Button>
        </div>
      </div>

      {/* Tab 1: Clean Expression Archive (Topic / A-Z / List) */}
      {tab === 'expressions' && (
        <div className={styles.stack}>
          {/* Compact Search + View Mode + Track Filter Bar */}
          <Card>
            <div className={styles.stack} style={{ gap: 12 }}>
              <div className={styles.rowBetween}>
                <input
                  type="search"
                  className={styles.input}
                  style={{ maxWidth: 280 }}
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="표현·뜻·주제·날짜(202405) 검색..."
                  aria-label="표현함 검색"
                />
                <div className={styles.rowWrap}>
                  <Button variant="primary" onClick={() => setShowAddForm((v) => !v)}>
                    {showAddForm ? '닫기' : '+ 직접 추가'}
                  </Button>
                  <Button variant="secondary" onClick={handleExportCsv}>
                    CSV
                  </Button>
                </div>
              </div>

              <div className={styles.rowBetween}>
                {/* View Mode Switcher: 주제별 | A–Z | 리스트 */}
                <div className={styles.rowWrap} role="tablist" aria-label="보기 방식">
                  {(
                    [
                      ['topic', '주제별'],
                      ['alpha', 'A–Z'],
                      ['list', '최근순'],
                    ] as Array<[ViewMode, string]>
                  ).map(([mode, label]) => (
                    <Button
                      key={mode}
                      variant={viewMode === mode ? 'primary' : 'secondary'}
                      onClick={() => setViewMode(mode)}
                    >
                      {label}
                    </Button>
                  ))}
                </div>

                {/* Track & Type Compact Filter */}
                <div className={styles.rowWrap}>
                  <select
                    className={styles.select}
                    style={{ minHeight: 40, fontSize: 13 }}
                    value={courseFilter}
                    aria-label="학습 트랙 필터"
                    onChange={(e) => setCourseFilter(e.target.value as 'all' | Course)}
                  >
                    <option value="all">전체 트랙</option>
                    <option value="gwiteu">Listening</option>
                    <option value="ipteu">Speaking</option>
                  </select>
                  <select
                    className={styles.select}
                    style={{ minHeight: 40, fontSize: 13 }}
                    value={typeFilter}
                    aria-label="표현 유형 필터"
                    onChange={(e) => setTypeFilter(e.target.value as 'all' | ArchiveItemType)}
                  >
                    <option value="all">전체 유형</option>
                    {(Object.keys(ITEM_TYPE_LABELS) as ArchiveItemType[]).map((tp) => (
                      <option key={tp} value={tp}>
                        {ITEM_TYPE_LABELS[tp]}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Contextual Sub-Filter: Topic Strip OR A-Z Strip */}
              {viewMode === 'topic' && (
                <div className={styles.topicFolderGrid} role="tablist" aria-label="주제별 필터">
                  <button
                    type="button"
                    role="tab"
                    aria-selected={topicFilter === 'all'}
                    className={`${styles.topicChip} ${topicFilter === 'all' ? styles.topicChipActive : ''}`}
                    onClick={() => setTopicFilter('all')}
                  >
                    전체 ({baseCards.length})
                  </button>
                  {ARCHIVE_TOPICS.map((topic) => (
                    <button
                      key={topic}
                      type="button"
                      role="tab"
                      aria-selected={topicFilter === topic}
                      className={`${styles.topicChip} ${topicFilter === topic ? styles.topicChipActive : ''}`}
                      onClick={() => setTopicFilter(topic)}
                    >
                      {topic} ({topicCounts.get(topic) ?? 0})
                    </button>
                  ))}
                </div>
              )}

              {viewMode === 'alpha' && (
                <div className={styles.alphaStrip} role="tablist" aria-label="알파벳별 필터">
                  <button
                    type="button"
                    role="tab"
                    aria-selected={alphaFilter === 'all'}
                    className={`${styles.alphaBtn} ${alphaFilter === 'all' ? styles.alphaBtnActive : ''}`}
                    onClick={() => setAlphaFilter('all')}
                  >
                    전체
                  </button>
                  {[...ALPHABET, '#'].map((letter) => {
                    const count = alphaCounts.get(letter) ?? 0;
                    const isEmpty = count === 0;
                    const isActive = alphaFilter === letter;
                    return (
                      <button
                        key={letter}
                        type="button"
                        role="tab"
                        disabled={isEmpty}
                        aria-selected={isActive}
                        title={`${letter}: ${count}개`}
                        className={`${styles.alphaBtn} ${isEmpty ? styles.alphaBtnEmpty : ''} ${
                          isActive ? styles.alphaBtnActive : ''
                        }`}
                        onClick={() => !isEmpty && setAlphaFilter(letter)}
                      >
                        {letter}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </Card>

          {/* Direct Custom Expression Archiving Form */}
          {showAddForm && (
            <Card>
              <form className={styles.stack} onSubmit={(e) => void handleAddCustom(e)}>
                <span className="type-caption">새 단어 · 숙어 · 주요 표현 직접 추가</span>
                <div className={styles.rowWrap}>
                  <select
                    className={styles.select}
                    value={newTopic}
                    onChange={(e) => setNewTopic(e.target.value)}
                    aria-label="주제 선택"
                  >
                    {ARCHIVE_TOPICS.map((t) => (
                      <option key={t} value={t}>
                        주제: {t}
                      </option>
                    ))}
                  </select>
                  <select
                    className={styles.select}
                    value={newType}
                    onChange={(e) => setNewType(e.target.value as ArchiveItemType)}
                    aria-label="유형 선택"
                  >
                    {(Object.keys(ITEM_TYPE_LABELS) as ArchiveItemType[]).map((tp) => (
                      <option key={tp} value={tp}>
                        유형: {ITEM_TYPE_LABELS[tp]}
                      </option>
                    ))}
                  </select>
                  <select
                    className={styles.select}
                    value={newCourse}
                    onChange={(e) => setNewCourse(e.target.value as Course)}
                    aria-label="트랙 선택"
                  >
                    <option value="gwiteu">Listening</option>
                    <option value="ipteu">Speaking</option>
                  </select>
                </div>
                <input
                  type="text"
                  className={styles.input}
                  value={newExpr}
                  onChange={(e) => setNewExpr(e.target.value)}
                  placeholder="영어 단어 · 숙어 · 표현 (예: keep the momentum going)"
                  required
                />
                <input
                  type="text"
                  className={styles.input}
                  value={newMeaning}
                  onChange={(e) => setNewMeaning(e.target.value)}
                  placeholder="한국어 뜻 (예: 탄력을 계속 이어가다)"
                  required
                />
                <input
                  type="text"
                  className={styles.input}
                  value={newExample}
                  onChange={(e) => setNewExample(e.target.value)}
                  placeholder="예문 (선택)"
                />
                <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                  <Button type="submit" variant="primary">
                    표현함에 저장
                  </Button>
                </div>
              </form>
            </Card>
          )}

          {/* Render Cards by Selected Mode */}
          {filteredCards.length === 0 ? (
            <EmptyState
              icon="📁"
              title="해당 조건의 표현이 없습니다"
              description="학습 화면에서 표현을 저장하거나 '+ 직접 추가' 버튼으로 나만의 표현함을 채워 보세요."
            />
          ) : viewMode === 'topic' ? (
            groupedByTopic.map(([topic, list]) => (
              <div key={topic} className={styles.stack}>
                <div className={styles.sectionDivider}>
                  {topic} · {list.length}개
                </div>
                {list.map(renderCardItem)}
              </div>
            ))
          ) : viewMode === 'alpha' ? (
            groupedByAlpha.map(([letter, list]) => (
              <div key={letter} className={styles.stack}>
                <div className={styles.sectionDivider}>
                  {letter} · {list.length}개
                </div>
                {list.map(renderCardItem)}
              </div>
            ))
          ) : (
            sortedRecentCards.map(renderCardItem)
          )}
        </div>
      )}

      {/* Tab 2: Mistake Notebook */}
      {tab === 'mistakes' && (
        <div className={styles.stack}>
          <Card>
            <div className={styles.rowBetween}>
              <div className={styles.rowWrap}>
                <select
                  className={styles.select}
                  value={errorTagFilter}
                  onChange={(e) => setErrorTagFilter(e.target.value as 'all' | ErrorTag)}
                  aria-label="오류 유형 필터"
                >
                  <option value="all">전체 오류 유형</option>
                  {(Object.keys(ERROR_TAG_LABELS_KO) as ErrorTag[]).map((tag) => (
                    <option key={tag} value={tag}>
                      {ERROR_TAG_LABELS_KO[tag]}
                    </option>
                  ))}
                </select>
                <span className={styles.mutedText} style={{ fontSize: 13 }}>
                  2회 연속 정답 시 자동 졸업
                </span>
              </div>
              <Button
                variant="primary"
                disabled={unresolvedMistakes.length === 0}
                onClick={handleStartRetest}
              >
                오답만 다시 풀기 ({unresolvedMistakes.length})
              </Button>
            </div>
          </Card>

          {retestQueue && retestQueue[0] && (
            <Card>
              <div className={styles.stack}>
                <div className={styles.rowBetween}>
                  <Badge tone="danger">
                    오답 재시험 ({retestQueue.length}건 남음) ·{' '}
                    {ERROR_TAG_LABELS_KO[retestQueue[0].errorTag]}
                  </Badge>
                  <Button variant="ghost" onClick={() => setRetestQueue(null)}>
                    닫기
                  </Button>
                </div>
                <p className="type-script-en" style={{ margin: 0 }}>
                  {retestQueue[0].prompt}
                </p>
                <input
                  type="text"
                  className={styles.input}
                  value={retestAnswer}
                  onChange={(e) => setRetestAnswer(e.target.value)}
                  placeholder="정답을 다시 입력해 보세요"
                  autoComplete="off"
                />
                {retestFeedback && (
                  <FeedbackBanner
                    tone={retestFeedback.correct ? 'success' : 'danger'}
                    title={retestFeedback.correct ? '정답입니다! (연속 정답 +1)' : '다시 확인해 보세요'}
                  >
                    정답: {retestFeedback.expected}
                  </FeedbackBanner>
                )}
                <div className={styles.rowWrap} style={{ justifyContent: 'flex-end' }}>
                  {!retestFeedback ? (
                    <Button variant="primary" onClick={() => void handleRetestSubmit()}>
                      채점하기
                    </Button>
                  ) : (
                    <Button variant="primary" onClick={handleNextRetest}>
                      다음 오답 →
                    </Button>
                  )}
                </div>
              </div>
            </Card>
          )}

          {unresolvedMistakes.length === 0 ? (
            <EmptyState
              icon="✓"
              title="미해결 오답이 없습니다"
              description="퀴즈에서 재도전까지 틀린 문항은 이곳에 자동 수집되며, 오류 유형별로 집계됩니다."
            />
          ) : (
            unresolvedMistakes.map((m) => (
              <Card key={m.id}>
                <div className={styles.stack}>
                  <div className={styles.rowBetween}>
                    <div className={styles.rowWrap}>
                      <Badge tone="danger">{m.type}</Badge>
                      <Badge tone="warn">{ERROR_TAG_LABELS_KO[m.errorTag]}</Badge>
                      <Badge tone="neutral">{formatStudyDate(m.sourceDate)}</Badge>
                    </div>
                    <Badge tone="accent">연속 정답 {m.consecutiveCorrect}/2</Badge>
                  </div>
                  <strong>{m.prompt}</strong>
                  <div style={{ fontSize: 13 }}>
                    <span style={{ color: 'var(--danger-text)' }}>✕ 내 답: {m.myAnswer}</span>
                    <br />
                    <span style={{ color: 'var(--success-text)' }}>✓ 정답: {m.correctAnswer}</span>
                  </div>
                  <p className={styles.mutedText} style={{ fontSize: 13 }}>
                    {m.explanationKo}
                  </p>
                </div>
              </Card>
            ))
          )}
        </div>
      )}
    </div>
  );
};

function csvEscape(str: string): string {
  const escaped = str.replace(/"/g, '""');
  return `"${escaped}"`;
}
