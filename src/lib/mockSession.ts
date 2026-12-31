import type { Subject } from '../types/question';

export const MOCK_SESSION_KEY = 'zhidu.mock.session.v1';

export interface MockSessionSnapshot {
  version: 1;
  subject: Subject;
  year: number;
  answers: Record<string, string>;
  thoughts: Record<string, string>;
  subjectiveDrafts: Record<string, string>;
  currentIndex: number;
  startedAt: number;
  deadlineAt: number;
  durationSec: number;
  updatedAt: number;
}

type StorageLike = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

function defaultStorage(): StorageLike | undefined {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : undefined;
  } catch {
    return undefined;
  }
}

/** Remaining seconds derived from an absolute deadline timestamp (immune to background throttling). */
export function remainingSeconds(deadlineAt: number, now: number = Date.now()): number {
  if (!Number.isFinite(deadlineAt) || deadlineAt <= 0) return 0;
  return Math.max(0, Math.ceil((deadlineAt - now) / 1000));
}

export function serializeMockSession(snap: MockSessionSnapshot): string {
  return JSON.stringify(snap);
}

export function parseMockSession(raw: string | null): MockSessionSnapshot | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<MockSessionSnapshot> | null;
    if (
      !parsed ||
      parsed.version !== 1 ||
      (parsed.subject !== 'math' && parsed.subject !== 'eng') ||
      typeof parsed.year !== 'number' ||
      typeof parsed.deadlineAt !== 'number' ||
      !Number.isFinite(parsed.deadlineAt)
    ) {
      return null;
    }
    return {
      version: 1,
      subject: parsed.subject,
      year: parsed.year,
      answers: parsed.answers && typeof parsed.answers === 'object' ? { ...parsed.answers } : {},
      thoughts: parsed.thoughts && typeof parsed.thoughts === 'object' ? { ...parsed.thoughts } : {},
      subjectiveDrafts:
        parsed.subjectiveDrafts && typeof parsed.subjectiveDrafts === 'object'
          ? { ...parsed.subjectiveDrafts }
          : {},
      currentIndex: typeof parsed.currentIndex === 'number' && Number.isFinite(parsed.currentIndex)
        ? Math.max(0, Math.floor(parsed.currentIndex))
        : 0,
      startedAt: typeof parsed.startedAt === 'number' ? parsed.startedAt : 0,
      deadlineAt: parsed.deadlineAt,
      durationSec: typeof parsed.durationSec === 'number' ? parsed.durationSec : 7200,
      updatedAt: typeof parsed.updatedAt === 'number' ? parsed.updatedAt : 0,
    };
  } catch {
    return null;
  }
}

export function loadMockSession(subject: Subject, storage: StorageLike | undefined = defaultStorage()): MockSessionSnapshot | null {
  try {
    const snap = parseMockSession(storage?.getItem(MOCK_SESSION_KEY) ?? null);
    if (!snap || snap.subject !== subject) return null;
    return snap;
  } catch {
    return null;
  }
}

export function saveMockSession(snap: MockSessionSnapshot, storage: StorageLike | undefined = defaultStorage()): void {
  try {
    storage?.setItem(MOCK_SESSION_KEY, serializeMockSession(snap));
  } catch {
    // Storage quota errors must never interrupt an ongoing exam.
  }
}

export function clearMockSession(subject?: Subject, storage: StorageLike | undefined = defaultStorage()): void {
  try {
    if (!subject) {
      storage?.removeItem(MOCK_SESSION_KEY);
      return;
    }
    const existing = parseMockSession(storage?.getItem(MOCK_SESSION_KEY) ?? null);
    if (!existing || existing.subject === subject) {
      storage?.removeItem(MOCK_SESSION_KEY);
    }
  } catch {
    // ignore
  }
}
