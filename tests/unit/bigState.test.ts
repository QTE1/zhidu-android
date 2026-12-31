import { it, expect, beforeEach, vi } from 'vitest'
import {
  LOCAL_ATTEMPT_SLICE,
  hydrateBigState,
  loadBigSummary,
  saveLocalSnapshot,
} from '../../src/lib/bigState'
import { createDefaultAppState } from '../../src/lib/storage'
import { mergeStudyState } from '../../src/lib/transfer'
import type { AppState, AttemptRecord } from '../../src/types/storage'
import { STORAGE_KEY } from '../../src/types/storage'

const disk = new Map<string, string>()
const storage = {
  getItem: (k: string) => disk.get(k) ?? null,
  setItem: (k: string, v: string) => { disk.set(k, v) },
}

function attempt(n: number): AttemptRecord {
  return {
    id: 'a' + n,
    questionId: 'math_2021_q' + n,
    subject: 'math',
    year: 2021,
    number: n,
    moduleId: 'math_limit',
    moduleName: '极限',
    questionType: 'choice',
    tier: 'mastered',
    expectedAnswer: 'B',
    knowledgePoints: [],
    answeredAt: 1_700_000_000_000 + n * 1000,
    mode: 'normal',
  }
}

beforeEach(() => {
  disk.clear()
  vi.stubGlobal('localStorage', storage)
})

it('keeps localStorage small and moves base64 note images out of it', () => {
  const state = createDefaultAppState()
  state.attemptHistory = Array.from({ length: 900 }, (_, i) => attempt(i))
  state.customNotes = [
    {
      id: 'n1', subject: 'math', moduleId: 'math_limit', moduleName: '极限', title: '带图笔记',
      note: '看图', imageDataUrl: 'data:image/png;base64,' + 'x'.repeat(5000),
      pinned: true, createdAt: 1, updatedAt: 2,
    },
    {
      id: 'n2', subject: 'eng', moduleId: 'eng_reading', moduleName: '阅读', title: '纯文字',
      note: '无图', pinned: false, createdAt: 3, updatedAt: 4,
    },
  ]
  state.vocabBook = Array.from({ length: 500 }, (_, i) => ({
    id: 'vocab_' + i, word: 'w' + i, meaning: 'm', exampleSentence: 'e',
    sourceQuestionId: 'q', year: 2021, addedAt: i, reviewCount: 0, mastered: false,
  }))

  saveLocalSnapshot(state)

  const stored = JSON.parse(disk.get(STORAGE_KEY)!) as AppState
  expect(stored.attemptHistory).toHaveLength(LOCAL_ATTEMPT_SLICE)
  expect(stored.customNotes?.some((n) => n.imageDataUrl)).toBe(false)
  expect(stored.customNotes).toHaveLength(1)
  expect(stored.vocabBook).toHaveLength(300)

  const summary = loadBigSummary()!
  expect(summary.attempts).toBe(900)
  expect(summary.notes).toBe(2)
  expect(summary.vocab).toBe(500)
})

it('returns the local state untouched when IndexedDB is unavailable', async () => {
  const state = createDefaultAppState()
  state.attemptHistory = [attempt(1)]
  expect(await hydrateBigState(state)).toBe(state)
})

it('never truncates the merged answer history at 500 records', () => {
  const local = createDefaultAppState()
  local.attemptHistory = Array.from({ length: 600 }, (_, i) => attempt(i))
  const remote = createDefaultAppState()
  remote.attemptHistory = Array.from({ length: 200 }, (_, i) => attempt(1000 + i))
  const merged = mergeStudyState(local, remote)
  expect(merged.attemptHistory).toHaveLength(800)
  expect(merged.attemptHistory?.[0].answeredAt).toBeGreaterThan(
    merged.attemptHistory?.[merged.attemptHistory.length - 1].answeredAt ?? 0
  )
})
