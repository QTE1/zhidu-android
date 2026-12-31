import {expect,it} from 'vitest'
import {mergeExtraValue} from '../../src/lib/extraMerge'

it('preserves newer local drafts and restores newer ones from the same owner',()=>{
 const x=(updatedAt:number,r:string)=>JSON.stringify({updatedAt,q:{stem:'作文'},r:{essay:r}})
 const local=x(1700111111000,'new')
 expect(JSON.parse(mergeExtraValue('zhidu.studio.writing.draft',local,x(1700111100000,'old'))!)).toMatchObject({r:{essay:'new'}})
 expect(JSON.parse(mergeExtraValue('zhidu.studio.writing.draft',local,x(1700111122000,'next'))!)).toMatchObject({r:{essay:'next'}})
})
it('old and new device word packs keep disjoint entries and the latest individual mastery',()=>{
 const a={id:'a',state:'learning',count:2,addedAt:1710000000000,masteredAt:0}
 const b={...a,id:'b'}
 const known={...a,state:'mastered',masteredAt:1710100000000}
 const local={schema:1,updatedAt:1710100000000,entries:{a:known},packs:['left']}
 const remote={schema:1,updatedAt:1710200000000,entries:{a,b},packs:['right']}
 const out=JSON.parse(mergeExtraValue('wordpack.learning.v2.henan-zsb',JSON.stringify(local),JSON.stringify(remote))!)
 expect(out.entries).toEqual({a:known,b})
 expect(out.packs.sort()).toEqual(['left','right'])
})
