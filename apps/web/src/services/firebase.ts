import { initializeApp, type FirebaseApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInAnonymously,
  signInWithPopup,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signOut,
  type Auth,
  type User,
} from 'firebase/auth';
import {
  getFirestore,
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  where,
  writeBatch,
  type Firestore,
} from 'firebase/firestore';
import {
  DailyContentSchema,
  mergeByUpdatedAt,
  type DailyContent,
  type DailyProgress,
  type MistakeRecord,
  type SrsCard,
  type UserProfile,
  type WeeklyReview,
  type WritingRecord,
} from '@routine/core';
import { localDb } from '../db/localDb';

interface FirebaseHandles {
  app: FirebaseApp;
  auth: Auth;
  db: Firestore;
}

let handles: FirebaseHandles | null = null;

export function isFirebaseConfigured(): boolean {
  return Boolean(import.meta.env.VITE_FIREBASE_API_KEY && import.meta.env.VITE_FIREBASE_PROJECT_ID);
}

export function getFirebaseHandles(): FirebaseHandles | null {
  if (!isFirebaseConfigured()) return null;
  if (handles) return handles;

  const app = initializeApp({
    apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
    authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
    projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
    storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
    messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
    appId: import.meta.env.VITE_FIREBASE_APP_ID,
  });

  handles = {
    app,
    auth: getAuth(app),
    db: getFirestore(app),
  };
  return handles;
}

export async function ensureAnonymousFirebaseSession(): Promise<User | null> {
  const fb = getFirebaseHandles();
  if (!fb) return null;
  if (fb.auth.currentUser) return fb.auth.currentUser;
  const cred = await signInAnonymously(fb.auth);
  return cred.user;
}

export async function signInWithGoogleAccount(): Promise<{
  uid: string;
  email: string | null;
  displayName: string;
}> {
  const fb = getFirebaseHandles();
  if (!fb) {
    // Local demo upgrade simulation (QA-RC-04 local path)
    return {
      uid: 'local_google_user',
      email: 'learner@routine.app',
      displayName: '루틴 학습자',
    };
  }
  const provider = new GoogleAuthProvider();
  const cred = await signInWithPopup(fb.auth, provider);
  await migrateLocalDataToFirestore(cred.user.uid);
  return {
    uid: cred.user.uid,
    email: cred.user.email,
    displayName: cred.user.displayName ?? '루틴 학습자',
  };
}

export async function signInWithEmailAccount(
  email: string,
  password: string,
  isSignUp: boolean,
): Promise<{ uid: string; email: string | null; displayName: string }> {
  const fb = getFirebaseHandles();
  if (!fb) {
    return {
      uid: `local_${email.replace(/[^a-z0-9]/gi, '_')}`,
      email,
      displayName: email.split('@')[0] ?? '학습자',
    };
  }
  const cred = isSignUp
    ? await createUserWithEmailAndPassword(fb.auth, email, password)
    : await signInWithEmailAndPassword(fb.auth, email, password);
  await migrateLocalDataToFirestore(cred.user.uid);
  return {
    uid: cred.user.uid,
    email: cred.user.email,
    displayName: cred.user.displayName ?? email.split('@')[0] ?? '학습자',
  };
}

export async function signOutAccount(): Promise<void> {
  const fb = getFirebaseHandles();
  if (fb) {
    await signOut(fb.auth);
  }
}

/**
 * Fetches public contents for a specific year (YYYY) from Firestore and caches into IndexedDB.
 * Enables instant startup on active year and progressive/on-demand loading across 2020-2026 (3,200+ docs).
 */
export async function fetchRemoteContentsByYear(year: string): Promise<DailyContent[]> {
  const fb = getFirebaseHandles();
  if (!fb || !fb.auth.currentUser) return [];

  const q = query(
    collection(fb.db, 'contents'),
    where('date', '>=', `${year}0101`),
    where('date', '<=', `${year}1231`),
  );
  const snap = await getDocs(q);
  const valid: DailyContent[] = [];
  snap.forEach((docSnap) => {
    const parsed = DailyContentSchema.safeParse({ id: docSnap.id, ...docSnap.data() });
    if (parsed.success) valid.push(parsed.data);
  });
  if (valid.length > 0) {
    await localDb.contents.bulkPut(valid);
  }
  return valid;
}

