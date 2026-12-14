import React, { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import { getCourseLabel, getDueCards } from '@routine/core';
import {
  Badge,
  Button,
  Card,
  IconBarChart,
  IconBookmark,
  IconCalendar,
  IconHeadphones,
  IconHome,
  IconLayers,
  IconMic,
  IconSettings,
  IconSparkles,
  Toast,
} from '@routine/ui';
import { useActiveContent } from '../hooks/useActiveContent';
import { audioEngine } from '../services/audioEngine';
import { useRoutineStore } from '../store/useRoutineStore';
import { MiniPlayer } from './MiniPlayer';
import styles from './AppShell.module.css';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

const INSTALL_DISMISS_KEY = 'english_daily_install_dismissed_at';
const FOURTEEN_DAYS_MS = 14 * 24 * 60 * 60 * 1000;

const PRIMARY_TABS = [
  { to: '/', label: '커리큘럼', Icon: IconHome },
  { to: '/study', label: '학습실', Icon: IconHeadphones },
  { to: '/vault', label: '표현함', Icon: IconBookmark },
  { to: '/flashcards', label: '암기', Icon: IconLayers },
  { to: '/records', label: '기록', Icon: IconBarChart },
] as const;

export const AppShell: React.FC = () => {
  const navigate = useNavigate();
  const isOnline = useRoutineStore((s) => s.isOnline);
  const profile = useRoutineStore((s) => s.profile);
  const cards = useRoutineStore((s) => s.cards);
  const mistakes = useRoutineStore((s) => s.mistakes);
  const toast = useRoutineStore((s) => s.toast);
  const setCourse = useRoutineStore((s) => s.setCourse);
  const saveExpressionCard = useRoutineStore((s) => s.saveExpressionCard);
  const { content } = useActiveContent();

  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [showIosHint, setShowIosHint] = useState(false);

  const dueInfo = getDueCards(cards, new Date());
  const unresolvedMistakes = mistakes.filter((m) => !m.resolved).length;
  const iconSrc = `${import.meta.env.BASE_URL || '/'}icons/icon-192.png`;

  useEffect(() => {
    const dismissedAt = Number(localStorage.getItem(INSTALL_DISMISS_KEY) || '0');
    const cooledDown = Date.now() - dismissedAt > FOURTEEN_DAYS_MS;

    const handler = (e: Event) => {
      e.preventDefault();
      if (cooledDown) setInstallPrompt(e as BeforeInstallPromptEvent);
    };
    window.addEventListener('beforeinstallprompt', handler);

    const ua = navigator.userAgent;
    const isIos = /iPhone|iPad|iPod/i.test(ua);
    const isStandalone =
      window.matchMedia?.('(display-mode: standalone)').matches ||
      ('standalone' in navigator && Boolean((navigator as { standalone?: boolean }).standalone));
    if (isIos && !isStandalone && cooledDown) {
      setShowIosHint(true);
    }

    return () => window.removeEventListener('beforeinstallprompt', handler);
  }, []);

  // PC Keyboard Shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isEditing =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);
      if (isEditing || e.metaKey || e.ctrlKey || e.altKey) return;

      if (e.code === 'Space') {
        e.preventDefault();
        audioEngine.togglePlay();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        audioEngine.seekBySeconds(-5);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        audioEngine.seekBySeconds(5);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        audioEngine.stepLine(-1);
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        audioEngine.stepLine(1);
      } else if (e.key.toLowerCase() === 'r') {
        e.preventDefault();
        audioEngine.cycleActiveLineRepeat();
      } else if (e.key.toLowerCase() === 's') {
        if (!content?.note) return;
        const activeIdx = audioEngine.getSnapshot().activeLineIdx;
        const line = content.script[activeIdx];
        const expId = line?.highlights[0]?.expId;
        const exp =
          content.note.keyExpressions.find((k) => k.id === expId) ??
          content.note.keyExpressions[0];
        if (exp) {
          e.preventDefault();
          void saveExpressionCard(exp, content);
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [content, saveExpressionCard]);

  const handleInstall = async () => {
    if (!installPrompt) return;
    await installPrompt.prompt();
    const choice = await installPrompt.userChoice;
    if (choice.outcome === 'dismissed') {
      localStorage.setItem(INSTALL_DISMISS_KEY, String(Date.now()));
    }
    setInstallPrompt(null);
  };

  const dismissInstall = () => {
    localStorage.setItem(INSTALL_DISMISS_KEY, String(Date.now()));
    setInstallPrompt(null);
    setShowIosHint(false);
  };

  const courseInfo = content ? getCourseLabel(content.course) : null;
  const activeCourse = profile.course;

  const renderCourseSwitcher = () => (
    <div className={styles.courseSwitcher} role="tablist" aria-label="학습 모드 전환">
      <button
        type="button"
        role="tab"
        aria-selected={activeCourse === 'gwiteu'}
        className={`${styles.courseBtn} ${activeCourse === 'gwiteu' ? styles.courseBtnListen : ''}`}
        onClick={() => void setCourse('gwiteu')}
      >
        <IconHeadphones size={15} />
        <span>Listening</span>
      </button>
      <button
        type="button"
        role="tab"
        aria-selected={activeCourse === 'ipteu'}
        className={`${styles.courseBtn} ${activeCourse === 'ipteu' ? styles.courseBtnSpeak : ''}`}
        onClick={() => void setCourse('ipteu')}
      >
        <IconMic size={15} />
        <span>Speaking</span>
      </button>
    </div>
  );

  return (
    <div className={styles.shell}>
      {!isOnline && (
        <div className={styles.bannerBar} role="status">
          <span>
            오프라인 모드 — 저장된 콘텐츠·암기·표현 아카이브를 계속 사용할 수 있으며 온라인 복귀 시 자동 동기화됩니다.
          </span>
        </div>
      )}

      {installPrompt && (
        <div className={styles.installBar}>
          <span>English Daily를 앱으로 설치하면 홈 화면에서 1초 만에 바로 학습할 수 있습니다.</span>
          <div className={styles.installActions}>
            <Button variant="primary" onClick={() => void handleInstall()}>
              앱 설치
            </Button>
            <Button variant="ghost" onClick={dismissInstall}>
              14일간 숨기기
            </Button>
          </div>
        </div>
      )}

      {showIosHint && (
        <div className={styles.installBar}>
          <span>
            iPhone 설치 안내: Safari 공유 버튼 → &quot;홈 화면에 추가&quot;로 English Daily 앱 아이콘을 추가할 수 있습니다.
          </span>
          <Button variant="ghost" onClick={dismissInstall}>
            확인
          </Button>
        </div>
      )}

      {/* Mobile & Tablet Fixed Frosted Header with always-visible Listening / Speaking switcher */}
      <header className={styles.mobileHeader}>
        <div className={styles.mobileHeaderTop}>
          <Link to="/" className={styles.brand}>
            <img src={iconSrc} alt="" className={styles.brandIcon} />
            <span>English Daily</span>
          </Link>
          <div className={styles.headerActions}>
            <Link to="/flashcards" className={styles.headerLink}>
              암기 {dueInfo.totalDue > 0 ? `(${dueInfo.totalDue})` : ''}
            </Link>
            <Link to="/settings" className={styles.headerLink} aria-label="설정">
              <IconSettings size={17} />
            </Link>
          </div>
        </div>
        {renderCourseSwitcher()}
      </header>

      <div className={styles.layoutGrid}>
        {/* PC 200px Side Navigation */}
        <aside className={styles.sideNav} aria-label="주 내비게이션">
          <Link to="/" className={styles.brand}>
            <img src={iconSrc} alt="" className={styles.brandIcon} />
            <span>English Daily</span>
          </Link>

          {renderCourseSwitcher()}

          <nav className={styles.sideNavList}>
            {PRIMARY_TABS.map(({ to, label, Icon }) => (
              <NavLink
                key={to}
                to={to}
                end={to === '/'}
                className={({ isActive }) =>
                  `${styles.sideLink} ${isActive ? styles.sideLinkActive : ''}`
                }
              >
                <Icon size={18} />
                <span>{label}</span>
                {to === '/vault' && unresolvedMistakes > 0 && (
                  <Badge tone="danger">{unresolvedMistakes}</Badge>
                )}
                {to === '/flashcards' && dueInfo.totalDue > 0 && (
                  <Badge tone="accent">{dueInfo.totalDue}</Badge>
                )}
              </NavLink>
            ))}
          </nav>

          <div className={styles.sideSection}>
            <span className="type-caption">도구 · 설정</span>
            <NavLink
              to="/weekend"
              className={({ isActive }) =>
                `${styles.sideLink} ${isActive ? styles.sideLinkActive : ''}`
              }
            >
              <IconCalendar size={18} />
              <span>주말 복습</span>
            </NavLink>
            <NavLink
              to="/settings"
              className={({ isActive }) =>
                `${styles.sideLink} ${isActive ? styles.sideLinkActive : ''}`
              }
            >
              <IconSettings size={18} />
              <span>설정</span>
            </NavLink>
            <NavLink
              to="/qa"
              className={({ isActive }) =>
                `${styles.sideLink} ${isActive ? styles.sideLinkActive : ''}`
              }
            >
              <IconSparkles size={18} />
              <span>QA 목업</span>
            </NavLink>
          </div>
        </aside>

        {/* Main View */}
        <main className={styles.main} id="main-content">
          <Outlet />
        </main>

        {/* Tablet & PC Contextual Companion Panel */}
        <aside className={styles.rightPanel} aria-label="보조 학습 패널">
          <Card>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span className="type-caption">
                {courseInfo ? `${courseInfo.shortName} · ${content?.difficultyRange}` : '학습 요약'}
              </span>
              {content && <Badge tone="neutral">{content.topicCategory}</Badge>}
            </div>
            <h2 className="type-title" style={{ marginTop: 8, marginBottom: 12 }}>
              {content?.titleKo ?? '오늘의 콘텐츠'}
            </h2>
            {content?.note ? (
              <div style={{ display: 'grid', gap: 10 }}>
                {content.note.keyExpressions.slice(0, 4).map((exp) => (
                  <div
                    key={exp.id}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: 8,
                    }}
                  >
                    <div style={{ minWidth: 0 }}>
                      <strong style={{ fontSize: 13 }}>{exp.expr}</strong>
                      <div style={{ fontSize: 12, color: 'var(--muted)' }}>{exp.meaningKo}</div>
                    </div>
                    <Button
                      variant="ghost"
                      onClick={() => void saveExpressionCard(exp, content)}
                      aria-label={`${exp.expr} 아카이브 저장`}
                    >
                      <IconBookmark size={16} />
                    </Button>
                  </div>
                ))}
              </div>
            ) : (
              <p style={{ color: 'var(--muted)', margin: 0 }}>노트 준비 중입니다.</p>
            )}
            <div style={{ marginTop: 14, display: 'grid', gap: 8 }}>
              <Button variant="primary" fullWidth onClick={() => navigate('/quiz')}>
                오늘의 퀴즈 ({content?.quiz.length ?? 0}문항)
              </Button>
              <Button variant="secondary" fullWidth onClick={() => navigate('/vault')}>
                주제별 표현 아카이브 ({cards.length})
              </Button>
            </div>
          </Card>

          <Card subtle>
            <details>
              <summary
                className="type-caption"
                style={{ cursor: 'pointer', listStyle: 'none', display: 'flex', justifyContent: 'space-between' }}
              >
                <span>키보드 단축키</span>
                <span>▾</span>
              </summary>
              <ul className={styles.shortcutList}>
                <li>
                  <span className={styles.shortcutKey}>Space</span> 재생 / 일시정지
                </li>
                <li>
                  <span className={styles.shortcutKey}>←/→</span> ±5초 ·{' '}
                  <span className={styles.shortcutKey}>↑/↓</span> 문장 이동
                </li>
                <li>
                  <span className={styles.shortcutKey}>R</span> 구간반복 ·{' '}
                  <span className={styles.shortcutKey}>S</span> 표현 저장
                </li>
                <li>
                  <span className={styles.shortcutKey}>1~4</span> 선지 ·{' '}
                  <span className={styles.shortcutKey}>Enter</span> 제출
                </li>
              </ul>
            </details>
          </Card>
        </aside>
      </div>

      {/* Desktop persistent Mini Player */}
      <div className={styles.desktopMiniWrap}>
        <MiniPlayer />
      </div>

      {/* Mobile Fixed Dock: Mini Player pinned above 5 Bottom Tabs */}
      <div className={styles.mobileDock}>
        <MiniPlayer />
        <nav className={styles.bottomNav} aria-label="하단 탭 내비게이션">
          {PRIMARY_TABS.map(({ to, label, Icon }) => (
            <NavLink
              key={to}
              to={to}
              end={to === '/'}
              className={({ isActive }) =>
                `${styles.tabLink} ${isActive ? styles.tabLinkActive : ''}`
              }
            >
              <Icon size={20} />
              <span>{label}</span>
            </NavLink>
          ))}
        </nav>
      </div>

      <Toast message={toast} />
    </div>
  );
};
