import {describe,it,expect} from 'vitest'
import {catalogUrl,collectModels,modelFrom,effortOptions,credentialMatches} from '../../src/lib/modelCatalog'
import {payload,forImage,presets,type Protocol} from '../../src/lib/modelApi'
const src={api:'https://example.org/private/v1',protocol:'chat' as const}
describe('model discovery',()=>{
 it('derives a list endpoint without a model, preserving the service prefix',()=>{
   for(const [,api,protocol] of presets)expect(catalogUrl({api,protocol})).toBe(api+'/models')
   for(const [tail,protocol] of [['chat/completions','chat'],['responses','responses'],['messages','anthropic'],['models/gemini-3:generateContent','gemini']] as const)
     expect(catalogUrl({api:src.api+'/'+tail,protocol})).toBe(src.api+'/models')
   expect(()=>catalogUrl({...src,api:src.api+'?key=abc'})).toThrow()
 })
 it('keeps saved credentials inside the selected API prefix',()=>{
   const saved=src.api+'/models/gemini-a:generateContent'
   expect(credentialMatches(saved,src.api+'/models?pageToken=aa')).toBe(true)
   expect(credentialMatches(saved,src.api+'/models/gemini-b:generateContent')).toBe(true)
   expect(credentialMatches(saved,'https://other.invalid/private/v1/models')).toBe(false)
   expect(credentialMatches(saved,src.api+'/other/models')).toBe(false)
   expect(credentialMatches(saved,src.api+'/messages')).toBe(false)
 })
 it('paginates and deduplicates without following arbitrary links',async()=>{
   const urls:string[]=[]
   const list=await collectModels({...src,protocol:'gemini'},async url=>{
     urls.push(url)
     return {status:200,body:JSON.stringify(urls.length===1?{models:[{name:'models/b',thinking:true}],nextPageToken:'x&y'}:{models:[{name:'models/a',supportedGenerationMethods:['embedContent']},{name:'models/b'}]})}
   },new AbortController().signal)
   expect(urls).toEqual([src.api+'/models',src.api+'/models?pageToken=x%26y'])
   expect(list).toHaveLength(2);expect(list.find(m=>m.id==='b')?.reasoning).toBe(true)
   expect(list.find(m=>m.id==='a')?.chat).toBe(false)
 })
 it('respects Claude capabilities and paging',async()=>{
   const urls:string[]=[]
   const list=await collectModels({...src,protocol:'anthropic'},async url=>{
     urls.push(url)
     return {status:200,body:JSON.stringify({has_more:urls.length===1,last_id:'c1',data:[{id:'c1',capabilities:{image_input:{supported:true},effort:{supported:true,low:{supported:true},high:{supported:true}}}}]})}
   },new AbortController().signal)
   expect(list[0].vision).toBe(true);expect(list[0].levels).toEqual(['low','high'])
   expect(urls[1]).toBe(src.api+'/models?after_id=c1')
 })
 it('only shows advertised vision support and handles missing data',()=>{
   expect(modelFrom({id:'abc'},'chat')?.vision).toBeUndefined()
   expect(modelFrom({id:'abc',input_modalities:['text']},'chat')?.vision).toBe(false)
   const model=modelFrom({id:'mdl',architecture:{input_modalities:['text','image']},reasoning:{supported_efforts:['medium','high']}},'chat')!
   expect(model.vision).toBe(true)
   expect(effortOptions(src,'mdl',model)).toEqual(['default','medium','high'])
   expect(effortOptions(src,'mdl',{...model,reasoning:false})).toEqual(['default'])
 })
 it('never sends a default effort and maps configured effort by protocol',()=>{
   const data=(protocol:Protocol,api=src.api)=>payload({api,protocol,model:'abc',effort:'high'},'',[],'hi')
   expect(payload({...src,model:'abc'},'',[],'hi')).not.toHaveProperty('reasoning_effort')
   expect(data('chat')).toHaveProperty('reasoning_effort','high')
   expect(data('responses')).toHaveProperty('reasoning.effort','high')
   expect(data('anthropic')).toHaveProperty('output_config.effort','high')
   expect(data('gemini')).toHaveProperty('generationConfig.thinkingConfig.thinkingLevel','HIGH')
   expect(data('chat','https://api.siliconflow.cn/v1')).toHaveProperty('thinking_budget',8192)
   expect(data('chat','https://openrouter.ai/api/v1')).toHaveProperty('reasoning.effort','high')
 })
 it('routes only attachments to the selected vision model and resets effort',()=>{
   const text={...src,model:'txt',effort:'high' as const,visionModel:'vis'}
   expect(forImage(text)).toMatchObject({model:'vis',effort:'default'})
   expect(text.model).toBe('txt')
   expect(()=>forImage({...text,textOnly:true})).toThrow(/仅允许文字/)
 })
 it('reports a failed listing without displaying the raw credentials',async()=>{
    await expect(collectModels(src,async()=>({status:401,body:'secret'}),new AbortController().signal)).rejects.toThrow(/鉴权/)
    await expect(collectModels(src,async()=>({status:404}),new AbortController().signal)).rejects.toThrow(/手动填写/)
 })
})
