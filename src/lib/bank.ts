import type { Question } from '../types/question';

// The built-in bank is ~4MB of JSON. It is imported dynamically so the main
// bundle stays small, the home screen paints first, and the bank arrives after.
export let MATH_QUESTIONS: Question[] = [];
export let ENG_QUESTIONS: Question[] = [];
export let ALL_QUESTIONS: Question[] = [];
export let ALL_QUESTIONS_BY_ID = new Map<string, Question>();

let pending: Promise<void> | null = null;
let ready = false;

export function bankReady(): boolean {
  return ready;
}

export function loadBank(): Promise<void> {
  if (!pending) {
    pending = Promise.all([
      import('../data/math_questions.json'),
      import('../data/eng_questions.json'),
      import('../data/eng_sim_banked_cloze.json'),
    ]).then(([math, eng, engSim]) => {
      MATH_QUESTIONS = ((math as { default?: Question[] }).default ?? math) as Question[];
      const engReal = ((eng as { default?: Question[] }).default ?? eng) as Question[];
      const engSimRows = ((engSim as { default?: Question[] }).default ?? engSim) as Question[];
      ENG_QUESTIONS = [...engReal, ...engSimRows];
      ALL_QUESTIONS = [...MATH_QUESTIONS, ...ENG_QUESTIONS];
      ALL_QUESTIONS_BY_ID = new Map(ALL_QUESTIONS.map((q) => [q.id, q]));
      ready = true;
    });
  }
  return pending;
}
