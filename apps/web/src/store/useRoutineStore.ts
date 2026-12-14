import { create } from 'zustand';
import {
  applyMistakeRetryResult,
  buildSampleContents,
  createCardFromExpression,
  createInitialStreak,
  createSrsCard,
  recordStudyForStreak,
  toKstDateKey,
  activateManualStreakFreeze,
  type ArchiveItemType,
  type Course,
  type DailyContent,
  type DailyProgress,
  type KeyExpression,
  type MistakeRecord,
  type SrsCard,
  type StudyMode,
  type ThemePreference,
  type UserProfile,
  type WeeklyReview,
  type WritingRecord,
} from '@routine/core';
import { applyThemeToDocument } from '@routine/ui';
import { enqueueOfflineMutation, localDb } from '../db/localDb';
import {
  deleteAllUserData,
  ensureAnonymousFirebaseSession,
  fetchRemoteContentsByYear,
  flushOfflineQueueToFirestore,
  hydrateUserDataFromFirestore,
  signInWithEmailAccount,
  signInWithGoogleAccount,
  signOutAccount,
} from '../services/firebase';
import { audioEngine, type PlaybackSpeed } from '../services/audioEngine';

function buildDefaultProfile(uid = 'anon_local'): UserProfile {
  const now = Date.now();
  return {
    uid,
    displayName: '게스트 학습자',
    email: null,
    isAnonymous: true,
    createdAt: now,
    updatedAt: now,
    course: 'ipteu',
    theme: 'system',
    notifyAt: '07:00',
    reviewNotify: true,
    streak: createInitialStreak(new Date()),
    scriptFontSize: 17,
    defaultSpeed: 1.0,
  };
}

const SYNCED_YEARS_STORAGE_KEY = 'english_daily_synced_years_v4';
const ALL_ARCHIVE_YEARS = ['2026', '2025', '2024', '2023', '2022', '2021', '2020'] as const;

function readSyncedYears(): Set<string> {
  if (typeof localStorage === 'undefined') return new Set();
  try {
    const raw = localStorage.getItem(SYNCED_YEARS_STORAGE_KEY);
    if (!raw) return new Set();
    return new Set(JSON.parse(raw) as string[]);
  } catch {
    return new Set();
  }
}

function markYearSynced(year: string): void {
  if (typeof localStorage === 'undefined') return;
  const s = readSyncedYears();
  s.add(year);
  try {
    localStorage.setItem(SYNCED_YEARS_STORAGE_KEY, JSON.stringify(Array.from(s)));
  } catch {
    // ignore storage quota
  }
}

export interface RoutineState {
  initialized: boolean;
  loadingContents: boolean;
  loadingYear: string | null;
  isOnline: boolean;
  offlineQueueCount: number;
  profile: UserProfile;
  selectedDateKey: string;
  contents: DailyContent[];
  cards: SrsCard[];
  progress: DailyProgress[];
  mistakes: MistakeRecord[];
  writings: WritingRecord[];
  weeklyReviews: WeeklyReview[];
  offlineAudioIds: string[];
  toast: string | null;

  init: () => Promise<void>;
  showToast: (msg: string) => void;
  setCourse: (course: Course) => Promise<void>;
  setSelectedDate: (dateKey: string) => void;
  updateSettings: (
    patch: Partial<
      Pick<
        UserProfile,
        'course' | 'theme' | 'notifyAt' | 'reviewNotify' | 'scriptFontSize' | 'defaultSpeed'
      >
    >,
  ) => Promise<void>;
  saveExpressionCard: (exp: KeyExpression, content: DailyContent) => Promise<boolean>;
  saveWordCard: (params: {
    word: string;
    meaningKo: string;
    example: string;
    content: DailyContent;
  }) => Promise<boolean>;
  addCustomArchiveCard: (params: {
    expr: string;
    meaningKo: string;
    example: string;
    itemType: ArchiveItemType;
    topic: string;
    course: Course;
    tags?: string[];
  }) => Promise<void>;
  updateCardMeta: (
    cardId: string,
    patch: Partial<Pick<SrsCard, 'topic' | 'itemType' | 'tags'>>,
  ) => Promise<void>;
  updateCardTags: (cardId: string, tags: string[]) => Promise<void>;
  deleteCard: (cardId: string) => Promise<void>;
  commitSrsSession: (updatedCards: SrsCard[]) => Promise<void>;
  recordStudyActivity: (params: {
    course: Course;
    date: string;
    minutesDelta?: number;
    completed?: boolean;
    quizScore?: number;
    quizTotal?: number;
    shadowDelta?: number;
    modeUsed?: StudyMode;
    personalMemo?: string;
  }) => Promise<void>;
  addMistake: (mistake: MistakeRecord) => Promise<void>;
  recordMistakeRetry: (mistakeId: string, correct: boolean) => Promise<MistakeRecord | null>;
  saveWritingRecord: (record: WritingRecord) => Promise<void>;
  completeWeekendReview: (review: WeeklyReview) => Promise<void>;
  applyManualFreeze: () => Promise<void>;
  syncNow: () => Promise<number>;
  ensureYearLoaded: (year: string, force?: boolean) => Promise<number>;
  refreshContentsFromFirestore: () => Promise<number>;
  refreshOfflineAudioIds: () => Promise<void>;
  setContentStatusOverride: (status: DailyContent['status']) => Promise<void>;
  setSimulatedOnline: (online: boolean) => void;
  seedRichMockData: () => Promise<void>;
  clearToEmptyState: () => Promise<void>;
  exportAllDataJson: () => string;
  wipeAllData: () => Promise<void>;
  signInGoogle: () => Promise<void>;
  signInEmail: (email: string, password: string, isSignUp: boolean) => Promise<void>;
  signOutUser: () => Promise<void>;
}

