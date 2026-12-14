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
  totalLines: number;
  repeatLineIdx: number | null;
  repeatCount: RepeatCount;
  repeatRemaining: number;
  voiceName: string;
}

const VOICE_STORAGE_KEY = 'english_daily_preferred_voice';

type Listener = (snapshot: AudioEngineSnapshot) => void;

const NOVELTY_VOICE_BLACKLIST = [
  'whisper',
  'bells',
  'boing',
  'bubbles',
  'cellos',
  'zarvox',
  'trinoids',
  'bad news',
  'good news',
  'albert',
  'bahh',
  'jester',
  'organ',
  'superstar',
  'wobble',
  'ralph',
  'fred',
  'junior',
  'kathy',
  'eddy',
  'flo',
  'grandma',
  'grandpa',
  'reed',
  'rocko',
  'sandy',
  'shelley',
];

const PREFERRED_FEMALE_VOICES = [
  'ava (premium)',
  'zoe (premium)',
  'samantha (enhanced)',
  'allison (enhanced)',
  'nicky (enhanced)',
  'google us english',
  'microsoft aria online',
  'microsoft jenny online',
  'microsoft ava online',
  'samantha',
  'ava',
  'zoe',
  'allison',
  'karen',
  'moira',
  'tessa',
  'victoria',
  'microsoft zira',
  'google uk english female',
];

function isBlacklistedVoice(name: string): boolean {
  const lower = name.toLowerCase();
  return NOVELTY_VOICE_BLACKLIST.some((bad) => lower.includes(bad));
}

function rankFemaleEnglishVoice(voice: SpeechSynthesisVoice): number {
  const nameLower = voice.name.toLowerCase();
  const langLower = voice.lang.toLowerCase();

  if (!langLower.startsWith('en')) return -1000;
  if (isBlacklistedVoice(voice.name)) return -1000;

  let score = 0;
  if (langLower === 'en-us' || langLower === 'en_us') score += 50;
  else if (langLower === 'en-gb' || langLower === 'en_gb') score += 35;
  else score += 20;

  // Match preferred crisp female voices
  for (let i = 0; i < PREFERRED_FEMALE_VOICES.length; i++) {
    const target = PREFERRED_FEMALE_VOICES[i]!;
    if (nameLower === target || nameLower.includes(target)) {
      score += 500 - i * 20;
      break;
    }
  }

  if (/premium|enhanced|natural|neural|online/.test(nameLower)) score += 45;
  if (/female/.test(nameLower)) score += 30;
  // Deprioritize clearly male names when selecting crisp female voice
  if (/\b(alex|daniel|aaron|arthur|gordon|rishi|oliver|male|david|mark|guy)\b/.test(nameLower)) {
    score -= 120;
  }

  return score;
}

/**
 * Persistent audio controller that survives route transitions.
 * Selects an articulate, high-quality female English TTS voice (explicitly filtering out
 * broken/novelty voices like macOS Whisper) and uses utterance-driven line progression
 * so sentences never clip or distort.
 */
class PersistentAudioEngine {
  private audioEl: HTMLAudioElement | null = null;
  private content: DailyContent | null = null;
  private rafTimer: number | null = null;
  private ttsProgressTimer: number | null = null;
  private ttsLineStartedAt = 0;
  private speakTimer: number | null = null;
  private nextLineTimer: number | null = null;
  private selectedVoice: SpeechSynthesisVoice | null = null;
  private activeUtterance: SpeechSynthesisUtterance | null = null;
  private preferredVoiceName: string | null = null;
  private speakSeq = 0;
  private listeners = new Set<Listener>();

  private state: AudioEngineSnapshot = {
    contentId: null,
    isPlaying: false,
    currentTimeMs: 0,
    durationMs: 0,
    speed: 1.0,
    activeLineIdx: 0,
    totalLines: 0,
    repeatLineIdx: null,
    repeatCount: 0,
    repeatRemaining: 0,
    voiceName: 'English Female',
  };

