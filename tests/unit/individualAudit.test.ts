
import {describe,it,expect} from 'vitest'
import {splitMathSegments,bareFormula,readableAnswer} from '../../src/lib/latex'
import {renderMathSegmentHtml} from '../../src/components/MathText'
import {getExaminerInsight} from '../../src/lib/examinerInsights'
import {stepFor} from '../../src/lib/steps'
import {shortWork,cue} from '../../src/lib/methods'
import {MATH_CHEATSHEETS} from '../../src/data/cheatsheets'
import {MATH_ROUTINES} from '../../src/data/routines'
import {drillCards} from '../../src/components/EquationSprint'
import {ecStats,dayParts,personalTasks} from '../../src/lib/personalPlan'
import {studyPlan,normalizePreparation,inPractice,dayMs} from '../../src/lib/studyPlan'
import {createDefaultAppState,exportStateJson,importStateJson} from '../../src/lib/storage'
import {applyQuestionOutcome} from '../../src/lib/practiceSession'
import {gradeErrorCorrection,gradeObjective,parseErrorCorrSpans} from '../../src/lib/grading'
import {evaluateMockExam,canRecommend} from '../../src/lib/roiEngine'
import {glmFlash,forImage,endpoint,payload} from '../../src/lib/modelApi'
import {parseEssayReview} from '../../src/lib/essayRubric'
import math from '../../src/data/math_questions.json'
import eng from '../../src/data/eng_questions.json'
import type {Question} from '../../src/types/question'