/**
 * Fetches all public contents from Firestore (cached into IndexedDB).
 */
export async function fetchRemoteContents(): Promise<DailyContent[]> {
  const fb = getFirebaseHandles();
  if (!fb || !fb.auth.currentUser) return [];

  const snap = await getDocs(collection(fb.db, 'contents'));
  const valid: DailyContent[] = [];
  snap.forEach((docSnap) => {
    const parsed = DailyContentSchema.safeParse({ id: docSnap.id, ...docSnap.data() });
    if (parsed.success) valid.push(parsed.data);
  });
  if (valid.length > 0) {
    await localDb.contents.bulkPut(valid);
  }
  return valid;
}

/**
 * Hydrates user subcollections from Firestore and merges with local IndexedDB via LWW (`updatedAt`).
 * Enables seamless multi-device study on deployed GitHub Pages + mobile PWA.
 */
export async function hydrateUserDataFromFirestore(uid: string): Promise<boolean> {
  const fb = getFirebaseHandles();
  if (!fb || !fb.auth.currentUser) return false;

  const [profileSnap, cardsSnap, progressSnap, mistakesSnap, reviewsSnap, writingsSnap] =
    await Promise.all([
      getDoc(doc(fb.db, 'users', uid)),
      getDocs(collection(fb.db, 'users', uid, 'cards')),
      getDocs(collection(fb.db, 'users', uid, 'progress')),
      getDocs(collection(fb.db, 'users', uid, 'mistakes')),
      getDocs(collection(fb.db, 'users', uid, 'weeklyReviews')),
      getDocs(collection(fb.db, 'users', uid, 'writings')),
    ]);

  const [localProfiles, localCards, localProgress, localMistakes, localReviews, localWritings] =
    await Promise.all([
      localDb.profile.toArray(),
      localDb.cards.toArray(),
      localDb.progress.toArray(),
      localDb.mistakes.toArray(),
      localDb.weeklyReviews.toArray(),
      localDb.writings.toArray(),
    ]);

  if (profileSnap.exists()) {
    const remoteProfile = profileSnap.data() as UserProfile;
    const localProfile = localProfiles[0];
    if (!localProfile || (remoteProfile.updatedAt ?? 0) > localProfile.updatedAt) {
      await localDb.profile.put({ ...remoteProfile, uid });
    }
  }

  const remoteCards = cardsSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<SrsCard, 'id'>) }));
  const remoteProgress = progressSnap.docs.map((d) => ({
    id: d.id,
    ...(d.data() as Omit<DailyProgress, 'id'>),
  }));
  const remoteMistakes = mistakesSnap.docs.map((d) => ({
    id: d.id,
    ...(d.data() as Omit<MistakeRecord, 'id'>),
  }));
  const remoteReviews = reviewsSnap.docs.map((d) => ({
    id: d.id,
    ...(d.data() as Omit<WeeklyReview, 'id'>),
  }));
  const remoteWritings = writingsSnap.docs.map((d) => ({
    id: d.id,
    ...(d.data() as Omit<WritingRecord, 'id'>),
  }));

  const mergedCards = mergeByUpdatedAt(localCards, remoteCards);
  const mergedProgress = mergeByUpdatedAt(localProgress, remoteProgress);
  const mergedMistakes = mergeByUpdatedAt(localMistakes, remoteMistakes);
  const mergedReviews = mergeByUpdatedAt(localReviews, remoteReviews);

  const writingMap = new Map<string, WritingRecord>();
  for (const w of [...remoteWritings, ...localWritings]) writingMap.set(w.id, w);

  await Promise.all([
    mergedCards.length > 0 ? localDb.cards.bulkPut(mergedCards) : Promise.resolve(),
    mergedProgress.length > 0 ? localDb.progress.bulkPut(mergedProgress) : Promise.resolve(),
    mergedMistakes.length > 0 ? localDb.mistakes.bulkPut(mergedMistakes) : Promise.resolve(),
    mergedReviews.length > 0 ? localDb.weeklyReviews.bulkPut(mergedReviews) : Promise.resolve(),
    writingMap.size > 0
      ? localDb.writings.bulkPut(Array.from(writingMap.values()))
      : Promise.resolve(),
  ]);

  return true;
}

