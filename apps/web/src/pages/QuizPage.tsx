import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  gradeQuizItem,
  inferErrorTag,
  type MistakeRecord,
  type QuizGradeResult,
  type QuizItem,
} from '@routine/core';
import { Badge, Button, Card, EmptyState, FeedbackBanner } from '@routine/ui';
import { DateEpisodeNavigator } from '../components/DateEpisodeNavigator';
import { localDb } from '../db/localDb';
import { useActiveContent } from '../hooks/useActiveContent';
import { audioEngine } from '../services/audioEngine';
import { requestWritingGrade } from '../services/writingProxy';
import { useRoutineStore } from '../store/useRoutineStore';
import styles from './Pages.module.css';

interface BrowserSpeechRecognition {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  start: () => void;
  stop: () => void;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
}

interface ChipToken {
  uid: string;
  word: string;
}

const TYPE_LABEL: Record<QuizItem['type'], string> = {
  Q1: 'Q1 의미 선택',
  Q2: 'Q2 역방향 선택',
  Q3: 'Q3 빈칸 채우기',
  Q4: 'Q4 어순 배열',
  Q5: 'Q5 받아쓰기',
  Q6: 'Q6 말하기 체크',
  Q7: 'Q7 문장 작문',
};

export const QuizPage: React.FC<{ embedded?: boolean }> = ({ embedded = false }) => {
  const navigate = useNavigate();
  const { content } = useActiveContent();
  const addMistake = useRoutineStore((s) => s.addMistake);
  const recordStudyActivity = useRoutineStore((s) => s.recordStudyActivity);
  const saveWritingRecord = useRoutineStore((s) => s.saveWritingRecord);
  const showToast = useRoutineStore((s) => s.showToast);

  const items = useMemo(() => content?.quiz ?? [], [content]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [textAnswer, setTextAnswer] = useState('');
  const [selectedOption, setSelectedOption] = useState('');
  const [chosenChips, setChosenChips] = useState<ChipToken[]>([]);
  const [dragChipUid, setDragChipUid] = useState<string | null>(null);
  const [retriedIds, setRetriedIds] = useState<Record<string, boolean>>({});
  const [results, setResults] = useState<Record<string, boolean>>({});
  const [grade, setGrade] = useState<QuizGradeResult | null>(null);
  const [awaitingRetry, setAwaitingRetry] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [proxyWarning, setProxyWarning] = useState<string | null>(null);
  const [isRecording, setIsRecording] = useState(false);
  const [micDenied, setMicDenied] = useState(false);
  const [finished, setFinished] = useState(false);

  const speechRecRef = useRef<BrowserSpeechRecognition | null>(null);

  // Restore saved quiz draft on re-entry (QA-QZ-08)
  useEffect(() => {
    if (!content) return;
    setFinished(false);
    setGrade(null);
    setAwaitingRetry(false);
    void localDb.quizDrafts.get(content.id).then((draft) => {
      if (draft && draft.currentIndex < items.length) {
        setCurrentIndex(draft.currentIndex);
        setResults(draft.results);
        const rMap: Record<string, boolean> = {};
        for (const id of draft.retriedIds) rMap[id] = true;
        setRetriedIds(rMap);
      } else {
        setCurrentIndex(0);
        setResults({});
        setRetriedIds({});
      }
    });
  }, [content, items.length]);

  const currentItem = items[currentIndex] ?? null;

  // Build uniquely keyed chips for Q4 so duplicate words are handled accurately (QA-QZ-03)
  const bankChips: ChipToken[] = useMemo(() => {
    if (!currentItem || currentItem.type !== 'Q4') return [];
    const tokens =
      currentItem.tokens ?? currentItem.answer.replace(/[.!?]+$/, '').split(/\s+/).reverse();
    return tokens.map((word, idx) => ({ uid: `${currentItem.id}_tok_${idx}`, word }));
  }, [currentItem]);

  const remainingBankChips = useMemo(() => {
    const used = new Set(chosenChips.map((c) => c.uid));
    return bankChips.filter((c) => !used.has(c.uid));
  }, [bankChips, chosenChips]);

  const persistDraft = useCallback(
    async (nextIdx: number, nextResults: Record<string, boolean>, nextRetried: Record<string, boolean>) => {
      if (!content) return;
      await localDb.quizDrafts.put({
        contentId: content.id,
        currentIndex: nextIdx,
        answers: {},
        retriedIds: Object.keys(nextRetried).filter((k) => nextRetried[k]),
        results: nextResults,
        updatedAt: Date.now(),
      });
    },
    [content],
  );

  const resetItemInputs = () => {
    setTextAnswer('');
    setSelectedOption('');
    setChosenChips([]);
    setGrade(null);
    setAwaitingRetry(false);
    setProxyWarning(null);
    setMicDenied(false);
  };

  const advanceNext = useCallback(async () => {
    if (!content) return;
    if (currentIndex + 1 >= items.length) {
      const score = Object.values(results).filter(Boolean).length;
      setFinished(true);
      await localDb.quizDrafts.delete(content.id);
      await recordStudyActivity({
        course: content.course,
        date: content.date,
        completed: true,
        minutesDelta: 3,
        quizScore: score,
        quizTotal: items.length,
      });
      return;
    }
    const nextIdx = currentIndex + 1;
    setCurrentIndex(nextIdx);
    resetItemInputs();
    await persistDraft(nextIdx, results, retriedIds);
  }, [content, currentIndex, items.length, persistDraft, recordStudyActivity, results, retriedIds]);

  const handleSubmit = useCallback(
    async (overrideOption?: string) => {
      if (!content || !currentItem || submitting) return;

      let userAnswer: string | string[] = '';
      if (currentItem.type === 'Q1' || currentItem.type === 'Q2') {
        userAnswer = overrideOption ?? selectedOption;
      } else if (currentItem.type === 'Q4') {
        userAnswer = chosenChips.map((c) => c.word);
      } else {
        userAnswer = textAnswer;
      }

      const answerStr = Array.isArray(userAnswer) ? userAnswer.join(' ').trim() : userAnswer.trim();
      if (!answerStr) {
        showToast('답을 입력하거나 선택해 주세요.');
        return;
      }

      setSubmitting(true);
      setProxyWarning(null);

      try {
        let outcome: QuizGradeResult;

        if (currentItem.type === 'Q7') {
          const proxyRes = await requestWritingGrade({
            item: currentItem,
            myAnswer: answerStr,
            timeoutMs: 8000,
          });
          if (proxyRes.errorMessage) {
            setProxyWarning(proxyRes.errorMessage);
          }
          outcome = gradeQuizItem(currentItem, answerStr, proxyRes.result);
          await saveWritingRecord({
            id: `${content.id}_${currentItem.id}_${Date.now()}`,
            contentId: content.id,
            prompt: currentItem.prompt,
            myAnswer: answerStr,
            corrected: proxyRes.result.corrected,
            score: proxyRes.result.score,
            feedbackKo: proxyRes.result.feedbackKo,
            betterExample: proxyRes.result.betterExample,
            createdAt: Date.now(),
          });
        } else {
          outcome = gradeQuizItem(currentItem, userAnswer);
        }

        setGrade(outcome);

        // Spec F4 & QA-QZ-07: Wrong -> 1x retry right here -> still wrong -> auto-add to Mistake Notebook
        const alreadyRetried = Boolean(retriedIds[currentItem.id]);
        if (!outcome.correct && !alreadyRetried && currentItem.type !== 'Q7') {
          setAwaitingRetry(true);
          setRetriedIds((prev) => ({ ...prev, [currentItem.id]: true }));
          return;
        }

        setAwaitingRetry(false);
        const nextResults = { ...results, [currentItem.id]: outcome.correct };
        setResults(nextResults);
        await persistDraft(currentIndex, nextResults, retriedIds);

        if (!outcome.correct) {
          const now = Date.now();
          const mistake: MistakeRecord = {
            id: `${content.id}_${currentItem.id}`,
            quizId: currentItem.id,
            type: currentItem.type,
            prompt: currentItem.prompt,
            myAnswer: answerStr,
            correctAnswer: currentItem.answer,
            explanationKo: currentItem.explanationKo,
            errorTag: outcome.errorTag ?? inferErrorTag(currentItem, answerStr),
            contentId: content.id,
            course: content.course,
            sourceDate: content.date,
            createdAt: now,
            updatedAt: now,
            retryCount: 0,
            consecutiveCorrect: 0,
            resolved: false,
          };
          await addMistake(mistake);
        }
      } finally {
        setSubmitting(false);
      }
    },
    [
      addMistake,
      chosenChips,
      content,
      currentIndex,
      currentItem,
      persistDraft,
      results,
      retriedIds,
      saveWritingRecord,
      selectedOption,
      showToast,
      submitting,
      textAnswer,
    ],
  );

  // Spec 1.3: PC Keyboard Shortcuts 1~4 for options, Enter to submit/next
  useEffect(() => {
    if (!currentItem || finished) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inInput = target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA');

      if (!inInput && (currentItem.type === 'Q1' || currentItem.type === 'Q2') && currentItem.options) {
        const num = Number(e.key);
        if (num >= 1 && num <= currentItem.options.length && !grade) {
          const picked = currentItem.options[num - 1];
          if (picked) {
            e.preventDefault();
            setSelectedOption(picked);
          }
        }
      }

      if (e.key === 'Enter' && !(target?.tagName === 'TEXTAREA' && !e.metaKey && !e.ctrlKey)) {
        if (grade && !awaitingRetry) {
          e.preventDefault();
          void advanceNext();
        } else if (!grade && !submitting) {
          e.preventDefault();
          void handleSubmit();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [advanceNext, awaitingRetry, currentItem, finished, grade, handleSubmit, submitting]);

  if (!content || items.length === 0) {
    return (
      <EmptyState
        icon="✓"
        title="오늘의 퀴즈가 아직 준비되지 않았습니다"
        description="방송 콘텐츠가 준비되면 그날 스크립트에서 출제된 5~8문항 퀴즈가 열립니다."
        action={
          <Button variant="primary" onClick={() => navigate('/')}>
            홈으로 돌아가기
          </Button>
        }
      />
    );
  }

  if (finished) {
    const score = Object.values(results).filter(Boolean).length;
    const pct = Math.round((score / items.length) * 100);
    const isPerfect = score === items.length;
    return (
      <Card>
        <div className={styles.ringWrap}>
          <div className={styles.ringCircle} role="img" aria-label={`정답률 ${pct}%`}>
            <span style={{ fontSize: 24 }}>✓</span>
            <span>{pct}%</span>
          </div>
          {isPerfect && <Badge tone="success">🏆 Perfect 배지 획득 · 스트릭 +1</Badge>}
          <h1 className="type-display">오늘의 퀴즈 완료!</h1>
          <p className={styles.mutedText}>
            총 {items.length}문항 중 {score}문항 정답입니다.
            {score < items.length
              ? ' 틀린 문항은 오답노트에 자동 적재되어 주말에 다시 물어봅니다.'
              : ' 오늘 학습 루틴을 완벽하게 마무리했습니다.'}
          </p>
          <div className={styles.rowWrap} style={{ marginTop: 8 }}>
            <Button variant="primary" onClick={() => navigate('/flashcards')}>
              SRS 암기 이어가기
            </Button>
            <Button variant="secondary" onClick={() => navigate('/vault')}>
              오답노트 확인
            </Button>
            <Button
              variant="ghost"
              onClick={() => {
                setFinished(false);
                setCurrentIndex(0);
                setResults({});
                setRetriedIds({});
                resetItemInputs();
              }}
            >
              다시 풀기
            </Button>
          </div>
        </div>
      </Card>
    );
  }

  if (!currentItem) return null;

  const startQ6Listening = () => {
    setMicDenied(false);
    const SpeechRecCtor =
      (window as unknown as { SpeechRecognition?: new () => BrowserSpeechRecognition })
        .SpeechRecognition ??
      (window as unknown as { webkitSpeechRecognition?: new () => BrowserSpeechRecognition })
        .webkitSpeechRecognition;

    if (!SpeechRecCtor) {
      setMicDenied(true);
      return;
    }

    try {
      const rec = new SpeechRecCtor();
      rec.lang = 'en-US';
      rec.interimResults = false;
      rec.maxAlternatives = 1;
      rec.onresult = (evt) => {
        const transcript = evt.results[0]?.[0]?.transcript ?? '';
        setTextAnswer(transcript);
        setIsRecording(false);
      };
      rec.onerror = () => {
        setMicDenied(true);
        setIsRecording(false);
      };
      speechRecRef.current = rec;
      setIsRecording(true);
      rec.start();
    } catch {
      setMicDenied(true);
      setIsRecording(false);
    }
  };

  const playQuestionAudio = () => {
    audioEngine.speakSnippet(currentItem.answer, 0.95);
  };

  return (
    <div className={styles.stack}>
      {!embedded && <DateEpisodeNavigator />}
      <div className={styles.rowBetween}>
        <div>
          <span className="type-caption">
            {content.course === 'ipteu' ? 'Speaking 말하기·출력 퀴즈' : 'Listening 청취·이해 퀴즈'} (
            {currentIndex + 1} / {items.length})
          </span>
          <h1 className="type-display">{TYPE_LABEL[currentItem.type]}</h1>
        </div>
        <Badge tone={content.course === 'ipteu' ? 'accent' : 'success'}>
          {content.course === 'ipteu' ? 'Speaking B1–B2' : 'Listening B2–C1'}
        </Badge>
      </div>

      {/* Progress Bar */}
      <div
        style={{
          height: 6,
          borderRadius: 999,
          backgroundColor: 'var(--surface-2)',
          overflow: 'hidden',
        }}
        role="progressbar"
        aria-valuenow={currentIndex + 1}
        aria-valuemin={1}
        aria-valuemax={items.length}
      >
        <div
          style={{
            height: '100%',
            width: `${((currentIndex + 1) / items.length) * 100}%`,
            backgroundColor: 'var(--accent)',
          }}
        />
      </div>

      <Card>
        <div className={styles.stack}>
          <div>
            <p className="type-script-en" style={{ margin: 0 }}>
              {currentItem.prompt}
            </p>
            {currentItem.promptKo && (
              <p className="type-script-ko" style={{ margin: '6px 0 0' }}>
                {currentItem.promptKo}
              </p>
            )}
          </div>

          {/* Q1 & Q2: 4-choice options */}
          {(currentItem.type === 'Q1' || currentItem.type === 'Q2') && currentItem.options && (
            <div className={styles.optionGrid} role="radiogroup" aria-label="퀴즈 선지">
              {currentItem.options.map((opt, idx) => {
                const isSelected = selectedOption === opt;
                const showResult = Boolean(grade && !awaitingRetry);
                const isCorrectOpt = opt === currentItem.answer;
                const cls = showResult
                  ? isCorrectOpt
                    ? styles.optionBtnCorrect
                    : isSelected
                      ? styles.optionBtnWrong
                      : ''
                  : isSelected
                    ? styles.optionBtnSelected
                    : '';
                return (
                  <button
                    key={idx}
                    type="button"
                    role="radio"
                    aria-checked={isSelected}
                    className={`${styles.optionBtn} ${cls}`}
                    disabled={showResult}
                    onClick={() => setSelectedOption(opt)}
                  >
                    <Badge tone="neutral">{idx + 1}</Badge>
                    <span>{opt}</span>
                  </button>
                );
              })}
            </div>
          )}

          {/* Q3: Fill in the blank (autoComplete off, ±1 spelling tolerance) */}
          {currentItem.type === 'Q3' && (
            <div className={styles.stack}>
              <Button variant="secondary" onClick={playQuestionAudio}>
                🔊 원문 문장 듣기
              </Button>
              <input
                type="text"
                className={styles.input}
                value={textAnswer}
                onChange={(e) => setTextAnswer(e.target.value)}
                autoComplete="off"
                autoCorrect="off"
                autoCapitalize="none"
                spellCheck={false}
                placeholder="빈칸에 들어갈 영어 단어를 입력하세요"
                aria-label="빈칸 정답 입력"
                disabled={Boolean(grade && !awaitingRetry)}
              />
            </div>
          )}

          {/* Q4: Word Order (Tap + Drag-and-Drop, supports duplicate words) */}
          {currentItem.type === 'Q4' && (
            <div className={styles.stack}>
              <span className="type-caption">조합한 문장 (탭하여 빼기)</span>
              <div
                className={styles.chipBank}
                onDragOver={(e) => e.preventDefault()}
                onDrop={() => {
                  if (!dragChipUid) return;
                  const tok = remainingBankChips.find((c) => c.uid === dragChipUid);
                  if (tok) setChosenChips((prev) => [...prev, tok]);
                  setDragChipUid(null);
                }}
              >
                {chosenChips.length === 0 ? (
                  <span className={styles.mutedText}>아래 단어 칩을 순서대로 탭하거나 끌어다 놓으세요.</span>
                ) : (
                  chosenChips.map((chip) => (
                    <button
                      key={chip.uid}
                      type="button"
                      className={styles.chip}
                      disabled={Boolean(grade && !awaitingRetry)}
                      onClick={() =>
                        setChosenChips((prev) => prev.filter((c) => c.uid !== chip.uid))
                      }
                    >
                      {chip.word}
                    </button>
                  ))
                )}
              </div>

              <span className="type-caption">단어 칩</span>
              <div className={styles.rowWrap}>
                {remainingBankChips.map((chip) => (
                  <button
                    key={chip.uid}
                    type="button"
                    draggable
                    onDragStart={() => setDragChipUid(chip.uid)}
                    className={styles.chip}
                    disabled={Boolean(grade && !awaitingRetry)}
                    onClick={() => setChosenChips((prev) => [...prev, chip])}
                  >
                    {chip.word}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Q5: Dictation */}
          {currentItem.type === 'Q5' && (
            <div className={styles.stack}>
              <div className={styles.rowWrap}>
                <Button variant="primary" onClick={playQuestionAudio}>
                  🔊 문장 듣기 (1.0×)
                </Button>
                <Button
                  variant="secondary"
                  onClick={() => audioEngine.speakSnippet(currentItem.answer, 0.75)}
                >
                  🐢 천천히 듣기 (0.75×)
                </Button>
              </div>
              <textarea
                className={styles.textarea}
                value={textAnswer}
                onChange={(e) => setTextAnswer(e.target.value)}
                autoComplete="off"
                autoCorrect="off"
                spellCheck={false}
                placeholder="들은 영어 문장을 그대로 입력해 보세요..."
                aria-label="받아쓰기 입력"
                disabled={Boolean(grade && !awaitingRetry)}
              />
            </div>
          )}

          {/* Q6: Speaking / Shadowing Check with Graceful Mic Permission Fallback (QA-QZ-05) */}
          {currentItem.type === 'Q6' && (
            <div className={styles.stack}>
              <div className={styles.rowWrap}>
                <Button variant="secondary" onClick={playQuestionAudio}>
                  🔊 원음 듣기
                </Button>
                {isRecording ? (
                  <Button
                    variant="danger"
                    onClick={() => {
                      speechRecRef.current?.stop();
                      setIsRecording(false);
                    }}
                  >
                    ■ 녹음 중지
                  </Button>
                ) : (
                  <Button variant="primary" onClick={startQ6Listening}>
                    🎙 말하기 녹음 시작
                  </Button>
                )}
                <Button
                  variant="ghost"
                  onClick={() => {
                    const nextResults = { ...results, [currentItem.id]: true };
                    setResults(nextResults);
                    showToast('말하기 문항을 건너뛰었습니다.');
                    void advanceNext();
                  }}
                >
                  마이크 없이 건너뛰기 →
                </Button>
              </div>

              {micDenied && (
                <FeedbackBanner tone="warn" title="마이크 또는 음성 인식을 사용할 수 없습니다">
                  아래 입력란에 소리 내어 읽은 문장을 직접 확인하거나 &quot;건너뛰기&quot;로 진행할 수
                  있습니다.
                </FeedbackBanner>
              )}

              <input
                type="text"
                className={styles.input}
                value={textAnswer}
                onChange={(e) => setTextAnswer(e.target.value)}
                placeholder="인식된 발화 텍스트가 여기에 표시됩니다 (직접 수정 가능)"
                aria-label="말하기 인식 텍스트"
              />
            </div>
          )}

          {/* Q7: Korean -> English Writing with Gemini Rubric Proxy */}
          {currentItem.type === 'Q7' && (
            <div className={styles.stack}>
              {currentItem.rubric?.targetExpression && (
                <Badge tone="accent">
                  필수 표현: {currentItem.rubric.targetExpression}
                </Badge>
              )}
              <textarea
                className={styles.textarea}
                value={textAnswer}
                onChange={(e) => setTextAnswer(e.target.value)}
                placeholder="목표 표현을 넣어 영어 문장을 1문장 작성해 보세요..."
                aria-label="영작 답안 입력"
                disabled={Boolean(grade && !awaitingRetry)}
              />
              {proxyWarning && (
                <FeedbackBanner tone="warn" title="AI 채점 안내">
                  {proxyWarning}
                </FeedbackBanner>
              )}
            </div>
          )}

          {/* Feedback Area (Spec F4 & 1.4: Icon + Text always; Q7 shows corrected & feedbackKo BEFORE score) */}
          {grade && (
            <div className={styles.stack}>
              {currentItem.type === 'Q7' && grade.writingResult ? (
                <Card subtle>
                  <div className={styles.stack}>
                    <FeedbackBanner
                      tone={grade.correct ? 'success' : 'warn'}
                      title={grade.correct ? '✓ 자연스러운 작문입니다!' : '! 표현을 조금 다듬어 보세요'}
                    >
                      {grade.writingResult.feedbackKo}
                    </FeedbackBanner>
                    <div>
                      <span className="type-caption">수정 제안 문장 (Corrected)</span>
                      <p className="type-script-en" style={{ margin: '4px 0 0' }}>
                        {grade.writingResult.corrected}
                      </p>
                    </div>
                    <div>
                      <span className="type-caption">더 자연스러운 예시</span>
                      <p style={{ margin: '4px 0 0' }}>{grade.writingResult.betterExample}</p>
                    </div>
                    <div className={styles.rowWrap}>
                      <Badge tone="neutral">루브릭 점수: {grade.writingResult.score}점</Badge>
                      {grade.writingResult.breakdown && (
                        <>
                          <Badge tone="neutral">
                            표현 {grade.writingResult.breakdown.expression}/40
                          </Badge>
                          <Badge tone="neutral">
                            문법 {grade.writingResult.breakdown.grammar}/30
                          </Badge>
                          <Badge tone="neutral">
                            자연스러움 {grade.writingResult.breakdown.naturalness}/20
                          </Badge>
                          <Badge tone="neutral">
                            과제 {grade.writingResult.breakdown.task}/10
                          </Badge>
                        </>
                      )}
                    </div>
                  </div>
                </Card>
              ) : (
                <FeedbackBanner
                  tone={grade.correct ? 'success' : 'danger'}
                  title={
                    grade.correct
                      ? '정답입니다!'
                      : awaitingRetry
                        ? '아쉬워요! 1회 더 재도전할 수 있습니다.'
                        : '오답 — 오답노트에 자동 저장되었습니다.'
                  }
                >
                  {!awaitingRetry && (
                    <div style={{ marginTop: 4 }}>
                      <div>
                        <strong>정답:</strong> {currentItem.answer}
                      </div>
                      <div style={{ color: 'var(--muted)', marginTop: 2 }}>
                        {currentItem.explanationKo}
                      </div>
                    </div>
                  )}
                </FeedbackBanner>
              )}

              {/* Q5 & Q6 Token-level Diff Highlight (QA-QZ-04) */}
              {grade.wordDiff && grade.wordDiff.length > 0 && (
                <div>
                  <span className="type-caption">
                    {currentItem.type === 'Q6' ? '놓친 단어 확인' : '단어 비교 (Diff)'}
                  </span>
                  <div style={{ marginTop: 6, display: 'flex', flexWrap: 'wrap', gap: 5 }}>
                    {grade.wordDiff.map((tok, idx) => (
                      <span
                        key={idx}
                        className={
                          tok.type === 'equal'
                            ? styles.diffEqual
                            : tok.type === 'missing' || tok.type === 'wrong'
                              ? styles.diffMissing
                              : styles.diffExtra
                        }
                      >
                        {tok.type === 'wrong'
                          ? `${tok.actual}→${tok.expected}`
                          : (tok.expected ?? tok.actual)}
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Action Buttons */}
          <div className={styles.rowWrap} style={{ justifyContent: 'flex-end' }}>
            {!grade && (
              <Button variant="primary" disabled={submitting} onClick={() => void handleSubmit()}>
                {submitting ? '채점 중…' : '제출하기'}
              </Button>
            )}

            {grade && awaitingRetry && (
              <Button
                variant="primary"
                onClick={() => {
                  setGrade(null);
                  setAwaitingRetry(false);
                }}
              >
                1회 재도전하기
              </Button>
            )}

            {grade && !awaitingRetry && (
              <>
                {proxyWarning && currentItem.type === 'Q7' && (
                  <Button variant="secondary" onClick={() => void handleSubmit()}>
                    AI 채점 재시도
                  </Button>
                )}
                <Button variant="primary" onClick={() => void advanceNext()}>
                  {currentIndex + 1 >= items.length ? '결과 보기' : '다음 문항 →'}
                </Button>
              </>
            )}
          </div>
        </div>
      </Card>
    </div>
  );
};
