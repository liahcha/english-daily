import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { getCourseLabel } from '@routine/core';
import { Badge, Button, Card, EmptyState } from '@routine/ui';
import { DateEpisodeNavigator } from '../components/DateEpisodeNavigator';
import { useActiveContent } from '../hooks/useActiveContent';
import { audioEngine } from '../services/audioEngine';
import { useRoutineStore } from '../store/useRoutineStore';
import styles from './Pages.module.css';

export const NotePage: React.FC = () => {
  const navigate = useNavigate();
  const { content } = useActiveContent();
  const progress = useRoutineStore((s) => s.progress);
  const saveExpressionCard = useRoutineStore((s) => s.saveExpressionCard);
  const recordStudyActivity = useRoutineStore((s) => s.recordStudyActivity);
  const showToast = useRoutineStore((s) => s.showToast);

  const existingMemo = content
    ? (progress.find((p) => p.id === `${content.course}_${content.date}`)?.personalMemo ?? '')
    : '';

  const [memo, setMemo] = useState(existingMemo);

  useEffect(() => {
    setMemo(existingMemo);
  }, [existingMemo]);

  if (!content || !content.note) {
    return (
      <div className={styles.stack}>
        <DateEpisodeNavigator />
        <EmptyState
          icon="📝"
          title="AI 학습노트가 아직 준비되지 않았습니다"
          description="상단 연/월/일 날짜 선택기에서 다른 회차를 선택해 노트를 확인해 보세요."
          action={
            <Button variant="primary" onClick={() => navigate('/script')}>
              스크립트로 이동
            </Button>
          }
        />
      </div>
    );
  }

  const note = content.note;
  const courseLabel = getCourseLabel(content.course);
  const isSpeaking = content.course === 'ipteu';

  const handleCopyAll = async () => {
    const lines = [
      `[English Daily · ${courseLabel.name} ${content.date} Day ${content.dayNo}] ${content.title} (${content.titleKo})`,
      '',
      `1. 오늘의 요지: ${note.summaryKo}`,
      '',
      '2. 핵심표현:',
      ...note.keyExpressions.map(
        (e, i) => `${i + 1}) ${e.expr} [${e.level}] — ${e.meaningKo} (${e.nuanceKo})`,
      ),
      '',
      '3. 문장 패턴:',
      ...note.patterns.map((p) => `- ${p.frame} (${p.examples[0] ?? ''})`),
      '',
      '4. 발음 포인트:',
      ...note.pronunciation.map((p) => `- ${p.text} ${p.ipa}: ${p.tip}`),
    ];
    if (memo.trim()) {
      lines.push('', `내 메모: ${memo.trim()}`);
    }
    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      showToast('학습노트 전체를 클립보드에 복사했습니다.');
    } catch {
      showToast('클립보드 복사를 지원하지 않는 환경입니다.');
    }
  };

  const handleSaveMemo = async () => {
    await recordStudyActivity({
      course: content.course,
      date: content.date,
      personalMemo: memo,
      minutesDelta: 1,
    });
    showToast('개인 메모를 저장했습니다.');
  };

  return (
    <div className={styles.stack}>
      {/* Year / Month / Day Date Navigator */}
      <DateEpisodeNavigator />

      <div className={styles.rowBetween}>
        <div>
          <div className={styles.rowWrap} style={{ marginBottom: 4 }}>
            <Badge tone={isSpeaking ? 'accent' : 'success'}>
              {courseLabel.shortName} · {content.difficultyRange}
            </Badge>
            <Badge tone="neutral">{content.topicCategory}</Badge>
            <Badge tone="neutral">
              {content.date.slice(0, 4)}.{content.date.slice(4, 6)}.{content.date.slice(6, 8)}
            </Badge>
          </div>
          <h1 className="type-display">{content.titleKo}</h1>
        </div>
        <div className={styles.rowWrap}>
          <Button variant="secondary" onClick={() => void handleCopyAll()}>
            복사
          </Button>
          <Button variant="secondary" onClick={() => window.print()}>
            PDF 내보내기
          </Button>
        </div>
      </div>

      {/* Section 1: 오늘의 요지 */}
      <Card>
        <span className="type-caption">
          1. {isSpeaking ? '말하기 핵심 요지' : '청취 핵심 요지'}
        </span>
        <p style={{ margin: '8px 0 0', fontSize: 15 }}>{note.summaryKo}</p>
      </Card>

      {/* Section 2: 핵심표현 5개 */}
      <Card>
        <span className="type-caption">
          2. 핵심표현 ({note.keyExpressions.length}개 · 저장 시 &apos;{content.topicCategory}&apos; 주제로 자동 아카이빙)
        </span>
        <div className={styles.stack} style={{ marginTop: 12 }}>
          {note.keyExpressions.map((exp, idx) => (
            <div
              key={exp.id}
              style={{
                paddingBottom: 14,
                borderBottom:
                  idx < note.keyExpressions.length - 1 ? '1px solid var(--line)' : 'none',
                display: 'grid',
                gap: 6,
              }}
            >
              <div className={styles.rowBetween}>
                <div className={styles.rowWrap}>
                  <strong className="type-script-en">{exp.expr}</strong>
                  <Badge tone="accent">{exp.level}</Badge>
                </div>
                <div className={styles.rowWrap}>
                  <Button
                    variant="ghost"
                    onClick={() => audioEngine.speakSnippet(exp.expr)}
                    aria-label={`${exp.expr} 발음 듣기`}
                  >
                    🔊
                  </Button>
                  <Button
                    variant="secondary"
                    onClick={() => void saveExpressionCard(exp, content)}
                  >
                    + 아카이브 저장
                  </Button>
                </div>
              </div>
              <div>
                <strong>{exp.meaningKo}</strong>
              </div>
              <p className={styles.mutedText} style={{ fontSize: 13 }}>
                {exp.nuanceKo}
              </p>
              <ul style={{ margin: '4px 0 0', paddingLeft: 18, fontSize: 14 }}>
                {exp.examples.map((ex, i) => (
                  <li key={i}>{ex}</li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </Card>

      {/* Section 3: 문장 패턴 */}
      <Card>
        <span className="type-caption">
          3. {isSpeaking ? '입에 붙이는 말하기 패턴' : '청취 핵심 구문 패턴'} ({note.patterns.length}개)
        </span>
        <div className={styles.stack} style={{ marginTop: 12 }}>
          {note.patterns.map((pat, idx) => (
            <div key={idx} className={styles.patternBox}>
              <strong className="type-script-en">{pat.frame}</strong>
              <div className={styles.rowWrap}>
                {pat.slots.map((slot, i) => (
                  <Badge key={i} tone="neutral">
                    슬롯 {i + 1}: {slot}
                  </Badge>
                ))}
              </div>
              {pat.examples.map((ex, i) => (
                <div key={i} style={{ fontSize: 14 }}>
                  • {ex}
                </div>
              ))}
            </div>
          ))}
        </div>
      </Card>

      {/* Section 4: 발음 포인트 */}
      <Card>
        <span className="type-caption">
          4. {isSpeaking ? '억양 · 발음 포인트' : '원어민 연음 · 축약 청취 포인트'}
        </span>
        <div className={styles.stack} style={{ marginTop: 12 }}>
          {note.pronunciation.map((p, idx) => (
            <div key={idx} className={styles.rowBetween}>
              <div>
                <strong>{p.text}</strong>{' '}
                <span style={{ color: 'var(--accent)', fontSize: 13 }}>{p.ipa}</span>
                <p className={styles.mutedText} style={{ fontSize: 13 }}>
                  {p.tip}
                </p>
              </div>
              <Button variant="ghost" onClick={() => audioEngine.speakSnippet(p.text, 0.85)}>
                🔊 듣기
              </Button>
            </div>
          ))}
        </div>
      </Card>

      {/* Section 5: 오늘의 퀴즈 진입점 */}
      <Card>
        <div className={styles.rowBetween}>
          <div>
            <span className="type-caption">5. 과정 맞춤 퀴즈</span>
            <h2 className="type-title" style={{ marginTop: 4 }}>
              {isSpeaking
                ? '말하기·어순·작문 퀴즈로 출력 훈련하기'
                : '청취 빈칸·받아쓰기 퀴즈로 귀 열기 점검하기'}
            </h2>
          </div>
          <Button variant="primary" onClick={() => navigate('/quiz')}>
            퀴즈 풀기 ({content.quiz.length}문항) →
          </Button>
        </div>
      </Card>

      {/* Section 6: AI 강사 검수 코멘트 */}
      {content.review.comment && (
        <Card subtle>
          <span className="type-caption">
            6. AI 강사 검수 코멘트{' '}
            {content.review.verifiedBy ? `— ${content.review.verifiedBy}` : ''}
          </span>
          <p style={{ margin: '8px 0 0' }}>{content.review.comment}</p>
        </Card>
      )}

      {/* Personal Memo */}
      <Card>
        <span className="type-caption">내 메모 (날짜별 개인 노트)</span>
        <textarea
          className={styles.textarea}
          style={{ marginTop: 8 }}
          value={memo}
          onChange={(e) => setMemo(e.target.value)}
          placeholder="오늘 회차에서 기억하고 싶은 표현이나 나만의 예문을 적어 두세요..."
          aria-label="개인 메모 입력"
        />
        <div style={{ marginTop: 10, display: 'flex', justifyContent: 'flex-end' }}>
          <Button variant="primary" onClick={() => void handleSaveMemo()}>
            메모 저장
          </Button>
        </div>
      </Card>
    </div>
  );
};
