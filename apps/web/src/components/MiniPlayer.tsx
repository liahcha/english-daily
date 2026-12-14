import React, { useEffect } from 'react';
import { getCourseLabel } from '@routine/core';
import { IconPause, IconPlay } from '@routine/ui';
import { useActiveContent } from '../hooks/useActiveContent';
import { useAudioSnapshot } from '../hooks/useAudioSnapshot';
import { audioEngine, type PlaybackSpeed } from '../services/audioEngine';
import { useRoutineStore } from '../store/useRoutineStore';
import styles from './MiniPlayer.module.css';

const SPEEDS: PlaybackSpeed[] = [0.6, 0.75, 1.0, 1.25, 1.5];

function formatTime(ms: number): string {
  const sec = Math.max(0, Math.floor(ms / 1000));
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export const MiniPlayer: React.FC = () => {
  const { content } = useActiveContent();
  const defaultSpeed = useRoutineStore((s) => s.profile.defaultSpeed as PlaybackSpeed);
  const snap = useAudioSnapshot();

  useEffect(() => {
    if (content && content.script.length > 0 && snap.contentId !== content.id) {
      audioEngine.loadContent(content, defaultSpeed);
    }
  }, [content, defaultSpeed, snap.contentId]);

  if (!content || content.script.length === 0) return null;

  const pct = snap.durationMs > 0 ? Math.min(100, (snap.currentTimeMs / snap.durationMs) * 100) : 0;
  const activeLine = content.script[snap.activeLineIdx];
  const courseLabel = getCourseLabel(content.course);

  const cycleSpeed = () => {
    const idx = SPEEDS.indexOf(snap.speed);
    const next = SPEEDS[(idx + 1) % SPEEDS.length] ?? 1.0;
    audioEngine.setSpeed(next);
  };

  const handleTrackClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    audioEngine.seekToMs(ratio * snap.durationMs);
  };

  return (
    <section className={styles.miniPlayer} aria-label="미니 오디오 플레이어">
      <div className="sr-only" aria-live="polite" aria-atomic="true">
        {snap.isPlaying && activeLine ? `현재 문장: ${activeLine.en}` : ''}
      </div>

      <div
        className={styles.progressTrack}
        onClick={handleTrackClick}
        role="slider"
        tabIndex={0}
        aria-label="재생 위치"
        aria-valuemin={0}
        aria-valuemax={Math.round(snap.durationMs / 1000)}
        aria-valuenow={Math.round(snap.currentTimeMs / 1000)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowLeft') audioEngine.seekBySeconds(-5);
          if (e.key === 'ArrowRight') audioEngine.seekBySeconds(5);
        }}
      >
        <div className={styles.progressFill} style={{ width: `${pct}%` }} />
      </div>

      <div className={styles.row}>
        <div className={styles.meta}>
          <div className={styles.title}>
            [{courseLabel.shortName}] {content.title}
          </div>
          <div className={styles.sub}>
            {formatTime(snap.currentTimeMs)} / {formatTime(snap.durationMs)}
            {snap.voiceName ? ` · 🎙 ${snap.voiceName}` : ''}
            {snap.repeatLineIdx !== null && (
              <>
                {' '}
                · 구간반복(
                {snap.repeatRemaining === -1 ? '∞' : `${snap.repeatRemaining}회`})
              </>
            )}
          </div>
        </div>

        <div className={styles.controls}>
          <button
            type="button"
            className={styles.iconBtn}
            onClick={() => audioEngine.seekBySeconds(-5)}
            aria-label="5초 뒤로"
          >
            -5s
          </button>
          <button
            type="button"
            className={`${styles.iconBtn} ${styles.playBtn}`}
            onClick={() => audioEngine.togglePlay()}
            aria-label={snap.isPlaying ? '일시정지' : '재생'}
          >
            {snap.isPlaying ? <IconPause size={18} /> : <IconPlay size={18} />}
          </button>
          <button
            type="button"
            className={styles.iconBtn}
            onClick={() => audioEngine.seekBySeconds(5)}
            aria-label="5초 앞으로"
          >
            +5s
          </button>
          <button
            type="button"
            className={styles.iconBtn}
            onClick={cycleSpeed}
            aria-label={`재생 배속 ${snap.speed}배`}
          >
            {snap.speed}×
          </button>
        </div>
      </div>
    </section>
  );
};
