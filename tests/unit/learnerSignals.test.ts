import {expect,it,describe} from 'vitest'
import {
  applyMemoryPatch,
  extractMemoryPatchFromReply,
  formatLearnerMemoryForPrompt,
  refreshLearnerSignals,
  sameLearnerSignals,
} from '../../src/lib/learnerMemory'
import {createDefaultAppState, exportStateJson, importStateJson} from '../../src/lib/storage'
import type {AppState, AttemptRecord} from '../../src/types/storage'
import type {Measures} from '../../src/lib/coach'

const day=86400000
const now=Date.UTC(2026,11,17,12,0,0)

function attempt(over:Partial<AttemptRecord>&Pick<AttemptRecord,'id'|'questionType'|'tier'|'answeredAt'>):AttemptRecord{
  return {
    questionId:'q-'+over.id,
    subject:'math',
    year:2024,
    number:1,
    moduleId:'math_limit',
    moduleName:'极限',
    expectedAnswer:'A',
    knowledgePoints:[],
    mode:'normal',
    ...over,
  }
}

function stateWith(rows:AttemptRecord[]):AppState{
  return {...createDefaultAppState(),attemptHistory:rows}
}

describe('learner signals from local answers',()=>{
  it('lists only question types that keep losing points',()=>{
    const state=stateWith([
      attempt({id:'a1',questionType:'fill',tier:'forgot',answeredAt:now-day}),
      attempt({id:'a2',questionType:'fill',tier:'half',answeredAt:now-2*day}),
      attempt({id:'a3',questionType:'choice',tier:'mastered',answeredAt:now-3*day}),
      attempt({id:'a4',questionType:'choice',tier:'mastered',answeredAt:now-4*day}),
    ])
    const {errorTypes}=refreshLearnerSignals(state,{},'正常',undefined,now)
    expect(errorTypes.map(e=>e.questionType)).toEqual(['fill'])
    expect(errorTypes[0]).toMatchObject({label:'填空题',attempts:2,misses:2,rate:1})
  })

  it('sees a type getting worse and a type getting better',()=>{
    const worse=refreshLearnerSignals(stateWith([
      attempt({id:'w1',questionType:'calc',tier:'forgot',answeredAt:now-day}),
      attempt({id:'w2',questionType:'calc',tier:'half',answeredAt:now-2*day}),
      attempt({id:'w3',questionType:'calc',tier:'mastered',answeredAt:now-5*day}),
      attempt({id:'w4',questionType:'calc',tier:'mastered',answeredAt:now-6*day}),
    ]),{},'正常',undefined,now)
    expect(worse.errorTypes[0].trend).toBe('worse')

    const better=refreshLearnerSignals(stateWith([
      attempt({id:'b1',questionType:'calc',tier:'mastered',answeredAt:now-day}),
      attempt({id:'b2',questionType:'calc',tier:'mastered',answeredAt:now-2*day}),
      attempt({id:'b3',questionType:'calc',tier:'forgot',answeredAt:now-5*day}),
      attempt({id:'b4',questionType:'calc',tier:'half',answeredAt:now-6*day}),
    ]),{},'正常',undefined,now)
    expect(better.errorTypes[0].trend).toBe('better')
  })

  it('counts accuracy from independent answers only',()=>{
    const state=stateWith([
      attempt({id:'a1',questionType:'choice',tier:'mastered',answeredAt:now-day}),
      attempt({id:'a2',questionType:'choice',tier:'mastered',answeredAt:now-2*day}),
      attempt({id:'a3',questionType:'choice',tier:'mastered',answeredAt:now-3*day}),
      attempt({id:'a4',questionType:'choice',tier:'forgot',answeredAt:now-4*day}),
    ])
    const metrics:Measures={
      a1:{seconds:60,kind:'daily',guess:true,date:now},
      a2:{seconds:60,kind:'daily',assisted:true,date:now},
      a3:{seconds:60,kind:'daily',date:now},
    }
    const {state:signals}=refreshLearnerSignals(state,metrics,'正常',undefined,now)
    expect(signals.accuracy).toBeCloseTo(0.25)
    expect(signals.recentCount).toBe(4)
  })

  it('reads pace from how the timing changed',()=>{
    const rows=[1,2,3,4,5,6].map((i)=>attempt({id:'p'+i,questionType:'choice',tier:'mastered',answeredAt:now-i*day}))
    const fast:Measures=Object.fromEntries(rows.map((r,i)=>[r.id,{seconds:i<3?40:120,kind:'daily' as const,date:now}]))
    const slow:Measures=Object.fromEntries(rows.map((r,i)=>[r.id,{seconds:i<3?200:80,kind:'daily' as const,date:now}]))
    expect(refreshLearnerSignals(stateWith(rows),fast,'正常',undefined,now).state.pace).toBe('偏快')
    expect(refreshLearnerSignals(stateWith(rows),slow,'正常',undefined,now).state.pace).toBe('偏慢')
  })

  it('counts the study streak and keeps the model remark',()=>{
    const state=stateWith([
      attempt({id:'s1',questionType:'choice',tier:'mastered',answeredAt:now-day}),
      attempt({id:'s2',questionType:'choice',tier:'mastered',answeredAt:now-2*day}),
    ])
    const memory={...createDefaultAppState().learnerMemory!,state:{energy:'有点累' as const,pace:'正常' as const,recentCount:1,streakDays:1,lastStudiedAt:0,summary:'',note:'今天节奏偏慢',noteAt:now-day,updatedAt:now-day}}
    const {state:signals}=refreshLearnerSignals(state,{},'想挑战',memory,now)
    expect(signals.streakDays).toBe(2)
    expect(signals.energy).toBe('想挑战')
    expect(signals.note).toBe('今天节奏偏慢')
    expect(signals.summary).toContain('连续学习 2 天')
  })

  it('treats an unchanged picture as unchanged despite new timestamps',()=>{
    const state=stateWith([attempt({id:'a1',questionType:'fill',tier:'forgot',answeredAt:now-day})])
    const first=refreshLearnerSignals(state,{},'正常',undefined,now)
    expect(sameLearnerSignals(undefined,first)).toBe(false)
    const memory={...createDefaultAppState().learnerMemory!,state:first.state,errorTypes:first.errorTypes}
    const again=refreshLearnerSignals(state,{},'正常',memory,now+1000)
    expect(sameLearnerSignals(memory,again)).toBe(true)
  })
})