/**
 * Replays queued offline mutations to Firestore using writeBatch (Spark cost guard: Spec 3.3 & 3.5).
 */
export async function flushOfflineQueueToFirestore(uid: string): Promise<number> {
  const queue = await localDb.offlineQueue.toArray();
  if (queue.length === 0) return 0;

  const fb = getFirebaseHandles();
  if (!fb || !fb.auth.currentUser) {
    // In offline/local-only mode, treat local IndexedDB as authoritative when online.
    if (typeof navigator !== 'undefined' && navigator.onLine) {
      await localDb.offlineQueue.clear();
      return queue.length;
    }
    return 0;
  }

  // Firestore writeBatch limit is 500 ops; chunk cleanly
  const CHUNK_SIZE = 400;
  let flushed = 0;
  for (let i = 0; i < queue.length; i += CHUNK_SIZE) {
    const slice = queue.slice(i, i + CHUNK_SIZE);
    const batch = writeBatch(fb.db);

    for (const item of slice) {
      const ref =
        item.collection === 'profile'
          ? doc(fb.db, 'users', uid)
          : doc(fb.db, 'users', uid, item.collection, item.docId);

      if (item.op === 'delete') {
        batch.delete(ref);
      } else if (item.payload && typeof item.payload === 'object') {
        batch.set(ref, item.payload as Record<string, unknown>, { merge: true });
      }
    }

    await batch.commit();
    await localDb.offlineQueue.bulkDelete(slice.map((s) => s.key));
    flushed += slice.length;
  }
  return flushed;
}

/**
 * Migrates all local anonymous study data into an authenticated user's Firestore space (QA-RC-04).
 */
export async function migrateLocalDataToFirestore(newUid: string): Promise<void> {
  const fb = getFirebaseHandles();
  if (!fb) return;

  const [cards, progress, mistakes, weeklyReviews, writings, profiles] = await Promise.all([
    localDb.cards.toArray(),
    localDb.progress.toArray(),
    localDb.mistakes.toArray(),
    localDb.weeklyReviews.toArray(),
    localDb.writings.toArray(),
    localDb.profile.toArray(),
  ]);

  const batch = writeBatch(fb.db);
  const currentProfile = profiles[0];
  if (currentProfile) {
    batch.set(doc(fb.db, 'users', newUid), { ...currentProfile, uid: newUid, isAnonymous: false }, { merge: true });
  }
  for (const c of cards) {
    batch.set(doc(fb.db, 'users', newUid, 'cards', c.id), c, { merge: true });
  }
  for (const p of progress) {
    batch.set(doc(fb.db, 'users', newUid, 'progress', p.id), p, { merge: true });
  }
  for (const m of mistakes) {
    batch.set(doc(fb.db, 'users', newUid, 'mistakes', m.id), m, { merge: true });
  }
  for (const w of weeklyReviews) {
    batch.set(doc(fb.db, 'users', newUid, 'weeklyReviews', w.id), w, { merge: true });
  }
  for (const wr of writings) {
    batch.set(doc(fb.db, 'users', newUid, 'writings', wr.id), wr, { merge: true });
  }
  await batch.commit();
}

/**
 * Deletes all user data across all subcollections and IndexedDB (QA-SEC-04).
 */
export async function deleteAllUserData(uid: string): Promise<void> {
  const fb = getFirebaseHandles();
  if (fb && fb.auth.currentUser) {
    const subcollections = ['progress', 'cards', 'mistakes', 'weeklyReviews', 'writings'] as const;
    const batch = writeBatch(fb.db);
    for (const sub of subcollections) {
      const snap = await getDocs(collection(fb.db, 'users', uid, sub));
      snap.forEach((d) => batch.delete(d.ref));
    }
    batch.delete(doc(fb.db, 'users', uid));
    await batch.commit();
  }

  await Promise.all([
    localDb.cards.clear(),
    localDb.progress.clear(),
    localDb.mistakes.clear(),
    localDb.weeklyReviews.clear(),
    localDb.writings.clear(),
    localDb.recordings.clear(),
    localDb.quizDrafts.clear(),
    localDb.offlineQueue.clear(),
    localDb.offlineAudio.clear(),
    localDb.profile.clear(),
  ]);
}
