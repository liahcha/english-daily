import React, { useEffect, useState } from 'react';
import type { Course, ThemePreference } from '@routine/core';
import { Badge, Button, Card } from '@routine/ui';
import { useAudioSnapshot } from '../hooks/useAudioSnapshot';
import { audioEngine, type PlaybackSpeed } from '../services/audioEngine';
import { useRoutineStore } from '../store/useRoutineStore';
import styles from './Pages.module.css';

const REFERENCE_SOURCES = [
  {
    id: 'listening',
    label: 'Listening 오디오 다시듣기',
    desc: 'Listening 회차 원음 방송 다시듣기 (참고 Source)',
    url: 'https://5dang.ebs.co.kr/auschool/sub/replay?courseId=BK0KAKG0000000001&stepId=01BK0KAKG0000000001&prodId=207',
  },
  {
    id: 'speaking',
    label: 'Speaking 오디오 다시듣기',
    desc: 'Speaking 회차 원음 방송 다시듣기 (참고 Source)',
    url: 'https://5dang.ebs.co.kr/auschool/sub/replay?courseId=BK0KAKC0000000014&stepId=01BK0KAKC0000000014&prodId=200',
  },
] as const;

export const SettingsPage: React.FC = () => {
  const profile = useRoutineStore((s) => s.profile);
  const updateSettings = useRoutineStore((s) => s.updateSettings);
  const exportAllDataJson = useRoutineStore((s) => s.exportAllDataJson);
  const wipeAllData = useRoutineStore((s) => s.wipeAllData);
  const signInGoogle = useRoutineStore((s) => s.signInGoogle);
  const signInEmail = useRoutineStore((s) => s.signInEmail);
  const signOutUser = useRoutineStore((s) => s.signOutUser);
  const showToast = useRoutineStore((s) => s.showToast);
  const audioSnap = useAudioSnapshot();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>(() =>
    audioEngine.getAvailableEnglishVoices(),
  );

  useEffect(() => {
    const syncVoices = () => setVoices(audioEngine.getAvailableEnglishVoices());
    syncVoices();
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.addEventListener('voiceschanged', syncVoices);
      return () => window.speechSynthesis.removeEventListener('voiceschanged', syncVoices);
    }
    return undefined;
  }, []);

  const handleExport = () => {
    const json = exportAllDataJson();
    const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `routine-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('전체 학습 데이터를 JSON으로 내보냈습니다.');
  };

  return (
    <div className={styles.stack}>
      <div>
        <span className="type-caption">환경 설정 · 일반 정보</span>
        <h1 className="type-display">설정</h1>
      </div>

      <Card>
        {/* 1. 기본 모드 */}
        <div className={styles.settingsRow}>
          <div>
            <strong>1. 기본 학습 모드</strong>
            <p className={styles.mutedText} style={{ fontSize: 13 }}>
              앱 실행 시 홈에 기본 표시할 트랙
            </p>
          </div>
          <select
            className={styles.select}
            value={profile.course}
            aria-label="기본 학습 모드 선택"
            onChange={(e) => void updateSettings({ course: e.target.value as Course })}
          >
            <option value="gwiteu">Listening (청취)</option>
            <option value="ipteu">Speaking (말하기)</option>
          </select>
        </div>

        {/* 2. 학습 알림 시간 */}
        <div className={styles.settingsRow}>
          <div>
            <strong>2. 학습 알림 시간</strong>
            <p className={styles.mutedText} style={{ fontSize: 13 }}>
              매일 아침 학습 리마인더 시각 (기본 07:00)
            </p>
          </div>
          <input
            type="time"
            className={styles.select}
            value={profile.notifyAt}
            aria-label="학습 알림 시간"
            onChange={(e) => void updateSettings({ notifyAt: e.target.value })}
          />
        </div>

        {/* 3. 복습 알림 */}
        <div className={styles.settingsRow}>
          <div>
            <strong>3. 복습 알림 (주말 09:00)</strong>
            <p className={styles.mutedText} style={{ fontSize: 13 }}>
              토·일 주말 복습 및 SRS 복습 임박 알림
            </p>
          </div>
          <Button
            variant={profile.reviewNotify ? 'primary' : 'secondary'}
            aria-pressed={profile.reviewNotify}
            onClick={() => void updateSettings({ reviewNotify: !profile.reviewNotify })}
          >
            {profile.reviewNotify ? 'ON' : 'OFF'}
          </Button>
        </div>

        {/* 4. 테마 */}
        <div className={styles.settingsRow}>
          <div>
            <strong>4. 테마</strong>
            <p className={styles.mutedText} style={{ fontSize: 13 }}>
              Clarity(라이트) ↔ Midnight(다크)
            </p>
          </div>
          <select
            className={styles.select}
            value={profile.theme}
            aria-label="테마 선택"
            onChange={(e) => void updateSettings({ theme: e.target.value as ThemePreference })}
          >
            <option value="system">시스템 자동</option>
            <option value="light">라이트 (Clarity)</option>
            <option value="dark">다크 (Midnight)</option>
          </select>
        </div>

        {/* 5. 스크립트 글자 크기 */}
        <div className={styles.settingsRow}>
          <div>
            <strong>5. 스크립트 글자 크기</strong>
            <p className={styles.mutedText} style={{ fontSize: 13 }}>
              영어 본문 가독성 조절 (기본 17px)
            </p>
          </div>
          <div className={styles.rowWrap}>
            {([15, 17, 19] as const).map((sz) => (
              <Button
                key={sz}
                variant={profile.scriptFontSize === sz ? 'primary' : 'secondary'}
                onClick={() => void updateSettings({ scriptFontSize: sz })}
              >
                {sz}px
              </Button>
            ))}
          </div>
        </div>

        {/* 6. 재생 배속 기본값 */}
        <div className={styles.settingsRow}>
          <div>
            <strong>6. 재생 배속 기본값</strong>
            <p className={styles.mutedText} style={{ fontSize: 13 }}>
              플레이어 기본 재생 속도
            </p>
          </div>
          <select
            className={styles.select}
            value={profile.defaultSpeed}
            aria-label="재생 배속 기본값"
            onChange={(e) =>
              void updateSettings({ defaultSpeed: Number(e.target.value) as PlaybackSpeed })
            }
          >
            {[0.6, 0.75, 1.0, 1.25, 1.5].map((sp) => (
              <option key={sp} value={sp}>
                {sp}×
              </option>
            ))}
          </select>
        </div>

        {/* 7. 영어 듣기 음성 (설정에서 1회 선택 후 자동 유지) */}
        <div className={styles.settingsRow}>
          <div>
            <strong>7. 영어 듣기 음성</strong>
            <p className={styles.mutedText} style={{ fontSize: 13 }}>
              한 번 선택하면 Listening · Speaking 전체 듣기에 자동 적용됩니다
            </p>
          </div>
          <div className={styles.rowWrap}>
            {voices.length > 0 ? (
              <select
                className={styles.select}
                aria-label="영어 듣기 음성 선택"
                value={audioSnap.voiceName || voices[0]?.name || ''}
                onChange={(e) => {
                  audioEngine.setPreferredVoice(e.target.value);
                  showToast(`듣기 음성을 '${e.target.value}'로 저장했습니다.`);
                }}
                style={{ maxWidth: 210 }}
              >
                {voices.map((v) => (
                  <option key={`${v.name}_${v.lang}`} value={v.name}>
                    {v.name} ({v.lang})
                  </option>
                ))}
              </select>
            ) : (
              <Badge tone="neutral">기본 여성 음성 자동 선택</Badge>
            )}
            <Button
              variant="secondary"
              onClick={() =>
                audioEngine.speakSnippet(
                  'Hello! Welcome to English Daily. Let us practice listening and speaking together.',
                  profile.defaultSpeed,
                )
              }
            >
              🔊 미리듣기
            </Button>
          </div>
        </div>

        {/* 8. 계정 / 데이터 내보내기·삭제 */}
        <div className={styles.settingsRow} style={{ flexDirection: 'column', alignItems: 'stretch' }}>
          <div className={styles.rowBetween}>
            <div>
              <strong>8. 계정 / 데이터 내보내기·삭제</strong>
              <p className={styles.mutedText} style={{ fontSize: 13 }}>
                현재 상태:{' '}
                {profile.isAnonymous
                  ? '익명(게스트) — 로그인 시 기존 학습 데이터 전량 승계'
                  : `${profile.displayName} (${profile.email ?? profile.uid})`}
              </p>
            </div>
            <Badge tone={profile.isAnonymous ? 'neutral' : 'success'}>
              {profile.isAnonymous ? '익명' : '로그인됨'}
            </Badge>
          </div>

          {profile.isAnonymous ? (
            <div className={styles.stack} style={{ marginTop: 10 }}>
              <div className={styles.rowWrap}>
                <Button variant="primary" onClick={() => void signInGoogle()}>
                  Google 계정으로 로그인·데이터 승계
                </Button>
              </div>
              <form
                className={styles.rowWrap}
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!email.trim() || password.length < 6) {
                    showToast('이메일과 6자 이상 비밀번호를 입력하세요.');
                    return;
                  }
                  void signInEmail(email.trim(), password, false);
                }}
              >
                <input
                  type="email"
                  className={styles.input}
                  style={{ maxWidth: 220 }}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="이메일"
                  aria-label="이메일"
                />
                <input
                  type="password"
                  className={styles.input}
                  style={{ maxWidth: 160 }}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="비밀번호(6자+)"
                  aria-label="비밀번호"
                />
                <Button type="submit" variant="secondary">
                  이메일 로그인
                </Button>
              </form>
            </div>
          ) : (
            <div style={{ marginTop: 10 }}>
              <Button variant="secondary" onClick={() => void signOutUser()}>
                로그아웃
              </Button>
            </div>
          )}

          <div className={styles.rowWrap} style={{ marginTop: 12 }}>
            <Button variant="secondary" onClick={handleExport}>
              전체 데이터 JSON 내보내기
            </Button>
            {!confirmDelete ? (
              <Button variant="danger" onClick={() => setConfirmDelete(true)}>
                계정 및 전체 데이터 삭제
              </Button>
            ) : (
              <div className={styles.rowWrap}>
                <Button
                  variant="danger"
                  onClick={async () => {
                    await wipeAllData();
                    setConfirmDelete(false);
                  }}
                >
                  정말 모두 삭제 확인
                </Button>
                <Button variant="ghost" onClick={() => setConfirmDelete(false)}>
                  취소
                </Button>
              </div>
            )}
          </div>
        </div>
      </Card>

      {/* 일반 정보 · 앱 정보 & 참고 Source */}
      <Card>
        <div className={styles.stack}>
          <div className={styles.rowBetween}>
            <div>
              <span className="type-caption">일반 정보 · 앱 정보</span>
              <h2 className="type-title" style={{ marginTop: 4 }}>
                English Daily
              </h2>
            </div>
            <Badge tone="accent">v2.0 · PWA</Badge>
          </div>

          <p className={styles.mutedText} style={{ fontSize: 14, lineHeight: 1.6 }}>
            English Daily는 매일 Listening과 Speaking 회차를 달력 기반으로 탐색하며, 전체 원문
            연속 듣기·단계별 가리기 학습(주요 표현 가리기 포함)·핵심 표현 및 패턴 정리·실전
            퀴즈·간격 반복(SRS) 암기·학습 기록을 하나의 루틴으로 관리하는 개인 영어 학습
            웹앱입니다.
          </p>

          <div className={styles.stack} style={{ gap: 8 }}>
            <span className="type-caption">참고 Source (바로가기)</span>
            {REFERENCE_SOURCES.map((src) => (
              <a
                key={src.id}
                href={src.url}
                target="_blank"
                rel="noreferrer"
                className={styles.sourceLinkCard}
              >
                <div>
                  <div style={{ fontWeight: 700, fontSize: 14 }}>{src.label}</div>
                  <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 2 }}>{src.desc}</div>
                </div>
                <Badge tone="neutral">바로가기 ↗</Badge>
              </a>
            ))}
          </div>
        </div>
      </Card>
    </div>
  );
};
