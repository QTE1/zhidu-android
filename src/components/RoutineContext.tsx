import { createContext, useContext } from 'react';
import type { AttemptRecord, QuestionProgress } from '../types/storage';

export interface RoutineContextValue {
  openRoutine: (routineId?: string) => void;
  openStudyRecords: (initialTab?: 'gaps' | 'history') => void;
  progressMap: Record<string, QuestionProgress>;
  attemptHistory: AttemptRecord[];
  addQuestionNote: (questionId: string, note: string) => void;
  removeQuestionNote: (questionId: string, note: string) => void;
}

export const RoutineModalContext = createContext<RoutineContextValue>({
  openRoutine: () => {},
  openStudyRecords: () => {},
  progressMap: {},
  attemptHistory: [],
  addQuestionNote: () => {},
  removeQuestionNote: () => {},
});

export function useRoutineModal(): RoutineContextValue {
  return useContext(RoutineModalContext);
}
