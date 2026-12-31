import {expect,it,describe} from 'vitest'
import {endpoint,decodeReply,cleanKey,payload,detect,presets,type Profile,type Protocol} from '../../src/lib/modelApi'

const base={api:'https://example.org/v1',model:'exam-1'}
describe('provider adapters',()=>{
 it('keeps every preset idempotent, including Gemini and Claude',()=>{
   for(const [,api,protocol] of presets){
     const profile={...base,api,protocol}
     const first=endpoint(profile)
     expect(endpoint({...profile,api:first.url})).toEqual(first)
     expect(detect(first.url)).toBe(protocol)
   }
 })
 it('keeps versioned and full endpoint paths, fixes doubled routes',()=>{
   expect(endpoint({...base,api:'https://api.openai.com/v1/responses/'}).url).toBe('https://api.openai.com/v1/responses')
   expect(endpoint({...base,api:'https://example.org/api/v3/chat/completions/chat/completions'}).url).toBe('https://example.org/api/v3/chat/completions')
   expect(endpoint({...base,api:'https://dashscope.aliyuncs.com'}).url).toBe('https://dashscope.aliyuncs.com/compatible-mode/v1/chat/completions')
   expect(endpoint({...base,api:'https://api.anthropic.com'}).url).toBe('https://api.anthropic.com/v1/messages')
   expect(endpoint({...base,api:'https://example.org/v1beta/openai'}).url).toBe('https://example.org/v1beta/openai/chat/completions')
 })
 it('never moves keys to the query string and handles pasted authorization headers',()=>{
   expect(cleanKey(' Authorization: Bearer sample \n')).toBe('sample')
   expect(()=>cleanKey('example bad')).toThrow()
   expect(()=>endpoint({...base,api:'https://service.org/v1?key=sample'})).toThrow()
   expect(()=>endpoint({...base,api:'http://example.org/v1'})).toThrow()
   expect(()=>endpoint({...base,api:'https://example.org/v1/messages',protocol:'chat'})).toThrow()
 })
 it('uses distinct formats for image and text requests',()=>{
   const data=(protocol:Protocol)=>JSON.stringify(payload({...base,protocol},'prompt',[{role:'assistant',content:'previous'}],'hello','data:image/jpeg;base64,YWJj'))
   expect(data('chat')).toContain('"image_url":{"url"')
   expect(data('responses')).toContain('"input_image"')
   expect(data('anthropic')).toContain('"media_type":"image/jpeg"')
   expect(data('gemini')).toContain('"inlineData":{"mimeType":"image/jpeg"')
   expect(data('gemini')).toContain('"role":"model"')
   const test:Profile={...base,protocol:'chat'}
   expect(payload(test,'',[],'OK')).toMatchObject({messages:[{role:'user',content:'OK'}]})
 })
 it('handles text, blocks, responses, gemini, messages and server sent events',()=>{
   const decode=(value:unknown)=>decodeReply(200,JSON.stringify(value))
   expect(decode({choices:[{message:{content:'hello'}}]})).toBe('hello')
   expect(decode({choices:[{message:{content:[{text:'hi'}]}}]})).toBe('hi')
   expect(decode({output:[{type:'reasoning',content:[{text:'x'}]},{type:'message',content:[{text:'yes'}]}]})).toBe('yes')
   expect(decode({content:[{type:'thinking',text:'no'},{type:'text',text:'yes'}]})).toBe('yes')
   expect(decode({candidates:[{content:{parts:[{text:'no',thought:true},{text:'yes'}]}}]})).toBe('yes')
   expect(decodeReply(200,'data: {"choices":[{"delta":{"content":"A"}}]}\n\ndata: {"choices":[{"delta":{"content":"B"}}]}\n\ndata: [DONE]')).toBe('AB')
 })
 it('reads relays that leave content empty or wrap the response',()=>{
   const decode=(value:unknown)=>decodeReply(200,JSON.stringify(value))
   expect(decode({choices:[{message:{content:'',reasoning_content:'推理里的正文'}}]})).toBe('推理里的正文')
   expect(decode({choices:[{message:{content:null,reasoning_content:'只有推理'}}]})).toBe('只有推理')
   expect(decode({data:{choices:[{message:{content:'包了一层'}}]}})).toBe('包了一层')
   expect(decode({result:{choices:[{message:{content:'另一层'}}]}})).toBe('另一层')
 })
 it('shows what the service returned when no answer can be read',()=>{
   try{decodeReply(200,'{"choices":[{"message":{"content":""}}],"usage":{"total_tokens":9}}')}catch(e){
     expect(String(e)).toContain('接口返回')
     expect(String(e)).toContain('total_tokens')
   }
   try{decodeReply(200,'{"choices":[],"key":"sk-abcdef123456"}')}catch(e){
     expect(String(e)).toContain('sk-***')
     expect(String(e)).not.toContain('sk-abcdef123456')
   }
 })
 it('diagnoses error status without revealing body, prompt, or key',()=>{
   expect(()=>decodeReply(401,'raw key SECRET')).toThrow(/鉴权/)
   expect(()=>decodeReply(429,'{"error":{"code":"insufficient_quota"}}')).toThrow(/额度/)
   expect(()=>decodeReply(404,'model_not_found')).toThrow(/模型不可用/)
   expect(()=>decodeReply(200,'<html>')).toThrow(/网页/)
   try{decodeReply(400,'sensitive-data')}catch(e){expect(String(e)).not.toContain('sensitive-data')}
 })
})
