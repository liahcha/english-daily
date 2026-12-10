import React, { useState } from 'react';
import type { Course, ThemePreference } from '@routine/core';
import { Badge, Button, Card } from '@routine/ui';
import type { PlaybackSpeed } from '../services/audioEngine';
import { useRoutineStore } from '../store/useRoutineStore';
import styles from './Pages.module.css';

/**
 * Spec F9: Intentionally minimal — exposes ONLY the 7 approved user settings.
 */
export const SettingsPage: React.FC = () => {
  const profile = useRoutineStore((s) => s.profile);
  const updateSettings = useRoutineStore((s) => s.updateSettings);
  const exportAllDataJson = useRoutineStore((s) => s.exportAllDataJson);
  const wipeAllData = useRoutineStore((s) => s.wipeAllData);
  const signInGoogle = useRoutineStore((s) => s.signInGoogle);
  const signInEmail = useRoutineStore((s) => s.signInEmail);
  const signOutUser = useRoutineStore((s) => s.signOutUser);
  const showToast = useRoutineStore((s) => s.showToast);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);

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
        <span className="type-caption">F9 · 환경 설정 (7개 핵심 항목)</span>
        <h1 className="type-display">설정</h1>
      </div>

      <Card>
        {/* 1. 기본 과정 */}
        <div className={styles.settingsRow}>
          <div>
            <strong>1. 기본 과정</strong>
            <p className={styles.mutedText} style={{ fontSize: 13 }}>
              앱 실행 시 홈에 표시할 EBS 라디오 과정
            </p>
          </div>
          <select
            className={styles.select}
            value={profile.course}
            aria-label="기본 과정 선택"
            onChange={(e) => void updateSettings({ course: e.target.value as Course })}
          >
            <option value="ipteu">입이 트이는 영어 (입트영)</option>
            <option value="gwiteu">귀가 트이는 영어 (귀트영)</option>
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

        {/* 7. 계정 / 데이터 내보내기·삭제 */}
        <div className={styles.settingsRow} style={{ flexDirection: 'column', alignItems: 'stretch' }}>
          <div className={styles.rowBetween}>
            <div>
              <strong>7. 계정 / 데이터 내보내기·삭제</strong>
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
    </div>
  );
};