const bank=[...math,...eng] as Question[],get=(id:string)=>bank.find(q=>q.id===id)!
describe('personal release audit',()=>{
 it('checks math stems, options, answers, explanations, short work, learning hints, examiner summaries and reference cards',()=>{
   const findings:string[]=[]
   let rendered=0
   function check(id:string,value:unknown){
    if(Array.isArray(value)){value.forEach((v,i)=>check(id+'#'+i,v));return}
    if(!value||typeof value!=='string')return
    for(const seg of splitMathSegments(value)){
      if(seg.type==='text'){
        if(/\\[a-zA-Z]+|[$�]|[\x00-\x08\x0b-\x1f]/.test(seg.content))findings.push(id+' text '+seg.content.slice(0,76))
      }else{
        rendered++
        if(renderMathSegmentHtml(seg.content,seg.type==='display').fallback)findings.push(id+' katex '+seg.content.slice(0,76))
      }
    }
   }
   for(const q of bank.filter(q=>q.subject==='math')){
     const fields={stem:q.stem,options:q.options,answer:q.answer,analysis:q.analysis,tip:q.cheatTip,remark:q.sourceAnomaly,steps:stepFor(q),quick:shortWork(q),cue:cue(q),...getExaminerInsight(q)}
     for(const [k,v] of Object.entries(fields))check(q.id+'.'+k,v)
     q.analysis.split(/\n(?=【)/).forEach(s=>check(q.id+'.section',s))
   }
   for(const r of MATH_ROUTINES)for(const [k,v] of Object.entries(r)){
      check(r.id+'.'+k,v)
      if(k==='formulaOrTemplate'&&v)check(r.id+'.display','$$'+v+'$$')
    }
   for(const group of MATH_CHEATSHEETS){
     check(group.moduleId,group.summary)
     for(const item of group.items){
       check(item.title,[item.title,item.mnemonic,item.note])
       if(item.latex)check(item.title,'$$'+item.latex+'$$')
     }
   }
   drillCards.forEach(([v])=>check('ODE','$$'+v+'$$'))
   console.log('KaTeX fields including repeated displays',rendered,'issues',findings.length)
   expect(rendered).toBeGreaterThan(12000)
   expect(findings.slice(0,40)).toEqual([])
 },45000)
 it('handles notes, speech and alternate math delimiters',()=>{
    for(const s of [String.raw`\(\frac{a}{b}\)`,String.raw`\[\iint_D xy\,dxdy\]`,'$\\partial z$','\\frac{a}{b}']){
      expect(splitMathSegments(s).filter(s=>s.type!=='text')).toHaveLength(1)
      expect(bareFormula(s)).not.toContain('$')
    }
    expect(readableAnswer('__SELF__:half')).toBe('自评半分')
    expect(splitMathSegments('Food costs $12 and books cost $36.',false)).toHaveLength(1)
 })
 it('roundtrips every verified objective and locates the keyed error in every correction',()=>{
    const issues:string[]=[]
    for(const q of bank){
      if(q.questionType==='error_corr'){
        const [letter,fix]=q.answer.split('|')
        const span=parseErrorCorrSpans(q.stem).find(s=>s.letter===letter)
        if(!span||!q.options.some(o=>o===letter+'. '+span.text)||!gradeErrorCorrection(q,letter,fix).fixCorrect||q.analysis.includes('(X)'))issues.push(q.id)
      }else if(q.options.length&&q.hasVerifiedAnswer!==false){
        if(!q.options.some(o=>o.startsWith(q.answer+'.'))||gradeObjective(q,q.answer).scoreEarned!==q.score)issues.push(q.id)
      }
    }
    expect(issues).toEqual([])
 })
 it('grades all 34 papers without awarding unverified objectives',()=>{
   for(const sub of ['math','eng'] as const)for(let y=2010;y<=2026;y++){
     const paper=bank.filter(q=>q.year===y&&q.subject===sub)
     const answers=Object.fromEntries(paper.map(q=>[q.id,q.options.length?q.answer:'__SELF__:mastered']))
     const ev=evaluateMockExam(sub,y,paper,answers)
     expect(ev.totalScore,sub+y).toEqual(ev.maxScore)
     expect(ev.maxScore).toEqual(paper.filter(q=>q.hasVerifiedAnswer!==false||q.questionType==='writing').reduce((v,q)=>v+q.score,0))
   }
 })
 it('keeps the 91-day plan free of reserved material before March and schedules complete sets',()=>{
   const blank=createDefaultAppState()
   const p=normalizePreparation()
   expect(p.safety).toBeUndefined()
   expect(p.schools).toEqual([])
   expect(p.major).toBe('')
   expect(p.mathShare).toBeUndefined()
   expect(p.examDate).toBe('2027-03-20')
   expect(dayParts(450)).toEqual({am:180,pm:150,math:270,eng:180,night:120,mathReview:90,engReview:30})
   for(const minutes of [10,20,30,45,60,90,120,180,240,300,360,450]) {
     const d=dayParts(minutes)
     expect(d.am+d.pm+d.night).toBe(minutes)
     expect(d.math).toBe(minutes*.6)
     expect(d.night>0).toBe(minutes>=240)
   }
   for(let day=0;day<91;day++){
     const plan=studyPlan(p,new Date(2026,11,19,12).getTime()+day*dayMs)
     const tasks=personalTasks(bank,plan,blank)
     expect(tasks.surfaces).toHaveLength(9)
     expect(tasks.ode).toHaveLength(2)
     expect(tasks.ode.every(q=>q.moduleId==='math_ode'&&['calc','fill'].includes(q.questionType))).toBe(true)
     expect(tasks.cloze).toHaveLength(20)
     expect(new Set(tasks.cloze.map(q=>q.passage)).size).toBe(1)
     expect(new Set(tasks.corrections.map(q=>q.id)).size).toBe(10)
     expect(new Set(tasks.reading.map(q=>q.passageId)).size).toBe(2)
     expect([...tasks.reading,...tasks.ode,...tasks.corrections,...tasks.cloze,...tasks.surfaces].every(q=>canRecommend(q)&&inPractice(q,plan)&&(!plan.reserved||q.year<2024))).toBe(true)
   }
 })
 it('groups error correction outcomes and archives rules without duplicating notes',()=>{
    let state=createDefaultAppState()
    const q=get('eng_2016_q94')
    for(const tier of ['forgot','forgot','mastered'] as const)state=applyQuestionOutcome(state,{question:q,allQuestions:bank,tier,userAnswer:'B|person',mode:'normal'}).nextState
    const result=ecStats(bank,state.attemptHistory!)
    expect(result).toHaveLength(8)
    expect(result.find(t=>t.tag===q.subTag)).toMatchObject({count:3,missed:2,rate:67})
    expect(importStateJson(exportStateJson(state)).customNotes).toHaveLength(1)
    expect(gradeErrorCorrection(q,'B','person').fixCorrect).toBe(true)
    expect(gradeErrorCorrection(q,'B','a person').fixCorrect).toBe(false)
 })
 it('keeps corrected keys consistent with direct calculations',()=>{
    expect(get('math_2018_q18').options[3]).toContain('+\\infty')
    expect(get('math_2018_q37').answer).toContain('\\ln')
    expect(get('math_2018_q42').answer).toContain('-\\frac')
    expect(get('math_2023_q34').answer).toContain('x-1')
    expect(get('math_2023_q35').answer).toBe('$'+Math.abs(-12+5-4-4)/Math.sqrt(16+5+4)+'$')
    expect(get('math_2015_q29').answer).toBe('D')
    expect(get('math_2016_q14').answer).toBe('C')
    expect(get('math_2018_q24').answer).toBe('C')
    expect(get('math_2016_q36').answer).toContain('发散')
    expect(get('math_2018_q49').answer).toContain('34/27')
    expect(get('math_2019_q48').answer).toContain('\\sin')
    expect(get('math_2023_q48').answer).toContain('z_x')
    expect(get('eng_2023_q54').passage).not.toContain('[54] climate')
 })
 it('validates 20-point mock feedback and the two GLM payloads',()=>{
   expect(()=>parseEssayReview('{"score":30}')).toThrow()
   expect(parseEssayReview('{"score":13,"deductions":"A","replacement":"B","goal":"C"}').score).toBe(13)
   expect(endpoint(glmFlash).url).toBe('https://open.bigmodel.cn/api/paas/v4/chat/completions')
   expect(payload({...glmFlash,effort:'none'},'test',[],'hi')).toMatchObject({model:'glm-4.7-flash',thinking:{type:'disabled'}})
   expect(payload(forImage(glmFlash),'',[],'hi','data:image/png;base64,AQ==')).toMatchObject({model:'glm-4.6v-flash'})
 })
})
