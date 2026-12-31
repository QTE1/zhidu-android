import {expect,it,describe} from 'vitest'
import {streamReader,splitSpeech} from '../../src/lib/stream'
import {streamEndpoint,streamPayload,profileKey,profileLabel} from '../../src/lib/modelApi'

describe('streaming answers',()=>{
 it('reads chat deltas and skips reasoning text',()=>{
  const reader=streamReader('chat')
  expect(reader.push('data: {"choices":[{"delta":{"reasoning_content":"think"}}]}\n')).toBe('')
  expect(reader.push('data: {"choices":[{"delta":{"content":"你"}}]}\n')).toBe('你')
  expect(reader.push('data: {"choices":[{"delta":{"content":"好"}}]}\ndata: [DONE]\n')).toBe('好')
  expect(reader.failure).toBe('')
 })
 it('keeps a line that arrives in two chunks',()=>{
  const reader=streamReader('chat')
  expect(reader.push('data: {"choices":[{"delta":{"cont')).toBe('')
  expect(reader.push('ent":"分两段"}}]}\n')).toBe('分两段')
 })
 it('reads responses, anthropic and gemini shapes',()=>{
  expect(streamReader('responses').push('data: {"type":"response.output_text.delta","delta":"hi"}\n')).toBe('hi')
  expect(streamReader('anthropic').push('data: {"type":"content_block_delta","delta":{"type":"text_delta","text":"hi"}}\n')).toBe('hi')
  expect(streamReader('gemini').push('data: {"candidates":[{"content":{"parts":[{"text":"a"},{"thought":true,"text":"skip"},{"text":"b"}]}}]}\n')).toBe('ab')
 })
 it('surfaces a provider error instead of text',()=>{
  const reader=streamReader('chat')
  expect(reader.push('data: {"error":{"message":"bad key"}}\n')).toBe('')
  expect(reader.failure).toContain('bad key')
 })
 it('flushes a trailing line that has no newline',()=>{
  const reader=streamReader('chat')
  expect(reader.push('data: {"choices":[{"delta":{"content":"尾"}}]}')).toBe('')
  expect(reader.flush()).toBe('尾')
 })
 it('asks the right endpoint for a stream',()=>{
  expect(streamEndpoint({api:'https://api.deepseek.com/v1',model:'deepseek-chat'}).url).toBe('https://api.deepseek.com/v1/chat/completions')
  expect(streamEndpoint({api:'https://generativelanguage.googleapis.com/v1beta',model:'gemini-2.5-flash'}).url)
   .toBe('https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:streamGenerateContent?alt=sse')
  expect(streamPayload({api:'https://api.deepseek.com/v1',model:'deepseek-chat'},'',[],'hi')).toMatchObject({stream:true})
  expect(streamPayload({api:'https://generativelanguage.googleapis.com/v1beta',model:'gemini-2.5-flash'},'',[],'hi')).not.toHaveProperty('stream')
 })
})

describe('speaking in sentences',()=>{
 it('cuts at sentence ends and keeps the unfinished tail',()=>{
  expect(splitSpeech('先看这一步。然后再算。还没说完')).toEqual({spoken:['先看这一步。','然后再算。'],rest:'还没说完'})
 })
 it('never splits a decimal or a short clause',()=>{
  expect(splitSpeech('结果是 3.14 吧，再看').spoken).toEqual([])
 })
 it('breaks a long clause at a comma',()=>{
  const {spoken,rest}=splitSpeech('一二三四五六七八九十'.repeat(7)+'，后面继续说')
  expect(spoken).toHaveLength(1)
  expect(spoken[0].endsWith('，')).toBe(true)
  expect(rest).toBe('后面继续说')
 })
 it('keeps a closing quote with its sentence',()=>{
  expect(splitSpeech('他说“好。”然后').spoken).toEqual(['他说“好。”'])
 })
 it('flushes what is left',()=>{
  expect(splitSpeech('最后一句',true)).toEqual({spoken:['最后一句'],rest:''})
 })
})

describe('saved provider profiles',()=>{
 it('identifies a profile by protocol and address',()=>{
  expect(profileKey({api:'https://api.deepseek.com/v1/',model:'deepseek-chat'})).toBe('chat|https://api.deepseek.com/v1')
  expect(profileKey({api:'https://api.anthropic.com',model:'claude',protocol:'anthropic'})).toBe('anthropic|https://api.anthropic.com')
 })
 it('names a profile after its preset or host',()=>{
  expect(profileLabel({api:'https://api.deepseek.com/v1',model:'deepseek-chat'})).toBe('DeepSeek')
  expect(profileLabel({api:'https://my.gateway.dev/v1',model:'x'})).toBe('my.gateway.dev')
 })
})
