import {
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  query,
  setDoc,
  where,
  type Unsubscribe,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from './firebase';
import type { RecapHighlight, RecapSource, RecapTheme, SavedRecap } from '../types';

const RECAPS_COLLECTION = 'recaps';

export function subscribeToUserRecaps(
  ownerId: string,
  onData: (recaps: SavedRecap[]) => void
): Unsubscribe {
  const q = query(collection(db, RECAPS_COLLECTION), where('ownerId', '==', ownerId));
  return onSnapshot(
    q,
    (snapshot) => {
      const list: SavedRecap[] = snapshot.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<SavedRecap, 'id'>),
      }));
      list.sort(
        (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
      );
      onData(list);
    },
    (err) => {
      handleFirestoreError(err, OperationType.LIST, RECAPS_COLLECTION);
    }
  );
}

export interface SaveRecapInput {
  id?: string;
  title: string;
  subtitle: string;
  year: number;
  theme: RecapTheme;
  source: RecapSource;
  totalPhotos: number;
  totalVideos: number;
  busiestMonth: string;
  topCamera: string;
  monthCounts: number[];
  highlights: RecapHighlight[];
  createdAt?: string;
}

export async function saveUserRecap(input: SaveRecapInput): Promise<SavedRecap> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('You must be signed in to save a recap.');
  }

  const now = new Date().toISOString();
  const recapId = input.id || `recap-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const docRef = doc(db, RECAPS_COLLECTION, recapId);

  const normalizedMonthCounts = Array.from({ length: 12 }, (_, idx) => {
    const val = Number(input.monthCounts[idx] || 0);
    return Number.isFinite(val) && val >= 0 ? Math.min(100000, Math.floor(val)) : 0;
  });

  const payload: Omit<SavedRecap, 'id'> = {
    ownerId: user.uid,
    title: (input.title.trim() || 'My 2026 Recap').slice(0, 120),
    subtitle: input.subtitle.trim().slice(0, 280),
    year: 2026,
    theme: input.theme,
    source: input.source,
    totalPhotos: Math.max(0, Math.min(100000, Math.floor(input.totalPhotos))),
    totalVideos: Math.max(0, Math.min(100000, Math.floor(input.totalVideos))),
    busiestMonth: (input.busiestMonth || '—').slice(0, 32),
    topCamera: (input.topCamera || 'Your Camera').slice(0, 120),
    monthCounts: normalizedMonthCounts,
    highlights: input.highlights.slice(0, 8),
    createdAt: input.createdAt || now,
    updatedAt: now,
  };

  try {
    await setDoc(docRef, payload);
    return { id: recapId, ...payload };
  } catch (err) {
    handleFirestoreError(err, input.id ? OperationType.UPDATE : OperationType.CREATE, `${RECAPS_COLLECTION}/${recapId}`);
  }
}

export async function deleteUserRecap(recapId: string): Promise<void> {
  const docRef = doc(db, RECAPS_COLLECTION, recapId);
  try {
    await deleteDoc(docRef);
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `${RECAPS_COLLECTION}/${recapId}`);
  }
}