describe('memory patch keeps the counted picture',()=>{
  it('keeps state and error types when a model patch lands',()=>{
    const {patch}=extractMemoryPatchFromReply('好的。\n[[MEMORY_UPDATE:{"stateNote":"今天节奏偏慢，先做基础题","summary":"复盘完成"}]]')
    expect(patch?.stateNote).toBe('今天节奏偏慢，先做基础题')
    const base=createDefaultAppState().learnerMemory!
    const seeded={...base,errorTypes:[{subject:'math' as const,questionType:'fill' as const,label:'填空题',attempts:4,misses:3,rate:.75,trend:'worse' as const,lastMissAt:now,updatedAt:now}]}
    const {next}=applyMemoryPatch(seeded,patch!,'math',now)
    expect(next.errorTypes).toHaveLength(1)
    expect(next.state?.note).toBe('今天节奏偏慢，先做基础题')
    expect(formatLearnerMemoryForPrompt(next,'math')).toContain('易错题型：填空题')
  })

  it('round-trips the new fields and drops malformed ones',()=>{
    const state=stateWith([
      attempt({id:'a1',questionType:'fill',tier:'forgot',answeredAt:now-day}),
      attempt({id:'a2',questionType:'fill',tier:'half',answeredAt:now-2*day}),
    ])
    const signals=refreshLearnerSignals(state,{},'正常',undefined,now)
    const withMemory={...state,learnerMemory:{...state.learnerMemory!,state:signals.state,errorTypes:signals.errorTypes}}
    const back=importStateJson(exportStateJson(withMemory))
    expect(back.learnerMemory?.state?.energy).toBe('正常')
    expect(back.learnerMemory?.errorTypes?.[0]?.label).toBe('填空题')

    const broken=JSON.parse(exportStateJson(withMemory))
    broken.learnerMemory.state.energy='亢奋'
    broken.learnerMemory.errorTypes[0].questionType='not_a_type'
    const repaired=importStateJson(JSON.stringify(broken))
    expect(repaired.learnerMemory?.state?.energy).toBe('正常')
    expect(repaired.learnerMemory?.errorTypes).toEqual([])
  })
})
