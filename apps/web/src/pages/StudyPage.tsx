import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  diffWords,
  getCourseLabel,
  lookupWordGlossary,
  type ScriptLine,
  type WordDiffToken,
  type WordGlossaryEntry,
} from '@routine/core';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  FeedbackBanner,
  IconCalendar,
  IconChevronLeft,
  IconChevronRight,
  IconHeadphones,
  IconMic,
} from '@routine/ui';
import { CurriculumCalendar } from '../components/CurriculumCalendar';
import { localDb, saveShadowRecording } from '../db/localDb';
import { useActiveContent } from '../hooks/useActiveContent';
import { useAudioSnapshot } from '../hooks/useAudioSnapshot';
import { audioEngine, type PlaybackSpeed } from '../services/audioEngine';
import { useRoutineStore } from '../store/useRoutineStore';
import { QuizPage } from './QuizPage';
import styles from './Pages.module.css';

export type StudyStep = 'script' | 'note' | 'quiz';

type ListenView = 'blind' | 'en' | 'both';
type SpeakView = 'full' | 'chunks' | 'ko-only' | 'shadow';

export const StudyPage: React.FC<{ initialStep?: StudyStep }> = ({ initialStep = 'script' }) => {
  const navigate = useNavigate();
  const { course, content, courseHistory } = useActiveContent();
  const snap = useAudioSnapshot();
  const cards = useRoutineStore((s) => s.cards);
  const progress = useRoutineStore((s) => s.progress);
  const setSelectedDate = useRoutineStore((s) => s.setSelectedDate);
  const saveExpressionCard = useRoutineStore((s) => s.saveExpressionCard);
  const saveWordCard = useRoutineStore((s) => s.saveWordCard);
  const recordStudyActivity = useRoutineStore((s) => s.recordStudyActivity);
  const showToast = useRoutineStore((s) => s.showToast);

  const [step, setStep] = useState<StudyStep>(initialStep);
  const [listenView, setListenView] = useState<ListenView>('both');
  const [speakView, setSpeakView] = useState<SpeakView>('full');
  const [revealed, setRevealed] = useState<Record<number, boolean>>({});
  const [checkupAnswers, setCheckupAnswers] = useState<Record<number, boolean>>({});
  const [popover, setPopover] = useState<WordGlossaryEntry | null>(null);
  const [memo, setMemo] = useState('');
  const [recordingLineIdx, setRecordingLineIdx] = useState<number | null>(null);
  const [myRecordings, setMyRecordings] = useState<Record<number, string>>({});
  const [shadowDiffs, setShadowDiffs] = useState<Record<number, WordDiffToken[]>>({});
  const [micError, setMicError] = useState<string | null>(null);
  const [showCalendarDrawer, setShowCalendarDrawer] = useState(false);
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>(() =>
    audioEngine.getAvailableEnglishVoices(),
  );

  const recorderRef = useRef<MediaRecorder | null>(null);
  const longPressRef = useRef<number | null>(null);

  useEffect(() => {
    const syncVoices = () => setVoices(audioEngine.getAvailableEnglishVoices());
    syncVoices();
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.addEventListener('voiceschanged', syncVoices);
      return () => window.speechSynthesis.removeEventListener('voiceschanged', syncVoices);
    }
    return undefined;
  }, []);

  useEffect(() => {
    setStep(initialStep);
  }, [initialStep]);

  useEffect(() => {
    setRevealed({});
    setCheckupAnswers({});
    setPopover(null);
    if (content) {
      const existing = progress.find((p) => p.id === `${content.course}_${content.date}`);
      setMemo(existing?.personalMemo ?? '');
    }
  }, [content, progress]);

  // Load local shadowing recordings for this episode
  useEffect(() => {
    if (!content) return;
    const revoked: string[] = [];
    void localDb.recordings
      .where('contentId')
      .equals(content.id)
      .toArray()
      .then((recs) => {
        const map: Record<number, string> = {};
        for (const r of recs) {
          const url = URL.createObjectURL(r.blob);
          revoked.push(url);
          map[r.lineIdx] = url;
        }
        setMyRecordings(map);
      });
    return () => {
      for (const u of revoked) URL.revokeObjectURL(u);
    };
  }, [content]);

  const episodesAsc = useMemo(
    () => [...courseHistory].sort((a, b) => a.date.localeCompare(b.date)),
    [courseHistory],
  );
  const currentIdx = content ? episodesAsc.findIndex((e) => e.id === content.id) : -1;
  const prevEp = currentIdx > 0 ? episodesAsc[currentIdx - 1] : null;
  const nextEp =
    currentIdx >= 0 && currentIdx < episodesAsc.length - 1 ? episodesAsc[currentIdx + 1] : null;

  const savedExprSet = useMemo(
    () => new Set(cards.map((c) => c.expr.toLowerCase())),
    [cards],
  );

  const completedDates = useMemo(
    () => new Set(progress.filter((p) => p.course === course && p.completed).map((p) => p.date)),
    [course, progress],
  );

  if (!content) {
    return (
      <EmptyState
        icon="📚"
        title="선택된 학습 회차가 없습니다"
        description="커리큘럼에서 공부할 월과 날짜를 선택해 주세요."
        action={
          <Button variant="primary" onClick={() => navigate('/')}>
            커리큘럼으로 이동
          </Button>
        }
      />
    );
  }

  const isListening = course === 'gwiteu';
  const courseLabel = getCourseLabel(course);
  const isCompleted = Boolean(
    progress.find((p) => p.id === `${content.course}_${content.date}`)?.completed,
  );

  const handleCompleteAndNext = async () => {
    await recordStudyActivity({
      course: content.course,
      date: content.date,
      completed: true,
      minutesDelta: 10,
      personalMemo: memo,
    });
    if (nextEp) {
      showToast(`✓ ${content.date} 완료! 다음 회차(${nextEp.date})로 이동합니다.`);
      setSelectedDate(nextEp.date);
      setStep('script');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } else {
      showToast('🎉 이 과정의 모든 회차를 완료했습니다!');
      navigate('/');
    }
  };

  const openWord = (raw: string) => {
    const clean = raw.replace(/[^A-Za-z'-]/g, '');
    if (!clean) return;
    setPopover(lookupWordGlossary(clean));
  };

  const startRecording = async (line: ScriptLine) => {
    setMicError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const rec = new MediaRecorder(stream);
      const chunks: BlobPart[] = [];
      rec.ondataavailable = (e) => {
        if (e.data.size > 0) chunks.push(e.data);
      };
      rec.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(chunks, { type: rec.mimeType || 'audio/webm' });
        await saveShadowRecording({
          id: `${content.id}_line_${line.idx}_${Date.now()}`,
          contentId: content.id,
          lineIdx: line.idx,
          blob,
          createdAt: Date.now(),
        });
        const url = URL.createObjectURL(blob);
        setMyRecordings((prev) => ({ ...prev, [line.idx]: url }));
        void recordStudyActivity({
          course: content.course,
          date: content.date,
          modeUsed: 'shadow',
          shadowDelta: 1,
          minutesDelta: 1,
        });
        showToast('녹음 저장 완료! 원음과 비교해 들어보세요.');
      };
      recorderRef.current = rec;
      rec.start();
      setRecordingLineIdx(line.idx);
      setShadowDiffs((prev) => ({ ...prev, [line.idx]: diffWords(line.en, line.en) }));
    } catch {
      setMicError('마이크 권한이 필요합니다. 브라우저 설정에서 마이크를 허용해 주세요.');
    }
  };

  const stopRecording = () => {
    recorderRef.current?.stop();
    recorderRef.current = null;
    setRecordingLineIdx(null);
  };

  const renderLineText = (line: ScriptLine) => {
    if (!isListening && speakView === 'chunks' && line.chunks && line.chunks.length > 1) {
      return line.chunks.map((chunk, i) => (
        <React.Fragment key={i}>
          <span>{chunk}</span>
          {i < line.chunks!.length - 1 && <span className={styles.chunkSlash}>/</span>}
        </React.Fragment>
      ));
    }

    const words = line.en.split(' ');
    let cursor = 0;
    return words.map((word, wIdx) => {
      const start = cursor;
      const end = start + word.length;
      cursor = end + 1;
      const hl = line.highlights.find((h) => start < h.e && end > h.s);
      return (
        <React.Fragment key={`${line.idx}_${wIdx}`}>
          <span
            className={`${styles.wordSpan} ${hl ? styles.wordHighlight : ''}`}
            onDoubleClick={(e) => {
              e.stopPropagation();
              openWord(word);
            }}
            onTouchStart={() => {
              longPressRef.current = window.setTimeout(() => openWord(word), 400);
            }}
            onTouchEnd={() => {
              if (longPressRef.current !== null) {
                window.clearTimeout(longPressRef.current);
                longPressRef.current = null;
              }
            }}
          >
            {word}
          </span>
          {wIdx < words.length - 1 ? ' ' : ''}
        </React.Fragment>
      );
    });
  };

  return (
    <div className={styles.stack}>
      {/* Compact Top Episode Navigation Bar */}
      <div className={styles.rowBetween}>
        <div className={styles.rowWrap}>
          <Button variant="ghost" onClick={() => navigate('/')}>
            <IconChevronLeft size={16} />
            커리큘럼
          </Button>
          <Button
            variant={showCalendarDrawer ? 'primary' : 'secondary'}
            onClick={() => setShowCalendarDrawer((v) => !v)}
            aria-expanded={showCalendarDrawer}
          >
            <IconCalendar size={15} />
            날짜 달력
          </Button>
        </div>

        <div className={styles.rowWrap}>
          <Badge tone={isListening ? 'success' : 'accent'}>
            {isListening ? <IconHeadphones size={13} /> : <IconMic size={13} />}
            {courseLabel.shortName} · {content.date.slice(0, 4)}.{content.date.slice(4, 6)}.
            {content.date.slice(6, 8)}
          </Badge>
          {isCompleted && <Badge tone="success">✓ 완료</Badge>}
        </div>

        <div className={styles.rowWrap}>
          <Button
            variant="secondary"
            disabled={!prevEp}
            onClick={() => prevEp && setSelectedDate(prevEp.date)}
            aria-label="이전 회차"
          >
            <IconChevronLeft size={16} />
          </Button>
          <Button
            variant="secondary"
            disabled={!nextEp}
            onClick={() => nextEp && setSelectedDate(nextEp.date)}
            aria-label="다음 회차"
          >
            <IconChevronRight size={16} />
          </Button>
        </div>
      </div>

      {/* Inline Calendar Drawer for Instant Date Switching */}
      {showCalendarDrawer && (
        <CurriculumCalendar
          course={course}
          episodes={episodesAsc}
          completedDates={completedDates}
          selectedDateKey={content.date}
          onSelectDate={(dateKey) => {
            setSelectedDate(dateKey);
          }}
          onOpenStudy={(dateKey) => {
            setSelectedDate(dateKey);
            setShowCalendarDrawer(false);
          }}
        />
      )}

      {/* Title */}
      <div>
        <h1 className="type-display">{content.title}</h1>
        <p className={styles.mutedText} style={{ marginTop: 4 }}>
          {content.titleKo} · {content.topicCategory}
        </p>
      </div>

      {/* Dedicated Audio & Crisp Female TTS Bar */}
      <div className={styles.audioActionBar}>
        <div className={styles.rowWrap}>
          {content.replayUrl && (
            <a
              href={content.replayUrl}
              target="_blank"
              rel="noreferrer"
              style={{ textDecoration: 'none' }}
            >
              <Button variant="primary">🎧 원음 다시듣기 ↗</Button>
            </a>
          )}
          <Button variant="secondary" onClick={() => audioEngine.togglePlay()}>
            {snap.isPlaying ? '❚❚ 문장 TTS 중지' : '▶ 여성 음성 듣기'}
          </Button>
        </div>

        <div className={styles.rowWrap}>
          {voices.length > 0 && (
            <select
              className={styles.select}
              aria-label="영어 음성 선택"
              value={snap.voiceName || voices[0]?.name || ''}
              onChange={(e) => audioEngine.setPreferredVoice(e.target.value)}
              style={{ maxWidth: 180, fontSize: 12 }}
            >
              {voices.map((v) => (
                <option key={`${v.name}_${v.lang}`} value={v.name}>
                  🎙 {v.name} ({v.lang})
                </option>
              ))}
            </select>
          )}
          {([0.75, 1.0, 1.25] as PlaybackSpeed[]).map((sp) => (
            <Button
              key={sp}
              variant={snap.speed === sp ? 'primary' : 'ghost'}
              onClick={() => audioEngine.setSpeed(sp)}
            >
              {sp}×
            </Button>
          ))}
        </div>
      </div>

      {/* 3-Step Unified Study Stepper (No tab bouncing!) */}
      <div className={styles.stepper} role="tablist" aria-label="3단계 학습 흐름">
        <button
          type="button"
          role="tab"
          aria-selected={step === 'script'}
          className={`${styles.stepBtn} ${step === 'script' ? styles.stepBtnActive : ''}`}
          onClick={() => setStep('script')}
        >
          ① 원문 · 듣기
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={step === 'note'}
          className={`${styles.stepBtn} ${step === 'note' ? styles.stepBtnActive : ''}`}
          onClick={() => setStep('note')}
        >
          ② 표현 · 노트 ({content.note?.keyExpressions.length ?? 0})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={step === 'quiz'}
          className={`${styles.stepBtn} ${step === 'quiz' ? styles.stepBtnActive : ''}`}
          onClick={() => setStep('quiz')}
        >
          ③ 퀴즈 ({content.quiz.length})
        </button>
      </div>

      {/* ================= STEP 1: SCRIPT & LISTENING / SPEAKING ================= */}
      {step === 'script' && (
        <div className={styles.stack}>
          {/* Page 1 Listening Check-up (True / False) */}
          {isListening && content.listeningCheckup && content.listeningCheckup.length > 0 && (
            <Card>
              <div className={styles.rowBetween} style={{ marginBottom: 10 }}>
                <span className="type-caption">Listening Check-up (스크립트 보기 전 T / F)</span>
                <Badge tone="neutral">3문항</Badge>
              </div>
              <div className={styles.stack}>
                {content.listeningCheckup.map((chk) => {
                  const picked = checkupAnswers[chk.idx];
                  const answered = picked !== undefined;
                  const correct = answered && picked === chk.answer;
                  return (
                    <div key={chk.idx} className={styles.checkupRow}>
                      <div style={{ fontSize: 14, flex: 1 }}>
                        <strong>{chk.idx}.</strong> {chk.statement}
                        {answered && (
                          <div
                            style={{
                              fontSize: 12,
                              marginTop: 4,
                              color: correct ? 'var(--success-text)' : 'var(--danger-text)',
                              fontWeight: 600,
                            }}
                          >
                            {correct
                              ? '✓ 정답입니다!'
                              : `✕ 정답은 ${chk.answer ? 'TRUE' : 'FALSE'}입니다.`}
                          </div>
                        )}
                      </div>
                      <div className={styles.rowWrap}>
                        <Button
                          variant={picked === true ? 'primary' : 'secondary'}
                          onClick={() => setCheckupAnswers((p) => ({ ...p, [chk.idx]: true }))}
                        >
                          T
                        </Button>
                        <Button
                          variant={picked === false ? 'primary' : 'secondary'}
                          onClick={() => setCheckupAnswers((p) => ({ ...p, [chk.idx]: false }))}
                        >
                          F
                        </Button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </Card>
          )}

          {/* Clean View Mode Bar */}
          {isListening ? (
            <div className={styles.rowWrap}>
              {(
                [
                  ['blind', '1단계 블라인드'],
                  ['en', '2단계 영문만'],
                  ['both', '3단계 한·영 대역'],
                ] as Array<[ListenView, string]>
              ).map(([m, label]) => (
                <Button
                  key={m}
                  variant={listenView === m ? 'primary' : 'secondary'}
                  onClick={() => {
                    setListenView(m);
                    setRevealed({});
                  }}
                >
                  {label}
                </Button>
              ))}
            </div>
          ) : (
            <div className={styles.rowWrap}>
              {(
                [
                  ['full', '원문 읽기'],
                  ['chunks', '청크(/) 말하기'],
                  ['ko-only', '한→영 말하기'],
                  ['shadow', '쉐도잉 녹음'],
                ] as Array<[SpeakView, string]>
              ).map(([m, label]) => (
                <Button
                  key={m}
                  variant={speakView === m ? 'primary' : 'secondary'}
                  onClick={() => {
                    setSpeakView(m);
                    setRevealed({});
                  }}
                >
                  {label}
                </Button>
              ))}
            </div>
          )}

          {micError && (
            <FeedbackBanner tone="warn" title="마이크 권한 안내">
              {micError}
            </FeedbackBanner>
          )}

          {/* Clean Editorial Script Lines grouped by PART 01 / 02 / 03 */}
          <div className={styles.scriptList}>
            {content.script.map((line, i) => {
              const prevSec = i > 0 ? content.script[i - 1]?.section : undefined;
              const showHeader = line.section && line.section !== prevSec;
              const isActive = snap.activeLineIdx === line.idx;
              const isRepeating = snap.repeatLineIdx === line.idx;
              const isRev = Boolean(revealed[line.idx]);

              const hideEn =
                !isRev &&
                ((isListening && listenView === 'blind') || (!isListening && speakView === 'ko-only'));
              const hideKo =
                !isRev && isListening && (listenView === 'blind' || listenView === 'en');

              const headerTitle =
                line.section === 'part1'
                  ? 'PART 01'
                  : line.section === 'part2'
                    ? 'PART 02'
                    : line.section === 'part3'
                      ? 'PART 03'
                      : line.section === 'monologue'
                        ? 'Part 1 · 주제 말하기 원문'
                        : line.section === 'dialogue'
                          ? 'Part 2 · 실전 대화'
                          : null;

              return (
                <React.Fragment key={line.idx}>
                  {showHeader && headerTitle && (
                    <div
                      className={`${styles.sectionDivider} ${isListening ? styles.sectionDividerListen : ''}`}
                    >
                      {headerTitle}
                    </div>
                  )}

                  <div
                    className={`${styles.scriptLine} ${isActive ? styles.scriptLineActive : ''}`}
                  >
                    <div className={styles.rowBetween}>
                      <button
                        type="button"
                        style={{
                          border: 'none',
                          background: 'none',
                          padding: 0,
                          color: 'var(--accent)',
                          fontSize: 12,
                          fontWeight: 700,
                          minHeight: 36,
                        }}
                        onClick={() => audioEngine.jumpToLine(line.idx, true)}
                      >
                        ▶ {line.idx + 1}번 문장 듣기
                      </button>

                      <Button
                        variant={isRepeating ? 'primary' : 'ghost'}
                        onClick={() =>
                          audioEngine.setSentenceRepeat(line.idx, isRepeating ? 0 : 3)
                        }
                        aria-label="문장 3회 반복 토글"
                      >
                        {isRepeating ? '🔁 반복 중' : '🔁 3회'}
                      </Button>
                    </div>

                    <div
                      className={`type-script-en ${hideEn ? styles.blurred : ''}`}
                      onClick={() => {
                        if (hideEn) setRevealed((p) => ({ ...p, [line.idx]: true }));
                        else audioEngine.jumpToLine(line.idx, true);
                      }}
                    >
                      {renderLineText(line)}
                    </div>

                    <div
                      className={`type-script-ko ${hideKo ? styles.blurred : ''}`}
                      onClick={() => {
                        if (hideKo) setRevealed((p) => ({ ...p, [line.idx]: true }));
                      }}
                    >
                      {line.ko}
                    </div>

                    {!isListening && speakView === 'shadow' && (
                      <div className={styles.rowWrap} style={{ marginTop: 6 }}>
                        {recordingLineIdx === line.idx ? (
                          <Button variant="danger" onClick={stopRecording}>
                            ■ 녹음 중지
                          </Button>
                        ) : (
                          <Button
                            variant="secondary"
                            onClick={() => void startRecording(line)}
                            disabled={recordingLineIdx !== null}
                          >
                            🎙 녹음하기
                          </Button>
                        )}
                        {myRecordings[line.idx] && (
                          <audio
                            controls
                            src={myRecordings[line.idx]}
                            style={{ height: 36, maxWidth: 220 }}
                          />
                        )}
                        {shadowDiffs[line.idx] && <Badge tone="success">✓ 녹음 완료</Badge>}
                      </div>
                    )}
                  </div>
                </React.Fragment>
              );
            })}
          </div>

          <Button
            variant="primary"
            fullWidth
            onClick={() => {
              setStep('note');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
          >
            ② 핵심표현 &amp; 학습노트 보기 →
          </Button>
        </div>
      )}

      {/* ================= STEP 2: KEY PHRASES & NOTE ================= */}
      {step === 'note' && content.note && (
        <div className={styles.stack}>
          <Card>
            <span className="type-caption">오늘의 요약</span>
            <p style={{ margin: '8px 0 0', fontSize: 15 }}>{content.note.summaryKo}</p>
          </Card>

          <Card>
            <div className={styles.rowBetween} style={{ marginBottom: 8 }}>
              <span className="type-caption">
                핵심표현 ({content.note.keyExpressions.length}개 · 탭하여 &apos;{content.topicCategory}
                &apos; 아카이브에 저장)
              </span>
            </div>
            <div>
              {content.note.keyExpressions.map((exp) => {
                const isSaved = savedExprSet.has(exp.expr.toLowerCase());
                return (
                  <div key={exp.id} className={styles.phraseRow}>
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div className={styles.rowWrap}>
                        <strong className="type-script-en">{exp.expr}</strong>
                        <Badge tone="neutral">{exp.level}</Badge>
                      </div>
                      <div style={{ fontWeight: 600, marginTop: 2 }}>{exp.meaningKo}</div>
                      {exp.examples[0] && (
                        <div className={styles.mutedText} style={{ fontSize: 12, marginTop: 4 }}>
                          {exp.examples[0]}
                        </div>
                      )}
                    </div>
                    <div className={styles.rowWrap}>
                      <Button
                        variant="ghost"
                        onClick={() => audioEngine.speakSnippet(exp.expr)}
                        aria-label={`${exp.expr} 발음`}
                      >
                        🔊
                      </Button>
                      <Button
                        variant={isSaved ? 'ghost' : 'secondary'}
                        disabled={isSaved}
                        onClick={() => void saveExpressionCard(exp, content)}
                      >
                        {isSaved ? '✓ 저장됨' : '+ 저장'}
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
          </Card>

          {content.note.patterns.length > 0 && (
            <Card>
              <span className="type-caption">
                핵심 패턴 연습 ({content.note.patterns.length}개)
              </span>
              <div className={styles.stack} style={{ marginTop: 10 }}>
                {content.note.patterns.map((pat, pIdx) => (
                  <div key={pIdx} className={styles.patternBox}>
                    <strong className="type-script-en">{pat.frame}</strong>
                    {pat.examples.map((ex, eIdx) => (
                      <div key={eIdx} style={{ fontSize: 13, color: 'var(--muted)' }}>
                        • {ex}
                      </div>
                    ))}
                  </div>
                ))}
              </div>
            </Card>
          )}

          {content.review.comment && (
            <Card subtle>
              <span className="type-caption">학습 가이드</span>
              <p style={{ margin: '6px 0 0', fontSize: 14 }}>{content.review.comment}</p>
            </Card>
          )}

          <Card>
            <span className="type-caption">내 학습 메모</span>
            <textarea
              className={styles.textarea}
              style={{ marginTop: 8 }}
              value={memo}
              onChange={(e) => setMemo(e.target.value)}
              placeholder="기억할 표현이나 들리지 않았던 연음을 적어 두세요..."
            />
            <div style={{ marginTop: 8, display: 'flex', justifyContent: 'flex-end' }}>
              <Button
                variant="secondary"
                onClick={async () => {
                  await recordStudyActivity({
                    course: content.course,
                    date: content.date,
                    personalMemo: memo,
                    minutesDelta: 1,
                  });
                  showToast('메모를 저장했습니다.');
                }}
              >
                메모 저장
              </Button>
            </div>
          </Card>

          <Button
            variant="primary"
            fullWidth
            onClick={() => {
              setStep('quiz');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
          >
            ③ 실전 퀴즈 풀기 ({content.quiz.length}문항) →
          </Button>
        </div>
      )}

      {/* ================= STEP 3: QUIZ & LESSON COMPLETE ================= */}
      {step === 'quiz' && (
        <div className={styles.stack}>
          <QuizPage embedded />
          <Card subtle>
            <div className={styles.rowBetween}>
              <div>
                <strong>이 회차 학습을 마치셨나요?</strong>
                <p className={styles.mutedText} style={{ fontSize: 13 }}>
                  완료 체크하면 오늘 날짜로 스트릭·히트맵에 기록되고 다음 학습일로 넘어갑니다.
                </p>
              </div>
              <Button variant="primary" onClick={() => void handleCompleteAndNext()}>
                {nextEp ? '✓ 완료하고 다음 회차 →' : '✓ 이 회차 완료'}
              </Button>
            </div>
          </Card>
        </div>
      )}

      {/* Word Lookup Popover */}
      {popover && (
        <div className={styles.popover} role="dialog" aria-label="단어 사전">
          <div className={styles.rowBetween}>
            <div>
              <strong style={{ fontSize: 18 }}>{popover.word}</strong>{' '}
              <span style={{ color: 'var(--muted)', fontSize: 13 }}>{popover.ipa}</span>
            </div>
            <Button variant="ghost" onClick={() => setPopover(null)} aria-label="닫기">
              ✕
            </Button>
          </div>
          <p style={{ margin: 0 }}>{popover.meaningKo}</p>
          <div className={styles.rowWrap}>
            <Button variant="secondary" onClick={() => audioEngine.speakSnippet(popover.word, 0.9)}>
              🔊 듣기
            </Button>
            <Button
              variant="primary"
              onClick={() => {
                void saveWordCard({
                  word: popover.word,
                  meaningKo: popover.meaningKo,
                  example: popover.example,
                  content,
                });
                setPopover(null);
              }}
            >
              + {content.topicCategory} 아카이브 저장
            </Button>
          </div>
        </div>
      )}
    </div>
  );
};
