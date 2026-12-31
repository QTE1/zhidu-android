// Edge Read-Aloud v2 Sec-MS-GEC token, pure-browser port of edge-tts/drm.py.
// Verified against the Python reference vectors (fixed timestamps 1767100000 / 1767103999)
// before porting. Uses only typed arrays so it builds in the WebView bundle without a Buffer polyfill.

const M = 0xffffffff
const TRUSTED = import.meta.env.VITE_EDGE_VOICE_CLIENT || ''
const WIN_EPOCH = 11644473600

const SHA_INITIAL = [0x6A09E667, 0xBB67AE85, 0x3C6EF372, 0xA54FF53A, 0x510E527F, 0x9B05688C, 0x1F83D9AB, 0x5BE0CD19]
const SHA_STATE = [0xFD9FBEA2, 0x91243CE7, 0xBE499094, 0xCD2E1E0A, 0x6C006F49, 0x04BD35AB, 0xFEB0A7E4, 0x03EFFBD2]
const SHA_SCHEDULE = [0xEB24BF9E, 0x1558691F, 0xA0C09EE2, 0x0CFA32BA, 0xA622EE8C, 0xD1DD9491, 0xC0DD25A0, 0xF9E70AB6, 0xF0C31573, 0x7058CE4E, 0x7188E606, 0x00E5AB33, 0xD258B060, 0x72766564]
const SHA_K = [0x428A2F98, 0x71374491, 0xB5C0FBCF, 0xE9B5DBA5, 0x3956C25B, 0x59F111F1, 0x923F82A4, 0xAB1C5ED5, 0xD807AA98, 0x12835B01, 0x243185BE, 0x550C7DC3, 0x72BE5D74, 0x80DEB1FE, 0x9BDC06A7, 0xC19BF174, 0xE49B69C1, 0xEFBE4786, 0x0FC19DC6, 0x240CA1CC, 0x2DE92C6F, 0x4A7484AA, 0x5CB0A9DC, 0x76F988DA, 0x983E5152, 0xA831C66D, 0xB00327C8, 0xBF597FC7, 0xC6E00BF3, 0xD5A79147, 0x06CA6351, 0x14292967, 0x27B70A85, 0x2E1B2138, 0x4D2C6DFC, 0x53380D13, 0x650A7354, 0x766A0ABB, 0x81C2C92E, 0x92722C85, 0xA2BFE8A1, 0xA81A664B, 0xC24B8B70, 0xC76C51A3, 0xD192E819, 0xD6990624, 0xF40E3585, 0x106AA070, 0x19A4C116, 0x1E376C08, 0x2748774C, 0x34B0BCB5, 0x391C0CB3, 0x4ED8AA4A, 0x5B9CCA4F, 0x682E6FF3, 0x748F82EE, 0x78A5636F, 0x84C87814, 0x8CC70208, 0x90BEFFFA, 0xA4506CEB, 0xBEF9A3F7, 0xC67178F2]
const SHA_ADJ = 0xC9DC06A7
const SHA_BLOCK_K = [...SHA_K.slice(0, 14), SHA_ADJ, ...SHA_K.slice(15)]
const SIGMA0_ADJ = 0x059C0B80
const SIGMA1_ADJ = 0x000B92C0

const CS_COEFF = [[0xE82E91B1, 0xB32700D0], [0x44DE24C6, 0x88DFF51D], [0x3BEB65BC, 0x29514038], [0xC89C5933, 0xB328CBDF], [0x8D1EC211, 0xD405B4D5], [0x314EF5D5, 0x26E55F3C], [0xE92491B1, 0x607801C6], [0xF0A5B9D5, 0x82B2C1FB], [0x06064CF3, 0xFA51A3DA], [0xDA79FA60, 0x207CC464], [0xBED20560, 0x3C3C74F3], [0x89F9C9F8, 0xD2D14B61], [0x35FA38C6, 0xBB04A2C1], [0xCB49E3C6, 0xC5626167]]
const CS_FACTOR = 0x82893933
const CS_ADJ0 = 0xF2F90B1A
const CS_ADJ1 = 0x0B1A0000

