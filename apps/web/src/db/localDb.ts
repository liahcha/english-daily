import Dexie, { type Table } from 'dexie';
import type {
  DailyContent,
  DailyProgress,
  MistakeRecord,
  SrsCard,
  UserProfile,
  WeeklyReview,
  WritingRecord,
} from '@routine/core';

export interface ShadowRecording {
  id: string;
  contentId: string;
  lineIdx: number;
  blob: Blob;
  transcript?: string;
  createdAt: number;
}

export interface QuizSessionDraft {
  contentId: string;
  currentIndex: number;
  answers: Record<string, string>;
  retriedIds: string[];
  results: Record<string, boolean>;
  updatedAt: number;
}

export interface OfflineMutation {
  key: string; // `${collection}:${docId}` for idempotent deduplication (QA-SR-06)
  collection: 'profile' | 'progress' | 'cards' | 'mistakes' | 'weeklyReviews' | 'writings';
  docId: string;
  op: 'upsert' | 'delete';
  payload?: unknown;
  updatedAt: number;
}

export interface OfflineAudioMarker {
  contentId: string;
  savedAt: number;
}

export const MAX_SHADOW_RECORDINGS = 50;
export const MAX_OFFLINE_AUDIO_DAYS = 7;

export class RoutineLocalDB extends Dexie {
  contents!: Table<DailyContent, string>;
  cards!: Table<SrsCard, string>;
  progress!: Table<DailyProgress, string>;
  mistakes!: Table<MistakeRecord, string>;
  writings!: Table<WritingRecord, string>;
  weeklyReviews!: Table<WeeklyReview, string>;
  recordings!: Table<ShadowRecording, string>;
  quizDrafts!: Table<QuizSessionDraft, string>;
  offlineQueue!: Table<OfflineMutation, string>;
  offlineAudio!: Table<OfflineAudioMarker, string>;
  profile!: Table<UserProfile, string>;

  constructor() {
    super('routine_ebs_v1');
    this.version(1).stores({
      contents: 'id, course, date',
      cards: 'id, state, dueAt, course, sourceDate',
      progress: 'id, course, date',
      mistakes: 'id, resolved, errorTag, createdAt',
      writings: 'id, contentId, createdAt',
      weeklyReviews: 'id',
      recordings: 'id, contentId, lineIdx, createdAt',
      quizDrafts: 'contentId',
      offlineQueue: 'key, collection, updatedAt',
      offlineAudio: 'contentId, savedAt',
      profile: 'uid',
    });
  }
}

export const localDb = new RoutineLocalDB();

/**
 * Saves a shadowing recording locally to IndexedDB and enforces the 50-item cap (Spec F2).
 */
export async function saveShadowRecording(recording: ShadowRecording): Promise<void> {
  await localDb.recordings.put(recording);
  const all = await localDb.recordings.orderBy('createdAt').toArray();
  if (all.length > MAX_SHADOW_RECORDINGS) {
    const excess = all.slice(0, all.length - MAX_SHADOW_RECORDINGS);
    await localDb.recordings.bulkDelete(excess.map((r) => r.id));
  }
}

/**
 * Enqueues an idempotent offline mutation (same collection+docId overwrites with latest updatedAt).
 */
export async function enqueueOfflineMutation(
  mutation: Omit<OfflineMutation, 'key'>,
): Promise<void> {
  const key = `${mutation.collection}:${mutation.docId}`;
  await localDb.offlineQueue.put({ ...mutation, key });
}

/**
 * Toggles explicit offline audio caching for a content item, enforcing 7-day retention cap (Spec 3.5).
 */
export async function toggleOfflineAudio(contentId: string): Promise<boolean> {
  const existing = await localDb.offlineAudio.get(contentId);
  if (existing) {
    await localDb.offlineAudio.delete(contentId);
    return false;
  }
  await localDb.offlineAudio.put({ contentId, savedAt: Date.now() });
  const all = await localDb.offlineAudio.orderBy('savedAt').toArray();
  if (all.length > MAX_OFFLINE_AUDIO_DAYS) {
    const expired = all.slice(0, all.length - MAX_OFFLINE_AUDIO_DAYS);
    await localDb.offlineAudio.bulkDelete(expired.map((item) => item.contentId));
  }
  return true;
}
