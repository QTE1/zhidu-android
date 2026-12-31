import {describe,expect,it} from 'vitest'
import {createElement} from 'react'
import {renderToStaticMarkup} from 'react-dom/server'
import {splitMathSegments} from '../../src/lib/latex'
import {renderMathSegmentHtml, MathText} from '../../src/components/MathText'
import {RegionDiagram} from '../../src/components/questions/RegionDiagram'
import {reviewRows} from '../../src/lib/personalStudy'
import {applyQuestionOutcome} from '../../src/lib/practiceSession'
import {applySelfAssessment,reviewGap} from '../../src/lib/grading'
import {createDefaultAppState,exportStateJson,importStateJson} from '../../src/lib/storage'
import {todaySet,priorities} from '../../src/lib/coach'
import {buildMockExamPaper,canRecommend,getModulesForSubject} from '../../src/lib/roiEngine'
import {dateKey,normalizePreparation,studyPlan,inPractice,inDaily} from '../../src/lib/studyPlan'
import {planMinutes} from '../../src/lib/tutor'
import math from '../../src/data/math_questions.json'
import eng from '../../src/data/eng_questions.json'
import type {Question} from '../../src/types/question'

const bank=[...math,...eng] as Question[]
const get=(id:string)=>bank.find(x=>x.id===id)!
const timestamp=(date:string)=>new Date(date+'T12:00:00').getTime()
const plan=(date:string)=>studyPlan(normalizePreparation(),timestamp(date))
describe('3.4 preparation and practice',()=>{
  it.each([
    ['2026-12-19','基础',91],['2027-01-20','基础',59],['2027-01-21','强化',58],
    ['2027-02-20','强化',28],['2027-02-21','真题',27],['2027-03-10','真题',10],
    ['2027-03-11','冲刺',9],['2027-03-20','冲刺',0]
  ])('%s follows the exam calendar',(day,name,left)=>{
    expect(plan(day)).toMatchObject({phase:name,left,release:'2027-03-01',today:day})
  })
  it('shifts all stage boundaries and the paper release with the exam date',()=>{
    const p=studyPlan(normalizePreparation({examDate:'2027-03-27'}),timestamp('2027-03-01'))
    expect(p.release).toBe('2027-03-08')
    expect(p.ends).toEqual(['2027-01-27','2027-02-27','2027-03-17','2027-03-26'])
    expect(plan('2027-02-06').light).toBe(true)
    expect(plan('2027-03-21').passed).toBe(true)
    expect(dateKey(timestamp('2027-03-01'))).toBe('2027-03-01')
  })
  it('blocks unseen papers from drills, leaves mock exams intact, unlocks at midnight',()=>{
    for(const subject of ['math','eng'] as const){
      for(const year of [2024,2025,2026]){
        const paper=buildMockExamPaper(subject,year,bank)
        expect(paper.length).toBe(subject==='math'?53:71)
        expect(paper.some(q=>inPractice(q,plan('2027-02-28')))).toBe(false)
        expect(paper.some(q=>inPractice(q,plan('2027-03-01')))).toBe(true)
      }
    }
  })
  it('protects all stages including fallback, opt-ins and longer sessions',()=>{
    const state=createDefaultAppState()
    const now=timestamp('2026-12-19')
    for(const sub of ['math','eng'] as const){
      const sets=[60,90,120,180].map(n=>todaySet(sub,bank,state,n,now))
      const qs=sets[3]
      expect(qs.length).toBeGreaterThan(18)
      expect(new Set(qs.map(q=>q.id)).size).toBe(qs.length)
      expect(qs.every(q=>q.year<=2023 && canRecommend(q))).toBe(true)
      expect(sets.slice(1).every((s,i)=>s.length>sets[i].length)).toBe(true)
      if(sub==='math'){
        expect(qs.filter(q=>q.moduleId==='math_ode')).toHaveLength(2)
        expect(qs.every(q=>q.roiTier==='T0'||q.moduleId==='math_ode')).toBe(true)
      }
      else {
        expect(qs.every(q=>['tf','reading','banked_cloze','cloze','error_corr'].includes(q.questionType))).toBe(true)
        expect(qs.some(q=>q.questionType==='banked_cloze')).toBe(true)
        expect(qs.filter(q=>q.questionType==='cloze')).toHaveLength(20)
        expect(qs.filter(q=>q.questionType==='error_corr')).toHaveLength(10)
      }
      const strengthened=todaySet(sub,bank,state,60,timestamp('2027-02-10'))
      expect(strengthened.filter(q=>q.roiTier==='T1').length).toBeGreaterThan(1)
      const mock=todaySet(sub,bank,state,45,timestamp('2027-02-22'))
      expect(mock.every(q=>q.year<=2023&&q.year>=2017)).toBe(true)
      expect(planMinutes('180分钟',20)).toBe(180)
    }
    const legacy=bank.find(q=>q.moduleId==='eng_legacy_grammar')!
    const t3=bank.find(q=>q.roiTier==='T3'&&q.year<2024)!
    const open=normalizePreparation({legacyGrammar:true,hideT3:false})
    for(const q of [legacy,t3]){
      expect(inDaily(q,plan('2027-02-12'))).toBe(false)
      expect(inDaily(q,studyPlan(open,timestamp('2027-02-12')))).toBe(true)
      expect(inDaily(q,studyPlan(open,now))).toBe(false)
    }
    expect(bank.filter(q=>q.hasVerifiedAnswer===false).every(q=>!canRecommend(q))).toBe(true)
    expect(priorities('math',bank,state,now,plan('2026-12-19')).ranked.every(t=>t.qs.every(q=>q.roiTier==='T0'||q.moduleId==='math_ode'))).toBe(true)
  })
  it('derives point values from all six papers irrespective of release',()=>{
    for(const sub of ['math','eng'] as const){
      const mods=getModulesForSubject(sub)
      for(const m of mods){
        const full=bank.filter(q=>q.year>=2021 && q.year<=2026 && q.moduleId===m.id).reduce((s,q)=>s+q.score,0)/6
        expect(m.fullScore).toBeCloseTo(full)
        expect(m.target120Score).toBeCloseTo(full*.8)
      }
      expect(mods.reduce((s,m)=>s+m.fullScore,0)).toBeCloseTo(150)
      expect(mods.reduce((s,m)=>s+m.target120Score,0)).toBeCloseTo(120)
    }
  })
  it('imports old state and preserves targets, plans and three schools through JSON',()=>{
    const old=importStateJson(exportStateJson(createDefaultAppState()))
    const migrated=normalizePreparation({minutes:45},['211','230'])
    expect(migrated.schools.map(x=>x.target)).toEqual(['211','230'])
    expect(migrated.schools.map(x=>x.cutoff)).toEqual(['',''])
    old.settings.preparation={...migrated,minutes:180,schools:[...migrated.schools,{name:'测试院校',target:'240',cutoff:'221.5'}]}
    expect(importStateJson(exportStateJson(old)).settings.preparation).toEqual(old.settings.preparation)
    expect(normalizePreparation({examDate:'2027-02-29',schools:[]})).toEqual(normalizePreparation())
  })
  it('counts only answers at least 20 hours since the actual last attempt in all modes',()=>{
    const p=applySelfAssessment(undefined,'forgot','normal','test',100)
    const a=applySelfAssessment(p,'mastered','kill_pool',undefined,100+reviewGap)
    const b=applySelfAssessment(a,'mastered','normal',undefined,a.lastAnsweredAt+reviewGap-1)
    const c=applySelfAssessment(b,'mastered','kill_pool',undefined,b.lastAnsweredAt+1)
    expect([a.streak,b.streak,c.streak]).toEqual([1,1,1])
    expect(c.inKillPool).toBe(true)
    expect(c.attempts).toBe(4)
    const d=applySelfAssessment(c,'mastered','normal',undefined,c.lastAnsweredAt+reviewGap)
    expect(d.streak).toBe(2)
    expect(applySelfAssessment(d,'half','kill_pool',undefined,d.lastAnsweredAt+1).streak).toBe(0)
    expect(applySelfAssessment(d,'mastered','normal',undefined,d.lastAnsweredAt+reviewGap).inKillPool).toBe(false)
  })
  it('checks all math question stems for broken or unrenderable TeX',()=>{
    const broken:string[]=[]
    for(const q of math){
      for(const seg of splitMathSegments(q.stem)){
        if(seg.type==='text'? /\$|\\(?:frac|sqrt|int|partial)/.test(seg.content):renderMathSegmentHtml(seg.content,seg.type==='display').fallback)
          broken.push(q.id+' '+seg.content.slice(0,100))
      }
    }
    expect(broken).toEqual([])
  })
  it('renders entire math stems including both reported cases and long formulas',()=>{
    const qs=[get('math_2010_q25'),get('math_2020_q37'),bank.find(q=>q.subject==='math'&&q.stem.length>160)!]
    for(const q of qs){
      const {nextState}=applyQuestionOutcome(createDefaultAppState(),{question:q,tier:'forgot',mode:'normal',allQuestions:bank})
      const row=reviewRows('math',nextState.attemptHistory!,bank)[0]
      expect(row.sample).toBe(q.stem)
      const html=renderToStaticMarkup(createElement(MathText,{text:row.sample}))
      expect(html).toContain('class="katex"')
      expect(html.replace(/<annotation[\s\S]*?<\/annotation>/g,'')).not.toMatch(/\$|\\frac|\\partial|\\iint/)
    }
    for(const id of ['math_2020_q20','math_2020_q37','math_2020_q52','math_2023_q49']){
      expect(renderToStaticMarkup(createElement(RegionDiagram,{id}))).toContain('<svg')
    }
    expect(get('math_2023_q49').answer).toBe('$6$')
  })
})