const enc = new TextEncoder()
const rotr = (x: number, n: number) => ((x >>> n) | (x << (32 - n))) >>> 0
const rol16 = (v: number) => ((v << 16) | (v >>> 16)) >>> 0
const imul = (a: number, b: number) => Math.imul(a | 0, b | 0) >>> 0

function getU32LE(b: Uint8Array, o: number): number { return (b[o] | b[o + 1] << 8 | b[o + 2] << 16 | b[o + 3] << 24) >>> 0 }
function getU32BE(b: Uint8Array, o: number): number { return ((b[o] << 24) | (b[o + 1] << 16) | (b[o + 2] << 8) | b[o + 3]) >>> 0 }
function putU32LE(b: Uint8Array, o: number, v: number) { b[o] = v & 0xff; b[o + 1] = (v >>> 8) & 0xff; b[o + 2] = (v >>> 16) & 0xff; b[o + 3] = (v >>> 24) & 0xff }
function putU32BE(b: Uint8Array, o: number, v: number) { b[o] = (v >>> 24) & 0xff; b[o + 1] = (v >>> 16) & 0xff; b[o + 2] = (v >>> 8) & 0xff; b[o + 3] = v & 0xff }
function concat(...arrs: Uint8Array[]): Uint8Array { const n = arrs.reduce((a, x) => a + x.length, 0); const out = new Uint8Array(n); let o = 0; for (const x of arrs) { out.set(x, o); o += x.length } return out }
const toHex = (b: Uint8Array) => Array.from(b).map(x => x.toString(16).padStart(2, '0')).join('').toUpperCase()

function wordsLE4Even(data: Uint8Array): number[] {
  const pad = data.length % 4 === 0 ? 0 : 4 - (data.length % 4)
  const p = concat(data, new Uint8Array(pad))
  const n = p.length / 4
  const words: number[] = []
  for (let i = 0; i < n; i++) words.push(getU32LE(p, i * 4))
  if (words.length % 2) words.push(0)
  return words
}
const sigma0 = (v: number) => (((v >>> 7) ^ ((v << 25) >>> 0) ^ (v >>> 18) ^ ((v << 14) >>> 0) ^ (v >>> 3)) & M) >>> 0
const sigma1 = (v: number) => (((v >>> 17) ^ ((v << 15) >>> 0) ^ (v >>> 19) ^ ((v << 13) >>> 0) ^ (v >>> 10)) & M) >>> 0

function rounds(state: number[], words: number[], firstRound = 0): number[] {
  let [a, b, c, d, e, f, g, h] = state
  const K = firstRound === 14 ? SHA_BLOCK_K : SHA_K
  for (let i = firstRound; i < 64; i++) {
    const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25)
    const ch = g ^ (e & (f ^ g))
    const t1 = (h + S1 + ch + K[i] + words[i]) >>> 0
    const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22)
    const maj = (a & b) | (c & (a | b))
    const t2 = (S0 + maj) >>> 0
    h = g; g = f; f = e; e = (d + t1) >>> 0; d = c; c = b; b = a; a = (t1 + t2) >>> 0
  }
  return [a, b, c, d, e, f, g, h]
}

function expandSchedule(words: number[], firstWord = 16) {
  for (let i = firstWord; i < 64; i++) {
    const x = words[i - 2], y = words[i - 15]
    const s1 = sigma1(x), s0 = sigma0(y)
    words.push((s1 + words[i - 7] + s0 + words[i - 16]) & M)
  }
}

function shaInit(data7: Uint8Array) {
  const words = new Array(16).fill(0)
  words[14] = ((data7[0] << 16) | (data7[1] << 8) | data7[2]) >>> 0
  words[15] = getU32BE(data7, 3)
  for (let index = 16; index < 30; index++) {
    let value = SHA_SCHEDULE[index - 16]
    if (index - 2 >= 14) {
      const s = sigma1(words[index - 2])
      value += index === 16 ? (s ^ SIGMA1_ADJ) : s
    }
    if (index - 7 >= 14) value += words[index - 7]
    if (index - 15 >= 14) {
      const s = sigma0(words[index - 15])
      value += index === 29 ? (s ^ SIGMA0_ADJ) : s
    }
    words.push(value & M)
  }
  words.push((sigma1(words[28]) + words[23] + sigma0(words[15]) + words[14] + SHA_ADJ - SHA_K[14]) & M)
  expandSchedule(words, 31)
  const working = rounds(SHA_STATE, words, 14)
  return SHA_INITIAL.map((x, i) => ((x + working[i]) & M) >>> 0)
}

