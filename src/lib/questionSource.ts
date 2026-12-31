// The original question carries the flag. Attempts, notes and vocabulary
// only retain the stable source ID and year. Do not rewrite saved records.
type Source = {
  year: number
  simulated?: boolean
  questionId?: string
  sourceQuestionId?: string
}

export function questionSource(q: Source, compact = false): string {
  const id = q.questionId ?? q.sourceQuestionId
  if (q.simulated || id?.startsWith('eng_sim_banked_cloze_')) return '原创模拟'
  return q.year > 0 ? q.year + (compact ? '年' : ' 年') : '练习题'
}

export function questionRef(q: Source & { number: number }): string {
  const source = questionSource(q)
  return source + (source.endsWith('年') ? '' : ' · ') + '第 ' + q.number + ' 题'
}