  constructor() {
    if (typeof window !== 'undefined') {
      try {
        const saved = window.localStorage.getItem(VOICE_STORAGE_KEY);
        if (saved) this.preferredVoiceName = saved;
      } catch {
        // ignore storage restrictions
      }
      if ('speechSynthesis' in window) {
        this.refreshVoices();
        window.speechSynthesis.addEventListener?.('voiceschanged', () => {
          this.refreshVoices();
        });
      }
    }
  }

  private refreshVoices(): void {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    const voices = window.speechSynthesis.getVoices();
    if (!voices || voices.length === 0) return;

    if (this.preferredVoiceName) {
      const exact = voices.find((v) => v.name === this.preferredVoiceName);
      if (exact) {
        this.selectedVoice = exact;
        this.state.voiceName = exact.name;
        this.emit();
        return;
      }
    }

    const ranked = voices
      .map((v) => ({ v, score: rankFemaleEnglishVoice(v) }))
      .filter((x) => x.score > -500)
      .sort((a, b) => b.score - a.score);

    const best = ranked[0]?.v ?? null;
    if (best) {
      this.selectedVoice = best;
      this.state.voiceName = best.name;
      this.emit();
    }
  }

  getAvailableEnglishVoices(): SpeechSynthesisVoice[] {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return [];
    return window.speechSynthesis
      .getVoices()
      .filter((v) => v.lang.toLowerCase().startsWith('en') && !isBlacklistedVoice(v.name))
      .sort((a, b) => rankFemaleEnglishVoice(b) - rankFemaleEnglishVoice(a))
      .slice(0, 8);
  }

