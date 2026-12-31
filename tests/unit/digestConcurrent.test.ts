import {beforeEach,describe,expect,it,vi} from 'vitest'
import {computeDailyDigest, type DailyDigest} from '../../src/lib/dailyDigest'
import {createDefaultAppState} from '../../src/lib/storage'
import type {AttemptRecord} from '../../src/types/storage'
import {saveDailyDigest} from '../../src/lib/account'
import type {Session} from '@supabase/auth-js'
const auth=vi.hoisted(()=>({uid:'u1'}))
vi.mock('@supabase/auth-js',()=>({AuthClient:class {
 async getSession(){return {data:{session:{user:{id:auth.uid},access_token:'local-test'}}}}
}}))
vi.mock('../../src/lib/tutor',()=>({android:false,service:{}}))
const u={user:{id:'u1'}} as Session
const now=Date.now()
function digest(...codes:string[]){
 const attempts=codes.map((code,i)=>({id:code,questionId:'q-'+code[0],year:2024,number:i+1,subject:code.startsWith('e')?'eng':'math',
  moduleId:code.startsWith('e')?'eng_reading':'math_multi',moduleName:code.startsWith('e')?'阅读':'多元',tier:code==='b'?'forgot':'mastered',
  userAnswer:'do not transmit',expectedAnswer:'keep private',thought:'private notes',answeredAt:now-i})) as AttemptRecord[]
 return computeDailyDigest({...createDefaultAppState(),attemptHistory:attempts},{metrics:{a:{seconds:8,kind:'daily',date:now},b:{seconds:5,kind:'daily',date:now}}},now,'3.18.3')
}
type Row={user_id:string;day:string;payload:DailyDigest;updated_at:string}
let row:Row|undefined
let raced:DailyDigest|undefined
let writes:string[]=[]
beforeEach(()=>{
 auth.uid='u1';row=undefined;raced=undefined;writes=[]
 const mem=new Map<string,string>()
 // These settings are only for the mocked AuthClient and fetch below.
 mem.set('zhidu.account.server',JSON.stringify({url:'https://zhidufixture.supabase.co',key:'sb_publishable_'+'fixture_only_0000'}))
 vi.stubGlobal('localStorage',{setItem:(k:string,v:string)=>mem.set(k,v),getItem:(k:string)=>mem.get(k)||null})
 vi.stubGlobal('fetch',vi.fn(async(input:string,init:RequestInit)=>{
  const url=new URL(input),method=init.method||'GET',prefer=new Headers(init.headers).get('Prefer')||''
  expect(url.pathname).toBe('/rest/v1/zhidu_daily_digest')
  const json=(o:unknown)=>new Response(JSON.stringify(o),{status:200})
  if(method==='GET'){
    expect(url.searchParams.get('user_id')).toBe('eq.u1')
    expect(url.searchParams.get('day')).toBe('eq.'+digest().day)
    return json(row?[row]:[])
  }
  const data=JSON.parse(String(init.body));const value=Array.isArray(data)?data[0]:data
  writes.push(JSON.stringify(value))
  if(method==='POST'){
   if(row&&prefer.includes('ignore-duplicates'))return json([])
   row=value;return json([value])
  }
  expect(method).toBe('PATCH')
  if(raced&&row){row={...row,payload:raced,updated_at:'2030-12-15T08:00:00.000Z'};raced=undefined}
  if(!row||url.searchParams.get('updated_at')!=='eq.'+row.updated_at)return json([])
  expect(url.searchParams.get('user_id')).toBe('eq.u1')
  expect(url.searchParams.get('day')).toBe('eq.'+row.day)
  row={...row,...value};return json([row])
 }))
})
describe('多设备每日摘要',()=>{
 it('空设备从不覆盖已有题量',async()=>{
  await saveDailyDigest(u,digest('a','b'))
  await saveDailyDigest(u,digest())
  expect(row?.payload.attempts).toBe(2)
 })
 it('两个设备有共同导入记录也不重复计数，真实重做保留',async()=>{
  await saveDailyDigest(u,digest('a','b'))
  await saveDailyDigest(u,digest('a','e'))
  await saveDailyDigest(u,digest('a','a2','b'))
  expect(row?.payload).toMatchObject({attempts:4,correct:3,wrong:1,accuracy:.75,seconds:13,timed:2})
  expect(row?.payload.bySubject.map(x=>x.attempts)).toEqual([3,1])
  expect(row?.payload.byModule.map(x=>x.attempts)).toEqual([3,1])
  expect(writes.join('')).not.toMatch(/do not transmit|keep private|private notes/)
 })
 it('两个更新交错时重新读合并，拒绝旧版本号的写入',async()=>{
  await saveDailyDigest(u,digest('a'))
  raced=digest('a','b')
  await saveDailyDigest(u,digest('e'))
  expect(row?.payload.attempts).toBe(3)
  expect(row?.payload.correct).toBe(2)
 })
 it('旧设备只有汇总没有明细时不把更高的数量写低',async()=>{
  const old=digest('a','b','c')
  delete (old as Partial<DailyDigest> & {events?:unknown}).events
  row={user_id:'u1',day:old.day,payload:old,updated_at:new Date().toISOString()}
  await saveDailyDigest(u,digest('e'))
  expect(row?.payload.attempts).toBeGreaterThanOrEqual(3)
 })
 it('过期会话禁止上传',async()=>{
  auth.uid='b'
  await expect(saveDailyDigest(u,digest('a'))).rejects.toThrow()
  expect(writes).toHaveLength(0)
 })
})
