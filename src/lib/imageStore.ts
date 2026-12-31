// Dedicated IndexedDB store for user-sent images (chat photos & solution sketches).
// Kept separate from bigStore so schema upgrades never block existing connections.

const DB_NAME = 'zhidu-media-images'
const STORE = 'images'

const memoryFallback = new Map<string, string>()
let dbPromise: Promise<IDBDatabase | null> | null = null

function openDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null)
  if (!dbPromise) {
    dbPromise = new Promise<IDBDatabase | null>((resolve) => {
      try {
        const req = indexedDB.open(DB_NAME, 1)
        req.onupgradeneeded = () => {
          const db = req.result
          if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE)
        }
        req.onsuccess = () => {
          const db = req.result
          db.onclose = () => { dbPromise = null }
          resolve(db)
        }
        req.onerror = () => { dbPromise = null; resolve(null) }
        req.onblocked = () => { dbPromise = null; resolve(null) }
      } catch {
        dbPromise = null
        resolve(null)
      }
    })
  }
  return dbPromise
}

function txDone<T>(mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest<any>): Promise<T | null> {
  return openDb().then((db) => {
    if (!db) return null
    return new Promise<T | null>((resolve) => {
      try {
        const t = db.transaction(STORE, mode)
        const req = run(t.objectStore(STORE))
        // A successful request may still be rolled back by quota at commit.
        t.oncomplete = () => resolve((req.result ?? null) as T | null)
        req.onerror = () => resolve(null)
        t.onabort = () => resolve(null)
      } catch {
        resolve(null)
      }
    })
  })
}

let idSeq = 0
export function newImageId(prefix = 'img') {
  idSeq += 1
  return `${prefix}_${Date.now().toString(36)}_${idSeq.toString(36)}_${Math.random().toString(36).slice(2, 7)}`
}

/** Compresses to at most 1280px JPEG for compact local persistence, returns stored image id. */
export async function putImage(dataUrl: string, allowTemporary = false): Promise<string> {
  if (!dataUrl || !dataUrl.startsWith('data:image/')) throw Error('图片格式不正确。')
  const compact = await compressDataUrl(dataUrl, 1280, 0.8)
  const id = newImageId()
  // This store is shared by several local profiles and retained snapshots.
  // Age or item count alone cannot tell us whether a photo is unused.
  const saved = await txDone('readwrite', (s) => s.add(compact, id))
  if (saved !== id) {
    if (!allowTemporary) throw Error('图片未能保存在本机，请检查剩余空间后重试。')
    memoryFallback.set(id, compact)
  }
  return id
}

export async function putImages(dataUrls: string[]): Promise<string[]> {
  const out: string[] = []
  for (const url of dataUrls.filter(Boolean).slice(0, 6)) {
    try { out.push(await putImage(url, true)) } catch { /* skip unreadable image */ }
  }
  return out
}

export async function getImage(id: string): Promise<string> {
  if (!id) return ''
  if (memoryFallback.has(id)) return memoryFallback.get(id)!
  const val = await txDone<string>('readonly', (s) => s.get(id) as IDBRequest<string>)
  if (typeof val === 'string' && val.startsWith('data:image/')) {
    return val
  }
  return ''
}

export async function getImages(ids: string[]): Promise<string[]> {
  const out: string[] = []
  for (const id of ids.slice(0, 6)) {
    const v = await getImage(id)
    if (v) out.push(v)
  }
  return out
}

export async function deleteImages(ids: string[]): Promise<void> {
  for (const id of ids) {
    memoryFallback.delete(id)
    await txDone('readwrite', (s) => s.delete(id))
  }
}

function compressDataUrl(dataUrl: string, maxEdge: number, quality: number): Promise<string> {
  if (typeof document === 'undefined' || typeof Image === 'undefined') return Promise.resolve(dataUrl)
  return new Promise((resolve) => {
    const img = new Image()
    const timer = setTimeout(() => resolve(dataUrl), 4000)
    img.onload = () => {
      clearTimeout(timer)
      try {
        const scale = Math.min(1, maxEdge / Math.max(img.width || 1, img.height || 1))
        const c = document.createElement('canvas')
        c.width = Math.max(1, Math.round(img.width * scale))
        c.height = Math.max(1, Math.round(img.height * scale))
        const ctx = c.getContext('2d')
        if (!ctx) { resolve(dataUrl); return }
        ctx.fillStyle = '#fff'
        ctx.fillRect(0, 0, c.width, c.height)
        ctx.drawImage(img, 0, 0, c.width, c.height)
        resolve(c.toDataURL('image/jpeg', quality))
      } catch {
        resolve(dataUrl)
      }
    }
    img.onerror = () => { clearTimeout(timer); resolve(dataUrl) }
    img.src = dataUrl
  })
}
