import type {
  AppState,
  AttemptRecord,
  CustomStudyNote,
  VocabEntry,
} from '../types/storage';
import { STORAGE_KEY } from '../types/storage';
import {
  bigStoreSupported,
  clearCollection,
  deleteMany,
  putMany,
  readAll,
} from './bigStore';

// localStorage keeps a small slice so the first paint is instant and the quota
// never overflows. The complete collections live in IndexedDB.
export const LOCAL_ATTEMPT_SLICE = 300;
export const LOCAL_NOTE_SLICE = 60;
export const LOCAL_VOCAB_SLICE = 300;
export const SUMMARY_KEY = 'zhidu.bigSummary.v1';

export interface BigSummary {
  version: number;
  attempts: number;
  notes: number;
  vocab: number;
  lastAttemptAt: number;
  migratedAt: number;
}

interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

function resolveStorage(override?: StorageLike): StorageLike | null {
  if (override) return override;
  try {
    const ls = (globalThis as unknown as { localStorage?: StorageLike }).localStorage;
    if (ls && typeof ls.getItem === 'function' && typeof ls.setItem === 'function') return ls;
  } catch {
    return null;
  }
  return null;
}

export function loadBigSummary(): BigSummary | null {
  const storage = resolveStorage();
  if (!storage) return null;
  try {
    const raw = storage.getItem(SUMMARY_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<BigSummary>;
    if (typeof parsed?.attempts !== 'number') return null;
    return {
      version: 1,
      attempts: parsed.attempts,
      notes: typeof parsed.notes === 'number' ? parsed.notes : 0,
      vocab: typeof parsed.vocab === 'number' ? parsed.vocab : 0,
      lastAttemptAt: typeof parsed.lastAttemptAt === 'number' ? parsed.lastAttemptAt : 0,
      migratedAt: typeof parsed.migratedAt === 'number' ? parsed.migratedAt : 0,
    };
  } catch {
    return null;
  }
}

function byAnsweredAtDesc(a: AttemptRecord, b: AttemptRecord): number {
  return b.answeredAt - a.answeredAt;
}

function byNoteOrder(a: CustomStudyNote, b: CustomStudyNote): number {
  return Number(b.pinned) - Number(a.pinned) || b.updatedAt - a.updatedAt;
}

function byAddedAtDesc(a: VocabEntry, b: VocabEntry): number {
  return b.addedAt - a.addedAt;
}

function mergeAttempts(local: AttemptRecord[], stored: AttemptRecord[]): AttemptRecord[] {
  const map = new Map<string, AttemptRecord>();
  for (const row of stored) map.set(row.id, row);
  for (const row of local) {
    const prev = map.get(row.id);
    if (!prev || (row.noteUpdatedAt ?? 0) >= (prev.noteUpdatedAt ?? 0)) map.set(row.id, row);
  }
  return [...map.values()].sort(byAnsweredAtDesc);
}

function mergeNotes(local: CustomStudyNote[], stored: CustomStudyNote[]): CustomStudyNote[] {
  const map = new Map<string, CustomStudyNote>();
  for (const row of stored) map.set(row.id, row);
  for (const row of local) {
    const prev = map.get(row.id);
    if (!prev || row.updatedAt >= prev.updatedAt) map.set(row.id, row);
  }
  return [...map.values()].sort(byNoteOrder);
}

function mergeVocab(local: VocabEntry[], stored: VocabEntry[]): VocabEntry[] {
  const map = new Map<string, VocabEntry>();
  for (const row of stored) map.set(row.id, row);
  for (const row of local) {
    const previous=map.get(row.id)
    if(!previous||row.reviewCount>previous.reviewCount||
      (row.reviewCount===previous.reviewCount&&row.addedAt>previous.addedAt))map.set(row.id,row)
  }
  return [...map.values()].sort(byAddedAtDesc);
}

/**
 * Writes the small localStorage snapshot. Base64 note images stay out of
 * localStorage entirely — they are the usual cause of a quota failure.
 */
export function saveLocalSnapshot(state: AppState, storageOverride?: StorageLike): void {
  const storage = resolveStorage(storageOverride);
  if (!storage) return;
  const attempts = [...(state.attemptHistory ?? [])].sort(byAnsweredAtDesc).slice(0, LOCAL_ATTEMPT_SLICE);
  const notes = [...(state.customNotes ?? [])]
    .filter((n) => !n.imageDataUrl)
    .sort(byNoteOrder)
    .slice(0, LOCAL_NOTE_SLICE);
  const vocab = [...(state.vocabBook ?? [])].sort(byAddedAtDesc).slice(0, LOCAL_VOCAB_SLICE);
  const snapshot: AppState = {
    ...state,
    attemptHistory: attempts,
    customNotes: notes,
    vocabBook: vocab,
  };
  const summary: BigSummary = {
    version: 1,
    attempts: state.attemptHistory?.length ?? 0,
    notes: state.customNotes?.length ?? 0,
    vocab: state.vocabBook?.length ?? 0,
    lastAttemptAt: state.attemptHistory?.[0]?.answeredAt ?? 0,
    migratedAt: loadBigSummary()?.migratedAt ?? 0,
  };
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify(snapshot));
  } catch (err) {
    console.warn('[bigState] localStorage snapshot failed:', err);
  }
  try {
    storage.setItem(SUMMARY_KEY, JSON.stringify(summary));
  } catch {
    // The summary is a convenience; losing it never blocks a save.
  }
}

/**
 * Loads the complete collections from IndexedDB and merges them with the local
 * snapshot. The first run after the upgrade migrates the whole localStorage
 * history into IndexedDB, so nothing is dropped.
 */
