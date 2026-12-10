import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  getDueCards,
  type ContentStatus,
  type Course,
  type ThemePreference,
} from '@routine/core';
import { Badge, Button, Card } from '@routine/ui';
import { useActiveContent } from '../hooks/useActiveContent';
import { useRoutineStore } from '../store/useRoutineStore';
import styles from './Pages.module.css';

type CheckStatus = 'pending' | 'pass' | 'fix';

interface FeatureCheckItem {
  id: string;
  code: string;
  title: string;
  route: string;
  externalUrl?: string;
  description: string;
  checkpoints: string[];
}

interface SavedCheckState {
  status: CheckStatus;
  memo: string;
}

const STORAGE_KEY = 'routine_qa_workbench_v1';

const FEATURE_TESTS: FeatureCheckItem[] = [
  {
    id: 'f1',
    code: 'F1',
    title: '오늘의 방송 (홈)',
    route: '/',
    description: '날짜·스트릭·오늘 복습 칩·주간 스트립·단일 CTA·과정 1탭 전환·5종 상태 UI',
    checkpoints: [
      'collecting / ai_draft / verified / no_broadcast / failed 5개 상태 전환 확인',
      '단일 CTA("오늘 학습 시작") 및 다른 과정 1탭 전환 시 진행 기록 분리 확인',
      '월~금 체크 및 토·일 R(복습) 주간 스트립 확인',
    ],
  },
  {
    id: 'f2',
    code: 'F2',
    title: '스크립트 플레이어',
    route: '/script',
    description: '문장 싱크 하이라이트·4종 모드·구간반복(1/3/5/∞)·단어 팝오버·쉐도잉 녹음',
    checkpoints: [
      '읽기 / 가리기(한글 블러) / 영문 가리기 / 쉐도잉 4개 모드 토글',
      '단어 더블클릭(모바일 길게 누르기) → 뜻·발음 팝오버 → ⭐ 저장',
      '문장별 1/3/5/∞ 구간반복 및 배속(0.6~1.5×), 오프라인 저장 토글',
    ],
  },
  {
    id: 'f3',
    code: 'F3',
    title: 'AI 학습노트',
    route: '/note',
    description: '고정 6섹션(요지·핵심표현5·패턴·발음·퀴즈진입·강사코멘트)·복사·PDF·개인 메모',
    checkpoints: [
      '6개 섹션 순서 및 핵심표현별 ⭐ 저장·CEFR 배지·발음 듣기 확인',
      '노트 전체 복사 / PDF 내보내기 / 개인 메모 저장 유지 확인',
    ],
  },
  {
    id: 'f4',
    code: 'F4',
    title: '퀴즈 엔진 (Q1~Q7)',
    route: '/quiz',
    description: '입트영(Q1/Q4/Q6/Q7)·귀트영(Q1/Q3/Q5/Q2), 1회 재도전, 오답 자동 적재, 작문 루브릭',
    checkpoints: [
      '입트영↔귀트영 전환해 Q1~Q7 전 타입 풀이 및 키보드(1~4, Enter) 조작 확인',
      'Q3 철자 ±1 관용, Q4 단어 칩 탭/드래그, Q5 받아쓰기 Diff, Q6 건너뛰기 확인',
      'Q7 작문 채점 시 점수보다 수정문(Corrected)과 피드백이 먼저 보이는지 확인',
    ],
  },
  {
    id: 'f5',
    code: 'F5·F6',
    title: '암기 모드 (플래시카드 & SRS)',
    route: '/flashcards',
    description: '카드 플립/스와이프, 영→한/한→영/오디오→의미, 4버튼 평가, 일 40개 상한·이월',
    checkpoints: [
      '풀 목업 데이터 주입 후 40개 상한(+5 이월) 및 우선순위 정렬 확인',
      '"다시" 평가 시 당일 세션 재등장, 세션 종료 시 일괄 저장 확인',
    ],
  },
  {
    id: 'f6w',
    code: 'F6 주말',
    title: '주말 복습 & 주간 리포트',
    route: '/weekend',
    description: '월~금 핵심표현 + 주간 퀴즈 10문항 + 오답 전량 + 주간 리포트·스트릭 유지',
    checkpoints: [
      '주말 통합 퀴즈 완료 시 주간 리포트(학습일·신규/숙달·취약 오류 유형) 확인',
      '완료 후 스트릭 보호 배지 표시 확인',
    ],
  },
  {
    id: 'f7',
    code: 'F7',
    title: '오답노트 & 내 표현함',
    route: '/vault',
    description: '오류 유형 자동 태깅, 오답 재시험(2회 연속 정답 졸업), 5점 숙달도, 태그·CSV/PDF',
    checkpoints: [
      '오류 유형(어휘/전치사/시제/어순/듣기/발음) 필터 및 "오답만 다시 풀기" 2연속 졸업 확인',
      '내 표현함 검색·사용자 태그 추가/삭제·5점 숙달도 인디케이터·CSV 내보내기 확인',
    ],
  },
  {
    id: 'f8',
    code: 'F8',
    title: '학습 기록 & 12주 히트맵',
    route: '/records',
    description: '12주 히트맵(날짜 탭 이동), 월간 요약, 스트릭 프리즈(월 2회), 과정별 통계',
    checkpoints: [
      '12주 히트맵 농도(0~4) 및 날짜 셀 클릭 시 해당 회차 스크립트 이동 확인',
      '전체/입트영/귀트영 필터 전환 및 "오늘 스트릭 프리즈 사용" 동작 확인',
    ],
  },
  {
    id: 'f9',
    code: 'F9',
    title: '설정 (최소화 7항목)',
    route: '/settings',
    description: '과정·알림·복습알림·테마·글자크기·기본배속·계정(익명→로그인 승계)/내보내기/삭제',
    checkpoints: [
      '의도적 최소화 원칙에 따라 정확히 7개 설정 항목만 노출되는지 확인',
      'Clarity(라이트) ↔ Midnight(다크) 전환 및 JSON 데이터 내보내기 확인',
    ],
  },
  {
    id: 'ai_review',
    code: 'AI 자동검수',
    title: 'AI 강사 자동 검수 & 11월 42회차 DB',
    route: '/',
    description: '입트영 21회차 + 귀트영 21회차 = 총 42회차 11월 초판 DB 및 P5 AI 강사 자동 검수 배지',
    checkpoints: [
      '홈 상단에서 입이 트이는 영어(21회차) ↔ 귀가 트이는 영어(21회차) 전환 확인',
      '11월 회차 아카이브에서 원하는 날짜(Day 1~21)를 선택해 스크립트·노트·퀴즈 반영 확인',
      'AI 강사 검수 완료 배지 및 노트 하단 6번 AI 강사 코멘트 노출 확인',
    ],
  },
];

