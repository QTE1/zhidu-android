import { describe, expect, it } from 'vitest'
import { generateSecMsGec } from '../../src/lib/edgeDrm'

describe('Edge v2 Sec-MS-GEC token', () => {
  it.skipIf(!import.meta.env.VITE_EDGE_VOICE_CLIENT)('matches the Python edge-tts reference vectors at fixed timestamps', () => {
    expect(generateSecMsGec(1767100000.0)).toBe('E444E29F17FFE375-63C95662F7F9835FC1A36F925E81E5FA4CA4793FEB5A10DA376C9701DC2C3A04')
    expect(generateSecMsGec(1767103999.0)).toBe('A6EAC5103D0FD478-3365FF8362610EF09582F39ABCF5E4DD7BB2FD02EF57C1DE6FDE88A3A9872BA1')
  })

  it('produces a stable <cs64>-<sha> format', () => {
    const token = generateSecMsGec(Date.now() / 1000)
    expect(token).toMatch(/^[0-9A-F]{16}-[0-9A-F]{64}$/)
  })
})
