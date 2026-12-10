import type { DailyContent, ScriptLine } from '@routine/core';

export type PlaybackSpeed = 0.6 | 0.75 | 1.0 | 1.25 | 1.5;
export type RepeatCount = 0 | 1 | 3 | 5 | -1; // 0 = off, -1 = infinity

export interface AudioEngineSnapshot {
  contentId: string | null;
  isPlaying: boolean;
  currentTimeMs: number;
  durationMs: number;
  speed: PlaybackSpeed;
  activeLineIdx: number;
  repeatLineIdx: number | null;
  repeatCount: RepeatCount;
  repeatRemaining: number;
}

type Listener = (snapshot: AudioEngineSnapshot) => void;

/**
 * Persistent audio controller that survives route transitions (Spec 1.3 & QA-PL-03).
 * Uses HTMLAudioElement for real audio URLs and a 60ms precision timeline + Web Speech API
 * for `synth://` demo episodes so sync highlight, ±5s seek, speed, and A-B repeat all work live.
 */
class PersistentAudioEngine {
  private audioEl: HTMLAudioElement | null = null;
  private content: DailyContent | null = null;
  private rafTimer: number | null = null;
  private lastTickMs = 0;
  private lastSpokenIdx = -1;
  private listeners = new Set<Listener>();

  private state: AudioEngineSnapshot = {
    contentId: null,
    isPlaying: false,
    currentTimeMs: 0,
    durationMs: 0,
    speed: 1.0,
    activeLineIdx: 0,
    repeatLineIdx: null,
    repeatCount: 0,
    repeatRemaining: 0,
  };

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    listener(this.state);
    return () => {
      this.listeners.delete(listener);
    };
  }

  getSnapshot(): AudioEngineSnapshot {
    return this.state;
  }

  loadContent(content: DailyContent, defaultSpeed?: PlaybackSpeed): void {
    if (this.content?.id === content.id) return;
    this.pause();
    this.content = content;
    this.lastSpokenIdx = -1;

    const lastLineEnd = content.script[content.script.length - 1]?.endMs ?? 0;
    const durationMs = Math.max(content.durationSec * 1000, lastLineEnd, 1000);

    if (this.audioEl) {
      this.audioEl.pause();
      this.audioEl = null;
    }

    if (content.audioRef && /^https?:\/\//.test(content.audioRef)) {
      const el = new Audio(content.audioRef);
      el.preservesPitch = true;
      el.playbackRate = defaultSpeed ?? this.state.speed;
      this.audioEl = el;
    }

    this.state = {
      contentId: content.id,
      isPlaying: false,
      currentTimeMs: 0,
      durationMs,
      speed: defaultSpeed ?? this.state.speed,
      activeLineIdx: 0,
      repeatLineIdx: null,
      repeatCount: 0,
      repeatRemaining: 0,
    };

    this.setupMediaSession(content);
    this.emit();
  }

  play(): void {
    if (!this.content) return;
    if (this.state.currentTimeMs >= this.state.durationMs) {
      this.state.currentTimeMs = 0;
      this.state.activeLineIdx = 0;
      this.lastSpokenIdx = -1;
    }

    this.state.isPlaying = true;
    this.lastTickMs = performance.now();

    if (this.audioEl) {
      this.audioEl.currentTime = this.state.currentTimeMs / 1000;
      this.audioEl.playbackRate = this.state.speed;
      void this.audioEl.play().catch(() => {
        // Fallback silently if autoplay blocked
      });
    } else {
      this.speakLineIfChanged(this.state.activeLineIdx);
    }

    this.startLoop();
    this.emit();
  }

  pause(): void {
    this.state.isPlaying = false;
    this.stopLoop();
    if (this.audioEl) {
      this.audioEl.pause();
    }
    this.cancelSpeech();
    this.emit();
  }

  togglePlay(): void {
    if (this.state.isPlaying) {
      this.pause();
    } else {
      this.play();
    }
  }

  seekToMs(ms: number): void {
    const clamped = Math.max(0, Math.min(this.state.durationMs, ms));
    this.state.currentTimeMs = clamped;
    const idx = this.findLineIndexAt(clamped);
    this.state.activeLineIdx = idx;
    if (this.audioEl) {
      this.audioEl.currentTime = clamped / 1000;
    } else if (this.state.isPlaying) {
      this.lastSpokenIdx = -1;
      this.speakLineIfChanged(idx);
    }
    this.emit();
  }

  seekBySeconds(deltaSec: number): void {
    this.seekToMs(this.state.currentTimeMs + deltaSec * 1000);
  }

  jumpToLine(lineIdx: number, autoPlay = true): void {
    const line = this.content?.script[lineIdx];
    if (!line) return;
    this.state.activeLineIdx = lineIdx;
    this.state.currentTimeMs = line.startMs;
    if (this.audioEl) {
      this.audioEl.currentTime = line.startMs / 1000;
    }
    this.lastSpokenIdx = -1;
    if (autoPlay) {
      this.play();
    } else {
      this.emit();
    }
  }

  stepLine(delta: -1 | 1): void {
    const count = this.content?.script.length ?? 0;
    if (count === 0) return;
    const nextIdx = Math.max(0, Math.min(count - 1, this.state.activeLineIdx + delta));
    this.jumpToLine(nextIdx, this.state.isPlaying);
  }

  setSpeed(speed: PlaybackSpeed): void {
    this.state.speed = speed;
    if (this.audioEl) {
      this.audioEl.playbackRate = speed;
      this.audioEl.preservesPitch = true;
    }
    this.emit();
  }

  /**
   * Cycles or sets A-B sentence repeat: off -> 1 -> 3 -> 5 -> ∞ (Spec F2 & QA-PL-02).
   */
  setSentenceRepeat(lineIdx: number, count: RepeatCount): void {
    if (count === 0) {
      this.state.repeatLineIdx = null;
      this.state.repeatCount = 0;
      this.state.repeatRemaining = 0;
    } else {
      this.state.repeatLineIdx = lineIdx;
      this.state.repeatCount = count;
      this.state.repeatRemaining = count;
      this.jumpToLine(lineIdx, true);
    }
    this.emit();
  }

  cycleActiveLineRepeat(): void {
    const order: RepeatCount[] = [0, 1, 3, 5, -1];
    const currentPos =
      this.state.repeatLineIdx === this.state.activeLineIdx
        ? order.indexOf(this.state.repeatCount)
        : 0;
    const nextCount = order[(currentPos + 1) % order.length] ?? 0;
    this.setSentenceRepeat(this.state.activeLineIdx, nextCount);
  }

  speakSnippet(text: string, rate: number = this.state.speed): void {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    try {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(text);
      utter.lang = 'en-US';
      utter.rate = rate;
      window.speechSynthesis.speak(utter);
    } catch {
      // Ignore synthesis errors in restricted environments
    }
  }

  private startLoop(): void {
    this.stopLoop();
    this.rafTimer = window.setInterval(() => this.tick(), 60);
  }

  private stopLoop(): void {
    if (this.rafTimer !== null) {
      window.clearInterval(this.rafTimer);
      this.rafTimer = null;
    }
  }

  private tick(): void {
    if (!this.state.isPlaying || !this.content) return;
    const now = performance.now();
    const elapsed = (now - this.lastTickMs) * this.state.speed;
    this.lastTickMs = now;

    if (this.audioEl) {
      this.state.currentTimeMs = this.audioEl.currentTime * 1000;
    } else {
      this.state.currentTimeMs += elapsed;
    }

    // Handle A-B sentence repeat loop
    if (this.state.repeatLineIdx !== null) {
      const targetLine = this.content.script[this.state.repeatLineIdx];
      if (targetLine && this.state.currentTimeMs >= targetLine.endMs) {
        if (this.state.repeatRemaining === -1 || this.state.repeatRemaining > 1) {
          if (this.state.repeatRemaining > 1) {
            this.state.repeatRemaining -= 1;
          }
          this.state.currentTimeMs = targetLine.startMs;
          if (this.audioEl) this.audioEl.currentTime = targetLine.startMs / 1000;
          this.lastSpokenIdx = -1;
          this.speakLineIfChanged(this.state.repeatLineIdx);
          this.emit();
          return;
        } else {
          // Completed requested repeats
          this.state.repeatLineIdx = null;
          this.state.repeatCount = 0;
          this.state.repeatRemaining = 0;
        }
      }
    }

    if (this.state.currentTimeMs >= this.state.durationMs) {
      this.state.currentTimeMs = this.state.durationMs;
      this.pause();
      return;
    }

    const idx = this.findLineIndexAt(this.state.currentTimeMs);
    if (idx !== this.state.activeLineIdx) {
      this.state.activeLineIdx = idx;
      if (!this.audioEl) {
        this.speakLineIfChanged(idx);
      }
    }

    this.emit();
  }

  private findLineIndexAt(ms: number): number {
    const lines: ScriptLine[] = this.content?.script ?? [];
    if (lines.length === 0) return 0;
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i]!;
      if (ms >= line.startMs && ms < line.endMs) return i;
    }
    return lines.length - 1;
  }

  private speakLineIfChanged(idx: number): void {
    if (idx === this.lastSpokenIdx) return;
    const line = this.content?.script[idx];
    if (!line) return;
    this.lastSpokenIdx = idx;
    this.speakSnippet(line.en, this.state.speed);
  }

  private cancelSpeech(): void {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // noop
      }
    }
  }

  private setupMediaSession(content: DailyContent): void {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
    try {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: content.title,
        artist: content.course === 'ipteu' ? 'English Daily · 입이 트이는 영어' : 'English Daily · 귀가 트이는 영어',
        album: `Day ${content.dayNo} (${content.date})`,
      });
      navigator.mediaSession.setActionHandler('play', () => this.play());
      navigator.mediaSession.setActionHandler('pause', () => this.pause());
      navigator.mediaSession.setActionHandler('seekbackward', () => this.seekBySeconds(-5));
      navigator.mediaSession.setActionHandler('seekforward', () => this.seekBySeconds(5));
    } catch {
      // Ignore if MediaSession unsupported
    }
  }

  private emit(): void {
    const snapshot: AudioEngineSnapshot = { ...this.state };
    for (const listener of this.listeners) {
      listener(snapshot);
    }
  }
}

export const audioEngine = new PersistentAudioEngine();
