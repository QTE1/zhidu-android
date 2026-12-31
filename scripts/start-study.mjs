import { preview } from 'vite'
import { fileURLToPath } from 'node:url'
import { execFile } from 'node:child_process'
import { appendFileSync } from 'node:fs'
import { join } from 'node:path'

const root = fileURLToPath(new URL('../', import.meta.url))
const url = 'http://127.0.0.1:4173/'
const background = process.argv.includes('--background')
process.chdir(root)

async function ready() {
  const response = await fetch(url, {signal: AbortSignal.timeout(4000), redirect:'error'})
    .catch(error => {
      if (error.cause?.code !== 'ECONNREFUSED') throw error
    })
  if (!response) return false
  if (!response.ok || !(await response.text()).includes('<title>河南专升本 120分冲刺'))
    throw new Error('4173 端口的内容与学习网站不符，请检查端口占用和 dist 文件。')
  return true
}

let server
try {
  if (!await ready()) {
    try {
      server = await preview({ root, preview: { host: '127.0.0.1', port: 4173, strictPort: true, open: false } })
    } catch (error) {
      if (!await ready()) throw error
    }
    if (!await ready()) throw new Error('启动后无法访问学习网站')
  }
  if (!background) execFile('explorer.exe', [url])
} catch (error) {
  await server?.close()
  console.error(error)
  appendFileSync(join(process.env.LOCALAPPDATA, 'henan-study.log'), new Date().toISOString() + ' ' + error + '\n')
  process.exitCode = 1
  if (!background) await new Promise(resolve => setTimeout(resolve, 10000))
}
