import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  diffWords,
  getCourseLabel,
  lookupWordGlossary,
  type ScriptLine,
  type StudyMode,
  type WordDiffToken,
  type WordGlossaryEntry,
} from '@routine/core';
import { Badge, Button, Card, EmptyState, FeedbackBanner, IconHeadphones, IconMic } from '@routine/ui';
import { DateEpisodeNavigator } from '../components/DateEpisodeNavigator';
import { localDb, saveShadowRecording, toggleOfflineAudio } from '../db/localDb';
import { useActiveContent } from '../hooks/useActiveContent';
import { useAudioSnapshot } from '../hooks/useAudioSnapshot';
import { audioEngine, type PlaybackSpeed, type RepeatCount } from '../services/audioEngine';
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

type SpeakingViewMode = 'full' | 'chunks' | 'speak-ko' | 'shadow';
type ListeningViewMode = 'blind' | 'en-only' | 'bilingual' | 'shadow';

const REPEAT_OPTIONS: Array<{ count: RepeatCount; label: string }> = [
  { count: 0, label: '끔' },
  { count: 1, label: '1회' },
  { count: 3, label: '3회' },
  { count: 5, label: '5회' },
  { count: -1, label: '∞' },
];

export const ScriptPage: React.FC = () => {
  const navigate = useNavigate();
  const { content } = useActiveContent();
  const snap = useAudioSnapshot();
  const saveWordCard = useRoutineStore((s) => s.saveWordCard);
  const saveExpressionCard = useRoutineStore((s) => s.saveExpressionCard);
  const recordStudyActivity = useRoutineStore((s) => s.recordStudyActivity);
  const offlineAudioIds = useRoutineStore((s) => s.offlineAudioIds);
  const refreshOfflineAudioIds = useRoutineStore((s) => s.refreshOfflineAudioIds);
  const showToast = useRoutineStore((s) => s.showToast);

  const [speakMode, setSpeakMode] = useState<SpeakingViewMode>('full');
  const [listenMode, setListenMode] = useState<ListeningViewMode>('bilingual');
  const [revealedLines, setRevealedLines] = useState<Record<number, boolean>>({});
  const [popover, setPopover] = useState<WordGlossaryEntry | null>(null);
  const [recordingLineIdx, setRecordingLineIdx] = useState<number | null>(null);
  const [myRecordings, setMyRecordings] = useState<Record<number, string>>({});
  const [shadowDiffs, setShadowDiffs] = useState<Record<number, WordDiffToken[]>>({});
  const [micError, setMicError] = useState<string | null>(null);

  const lineRefs = useRef<Record<number, HTMLDivElement | null>>({});
  const userScrolledUntilRef = useRef<number>(0);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const speechRecRef = useRef<BrowserSpeechRecognition | null>(null);
  const longPressTimerRef = useRef<number | null>(null);

  useEffect(() => {
    setRevealedLines({});
  }, [content?.id]);

  useEffect(() => {
    const onScroll = () => {
      userScrolledUntilRef.current = Date.now() + 3000;
    };
    window.addEventListener('wheel', onScroll, { passive: true });
    window.addEventListener('touchmove', onScroll, { passive: true });
    return () => {
      window.removeEventListener('wheel', onScroll);
      window.removeEventListener('touchmove', onScroll);
    };
  }, []);

  useEffect(() => {
    if (!snap.isPlaying) return;
    if (Date.now() < userScrolledUntilRef.current) return;
    const node = lineRefs.current[snap.activeLineIdx];
    node?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }, [snap.activeLineIdx, snap.isPlaying]);

  useEffect(() => {
    if (!content) return;
    const revoked: string[] = [];
    void localDb.recordings
      .where('contentId')
      .equals(content.id)
      .toArray()
      .then((recs) => {
        const urls: Record<number, string> = {};
        for (const r of recs) {
          const url = URL.createObjectURL(r.blob);
          revoked.push(url);
          urls[r.lineIdx] = url;
        }
        setMyRecordings(urls);
      });
    return () => {
      for (const u of revoked) URL.revokeObjectURL(u);
    };
  }, [content]);

  if (!content || content.script.length === 0) {
    return (
      <div className={styles.stack}>
        <DateEpisodeNavigator />
        <EmptyState
          icon="🎧"
          title="표시할 스크립트가 아직 없습니다"
          description="상단 연/월/일 날짜 선택기에서 다른 회차를 선택하거나 잠시 후 다시 확인해 보세요."
          action={
            <Button variant="primary" onClick={() => navigate('/')}>
              홈으로 돌아가기
            </Button>
          }
        />
      </div>
    );
  }

  const isSpeakingCourse = content.course === 'ipteu';
  const courseLabel = getCourseLabel(content.course);
  const isOfflineAudioSaved = offlineAudioIds.includes(content.id);

  const trackMode = (studyMode: StudyMode) => {
    setRevealedLines({});
    void recordStudyActivity({
      course: content.course,
      date: content.date,
      modeUsed: studyMode,
      minutesDelta: 1,
    });
  };

  const openWordPopover = (rawWord: string) => {
    const clean = rawWord.replace(/[^A-Za-z'-]/g, '');
    if (!clean) return;
    setPopover(lookupWordGlossary(clean));
  };

  const handleToggleOfflineAudio = async () => {
    const saved = await toggleOfflineAudio(content.id);
    await refreshOfflineAudioIds();
    showToast(
      saved ? '오프라인 저장 완료 (최대 7일분 자동 관리)' : '오프라인 오디오 저장을 해제했습니다.',
    );
  };

  const startShadowRecording = async (line: ScriptLine) => {
    setMicError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      const chunks: BlobPart[] = [];

      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunks.push(e.data);
      };

      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(chunks, { type: recorder.mimeType || 'audio/webm' });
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
        showToast('녹음이 로컬 기기에 저장되었습니다. 원음과 A/B 비교해 보세요!');
      };

      recorderRef.current = recorder;
      recorder.start();
      setRecordingLineIdx(line.idx);

      const SpeechRecCtor =
        (window as unknown as { SpeechRecognition?: new () => BrowserSpeechRecognition })
          .SpeechRecognition ??
        (window as unknown as { webkitSpeechRecognition?: new () => BrowserSpeechRecognition })
          .webkitSpeechRecognition;

      if (SpeechRecCtor) {
        try {
          const rec = new SpeechRecCtor();
          rec.lang = 'en-US';
          rec.interimResults = false;
          rec.maxAlternatives = 1;
          rec.onresult = (evt) => {
            const transcript = evt.results[0]?.[0]?.transcript ?? '';
            if (transcript) {
              setShadowDiffs((prev) => ({
                ...prev,
                [line.idx]: diffWords(line.en, transcript),
              }));
            }
          };
          rec.onerror = () => {};
          speechRecRef.current = rec;
          rec.start();
        } catch {
          // optional
        }
      }
    } catch {
      setMicError(
        '마이크 권한을 확인할 수 없습니다. 브라우저 권한을 허용하거나 듣기·따라말하기 모드로 이어가세요.',
      );
    }
  };

  const stopShadowRecording = () => {
    recorderRef.current?.stop();
    recorderRef.current = null;
    try {
      speechRecRef.current?.stop();
    } catch {
      // noop
    }
    speechRecRef.current = null;
    setRecordingLineIdx(null);
  };

  const renderInteractiveWords = (line: ScriptLine) => {
    if (isSpeakingCourse && speakMode === 'chunks' && line.chunks && line.chunks.length > 1) {
      return line.chunks.map((chunk, cIdx) => (
        <React.Fragment key={`${line.idx}_ch_${cIdx}`}>
          <span>{chunk}</span>
          {cIdx < line.chunks!.length - 1 && (
            <span className={styles.chunkSlash} aria-hidden="true">
              /
            </span>
          )}
        </React.Fragment>
      ));
    }

    const words = line.en.split(' ');
    let cursor = 0;

    return words.map((word, wIdx) => {
      const start = cursor;
      const end = start + word.length;
      cursor = end + 1;
      const matchedHighlight = line.highlights.find((h) => start < h.e && end > h.s);

      return (
        <React.Fragment key={`${line.idx}_${wIdx}`}>
          <span
            className={`${styles.wordSpan} ${matchedHighlight ? styles.wordHighlight : ''}`}
            onDoubleClick={(e) => {
              e.stopPropagation();
              openWordPopover(word);
            }}
            onTouchStart={() => {
              longPressTimerRef.current = window.setTimeout(() => openWordPopover(word), 420);
            }}
            onTouchEnd={() => {
              if (longPressTimerRef.current !== null) {
                window.clearTimeout(longPressTimerRef.current);
                longPressTimerRef.current = null;
              }
            }}
            title="더블클릭(모바일 길게 누르기)하여 뜻 보기 및 아카이브 저장"
          >
            {word}
          </span>
          {wIdx < words.length - 1 ? ' ' : ''}
        </React.Fragment>
      );
    });
  };

  const isShadowMode = isSpeakingCourse ? speakMode === 'shadow' : listenMode === 'shadow';

  return (
    <div className={styles.stack}>
      {/* Year / Month / Day Date Navigator */}
      <DateEpisodeNavigator />

      {/* Episode Header */}
      <div className={styles.rowBetween}>
        <div>
          <div className={styles.rowWrap} style={{ marginBottom: 4 }}>
            <Badge tone={isSpeakingCourse ? 'accent' : 'success'}>
              {isSpeakingCourse ? <IconMic size={13} /> : <IconHeadphones size={13} />}
              {courseLabel.name} · {content.difficultyRange}
            </Badge>
            <Badge tone="neutral">{content.topicCategory}</Badge>
            <Badge tone="neutral">원문 {content.script.length}문장</Badge>
          </div>
          <h1 className="type-display">{content.title}</h1>
          <p className={styles.mutedText} style={{ fontSize: 13 }}>
            {content.titleKo}
          </p>
        </div>

        <div className={styles.rowWrap}>
          <Button
            variant={isOfflineAudioSaved ? 'primary' : 'secondary'}
            onClick={() => void handleToggleOfflineAudio()}
          >
            {isOfflineAudioSaved ? '✓ 오프라인됨' : '⬇ 오프라인'}
          </Button>
          <Button variant="secondary" onClick={() => navigate('/note')}>
            학습노트 →
          </Button>
        </div>
      </div>

      {/* Course-Differentiated Training Mode Controls */}
      {isSpeakingCourse ? (
        <div className={styles.segmented} role="tablist" aria-label="입트영 말하기 훈련 모드">
          {(
            [
              ['full', '원문 읽기', 'read'],
              ['chunks', '청크 끊어읽기', 'read'],
              ['speak-ko', '한→영 말하기', 'hide-en'],
              ['shadow', '쉐도잉 녹음', 'shadow'],
            ] as Array<[SpeakingViewMode, string, StudyMode]>
          ).map(([id, label, sm]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={speakMode === id}
              className={`${styles.segBtn} ${speakMode === id ? styles.segBtnActive : ''}`}
              onClick={() => {
                setSpeakMode(id);
                trackMode(sm);
              }}
            >
              {label}
            </button>
          ))}
        </div>
      ) : (
        <>
          <div className={styles.segmented} role="tablist" aria-label="귀트영 청취 훈련 모드">
            {(
              [
                ['blind', '1단계 블라인드', 'hide-en'],
                ['en-only', '2단계 영문집중', 'hide-ko'],
                ['bilingual', '3단계 한영대역', 'read'],
                ['shadow', '연음 쉐도잉', 'shadow'],
              ] as Array<[ListeningViewMode, string, StudyMode]>
            ).map(([id, label, sm]) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={listenMode === id}
                className={`${styles.segBtn} ${listenMode === id ? styles.segBtnActive : ''}`}
                onClick={() => {
                  setListenMode(id);
                  trackMode(sm);
                }}
              >
                {label}
              </button>
            ))}
          </div>

          {/* Listening-Specific Native Speed Preset Bar */}
          <div className={styles.speedBar}>
            <span className="type-caption">귀트영 청취 배속 프리셋</span>
            <div className={styles.rowWrap}>
              {([0.75, 1.0, 1.25] as PlaybackSpeed[]).map((sp) => (
                <Button
                  key={sp}
                  variant={snap.speed === sp ? 'primary' : 'secondary'}
                  onClick={() => audioEngine.setSpeed(sp)}
                >
                  {sp === 0.75 ? '0.75× 연음 파악' : sp === 1.0 ? '1.0× 정속' : '1.25× 고배속'}
                </Button>
              ))}
            </div>
          </div>
        </>
      )}

      <p className={styles.mutedText} style={{ fontSize: 13 }}>
        {isSpeakingCourse
          ? '입트영 말하기 팁: Part 1 주제 에세이를 청크(/) 단위로 3회 소리 내어 읽고, 한→영 말하기 모드로 입에서 바로 나오는지 점검해 보세요.'
          : '귀트영 청취 팁: 1단계 블라인드 듣기로 전체 흐름을 먼저 파악한 뒤, 연음 주의 배지를 확인하며 0.75× ↔ 1.0×로 귀를 열어 보세요.'}
      </p>

      {micError && (
        <FeedbackBanner tone="warn" title="마이크 안내">
          {micError}
        </FeedbackBanner>
      )}

      {/* Full Original Script Lines with Course-Specific Editorial Sections */}
      <div className={styles.scriptList}>
        {content.script.map((line, i) => {
          const prevSection = i > 0 ? content.script[i - 1]?.section : undefined;
          const showSectionHeader = line.section && line.section !== prevSection;
          const isActive = snap.activeLineIdx === line.idx;
          const isRepeating = snap.repeatLineIdx === line.idx;
          const isRevealed = Boolean(revealedLines[line.idx]);

          const hideEn =
            !isRevealed &&
            ((isSpeakingCourse && speakMode === 'speak-ko') ||
              (!isSpeakingCourse && listenMode === 'blind'));
          const hideKo =
            !isRevealed &&
            !isSpeakingCourse &&
            (listenMode === 'blind' || listenMode === 'en-only');

          const myRecUrl = myRecordings[line.idx];
          const diffTokens = shadowDiffs[line.idx];

          const sectionLabel =
            line.section === 'monologue'
              ? 'Part 1 · 주제 말하기 원문 (Monologue Essay)'
              : line.section === 'dialogue'
                ? 'Part 2 · 실전 회화 연습 (Practical Dialogue)'
                : line.section === 'listening'
                  ? '본문 청취 원문 (Authentic Native Audio Script)'
                  : line.section === 'briefing'
                    ? '청취 가이드 · 브리핑 (Listening Context)'
                    : null;

          return (
            <React.Fragment key={line.idx}>
              {showSectionHeader && sectionLabel && (
                <div
                  className={`${styles.sectionDivider} ${!isSpeakingCourse ? styles.sectionDividerListen : ''}`}
                >
                  {sectionLabel}
                </div>
              )}

              <div
                ref={(el) => {
                  lineRefs.current[line.idx] = el;
                }}
                className={`${styles.scriptLine} ${isActive ? styles.scriptLineActive : ''}`}
              >
                <div className={styles.rowBetween}>
                  <button
                    type="button"
                    style={{
                      background: 'none',
                      border: 'none',
                      padding: 0,
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 8,
                      minHeight: 40,
                    }}
                    onClick={() => audioEngine.jumpToLine(line.idx, true)}
                    aria-label={`${line.speaker} 문장 재생`}
                  >
                    <span className={styles.speaker}>{line.speaker}</span>
                    <span style={{ fontSize: 12, color: 'var(--muted)' }}>
                      {Math.floor(line.startMs / 1000)}s ▶
                    </span>
                  </button>

                  <div className={styles.rowWrap}>
                    {REPEAT_OPTIONS.map((opt) => (
                      <button
                        key={opt.label}
                        type="button"
                        onClick={() => audioEngine.setSentenceRepeat(line.idx, opt.count)}
                        style={{
                          minHeight: 34,
                          minWidth: 34,
                          padding: '0 8px',
                          borderRadius: 8,
                          border: '1px solid var(--line)',
                          backgroundColor:
                            isRepeating && snap.repeatCount === opt.count
                              ? 'var(--accent)'
                              : 'var(--surface-2)',
                          color:
                            isRepeating && snap.repeatCount === opt.count
                              ? 'var(--accent-ink)'
                              : 'var(--muted)',
                          fontSize: 11,
                          fontWeight: 600,
                        }}
                        aria-label={`문장 ${line.idx + 1} 구간반복 ${opt.label}`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div
                  className={`type-script-en ${hideEn ? styles.blurred : ''}`}
                  onClick={() => {
                    if (hideEn) {
                      setRevealedLines((prev) => ({ ...prev, [line.idx]: true }));
                    } else {
                      audioEngine.jumpToLine(line.idx, true);
                    }
                  }}
                >
                  {renderInteractiveWords(line)}
                </div>

                <div
                  className={`type-script-ko ${hideKo ? styles.blurred : ''}`}
                  onClick={() => {
                    if (hideKo) {
                      setRevealedLines((prev) => ({ ...prev, [line.idx]: true }));
                    }
                  }}
                >
                  {line.ko}
                </div>

                {/* Listening-specific inline linked sound / reduction callout */}
                {!isSpeakingCourse && line.linkedNote && !hideEn && (
                  <div className={styles.linkedCallout}>🎧 {line.linkedNote}</div>
                )}

                {isShadowMode && (
                  <div
                    style={{
                      marginTop: 8,
                      paddingTop: 10,
                      borderTop: '1px solid var(--line)',
                      display: 'grid',
                      gap: 8,
                    }}
                  >
                    <div className={styles.rowWrap}>
                      <Button
                        variant="secondary"
                        onClick={() => audioEngine.speakSnippet(line.en, snap.speed)}
                      >
                        🔊 원음 듣기 (A)
                      </Button>
                      {recordingLineIdx === line.idx ? (
                        <Button variant="danger" onClick={stopShadowRecording}>
                          ■ 녹음 중지
                        </Button>
                      ) : (
                        <Button
                          variant="primary"
                          onClick={() => void startShadowRecording(line)}
                          disabled={recordingLineIdx !== null}
                        >
                          🎙 따라 말하기 녹음
                        </Button>
                      )}
                      {myRecUrl && (
                        <audio
                          controls
                          src={myRecUrl}
                          style={{ height: 40, maxWidth: 220 }}
                          aria-label="내 쉐도잉 녹음 재생 (B)"
                        />
                      )}
                    </div>

                    {diffTokens && diffTokens.length > 0 && (
                      <div style={{ fontSize: 13 }}>
                        <span className="type-caption">발음 체크 (놓친 단어): </span>
                        <div style={{ marginTop: 4, display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                          {diffTokens.map((t, idx) => (
                            <span
                              key={idx}
                              className={
                                t.type === 'equal'
                                  ? styles.diffEqual
                                  : t.type === 'missing' || t.type === 'wrong'
                                    ? styles.diffMissing
                                    : styles.diffExtra
                              }
                            >
                              {t.expected ?? t.actual}
                            </span>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </React.Fragment>
          );
        })}
      </div>

      {/* Quick Archive Key Expressions Strip */}
      {content.note && (
        <Card subtle>
          <div className={styles.rowBetween} style={{ marginBottom: 8 }}>
            <span className="type-caption">
              이 회차 핵심표현 아카이빙 ({content.topicCategory})
            </span>
            <Badge tone="neutral">단축키 S</Badge>
          </div>
          <div className={styles.rowWrap}>
            {content.note.keyExpressions.map((exp) => (
              <Button
                key={exp.id}
                variant="secondary"
                onClick={() => void saveExpressionCard(exp, content)}
              >
                + {exp.expr}
              </Button>
            ))}
          </div>
        </Card>
      )}

      {/* Word Lookup Popover */}
      {popover && (
        <div className={styles.popover} role="dialog" aria-label="단어 사전 팝오버">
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
          <p className={styles.mutedText} style={{ fontSize: 13 }}>
            예문: {popover.example}
          </p>
          <div className={styles.rowWrap}>
            <Button
              variant="secondary"
              onClick={() => audioEngine.speakSnippet(popover.word, 0.9)}
            >
              🔊 발음 듣기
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
              아카이브에 저장 ({content.topicCategory})
            </Button>
          </div>
        </div>
      )}
    </div>
  );
};
