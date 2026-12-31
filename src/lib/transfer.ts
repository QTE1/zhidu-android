import type { AppState, GrowthCoachState, GrowthMessage, GrowthStage, LearnerProfileMemory, LearnerWeakPoint } from '../types/storage'
import { createEmptyLearnerMemory, validateAppState } from './storage'

function union<T>(a:T[],b:T[],key:(x:T)=>string) {
  return Array.from(new Map([...b,...a].map(x=>[key(x),x])).values())
}

function mergeLearnerMemory(a?: LearnerProfileMemory, b?: LearnerProfileMemory): LearnerProfileMemory {
  const local = a ?? createEmptyLearnerMemory()
  const remote = b ?? createEmptyLearnerMemory()
  const wpMap = new Map<string, LearnerWeakPoint>()
  for (const wp of [...remote.weakPoints, ...local.weakPoints]) {
    const key = `${wp.subject}::${wp.topic.trim().toLowerCase()}`
    const prev = wpMap.get(key)
    if (!prev || wp.updatedAt >= prev.updatedAt) wpMap.set(key, wp)
  }
  const recommendedFocus: LearnerProfileMemory['recommendedFocus'] = {}
  for (const sub of ['math', 'eng'] as const) {
    const lf = local.recommendedFocus?.[sub]
    const rf = remote.recommendedFocus?.[sub]
    if (lf && rf) recommendedFocus[sub] = lf.updatedAt >= rf.updatedAt ? lf : rf
    else if (lf || rf) recommendedFocus[sub] = lf ?? rf
  }
  const recentInsights = union(local.recentInsights, remote.recentInsights, (x) => x.id)
    .sort((x, y) => y.createdAt - x.createdAt)
    .slice(0, 20)
  return {
    weakPoints: Array.from(wpMap.values()).sort((x, y) => y.updatedAt - x.updatedAt).slice(0, 30),
    habits: [...new Set([...local.habits, ...remote.habits])].slice(0, 16),
    strengths: [...new Set([...local.strengths, ...remote.strengths])].slice(0, 16),
    teachingStyle: local.updatedAt >= remote.updatedAt ? (local.teachingStyle || remote.teachingStyle) : (remote.teachingStyle || local.teachingStyle),
    recentInsights,
    recommendedFocus,
    // Both are recounted from the merged attempt history on the next render.
    state: local.state ?? remote.state,
    errorTypes: local.errorTypes ?? remote.errorTypes,
    updatedAt: Math.max(local.updatedAt, remote.updatedAt),
  }
}

function mergeGrowthCoach(a?: GrowthCoachState, b?: GrowthCoachState): GrowthCoachState | undefined {
  if (!a && !b) return undefined
  const stages: Record<string, GrowthStage> = {}
  const ids = new Set([...Object.keys(b?.stages ?? {}), ...Object.keys(a?.stages ?? {})])
  for (const id of ids) {
    const local = a?.stages[id]
    const remote = b?.stages[id]
    if (!local) { if (remote) stages[id] = remote; continue }
    if (!remote) { stages[id] = local; continue }
    const newer = local.updatedAt >= remote.updatedAt ? local : remote
    const older = newer === local ? remote : local
    stages[id] = {
      ...older,
      ...newer,
      depth: newer.depth ?? older.depth,
      reflection: newer.reflection ?? older.reflection,
      next: newer.next ?? older.next,
      reachedAt: older.reachedAt ?? newer.reachedAt,
    }
  }
  const msgMap = new Map<string, GrowthMessage>()
  for (const m of [...(b?.messages ?? []), ...(a?.messages ?? [])]) {
    const prev = msgMap.get(m.id)
    msgMap.set(m.id, prev ? { ...prev, read: prev.read || m.read } : m)
  }
  const messages = [...msgMap.values()].sort((x, y) => x.at - y.at).slice(-40)
  return { version: 1, stages, messages }
}

// History is stored in full; merging never truncates it.
export function mergeStudyState(local: AppState, remote: AppState): AppState {
  const progressMap = {...local.progressMap}
  const remoteAttempts = new Map((remote.attemptHistory??[]).map(a=>[a.id,a]))
  const attempts = union(local.attemptHistory??[],remote.attemptHistory??[],a=>a.id)
    .map(a=>{
      const other=remoteAttempts.get(a.id)
      if(!other||(other.noteUpdatedAt||0)<=(a.noteUpdatedAt||0))return a
      return {...a,thought:other.thought,reflection:other.reflection,noteUpdatedAt:other.noteUpdatedAt}
    })
    .sort((a,b)=>b.answeredAt-a.answeredAt)
  for (const [id,other] of Object.entries(remote.progressMap)){
    const own = local.progressMap[id]
    if(!own){progressMap[id]=other;continue}
    const latest = other.lastAnsweredAt>own.lastAnsweredAt?other:own
    const records = attempts.filter(a=>a.questionId===id)
    progressMap[id]={
      ...latest,
      notes:[...new Set([...own.notes,...other.notes])],
      attempts:Math.max(own.attempts,other.attempts,records.length),
      correctCount:Math.max(own.correctCount,other.correctCount,records.filter(a=>a.tier==='mastered').length)
    }
  }
  const noteMap = new Map<string, NonNullable<AppState['customNotes']>[number]>()
  for (const n of [...(remote.customNotes??[]),...(local.customNotes??[])]) {
    const prev = noteMap.get(n.id)
    if (!prev || n.updatedAt >= prev.updatedAt) noteMap.set(n.id, n)
  }
  const customNotes = Array.from(noteMap.values()).sort((a,b)=>Number(b.pinned)-Number(a.pinned)||b.updatedAt-a.updatedAt)
  const vocab=new Map(remote.vocabBook.map(v=>[v.id,v]))
  for(const item of local.vocabBook){
    const other=vocab.get(item.id)
    const newer=other&&other.addedAt>item.addedAt?other:item
    const practice=other&&other.reviewCount>item.reviewCount?other:item
    vocab.set(item.id,{...newer,reviewCount:practice.reviewCount,mastered:practice.mastered})
  }
  const tips=new Map(remote.savedCheatTips.map(t=>[t.questionId,t]))
  for(const tip of local.savedCheatTips)if((tips.get(tip.questionId)?.savedAt||0)<=tip.savedAt)tips.set(tip.questionId,tip)
  const pinnedFormulaIds = [...new Set([...(local.pinnedFormulaIds??[]),...(remote.pinnedFormulaIds??[])])]
  const learnerMemory = mergeLearnerMemory(local.learnerMemory, remote.learnerMemory)
  const growthCoach = mergeGrowthCoach(local.growthCoach, remote.growthCoach)
  return validateAppState({
    ...local,progressMap,attemptHistory:attempts,
    diagnostics:union(local.diagnostics??[],remote.diagnostics??[],r=>r.id).sort((a,b)=>b.at-a.at),
    xp:Math.max(local.xp??0,remote.xp??0),
    bestCombo:Math.max(local.bestCombo,remote.bestCombo),
    vocabBook:[...vocab.values()],
    savedCheatTips:[...tips.values()],
    customNotes,
    pinnedFormulaIds,
    learnerMemory,
    ...(growthCoach ? { growthCoach } : {}),
    mockHistory:union(local.mockHistory,remote.mockHistory,x=>x.id).sort((a,b)=>b.completedAt-a.completedAt)
  })
}