const STATUS_OPTIONS: Array<{ value: ContentStatus; label: string }> = [
  { value: 'verified', label: '✅ verified' },
  { value: 'ai_draft', label: 'AI 초안' },
  { value: 'collecting', label: '⏳ collecting' },
  { value: 'no_broadcast', label: '휴일' },
  { value: 'failed', label: '✕ failed' },
];

export const QaWorkbenchPage: React.FC = () => {
  const navigate = useNavigate();
  const profile = useRoutineStore((s) => s.profile);
  const cards = useRoutineStore((s) => s.cards);
  const progress = useRoutineStore((s) => s.progress);
  const mistakes = useRoutineStore((s) => s.mistakes);
  const isOnline = useRoutineStore((s) => s.isOnline);
  const updateSettings = useRoutineStore((s) => s.updateSettings);
  const setCourse = useRoutineStore((s) => s.setCourse);
  const setContentStatusOverride = useRoutineStore((s) => s.setContentStatusOverride);
  const setSimulatedOnline = useRoutineStore((s) => s.setSimulatedOnline);
  const seedRichMockData = useRoutineStore((s) => s.seedRichMockData);
  const clearToEmptyState = useRoutineStore((s) => s.clearToEmptyState);
  const showToast = useRoutineStore((s) => s.showToast);
  const { content } = useActiveContent();

  const [checks, setChecks] = useState<Record<string, SavedCheckState>>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      return raw ? (JSON.parse(raw) as Record<string, SavedCheckState>) : {};
    } catch {
      return {};
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(checks));
    } catch {
      // ignore storage quota
    }
  }, [checks]);

  const dueInfo = getDueCards(cards, new Date());
  const unresolvedCount = mistakes.filter((m) => !m.resolved).length;
  const passCount = FEATURE_TESTS.filter((f) => checks[f.id]?.status === 'pass').length;
  const fixCount = FEATURE_TESTS.filter((f) => checks[f.id]?.status === 'fix').length;

  const setItemCheck = (id: string, patch: Partial<SavedCheckState>) => {
    setChecks((prev) => ({
      ...prev,
      [id]: {
        status: prev[id]?.status ?? 'pending',
        memo: prev[id]?.memo ?? '',
        ...patch,
      },
    }));
  };

  const handleCopyFixNotes = async () => {
    const fixItems = FEATURE_TESTS.filter(
      (f) => checks[f.id]?.status === 'fix' || Boolean(checks[f.id]?.memo?.trim()),
    );
    if (fixItems.length === 0) {
      showToast('수정 필요로 표시하거나 메모를 적은 항목이 없습니다.');
      return;
    }
    const text = [
      '## English Daily 화면 QA 수정 요청 목록',
      ...fixItems.map((f) => {
        const st = checks[f.id];
        const tag = st?.status === 'fix' ? '[수정 필요]' : `[${st?.status ?? '메모'}]`;
        return `- ${tag} ${f.code} ${f.title}: ${st?.memo?.trim() || '(상세 메모 작성)'}`;
      }),
    ].join('\n');
    try {
      await navigator.clipboard.writeText(text);
      showToast('수정 요청 메모를 클립보드에 복사했습니다. 채팅에 바로 붙여넣으세요!');
    } catch {
      showToast('복사를 지원하지 않는 환경입니다.');
    }
  };

  return (
    <div className={styles.stack}>
      <div className={styles.rowBetween}>
        <div>
          <span className="type-caption">INTERACTIVE QA MOCKUP HUB</span>
          <h1 className="type-display">기능 테스트 목업 워크벤치</h1>
        </div>
        <div className={styles.rowWrap}>
          <Badge tone="success">통과 {passCount}/{FEATURE_TESTS.length}</Badge>
          {fixCount > 0 && <Badge tone="danger">수정 필요 {fixCount}건</Badge>}
          <Button variant="primary" onClick={() => void handleCopyFixNotes()}>
            수정 요청 메모 복사
          </Button>
        </div>
      </div>

      {/* Live State Summary */}
      <div className={styles.statsGrid}>
        <div className={styles.statCard}>
          <span className="type-caption">현재 과정 / 상태</span>
          <span className={styles.statValue} style={{ fontSize: 16 }}>
            {profile.course === 'ipteu' ? '입트영' : '귀트영'} · {content?.status ?? '-'}
          </span>
        </div>
        <div className={styles.statCard}>
          <span className="type-caption">SRS 복습 대기</span>
          <span className={styles.statValue}>
            {dueInfo.dueCards.length}
            {dueInfo.overflowCount > 0 ? ` (+${dueInfo.overflowCount})` : ''}
          </span>
        </div>
        <div className={styles.statCard}>
          <span className="type-caption">미해결 오답</span>
          <span className={styles.statValue}>{unresolvedCount}건</span>
        </div>
        <div className={styles.statCard}>
          <span className="type-caption">기록 일수 / 스트릭</span>
          <span className={styles.statValue}>
            {progress.length}건 · 🔥{profile.streak.current}일
          </span>
        </div>
      </div>

      {/* 1-Click Scenario & Mock Data Injector */}
      <Card>
        <div className={styles.stack}>
          <div>
            <span className="type-caption">1. 시나리오 · 목업 데이터 원클릭 제어</span>
            <h2 className="type-title" style={{ marginTop: 4 }}>
              화면 상태를 즉시 바꿔가며 테스트하세요
            </h2>
          </div>

          <div className={styles.rowWrap}>
            <Button variant="primary" onClick={() => void seedRichMockData()}>
              ✨ 풀 테스트 데이터 주입 (카드 45·히트맵 12주·오답 6유형)
            </Button>
            <Button variant="secondary" onClick={() => void clearToEmptyState()}>
              🧹 빈 상태(Empty State) 초기화
            </Button>
            <Button
              variant={isOnline ? 'secondary' : 'danger'}
              onClick={() => setSimulatedOnline(!isOnline)}
            >
              {isOnline ? '📡 오프라인 시뮬레이션 켜기' : '✓ 온라인 모드로 복귀'}
            </Button>
          </div>

          {/* Theme / Course / Font quick bar */}
          <div className={styles.rowWrap}>
            <span className="type-caption" style={{ minWidth: 68 }}>
              테마
            </span>
            {(
              [
                ['light', '☀️ Clarity(라이트)'],
                ['dark', '🌙 Midnight(다크)'],
                ['system', '🖥 시스템 자동'],
              ] as Array<[ThemePreference, string]>
            ).map(([val, label]) => (
              <Button
                key={val}
                variant={profile.theme === val ? 'primary' : 'secondary'}
                onClick={() => void updateSettings({ theme: val })}
              >
                {label}
              </Button>
            ))}
          </div>

          <div className={styles.rowWrap}>
            <span className="type-caption" style={{ minWidth: 68 }}>
              과정
            </span>
            {(
              [
                ['ipteu', '입트영 · B1–B2 말하기 (Q1·Q4·Q6×2·Q7)'],
                ['gwiteu', '귀트영 · B2–C1 청취 (Q1×2·Q3×2·Q5×2·Q2)'],
              ] as Array<[Course, string]>
            ).map(([c, label]) => (
              <Button
                key={c}
                variant={profile.course === c ? 'primary' : 'secondary'}
                onClick={() => void setCourse(c)}
              >
                {label}
              </Button>
            ))}
          </div>

          <div className={styles.rowWrap}>
            <span className="type-caption" style={{ minWidth: 68 }}>
              글자 크기
            </span>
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

          <div className={styles.rowWrap}>
            <span className="type-caption" style={{ minWidth: 68 }}>
              방송 상태
            </span>
            {STATUS_OPTIONS.map((st) => (
              <Button
                key={st.value}
                variant={content?.status === st.value ? 'primary' : 'secondary'}
                onClick={async () => {
                  await setContentStatusOverride(st.value);
                }}
              >
                {st.label}
              </Button>
            ))}
            <Button variant="ghost" onClick={() => navigate('/')}>
              홈에서 상태 확인 →
            </Button>
          </div>
        </div>
      </Card>

      {/* Feature-by-Feature Interactive Checklist & Direct Screen Launcher */}
      <div className={styles.stack}>
        <span className="type-caption">2. 기능별 화면 열기 &amp; 수정 메모 기록 (F1~F9 + AI 자동검수)</span>
        {FEATURE_TESTS.map((item) => {
          const st = checks[item.id] ?? { status: 'pending', memo: '' };
          return (
            <Card key={item.id}>
              <div className={styles.stack}>
                <div className={styles.rowBetween}>
                  <div className={styles.rowWrap}>
                    <Badge tone="accent">{item.code}</Badge>
                    <h3 className="type-title">{item.title}</h3>
                    {st.status === 'pass' && <Badge tone="success">✓ 통과</Badge>}
                    {st.status === 'fix' && <Badge tone="danger">✎ 수정 필요</Badge>}
                  </div>
                  <div className={styles.rowWrap}>
                    {item.externalUrl ? (
                      <a
                        href={item.externalUrl}
                        target="_blank"
                        rel="noreferrer"
                        style={{ textDecoration: 'none' }}
                      >
                        <Button variant="primary">새 창으로 열기 ↗</Button>
                      </a>
                    ) : (
                      <Button variant="primary" onClick={() => navigate(item.route)}>
                        화면 열기 →
                      </Button>
                    )}
                  </div>
                </div>

                <p className={styles.mutedText} style={{ fontSize: 13 }}>
                  {item.description}
                </p>

                <ul style={{ margin: 0, paddingLeft: 18, fontSize: 13, color: 'var(--text)' }}>
                  {item.checkpoints.map((cp, idx) => (
                    <li key={idx}>{cp}</li>
                  ))}
                </ul>

                <div className={styles.rowWrap}>
                  <Button
                    variant={st.status === 'pass' ? 'primary' : 'secondary'}
                    onClick={() => setItemCheck(item.id, { status: 'pass' })}
                  >
                    ✓ 통과
                  </Button>
                  <Button
                    variant={st.status === 'fix' ? 'danger' : 'secondary'}
                    onClick={() => setItemCheck(item.id, { status: 'fix' })}
                  >
                    ✎ 수정 필요
                  </Button>
                  <Button
                    variant="ghost"
                    onClick={() => setItemCheck(item.id, { status: 'pending' })}
                  >
                    초기화
                  </Button>
                  <input
                    type="text"
                    className={styles.input}
                    style={{ flex: 1, minWidth: 200 }}
                    value={st.memo}
                    onChange={(e) => setItemCheck(item.id, { memo: e.target.value })}
                    placeholder="이 화면에서 수정하고 싶은 점을 메모하세요..."
                    aria-label={`${item.title} 수정 메모`}
                  />
                </div>
              </div>
            </Card>
          );
        })}
      </div>
    </div>
  );
};