let toastTimer: number | null = null;

export const useRoutineStore = create<RoutineState>((set, get) => ({
  initialized: false,
  loadingContents: false,
  loadingYear: null,
  isOnline: typeof navigator !== 'undefined' ? navigator.onLine : true,
  offlineQueueCount: 0,
  profile: buildDefaultProfile(),
  selectedDateKey: toKstDateKey(new Date()),
  contents: [],
  cards: [],
  progress: [],
  mistakes: [],
  writings: [],
  weeklyReviews: [],
  offlineAudioIds: [],
  toast: null,

  showToast: (msg: string) => {
    set({ toast: msg });
    if (toastTimer !== null) window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => {
      set({ toast: null });
    }, 2800);
  },

  init: async () => {
    if (get().initialized) return;

    const todayKey = toKstDateKey(new Date());
    const [
      profiles,
      initialContents,
      initialCards,
      progress,
      mistakes,
      writings,
      weeklyReviews,
      queue,
      audioList,
    ] = await Promise.all([
      localDb.profile.toArray(),
      localDb.contents.toArray(),
      localDb.cards.toArray(),
      localDb.progress.toArray(),
      localDb.mistakes.toArray(),
      localDb.writings.toArray(),
      localDb.weeklyReviews.toArray(),
      localDb.offlineQueue.toArray(),
      localDb.offlineAudio.toArray(),
    ]);
    // Remove any deprecated dummy 2026-11 episodes from local cache
    const deprecatedNovIds = initialContents
      .filter((c) => c.date.startsWith('202611'))
      .map((c) => c.id);
    if (deprecatedNovIds.length > 0) {
      await localDb.contents.bulkDelete(deprecatedNovIds);
    }

    const contents = initialContents.filter((c) => !c.date.startsWith('202611'));
    const cards = initialCards;

    // Default to gwiteu (real 2026 Jan-Jun PDFs) on brand new profile
    let profile = profiles[0];
    if (!profile) {
      profile = { ...buildDefaultProfile(), course: 'gwiteu' };
      await localDb.profile.put(profile);
    }

    // Pick next uncompleted episode chronologically (ideal for studying past Jan-Jun curriculum!)
    const completedSet = new Set(
      progress.filter((p) => p.course === profile.course && p.completed).map((p) => p.date),
    );
    const courseEpsAsc = contents
      .filter((c) => c.course === profile.course)
      .sort((a, b) => a.date.localeCompare(b.date));
    const nextUncompleted = courseEpsAsc.find((c) => !completedSet.has(c.date));
    const initialDateKey =
      nextUncompleted?.date ?? courseEpsAsc[courseEpsAsc.length - 1]?.date ?? '20260601';

    applyThemeToDocument(profile.theme, profile.scriptFontSize);
    audioEngine.setSpeed(profile.defaultSpeed as PlaybackSpeed);

    set({
      initialized: true,
      loadingContents: true,
      profile,
      selectedDateKey: initialDateKey,
      contents,
      cards,
      progress,
      mistakes,
      writings,
      weeklyReviews,
      offlineQueueCount: queue.length,
      offlineAudioIds: audioList.map((a) => a.contentId),
    });

    // Listen for online/offline & system theme transitions
    if (typeof window !== 'undefined') {
      window.addEventListener('online', () => {
        set({ isOnline: true });
        void get().syncNow();
      });
      window.addEventListener('offline', () => {
        set({ isOnline: false });
      });

      const mq = window.matchMedia?.('(prefers-color-scheme: dark)');
      mq?.addEventListener?.('change', () => {
        const cur = get().profile;
        if (cur.theme === 'system') {
          applyThemeToDocument('system', cur.scriptFontSize);
        }
      });
    }

    // Authenticate (anonymous if needed) and progressively load 2026 first, then 2025..2020
    // Per-year IndexedDB caching ensures instant startup (<0.5s) and protects Spark daily quota
    try {
      const fbUser = await ensureAnonymousFirebaseSession();
      if (fbUser) {
        const syncedYears = readSyncedYears();
        const priorityYear = initialDateKey.slice(0, 4) || '2026';
        const hasPriorityLocal = contents.some((c) => c.date.startsWith(priorityYear));

        const [priorityRemote, hydrated] = await Promise.all([
          !syncedYears.has(priorityYear) || !hasPriorityLocal
            ? fetchRemoteContentsByYear(priorityYear)
            : Promise.resolve([]),
          hydrateUserDataFromFirestore(fbUser.uid),
        ]);
        if (priorityRemote.length > 0) {
          markYearSynced(priorityYear);
        }

        if (priorityRemote.length > 0 || hydrated) {
          const [
            mergedContentsRaw,
            mergedCards,
            mergedProgress,
            mergedMistakes,
            mergedReviews,
            mergedWritings,
          ] = await Promise.all([
            localDb.contents.toArray(),
            localDb.cards.toArray(),
            localDb.progress.toArray(),
            localDb.mistakes.toArray(),
            localDb.weeklyReviews.toArray(),
            localDb.writings.toArray(),
          ]);
          const mergedContents = mergedContentsRaw.filter((c) => !c.date.startsWith('202611'));
          const activeCourse = get().profile.course;
          const doneDates = new Set(
            mergedProgress.filter((p) => p.course === activeCourse && p.completed).map((p) => p.date),
          );
          const sortedEps = mergedContents
            .filter((c) => c.course === activeCourse)
            .sort((a, b) => a.date.localeCompare(b.date));
          const resumeDate =
            sortedEps.find((c) => !doneDates.has(c.date))?.date ??
            sortedEps[sortedEps.length - 1]?.date ??
            get().selectedDateKey;

          set({
            contents: mergedContents,
            cards: mergedCards,
            progress: mergedProgress,
            mistakes: mergedMistakes,
            weeklyReviews: mergedReviews,
            writings: mergedWritings,
            selectedDateKey: resumeDate,
          });
        }
        await get().syncNow();

        // Silently hydrate remaining unsynced years (2025..2020) in the background, 1 year at a time
        const remainingYears = ALL_ARCHIVE_YEARS.filter(
          (yr) => yr !== priorityYear && !readSyncedYears().has(yr),
        );
        if (remainingYears.length > 0) {
          void (async () => {
            for (const yr of remainingYears) {
              if (readSyncedYears().has(yr)) continue;
              try {
                const fetched = await fetchRemoteContentsByYear(yr);
                if (fetched.length > 0) {
                  markYearSynced(yr);
                  const allNow = (await localDb.contents.toArray()).filter(
                    (c) => !c.date.startsWith('202611'),
                  );
                  set({ contents: allNow });
                }
              } catch {
                // Stop background hydration if offline; will retry when user taps the year
                break;
              }
            }
          })();
        }
      } else if (contents.length === 0) {
        // Offline / unconfigured Firebase fallback
        const fallback = buildSampleContents(new Date());
        await localDb.contents.bulkPut(fallback);
        set({ contents: fallback, selectedDateKey: fallback[0]?.date ?? todayKey });
      }
    } catch {
      if (get().contents.length === 0) {
        const fallback = buildSampleContents(new Date());
        await localDb.contents.bulkPut(fallback);
        set({ contents: fallback, selectedDateKey: fallback[0]?.date ?? todayKey });
      }
    } finally {
      set({ loadingContents: false });
    }
  },

  setCourse: async (course: Course) => {
    const state = get();
    const updated: UserProfile = {
      ...state.profile,
      course,
      updatedAt: Date.now(),
    };
    // Auto-resume next uncompleted episode for the selected course
    const doneSet = new Set(
      state.progress.filter((p) => p.course === course && p.completed).map((p) => p.date),
    );
    const courseEpsAsc = state.contents
      .filter((c) => c.course === course)
      .sort((a, b) => a.date.localeCompare(b.date));
    const nextDate =
      courseEpsAsc.find((c) => !doneSet.has(c.date))?.date ??
      courseEpsAsc[courseEpsAsc.length - 1]?.date ??
      state.selectedDateKey;

    await localDb.profile.put(updated);
    await enqueueOfflineMutation({
      collection: 'profile',
      docId: updated.uid,
      op: 'upsert',
      payload: updated,
      updatedAt: updated.updatedAt,
    });
    const queueCount = await localDb.offlineQueue.count();
    set({ profile: updated, selectedDateKey: nextDate, offlineQueueCount: queueCount });
    get().showToast(
      course === 'ipteu' ? 'Speaking 모드로 전환했습니다.' : 'Listening 모드로 전환했습니다.',
    );
  },

  setSelectedDate: (dateKey: string) => {
    set({ selectedDateKey: dateKey });
  },

  updateSettings: async (patch) => {
    const current = get().profile;
    const updated: UserProfile = {
      ...current,
      ...patch,
      updatedAt: Date.now(),
    };
    applyThemeToDocument(updated.theme as ThemePreference, updated.scriptFontSize);
    if (patch.defaultSpeed) {
      audioEngine.setSpeed(patch.defaultSpeed as PlaybackSpeed);
    }
    await localDb.profile.put(updated);
    await enqueueOfflineMutation({
      collection: 'profile',
      docId: updated.uid,
      op: 'upsert',
      payload: updated,
      updatedAt: updated.updatedAt,
    });
    const queueCount = await localDb.offlineQueue.count();
    set({ profile: updated, offlineQueueCount: queueCount });
  },

  saveExpressionCard: async (exp, content) => {
    const existing = get().cards.find(
      (c) => c.expr.toLowerCase() === exp.expr.toLowerCase() && c.course === content.course,
    );
    if (existing) {
      get().showToast('이미 내 표현함에 저장되어 있습니다.');
      return false;
    }
    const card = createCardFromExpression(exp, {
      sourceContentId: content.id,
      sourceDate: content.date,
      course: content.course,
      topic: content.topicCategory,
      audioRef: content.audioRef,
    });
    await localDb.cards.put(card);
    await enqueueOfflineMutation({
      collection: 'cards',
      docId: card.id,
      op: 'upsert',
      payload: card,
      updatedAt: card.updatedAt,
    });
    const [cards, queueCount] = await Promise.all([
      localDb.cards.toArray(),
      localDb.offlineQueue.count(),
    ]);
    set({ cards, offlineQueueCount: queueCount });
    get().showToast(`'${exp.expr}' → [${card.topic}] 아카이브에 저장 완료`);
    return true;
  },

  saveWordCard: async ({ word, meaningKo, example, content }) => {
    const existing = get().cards.find((c) => c.expr.toLowerCase() === word.toLowerCase());
    if (existing) {
      get().showToast('이미 저장된 단어입니다.');
      return false;
    }
    const card = createSrsCard({
      id: `${content.id}_w_${Date.now()}`,
      expr: word,
      meaningKo,
      example,
      audioRef: content.audioRef,
      sourceContentId: content.id,
      sourceDate: content.date,
      course: content.course,
      itemType: 'word',
      topic: content.topicCategory,
      tags: ['단어'],
    });
    await localDb.cards.put(card);
    await enqueueOfflineMutation({
      collection: 'cards',
      docId: card.id,
      op: 'upsert',
      payload: card,
      updatedAt: card.updatedAt,
    });
    const [cards, queueCount] = await Promise.all([
      localDb.cards.toArray(),
      localDb.offlineQueue.count(),
    ]);
    set({ cards, offlineQueueCount: queueCount });
    get().showToast(`'${word}' → [${card.topic}] 아카이브에 저장했습니다.`);
    return true;
  },

  addCustomArchiveCard: async (params) => {
    const today = toKstDateKey(new Date());
    const card = createSrsCard({
      id: `custom_${Date.now()}`,
      expr: params.expr,
      meaningKo: params.meaningKo,
      example: params.example || params.expr,
      sourceContentId: 'custom_archive',
      sourceDate: today,
      course: params.course,
      itemType: params.itemType,
      topic: params.topic,
      tags: params.tags ?? [],
    });
    await localDb.cards.put(card);
    await enqueueOfflineMutation({
      collection: 'cards',
      docId: card.id,
      op: 'upsert',
      payload: card,
      updatedAt: card.updatedAt,
    });
    const [cards, queueCount] = await Promise.all([
      localDb.cards.toArray(),
      localDb.offlineQueue.count(),
    ]);
    set({ cards, offlineQueueCount: queueCount });
    get().showToast(`'${card.expr}'을 [${card.topic}] 아카이브에 추가했습니다.`);
  },

  updateCardMeta: async (cardId, patch) => {
    const card = get().cards.find((c) => c.id === cardId);
    if (!card) return;
    const cleanTags = patch.tags
      ? Array.from(new Set(patch.tags.map((t) => t.trim()).filter(Boolean))).slice(0, 10)
      : card.tags;
    const updated: SrsCard = {
      ...card,
      ...patch,
      tags: cleanTags,
      updatedAt: Date.now(),
    };
    await localDb.cards.put(updated);
    await enqueueOfflineMutation({
      collection: 'cards',
      docId: updated.id,
      op: 'upsert',
      payload: updated,
      updatedAt: updated.updatedAt,
    });
    const [cards, queueCount] = await Promise.all([
      localDb.cards.toArray(),
      localDb.offlineQueue.count(),
    ]);
    set({ cards, offlineQueueCount: queueCount });
  },

  updateCardTags: async (cardId, tags) => {
    const card = get().cards.find((c) => c.id === cardId);
    if (!card) return;
    const cleanTags = Array.from(new Set(tags.map((t) => t.trim()).filter(Boolean))).slice(0, 10);
    const updated: SrsCard = { ...card, tags: cleanTags, updatedAt: Date.now() };
    await localDb.cards.put(updated);
    await enqueueOfflineMutation({
      collection: 'cards',
      docId: updated.id,
      op: 'upsert',
      payload: updated,
      updatedAt: updated.updatedAt,
    });
    const [cards, queueCount] = await Promise.all([
      localDb.cards.toArray(),
      localDb.offlineQueue.count(),
    ]);
    set({ cards, offlineQueueCount: queueCount });
  },

  deleteCard: async (cardId) => {
    await localDb.cards.delete(cardId);
    await enqueueOfflineMutation({
      collection: 'cards',
      docId: cardId,
      op: 'delete',
      updatedAt: Date.now(),
    });
    const [cards, queueCount] = await Promise.all([
      localDb.cards.toArray(),
      localDb.offlineQueue.count(),
    ]);
    set({ cards, offlineQueueCount: queueCount });
    get().showToast('표현을 삭제했습니다.');
  },

  /**
   * Batch commits all evaluated SRS cards at session completion (Spec 3.3 Spark Cost Guard).
   */
  commitSrsSession: async (updatedCards) => {
    if (updatedCards.length === 0) return;
    await localDb.cards.bulkPut(updatedCards);
    for (const card of updatedCards) {
      await enqueueOfflineMutation({
        collection: 'cards',
        docId: card.id,
        op: 'upsert',
        payload: card,
        updatedAt: card.updatedAt,
      });
    }
    const [cards, queueCount] = await Promise.all([
      localDb.cards.toArray(),
      localDb.offlineQueue.count(),
    ]);
    set({ cards, offlineQueueCount: queueCount });
    if (get().isOnline) {
      void get().syncNow();
    }
  },

  recordStudyActivity: async (params) => {
    const id = `${params.course}_${params.date}`;
    const existing = await localDb.progress.get(id);
    const now = Date.now();
    const modesSet = new Set<StudyMode>(existing?.modesUsed ?? []);
    if (params.modeUsed) modesSet.add(params.modeUsed);

    const todayStudiedKey = toKstDateKey(new Date());
    const nextProgress: DailyProgress = {
      id,
      date: params.date,
      studiedDate: params.completed ? todayStudiedKey : (existing?.studiedDate ?? todayStudiedKey),
      course: params.course,
      completed: existing?.completed || Boolean(params.completed),
      completedAt:
        params.completed && !existing?.completedAt ? now : (existing?.completedAt ?? null),
      minutes: (existing?.minutes ?? 0) + (params.minutesDelta ?? 0),
      quizScore: params.quizScore ?? existing?.quizScore ?? 0,
      quizTotal: params.quizTotal ?? existing?.quizTotal ?? 0,
      shadowCount: (existing?.shadowCount ?? 0) + (params.shadowDelta ?? 0),
      modesUsed: Array.from(modesSet),
      personalMemo: params.personalMemo ?? existing?.personalMemo ?? '',
      updatedAt: now,
    };

    await localDb.progress.put(nextProgress);
    await enqueueOfflineMutation({
      collection: 'progress',
      docId: nextProgress.id,
      op: 'upsert',
      payload: nextProgress,
      updatedAt: now,
    });

    let profile = get().profile;
    if (params.completed) {
      const streakRes = recordStudyForStreak(profile.streak, new Date());
      profile = { ...profile, streak: streakRes.streak, updatedAt: now };
      await localDb.profile.put(profile);
      await enqueueOfflineMutation({
        collection: 'profile',
        docId: profile.uid,
        op: 'upsert',
        payload: profile,
        updatedAt: now,
      });
    }

    const [progress, queueCount] = await Promise.all([
      localDb.progress.toArray(),
      localDb.offlineQueue.count(),
    ]);
    set({ progress, profile, offlineQueueCount: queueCount });
  },

  addMistake: async (mistake) => {
    await localDb.mistakes.put(mistake);
    await enqueueOfflineMutation({
      collection: 'mistakes',
      docId: mistake.id,
      op: 'upsert',
      payload: mistake,
      updatedAt: mistake.updatedAt,
    });
    const [mistakes, queueCount] = await Promise.all([
      localDb.mistakes.toArray(),
      localDb.offlineQueue.count(),
    ]);
    set({ mistakes, offlineQueueCount: queueCount });
  },

  recordMistakeRetry: async (mistakeId, correct) => {
    const existing = get().mistakes.find((m) => m.id === mistakeId);
    if (!existing) return null;
    const updated = applyMistakeRetryResult(existing, correct, new Date());
    await localDb.mistakes.put(updated);
    await enqueueOfflineMutation({
      collection: 'mistakes',
      docId: updated.id,
      op: 'upsert',
      payload: updated,
      updatedAt: updated.updatedAt,
    });
    const [mistakes, queueCount] = await Promise.all([
      localDb.mistakes.toArray(),
      localDb.offlineQueue.count(),
    ]);
    set({ mistakes, offlineQueueCount: queueCount });
    if (updated.resolved) {
      get().showToast('🎉 2회 연속 정답! 오답노트에서 졸업했습니다.');
    }
    return updated;
  },

  saveWritingRecord: async (record) => {
    await localDb.writings.put(record);
    await enqueueOfflineMutation({
      collection: 'writings',
      docId: record.id,
      op: 'upsert',
      payload: record,
      updatedAt: record.createdAt,
    });
    const [writings, queueCount] = await Promise.all([
      localDb.writings.toArray(),
      localDb.offlineQueue.count(),
    ]);
    set({ writings, offlineQueueCount: queueCount });
  },

  completeWeekendReview: async (review) => {
    await localDb.weeklyReviews.put(review);
    await enqueueOfflineMutation({
      collection: 'weeklyReviews',
      docId: review.id,
      op: 'upsert',
      payload: review,
      updatedAt: review.updatedAt,
    });

    // Weekend review satisfies streak preservation (Spec F6)
    const now = Date.now();
    const currentProfile = get().profile;
    const streakRes = recordStudyForStreak(currentProfile.streak, new Date());
    const nextProfile: UserProfile = {
      ...currentProfile,
      streak: streakRes.streak,
      updatedAt: now,
    };
    await localDb.profile.put(nextProfile);
    await enqueueOfflineMutation({
      collection: 'profile',
      docId: nextProfile.uid,
      op: 'upsert',
      payload: nextProfile,
      updatedAt: now,
    });

    const [weeklyReviews, queueCount] = await Promise.all([
      localDb.weeklyReviews.toArray(),
      localDb.offlineQueue.count(),
    ]);
    set({ weeklyReviews, profile: nextProfile, offlineQueueCount: queueCount });
    get().showToast('✓ 주말 복습 완료! 주간 리포트가 생성되고 스트릭이 유지되었습니다.');
  },

  applyManualFreeze: async () => {
    const current = get().profile;
    const res = activateManualStreakFreeze(current.streak, new Date());
    if (!res.applied) {
      get().showToast(res.reason ?? '프리즈를 사용할 수 없습니다.');
      return;
    }
    const updated: UserProfile = {
      ...current,
      streak: res.streak,
      updatedAt: Date.now(),
    };
    await localDb.profile.put(updated);
    await enqueueOfflineMutation({
      collection: 'profile',
      docId: updated.uid,
      op: 'upsert',
      payload: updated,
      updatedAt: updated.updatedAt,
    });
    const queueCount = await localDb.offlineQueue.count();
    set({ profile: updated, offlineQueueCount: queueCount });
    get().showToast(`❄️ 오늘 스트릭 프리즈를 적용했습니다. (남은 횟수: ${res.streak.freezeLeft}회)`);
  },

  syncNow: async () => {
    const uid = get().profile.uid;
    try {
      const count = await flushOfflineQueueToFirestore(uid);
      const remaining = await localDb.offlineQueue.count();
      set({ offlineQueueCount: remaining });
      return count;
    } catch {
      return 0;
    }
  },

  ensureYearLoaded: async (year: string, force = false) => {
    const synced = readSyncedYears();
    const hasLocal = get().contents.some((c) => c.date.startsWith(year));
    if (!force && synced.has(year) && hasLocal) return 0;

    set({ loadingYear: year });
    try {
      await ensureAnonymousFirebaseSession();
      const fetched = await fetchRemoteContentsByYear(year);
      if (fetched.length > 0) {
        markYearSynced(year);
        const merged = (await localDb.contents.toArray()).filter((c) => !c.date.startsWith('202611'));
        set({ contents: merged });
      }
      return fetched.length;
    } catch {
      return 0;
    } finally {
      if (get().loadingYear === year) set({ loadingYear: null });
    }
  },

  refreshContentsFromFirestore: async () => {
    set({ loadingContents: true });
    try {
      await ensureAnonymousFirebaseSession();
      const activeYear = get().selectedDateKey.slice(0, 4) || '2026';
      const fetched = await fetchRemoteContentsByYear(activeYear);
      if (fetched.length > 0) markYearSynced(activeYear);
      const merged = (await localDb.contents.toArray()).filter((c) => !c.date.startsWith('202611'));
      set({ contents: merged });
      get().showToast(`${activeYear}년 회차 ${fetched.length}건을 동기화했습니다. (전체 ${merged.length}건)`);
      return fetched.length;
    } catch {
      get().showToast('DB 동기화에 실패했습니다. 네트워크 상태를 확인해 주세요.');
      return 0;
    } finally {
      set({ loadingContents: false });
    }
  },

  refreshOfflineAudioIds: async () => {
    const list = await localDb.offlineAudio.toArray();
    set({ offlineAudioIds: list.map((a) => a.contentId) });
  },

  setContentStatusOverride: async (status) => {
    const { profile, selectedDateKey, contents } = get();
    const target =
      contents.find((c) => c.course === profile.course && c.date === selectedDateKey) ??
      contents.find((c) => c.course === profile.course);
    if (!target) return;
    const updated: DailyContent = { ...target, status };
    await localDb.contents.put(updated);
    const nextContents = contents.map((c) => (c.id === updated.id ? updated : c));
    set({ contents: nextContents });
    get().showToast(`콘텐츠 상태를 '${status}'로 전환했습니다.`);
  },

  setSimulatedOnline: (online) => {
    set({ isOnline: online });
    get().showToast(online ? '온라인 모드로 복귀했습니다.' : '오프라인 모드를 시뮬레이션합니다.');
  },

  seedRichMockData: async () => {
    const now = new Date();
    const nowMs = now.getTime();
    const todayKey = toKstDateKey(now);
    const { profile, contents } = get();
    const baseIpteu = contents.find((c) => c.course === 'ipteu') ?? buildSampleContents(now)[0]!;
    const baseGwiteu = contents.find((c) => c.course === 'gwiteu') ?? buildSampleContents(now)[1]!;

    // 1. Seed 45 due SRS cards (to demonstrate 40-card daily cap + 5 rollover)
    const samplePhrases: Array<[string, string, string, Course, number, number]> = [
      ['stick to', '~을 꾸준히 지키다', "It's tough to stick to a morning routine.", 'ipteu', 0, 3],
      ['feel hectic', '정신없이 바쁘게 느껴지다', 'My mornings always felt hectic.', 'ipteu', 1, 2],
      ['make the difference', '결정적 차이를 만들다', 'Good sleep really makes the difference.', 'ipteu', 2, 1],
      ['get in the zone', '완전히 몰입하다', 'Ten minutes of English helps me get in the zone.', 'ipteu', 0, 2],
      ['become second nature', '제2의 천성이 되다', 'Once you build momentum, it becomes second nature.', 'ipteu', 4, 0],
      ['push back', '(일정을) 뒤로 미루다', 'Could we push back our catch-up?', 'gwiteu', 1, 1],
      ['packed schedule', '꽉 찬 일정', 'I actually have a packed schedule today.', 'gwiteu', 2, 0],
      ['on your end', '그쪽 사정으로는', 'How does tomorrow look on your end?', 'gwiteu', 0, 2],
      ['work for me', '나에게 괜찮다', 'Ten works for me.', 'gwiteu', 4, 0],
      ['touch base', '간단히 연락하다', "Let's touch base if anything changes.", 'gwiteu', 3, 0],
      ['unwind', '긴장을 풀다', 'A warm cup of tea helps me unwind.', 'ipteu', 1, 1],
      ['recharge your batteries', '에너지를 재충전하다', 'I need a quiet weekend to recharge my batteries.', 'ipteu', 3, 0],
      ['clear up', '(날씨가) 개다', "It's supposed to clear up by noon.", 'gwiteu', 2, 0],
      ['stay on budget', '예산 내에 맞추다', 'Cooking at home helps me stay on budget.', 'ipteu', 0, 1],
      ['wrap it up', '마무리하다', "Let's wrap it up before lunch.", 'ipteu', 4, 0],
    ];

    const dueBaseMs = nowMs - 86_400_000;
    const mockCards: SrsCard[] = [];
    for (let i = 0; i < 45; i++) {
      const tpl = samplePhrases[i % samplePhrases.length]!;
      const suffix = i >= samplePhrases.length ? ` #${i + 1}` : '';
      const box = tpl[4];
      mockCards.push({
        id: `mock_card_${i + 1}`,
        expr: `${tpl[0]}${suffix}`,
        meaningKo: tpl[1],
        nuanceKo: '일상·비즈니스 회화 핵심 표현',
        example: tpl[2],
        sourceContentId: tpl[3] === 'ipteu' ? baseIpteu.id : baseGwiteu.id,
        sourceDate: todayKey,
        course: tpl[3],
        itemType: tpl[0].split(' ').length === 1 ? 'word' : tpl[0].split(' ').length <= 3 ? 'idiom' : 'expression',
        topic: i % 3 === 0 ? '일상·루틴' : i % 3 === 1 ? '직장·비즈니스' : '소비·라이프',
        tags: [tpl[3] === 'ipteu' ? '말하기' : '듣기', box >= 4 ? '숙달' : '핵심'],
        box,
        ease: 2.0,
        reps: box + 1,
        lapses: tpl[5],
        dueAt: dueBaseMs - (45 - i) * 60_000,
        lastAt: dueBaseMs,
        createdAt: dueBaseMs - i * 1000,
        updatedAt: nowMs,
        state: box >= 4 ? 'mastered' : box === 0 ? 'learning' : 'review',
      });
    }

    // 2. Seed 12-week heatmap progress records across both courses
    const mockProgress: DailyProgress[] = [];
    for (let d = 0; d < 70; d++) {
      if (d % 3 === 1 && d > 11) continue; // realistic gaps earlier, 11-day current streak!
      const dt = new Date(nowMs - d * 86_400_000);
      const dateKey = toKstDateKey(dt);
      const course: Course = d % 4 === 0 ? 'gwiteu' : 'ipteu';
      const minutes = 8 + ((d * 7) % 30);
      mockProgress.push({
        id: `${course}_${dateKey}`,
        date: dateKey,
        course,
        completed: true,
        completedAt: dt.getTime(),
        minutes,
        quizScore: 4 + (d % 3),
        quizTotal: 6,
        shadowCount: d % 4,
        modesUsed: ['read', 'hide-ko', 'shadow'],
        personalMemo: d === 0 ? 'stick to / wrap it up 연음 집중 복습!' : '',
        updatedAt: nowMs,
      });
    }

    // 3. Seed 6 unresolved mistakes covering all 6 error tags
    const mockMistakes: MistakeRecord[] = [
      {
        id: 'mock_m_1',
        quizId: 'q_m1',
        type: 'Q1',
        prompt: "'get in the zone'의 자연스러운 의미는?",
        myAnswer: '출입 금지 구역에 들어가다',
        correctAnswer: '완전히 집중 모드에 들어가다',
        explanationKo: '공부나 일에 깊이 몰입한 상태를 뜻합니다.',
        errorTag: 'vocab',
        contentId: baseIpteu.id,
        course: 'ipteu',
        sourceDate: todayKey,
        createdAt: nowMs - 10_000,
        updatedAt: nowMs,
        retryCount: 1,
        consecutiveCorrect: 1,
        resolved: false,
      },
      {
        id: 'mock_m_2',
        quizId: 'q_m2',
        type: 'Q3',
        prompt: 'How does tomorrow look ___ your end?',
        myAnswer: 'in',
        correctAnswer: 'on',
        explanationKo: '상대방 쪽 사정을 물을 때는 전치사 on(on your end)을 씁니다.',
        errorTag: 'preposition',
        contentId: baseGwiteu.id,
        course: 'gwiteu',
        sourceDate: todayKey,
        createdAt: nowMs - 20_000,
        updatedAt: nowMs,
        retryCount: 1,
        consecutiveCorrect: 0,
        resolved: false,
      },
      {
        id: 'mock_m_3',
        quizId: 'q_m3',
        type: 'Q3',
        prompt: 'My mornings always ___ hectic.',
        myAnswer: 'feel',
        correctAnswer: 'felt',
        explanationKo: '과거 습관(used to)과 시제를 맞춰 과거형 felt를 씁니다.',
        errorTag: 'tense',
        contentId: baseIpteu.id,
        course: 'ipteu',
        sourceDate: todayKey,
        createdAt: nowMs - 30_000,
        updatedAt: nowMs,
        retryCount: 1,
        consecutiveCorrect: 0,
        resolved: false,
      },
      {
        id: 'mock_m_4',
        quizId: 'q_m4',
        type: 'Q4',
        prompt: '단어를 올바른 순서로 배열하세요.',
        myAnswer: 'Once build you momentum it becomes second nature',
        correctAnswer: 'Once you build momentum, it becomes second nature.',
        explanationKo: 'Once 뒤에는 주어(you) + 동사(build) 어순이 옵니다.',
        errorTag: 'wordorder',
        contentId: baseIpteu.id,
        course: 'ipteu',
        sourceDate: todayKey,
        createdAt: nowMs - 40_000,
        updatedAt: nowMs,
        retryCount: 1,
        consecutiveCorrect: 0,
        resolved: false,
      },
      {
        id: 'mock_m_5',
        quizId: 'q_m5',
        type: 'Q5',
        prompt: '받아쓰기: 10시 좋아요. 수정된 초대장을 바로 보낼게요.',
        myAnswer: 'Ten works for me. I send updated invite right away.',
        correctAnswer: "Ten works for me. I'll send over an updated calendar invite right away.",
        explanationKo: 'send over an 연음 구간을 놓치기 쉬우니 0.75배속으로 들어보세요.',
        errorTag: 'listening',
        contentId: baseGwiteu.id,
        course: 'gwiteu',
        sourceDate: todayKey,
        createdAt: nowMs - 50_000,
        updatedAt: nowMs,
        retryCount: 1,
        consecutiveCorrect: 0,
        resolved: false,
      },
      {
        id: 'mock_m_6',
        quizId: 'q_m6',
        type: 'Q6',
        prompt: '말하기 체크: used to 연음 발화',
        myAnswer: 'I use hit snooze button three times',
        correctAnswer: 'I used to hit the snooze button three times, so my mornings always felt hectic.',
        explanationKo: 'used to(/juːstə/)와 관사 the를 살려 부드럽게 연결해 보세요.',
        errorTag: 'pronunciation',
        contentId: baseIpteu.id,
        course: 'ipteu',
        sourceDate: todayKey,
        createdAt: nowMs - 60_000,
        updatedAt: nowMs,
        retryCount: 1,
        consecutiveCorrect: 0,
        resolved: false,
      },
    ];

    const updatedProfile: UserProfile = {
      ...profile,
      streak: {
        current: 11,
        best: 14,
        lastStudyDate: todayKey,
        freezeLeft: 2,
        freezeMonth: todayKey.slice(0, 6),
        frozenDates: [],
      },
      updatedAt: nowMs,
    };

    await Promise.all([
      localDb.cards.clear(),
      localDb.progress.clear(),
      localDb.mistakes.clear(),
    ]);
    await Promise.all([
      localDb.cards.bulkPut(mockCards),
      localDb.progress.bulkPut(mockProgress),
      localDb.mistakes.bulkPut(mockMistakes),
      localDb.profile.put(updatedProfile),
    ]);

    set({
      profile: updatedProfile,
      cards: mockCards,
      progress: mockProgress,
      mistakes: mockMistakes,
    });
    get().showToast('✓ 풀 테스트 목업 데이터 주입 완료 (카드 45개·히트맵 12주·오답 6유형·스트릭 11일)');
  },

  clearToEmptyState: async () => {
    const now = new Date();
    const { profile } = get();
    const cleanProfile: UserProfile = {
      ...profile,
      streak: createInitialStreak(now),
      updatedAt: Date.now(),
    };
    await Promise.all([
      localDb.cards.clear(),
      localDb.progress.clear(),
      localDb.mistakes.clear(),
      localDb.weeklyReviews.clear(),
      localDb.writings.clear(),
      localDb.quizDrafts.clear(),
      localDb.profile.put(cleanProfile),
    ]);
    set({
      profile: cleanProfile,
      cards: [],
      progress: [],
      mistakes: [],
      weeklyReviews: [],
      writings: [],
    });
    get().showToast('빈 상태(Empty State)로 초기화했습니다.');
  },

  exportAllDataJson: () => {
    const s = get();
    return JSON.stringify(
      {
        exportedAt: new Date().toISOString(),
        profile: s.profile,
        cards: s.cards,
        progress: s.progress,
        mistakes: s.mistakes,
        writings: s.writings,
        weeklyReviews: s.weeklyReviews,
      },
      null,
      2,
    );
  },

  wipeAllData: async () => {
    const uid = get().profile.uid;
    await deleteAllUserData(uid);
    const freshProfile = buildDefaultProfile();
    await localDb.profile.put(freshProfile);
    const seeded = buildSampleContents(new Date());
    await localDb.contents.bulkPut(seeded);
    applyThemeToDocument(freshProfile.theme, freshProfile.scriptFontSize);
    set({
      profile: freshProfile,
      contents: seeded,
      cards: [],
      progress: [],
      mistakes: [],
      writings: [],
      weeklyReviews: [],
      offlineQueueCount: 0,
      offlineAudioIds: [],
    });
    get().showToast('모든 학습 데이터가 삭제되었습니다.');
  },

  signInGoogle: async () => {
    const account = await signInWithGoogleAccount();
    const updated: UserProfile = {
      ...get().profile,
      uid: account.uid,
      email: account.email,
      displayName: account.displayName,
      isAnonymous: false,
      updatedAt: Date.now(),
    };
    await localDb.profile.put(updated);
    set({ profile: updated });
    get().showToast(`Google 계정(${account.email ?? account.displayName})으로 기존 학습 데이터를 승계했습니다.`);
  },

  signInEmail: async (email, password, isSignUp) => {
    const account = await signInWithEmailAccount(email, password, isSignUp);
    const updated: UserProfile = {
      ...get().profile,
      uid: account.uid,
      email: account.email,
      displayName: account.displayName,
      isAnonymous: false,
      updatedAt: Date.now(),
    };
    await localDb.profile.put(updated);
    set({ profile: updated });
    get().showToast(`이메일 계정(${account.email})으로 기존 학습 데이터를 승계했습니다.`);
  },

  signOutUser: async () => {
    await signOutAccount();
    const updated: UserProfile = {
      ...get().profile,
      isAnonymous: true,
      email: null,
      displayName: '게스트 학습자',
      updatedAt: Date.now(),
    };
    await localDb.profile.put(updated);
    set({ profile: updated });
    get().showToast('로그아웃되었습니다. 로컬 학습 데이터는 유지됩니다.');
  },
}));
