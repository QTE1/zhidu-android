import {it,expect} from 'vitest'
import type {Question} from '../../src/types/question'
import {createDefaultAppState} from '../../src/lib/storage'
import {actionPrompt,makeCatalog,normalizeActions,pulse,questionsFor,spokenChoice,suggest,wantsPulse} from '../../src/lib/studyActions'
import {area,canProbe} from '../../src/lib/path'
import {parseThread} from '../../src/lib/dialogue'
import math from '../../src/data/math_questions.json'
import english from '../../src/data/eng_questions.json'

const bank=[...math,...english] as Question[]
const state=createDefaultAppState()
const catalog=makeCatalog('math',bank,state,{})
it('distinguishes explicit exercise requests from questions about the current work',()=>{
 const tag='先把已知量写出来。\n[[STUDY:{"choices":[{"kind":"practice","scope":"math_limit","count":1}]}]]'
 for(const text of ['我算不出这道题','看不出这题考什么','刚练的那道题错在哪','帮我指出这道题的错误','这道练习题怎么做','下一步怎么算','我练过的那道极限题怎么解','不要出题，解释一下切线']){
   expect(suggest(text,catalog).actions,text).toHaveLength(0)
   expect(suggest(text,catalog,tag).actions,text+' with tag').toHaveLength(0)
 }
 for(const text of ['帮我出几道题','我想练极限','给我出一道导数题','给我出两道相似题','练3道方向导数题','推荐几道极限题','这道题我不会，再给我出一道同类题']){
   expect(suggest(text,catalog).actions.length,text).toBeGreaterThan(0)
 }
 expect(suggest('我想练极限',catalog).actions[0]?.scope).toBe('math_limit')
})
it('supports both requested phrases without requiring a tool-capable model',()=>{
 const p=suggest('请为我规划我下一步该做一些哪些题型。',catalog)
 expect(p.actions).toHaveLength(3)
 expect(p.reply).toBeTruthy()
 expect(suggest('我想测现在的学习状态',catalog).direct).toBe(true)
 expect(wantsPulse('先别测我的学习状态')).toBe(false)
 expect(wantsPulse('我想知道怎么测学习状态')).toBe(false)
 expect(suggest('先帮我解释一下题干',catalog).actions).toHaveLength(0)
})
it('uses only known actions for the current subject, limits count and removes control syntax',()=>{
 const r=suggest('今天想做点不一样的',catalog,'先学方向导数。\n[[STUDY:{"choices":[{"kind":"practice","scope":"direction","count":999},{"kind":"practice","scope":"reading"},{"kind":"shell","scope":"other"}]}]]')
 expect(r.reply).toBe('先学方向导数。')
 expect(r.actions).toHaveLength(1)
 const items=questionsFor(r.actions[0],'math',bank,state)
 expect(items.length).toBeGreaterThan(0)
 expect(items.every(q=>q.stem.includes('方向导数'))).toBe(true)
 expect(items.length).toBeLessThanOrEqual(8)
 expect(normalizeActions([{kind:'practice',scope:'constructor'}])).toEqual([])
 expect(actionPrompt(catalog)).toContain('direction')
})
it('allows speaking an option and restores validated buttons after reload',()=>{
 const r=suggest('请安排下一步',catalog,'好的')
 const row={id:'a',at:1,text:'请安排下一步',reply:r.reply,actions:r.actions,via:'voice'}
 const choices=parseThread({cleared:0,rows:[row]},true).rows[0].actions!
 expect(spokenChoice('我选第二个。',choices)).toEqual(r.actions[1])
 expect(spokenChoice('帮我看看第二题',choices)).toBeUndefined()
 expect(suggest('练3道方向导数题',catalog).actions[0]).toEqual({scope:'direction',kind:'practice',count:3})
})
for(const sub of ['math','eng'] as const)it(sub+' short check uses four distinct objective topics',()=>{
 const qs=questionsFor(pulse,sub,bank,state)
 expect(new Set(qs.map(area)).size).toBe(4)
 expect(qs.every(q=>q.subject===sub&&canProbe(q))).toBe(true)
})

