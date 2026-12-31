import { describe, expect, it } from 'vitest'
import { currentFromSettings, mergeVaultKeys, mergeVaultProfiles } from '../../src/lib/account'
import { tutorSystem } from '../../src/lib/tutor'
import { speakingStyle } from '../../src/lib/liveLesson'

describe('3.10.0 模型连接与密钥云同步', () => {
  it('合并多个接口的密钥：本机覆盖云端，过滤非 https 和空密钥', () => {
    const merged = mergeVaultKeys(
      { 'https://local.test/v1': 'local-key', 'http://plain.test/v1': 'bad', 'https://empty.test/v1': '   ' },
      { 'https://remote.test/v1': 'remote-key', 'https://local.test/v1': 'old-key', 'https://other.test/v1': '' },
    )
    expect(merged).toEqual({
      'https://remote.test/v1': 'remote-key',
      'https://local.test/v1': 'local-key',
    })
  })

  it('合并连接档案：同 id 以本机为准，保留云端独有档案并最多留 24 个', () => {
    const remote = [
      { id: 'a', name: '云端旧名', api: 'https://a.test/v1', model: 'm1' },
      { id: 'b', name: '云端独有', api: 'https://b.test/v1', model: 'm2' },
    ]
    const local = [
      { id: 'a', name: '本机新名', api: 'https://a.test/v1', model: 'm1' },
      { id: 'c', name: '本机独有', api: 'https://c.test/v1', model: 'm3' },
    ]
    const merged = mergeVaultProfiles(local, remote)
    expect(merged.map((x) => x.id)).toEqual(['a', 'b', 'c'])
    expect(merged.find((x) => x.id === 'a')?.name).toBe('本机新名')
    const many = Array.from({ length: 30 }, (_, i) => ({ id: 'p' + i }))
    expect(mergeVaultProfiles(many, []).length).toBe(24)
    expect(mergeVaultProfiles([], [null, {}, { id: '' }])).toEqual([])
  })

  it('把当前模型设置整理成云端 current 字段', () => {
    expect(currentFromSettings({
      api: 'https://a.test/v1', model: 'minicpm-o-4.5', protocol: 'chat', effort: 'high',
      visionModel: 'vl', textOnly: true,
    } as never)).toEqual({
      api: 'https://a.test/v1', model: 'minicpm-o-4.5', protocol: 'chat', effort: 'high',
      visionModel: 'vl', textOnly: true,
    })
  })
})

describe('3.10.0 统一教学提示词', () => {
  it('文字老师每次回答先读学情、说人话，并带出题人视角和最终式思想', () => {
    const text = tutorSystem('math')
    expect(text).toContain('每次回答前先看上下文里的近期学情、学情记录、讲解偏好和学生情况')
    expect(text).toContain('一律说人话')
    expect(text).toContain('【出题人视角 · 最终式思想】')
    expect(text).toContain('识别包装')
    expect(text).toContain('最终式倒推')
    expect(text).toContain('先…后…')
    expect(text).toContain('一定错')
    expect(text).toContain('不能往那个方向动手')
    expect(text).toContain('拆包装')
    expect(text).toContain('出题人思维')
  })

  it('通话结合学情，一轮只讲一步，等待学生回答', () => {
    expect(speakingStyle).toContain('先结合上下文里学生的近期学情和学情记录再开口')
    expect(speakingStyle).toContain('只讲一步')
    expect(speakingStyle).toContain('等学生回答')
    expect(speakingStyle).not.toMatch(/先结论|末总结|小动作/)
  })
})

describe('3.10.1 直给型老师口吻', () => {
  it('换成结论先行的讲法，但不冒充博主、不鼓励唬人，教学骨架保持不变', () => {
    for (const subject of ['math', 'eng'] as const) {
      const text = tutorSystem(subject)
      expect(text).toContain('先结论 → 后推导 → 末总结')
      expect(text).toContain('第一句就给判断')
      expect(text).toContain('只点问题不损人')
      expect(text).toContain('普通问候、纯信息查询正常简短说')
      expect(text).toContain('仍然是知渡')
      expect(text).toContain('【出题人视角 · 最终式思想】')
      expect(text).toContain('[[MEMORY_UPDATE:')
      expect(text).not.toContain('水球泡')
      expect(text).not.toContain('泡泡老师')
      expect(text).not.toContain('李泽同')
      expect(text).not.toContain('我懂的我教你，我不懂的我唬你')
      expect(text).not.toContain('不要每段都下结论')
    }
  })
})