  setPreferredVoice(voiceName: string): void {
    this.preferredVoiceName = voiceName || null;
    if (typeof window !== 'undefined') {
      try {
        if (voiceName) window.localStorage.setItem(VOICE_STORAGE_KEY, voiceName);
        else window.localStorage.removeItem(VOICE_STORAGE_KEY);
      } catch {
        // ignore storage restrictions
      }
    }
    this.refreshVoices();
  }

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
      ...this.state,
      contentId: content.id,
      isPlaying: false,
      currentTimeMs: 0,
      durationMs,
      speed: defaultSpeed ?? this.state.speed,
      activeLineIdx: 0,
      totalLines: content.script.length,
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
    }

    this.state.isPlaying = true;

    if (this.audioEl) {
      this.audioEl.currentTime = this.state.currentTimeMs / 1000;
      this.audioEl.playbackRate = this.state.speed;
      void this.audioEl.play().catch(() => {});
      this.startHtmlAudioLoop();
    } else {
      this.playCurrentTtsLine();
    }

    this.emit();
  }

  pause(): void {
    this.state.isPlaying = false;
    this.stopLoop();
    this.cancelSpeech();
    if (this.audioEl) {
      this.audioEl.pause();
    }
    this.emit();
  }

  togglePlay(): void {
    if (this.state.isPlaying) this.pause();
    else this.play();
  }

  /** Plays the entire episode sequentially from line 0 to the end (clears single-line repeat). */
  playAllFromStart(content?: DailyContent): void {
    if (content && this.content?.id !== content.id) {
      this.loadContent(content);
    }
    if (!this.content || this.content.script.length === 0) return;

    this.state.repeatLineIdx = null;
    this.state.repeatCount = 0;
    this.state.repeatRemaining = 0;
    this.state.activeLineIdx = 0;
    this.state.currentTimeMs = 0;
    this.state.isPlaying = true;

    if (this.audioEl) {
      this.audioEl.currentTime = 0;
      this.audioEl.playbackRate = this.state.speed;
      void this.audioEl.play().catch(() => {});
      this.startHtmlAudioLoop();
    } else {
      this.playCurrentTtsLine();
    }
    this.emit();
  }

  seekToMs(ms: number): void {
    if (!this.content || this.content.script.length === 0) return;
    const clamped = Math.max(0, Math.min(this.state.durationMs, ms));
    const idx = this.findLineIndexAt(clamped);
    if (idx !== this.state.repeatLineIdx) {
      this.state.repeatLineIdx = null;
      this.state.repeatCount = 0;
      this.state.repeatRemaining = 0;
    }
    this.state.activeLineIdx = idx;
    if (this.audioEl) {
      this.state.currentTimeMs = clamped;
      this.audioEl.currentTime = clamped / 1000;
    } else {
      const targetLine = this.content.script[idx];
      this.state.currentTimeMs = targetLine ? targetLine.startMs : clamped;
      if (this.state.isPlaying) {
        this.playCurrentTtsLine();
      }
    }
    this.emit();
  }

  seekBySeconds(deltaSec: number): void {
    if (!this.content || this.content.script.length === 0) return;
    if (this.audioEl) {
      this.seekToMs(this.state.currentTimeMs + deltaSec * 1000);
      return;
    }

    const lines = this.content.script;
    const curIdx = Math.max(0, Math.min(lines.length - 1, this.state.activeLineIdx));
    const curLine = lines[curIdx]!;
    const targetMs = Math.max(0, Math.min(this.state.durationMs, this.state.currentTimeMs + deltaSec * 1000));
    let targetIdx = this.findLineIndexAt(targetMs);

    if (deltaSec > 0 && targetIdx <= curIdx) {
      // Ensure +5s always advances forward instead of trapping on a long sentence
      targetIdx = Math.min(lines.length - 1, curIdx + 1);
    } else if (deltaSec < 0 && targetIdx >= curIdx) {
      const elapsedInLine = this.state.currentTimeMs - curLine.startMs;
      // If >2.5s into the sentence while playing, replay current line; otherwise step to previous line
      if (this.state.isPlaying && elapsedInLine > 2500) {
        targetIdx = curIdx;
      } else {
        targetIdx = Math.max(0, curIdx - 1);
      }
    }

    if (targetIdx !== this.state.repeatLineIdx) {
      this.state.repeatLineIdx = null;
      this.state.repeatCount = 0;
      this.state.repeatRemaining = 0;
    }

    const targetLine = lines[targetIdx]!;
    this.state.activeLineIdx = targetIdx;
    this.state.currentTimeMs = targetLine.startMs;

    if (this.state.isPlaying) {
      this.playCurrentTtsLine();
    } else {
      this.emit();
    }
  }

  jumpToLine(lineIdx: number, autoPlay = true): void {
    const line = this.content?.script[lineIdx];
    if (!line) return;
    this.state.activeLineIdx = lineIdx;
    this.state.currentTimeMs = line.startMs;
    if (this.audioEl) {
      this.audioEl.currentTime = line.startMs / 1000;
    }
    if (autoPlay) {
      this.state.isPlaying = true;
      if (this.audioEl) {
        void this.audioEl.play().catch(() => {});
        this.startHtmlAudioLoop();
      } else {
        this.playCurrentTtsLine();
      }
    }
    this.emit();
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
    } else if (this.state.isPlaying) {
      this.playCurrentTtsLine();
    }
    this.emit();
  }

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
    this.speakWithClearFemaleVoice(text, rate);
  }

  private playCurrentTtsLine(): void {
    if (!this.content || !this.state.isPlaying) return;
    const line = this.content.script[this.state.activeLineIdx];
    if (!line) {
      this.pause();
      return;
    }
    this.state.currentTimeMs = line.startMs;
    this.ttsLineStartedAt = performance.now();
    this.startTtsProgressLoop(line);
    this.emit();

    this.speakWithClearFemaleVoice(line.en, this.state.speed, (spokenSeq) => {
      if (spokenSeq !== this.speakSeq || !this.state.isPlaying || !this.content) return;

      // Handle sentence repeat
      if (this.state.repeatLineIdx === this.state.activeLineIdx) {
        if (this.state.repeatRemaining === -1 || this.state.repeatRemaining > 1) {
          if (this.state.repeatRemaining > 1) this.state.repeatRemaining -= 1;
          this.emit();
          this.nextLineTimer = window.setTimeout(() => {
            if (spokenSeq === this.speakSeq && this.state.isPlaying) {
              this.playCurrentTtsLine();
            }
          }, 260);
          return;
        }
        this.state.repeatLineIdx = null;
        this.state.repeatCount = 0;
        this.state.repeatRemaining = 0;
      }

      const nextIdx = this.state.activeLineIdx + 1;
      if (nextIdx >= this.content.script.length) {
        this.state.currentTimeMs = this.state.durationMs;
        this.pause();
        return;
      }
      this.state.activeLineIdx = nextIdx;
      // Short natural breath pause between sentences during continuous listening
      this.nextLineTimer = window.setTimeout(() => {
        if (spokenSeq === this.speakSeq && this.state.isPlaying) {
          this.playCurrentTtsLine();
        }
      }, 220);
    });
  }

  private speakWithClearFemaleVoice(
    text: string,
    rate: number,
    onEnded?: (spokenSeq: number) => void,
  ): void {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    this.cancelSpeech();
    if (!this.selectedVoice) this.refreshVoices();

    const seq = this.speakSeq;
    // Short 45ms debounce after cancel() eliminates audio static/clipping on macOS Chrome & Safari
    this.speakTimer = window.setTimeout(() => {
      if (seq !== this.speakSeq) return;
      try {
        const cleanText = text.replace(/\s+/g, ' ').trim();
        if (!cleanText) {
          onEnded?.(seq);
          return;
        }
        const utter = new SpeechSynthesisUtterance(cleanText);
        // Hold reference so browser GC never drops onend mid-sentence
        this.activeUtterance = utter;
        if (this.selectedVoice) {
          utter.voice = this.selectedVoice;
          utter.lang = this.selectedVoice.lang;
        } else {
          utter.lang = 'en-US';
        }
        utter.rate = Math.max(0.65, Math.min(1.4, rate));
        utter.pitch = 1.02; // Slightly bright, crisp articulation
        utter.volume = 1.0;

        if (onEnded) {
          utter.onend = () => {
            if (this.activeUtterance === utter) this.activeUtterance = null;
            onEnded(seq);
          };
          utter.onerror = (ev) => {
            if (this.activeUtterance === utter) this.activeUtterance = null;
            // Ignore intentional cancel/interrupted errors
            if (ev.error === 'canceled' || ev.error === 'interrupted') return;
            if (seq === this.speakSeq) this.pause();
          };
        }
        window.speechSynthesis.speak(utter);
      } catch {
        // Ignore restricted environments
      }
    }, 45);
  }

  private startHtmlAudioLoop(): void {
    this.stopLoop();
    this.rafTimer = window.setInterval(() => {
      if (!this.state.isPlaying || !this.content || !this.audioEl) return;
      this.state.currentTimeMs = this.audioEl.currentTime * 1000;
      if (this.state.currentTimeMs >= this.state.durationMs) {
        this.pause();
        return;
      }
      this.state.activeLineIdx = this.findLineIndexAt(this.state.currentTimeMs);
      this.emit();
    }, 80);
  }

  private startTtsProgressLoop(line: ScriptLine): void {
    if (this.ttsProgressTimer !== null) {
      window.clearInterval(this.ttsProgressTimer);
      this.ttsProgressTimer = null;
    }
    this.ttsProgressTimer = window.setInterval(() => {
      if (!this.state.isPlaying || this.audioEl) {
        if (this.ttsProgressTimer !== null) {
          window.clearInterval(this.ttsProgressTimer);
          this.ttsProgressTimer = null;
        }
        return;
      }
      const elapsed = (performance.now() - this.ttsLineStartedAt) * this.state.speed;
      const maxMs = Math.max(line.startMs, line.endMs - 120);
      this.state.currentTimeMs = Math.min(maxMs, line.startMs + elapsed);
      this.emit();
    }, 200);
  }

  private stopLoop(): void {
    if (this.rafTimer !== null) {
      window.clearInterval(this.rafTimer);
      this.rafTimer = null;
    }
    if (this.ttsProgressTimer !== null) {
      window.clearInterval(this.ttsProgressTimer);
      this.ttsProgressTimer = null;
    }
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

  private cancelSpeech(): void {
    this.speakSeq += 1;
    this.activeUtterance = null;
    if (this.speakTimer !== null) {
      window.clearTimeout(this.speakTimer);
      this.speakTimer = null;
    }
    if (this.nextLineTimer !== null) {
      window.clearTimeout(this.nextLineTimer);
      this.nextLineTimer = null;
    }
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
        artist: content.course === 'ipteu' ? 'English Daily · Speaking' : 'English Daily · Listening',
        album: `${content.date.slice(0, 4)}.${content.date.slice(4, 6)}.${content.date.slice(6, 8)}`,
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