export async function hydrateBigState(local: AppState): Promise<AppState> {
  if (!bigStoreSupported()) return local;
  const [storedAttempts, storedNotes, storedVocab] = await Promise.all([
    readAll<AttemptRecord>('attempts'),
    readAll<CustomStudyNote>('notes'),
    readAll<VocabEntry>('vocab'),
  ]);
  if (!storedAttempts || !storedNotes || !storedVocab) {
    healthy = false;
    return local;
  }

  const localAttempts = local.attemptHistory ?? [];
  const localNotes = local.customNotes ?? [];
  const localVocab = local.vocabBook ?? [];

  const migrated = !storedAttempts.length && localAttempts.length;
  const writes = await Promise.all([
    migrated ? putMany('attempts', localAttempts) : Promise.resolve(true),
    !storedNotes.length && localNotes.length ? putMany('notes', localNotes) : Promise.resolve(true),
    !storedVocab.length && localVocab.length ? putMany('vocab', localVocab) : Promise.resolve(true),
  ]);
  if (!writes.every(Boolean)) {
    healthy = false;
    return local;
  }

  const summary = loadBigSummary();
  if (migrated || !summary) {
    const storage = resolveStorage();
    if (storage) {
      const next: BigSummary = {
        version: 1,
        attempts: Math.max(localAttempts.length, storedAttempts.length),
        notes: Math.max(localNotes.length, storedNotes.length),
        vocab: Math.max(localVocab.length, storedVocab.length),
        lastAttemptAt: localAttempts[0]?.answeredAt ?? 0,
        migratedAt: Date.now(),
      };
      try {
        storage.setItem(SUMMARY_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
    }
  }

  return {
    ...local,
    attemptHistory: mergeAttempts(localAttempts, storedAttempts),
    customNotes: mergeNotes(localNotes, storedNotes),
    vocabBook: mergeVocab(localVocab, storedVocab),
  };
}

// Only trim localStorage while IndexedDB is proven to work, so a broken store
// can never silently drop history.
let healthy = true;
export function bigStoreHealthy(): boolean {
  return healthy;
}

let syncedAttempts = new Map<string, AttemptRecord>();
let syncedNotes = new Map<string, CustomStudyNote>();
let syncedVocab = new Map<string, VocabEntry>();
let synced = false;

export function initBigSync(state: AppState): void {
  syncedAttempts = new Map((state.attemptHistory ?? []).map((row) => [row.id, row]));
  syncedNotes = new Map((state.customNotes ?? []).map((row) => [row.id, row]));
  syncedVocab = new Map((state.vocabBook ?? []).map((row) => [row.id, row]));
  synced = bigStoreSupported() && healthy;
}

/** Writes only the records that changed, so one answer never rewrites 20k rows. */
export async function syncBigState(next: AppState): Promise<boolean> {
  if (!bigStoreSupported() || !synced) return false;
  const attempts = next.attemptHistory ?? [];
  const notes = next.customNotes ?? [];
  const vocab = next.vocabBook ?? [];

  const nextAttempts = new Map(attempts.map((row) => [row.id, row]));
  const nextNotes = new Map(notes.map((row) => [row.id, row]));
  const nextVocab = new Map(vocab.map((row) => [row.id, row]));

  const putA = attempts.filter((row) => syncedAttempts.get(row.id) !== row);
  const delA = [...syncedAttempts.keys()].filter((id) => !nextAttempts.has(id));
  const putN = notes.filter((row) => syncedNotes.get(row.id) !== row);
  const delN = [...syncedNotes.keys()].filter((id) => !nextNotes.has(id));
  const putV = vocab.filter((row) => syncedVocab.get(row.id) !== row);
  const delV = [...syncedVocab.keys()].filter((id) => !nextVocab.has(id));

  if (!putA.length && !delA.length && !putN.length && !delN.length && !putV.length && !delV.length) {
    return true;
  }

  const results = await Promise.all([
    putMany('attempts', putA),
    deleteMany('attempts', delA),
    putMany('notes', putN),
    deleteMany('notes', delN),
    putMany('vocab', putV),
    deleteMany('vocab', delV),
  ]);
  const ok = results.every(Boolean);
  if (!ok) healthy = false;
  // Keep the old snapshot on failure so the next change retries the same diff.
  if (ok) {
    syncedAttempts = nextAttempts;
    syncedNotes = nextNotes;
    syncedVocab = nextVocab;
  }
  return ok;
}

/** Replaces the stored collections, used by a full JSON import. */
export async function replaceBigState(state: AppState): Promise<boolean> {
  if (!bigStoreSupported()) return false;
  const cleared = await Promise.all([
    clearCollection('attempts'),
    clearCollection('notes'),
    clearCollection('vocab'),
  ]);
  const written = await Promise.all([
    putMany('attempts', state.attemptHistory ?? []),
    putMany('notes', state.customNotes ?? []),
    putMany('vocab', state.vocabBook ?? []),
  ]);
  initBigSync(state);
  return cleared.every(Boolean) && written.every(Boolean);
}

let pending: AppState | null = null;
let timer: ReturnType<typeof setTimeout> | null = null;
let flushing: Promise<void> | null = null;

async function flushNow(): Promise<void> {
  const next = pending;
  pending = null;
  if (timer) {
    clearTimeout(timer);
    timer = null;
  }
  if (!next) return;
  await syncBigState(next);
}

/** Debounced write-behind so a burst of answers costs one IndexedDB transaction. */
export function scheduleBigSync(state: AppState): void {
  if (!bigStoreSupported() || !synced) return;
  pending = state;
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => {
    timer = null;
    flushing = flushNow().finally(() => {
      flushing = null;
    });
  }, 250);
}

export async function flushBigSync(): Promise<void> {
  if (flushing) await flushing;
  if (pending) await flushNow();
}

export function bigStateReady(): boolean {
  return synced && healthy;
}