function shaDigest(data: Uint8Array): Uint8Array {
  const length = 57 + data.length
  const padZeros = (((55 - length) % 64) + 64) % 64
  const tail = concat(data.slice(7), new Uint8Array([0x80]), new Uint8Array(padZeros))
  const lenBuf = new Uint8Array(8)
  const bitLen = length * 8
  putU32BE(lenBuf, 0, Math.floor(bitLen / 0x100000000))
  putU32BE(lenBuf, 4, bitLen >>> 0)
  const padded = concat(tail, lenBuf)
  let state = shaInit(data.slice(0, 7))
  for (let off = 0; off < padded.length; off += 64) {
    const block = padded.slice(off, off + 64)
    const words: number[] = []
    for (let i = 0; i < 16; i++) words.push(getU32BE(block, i * 4))
    expandSchedule(words)
    const working = rounds(state, words)
    state = state.map((x, i) => ((x + working[i]) & M) >>> 0)
  }
  const out = new Uint8Array(32)
  state.forEach((v, i) => putU32BE(out, i * 4, v))
  return out
}

function cs64Digest(data: Uint8Array, digest: Uint8Array): [number, number] {
  const keyA = getU32LE(digest, 0) | 1
  const keyB = getU32LE(digest, 4) | 1
  const factors = [imul(keyA, CS_FACTOR), imul(keyB, CS_FACTOR)]
  const terms = CS_COEFF.map(([c], i) => imul(c, factors[i % 2]))
  const offsets = CS_COEFF.map(([, o]) => o)
  const words = wordsLE4Even(concat(new Uint8Array([0]), data))
  words.forEach((word, index) => {
    const k = index % 2 === 0 ? keyA : keyB
    terms.push(imul(word, k))
    offsets.push(imul(rol16(word), index % 2 === 0 ? 0xEF0569FB : 0xC31713DB))
    if (index === 0) {
      terms[terms.length - 1] = (terms[terms.length - 1] + imul(CS_ADJ0, factors[0])) & M
      offsets[offsets.length - 1] = (offsets[offsets.length - 1] + CS_ADJ1) & M
    }
  })
  let swapAcc = 0, swapLast = 0, state = 0, acc = 0
  for (let i = 0; i < terms.length; i += 2) {
    const x = terms[i], y = terms[i + 1]
    let t = rol16((offsets[i] + x) & M)
    let q = imul(t, 0x76F50F34)
    swapAcc = (swapAcc + imul(rol16(q), 0xC3EFEA97) + q) & M
    t = rol16((offsets[i + 1] + y) & M)
    q = imul(t, 0x1881CE3C)
    swapLast = (imul(rol16(q), 0x35BD1EC9) + q) & M
    swapAcc = (swapAcc + swapLast) & M
    state = imul(state, keyA) + x
    state = imul(rol16(state), 0xCF98B111)
    state = imul(rol16(state), 0x87085B9F)
    state = imul(rol16(state), 0x12CEB96D)
    state = imul(rol16(state), 0x257E1D83)
    acc = (acc + state) & M
    let t2 = imul(state, keyB) + y
    t2 = imul(rol16(t2), 0xA27416F5)
    t2 = imul(rol16(t2), 0xD38396FF)
    state = imul(rol16(imul(rol16(t2), 0x7C932B89)), 0xBFA49F69)
    acc = (acc + state) & M
  }
  return [swapLast ^ state, swapAcc ^ acc]
}

/** Build the Sec-MS-GEC v2 token for the given unix-seconds timestamp. */
export function generateSecMsGec(unixSeconds: number): string {
  let ticks = Math.floor(unixSeconds) + WIN_EPOCH
  ticks -= ticks % 300
  ticks *= 1e9 / 100
  const data = enc.encode(`${ticks.toFixed(0)}${TRUSTED}`)
  const digest = shaDigest(data)
  const [a, b] = cs64Digest(data, digest)
  const cs = new Uint8Array(8)
  putU32LE(cs, 0, a); putU32LE(cs, 4, b)
  return `${toHex(cs)}-${toHex(digest)}`
}
