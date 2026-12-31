// Large collections live outside localStorage so the 5MB quota never blocks a save.
// Every record is stored individually, so appending one answer does not rewrite the
// whole history and 20k+ attempts stay cheap to read and write.

export type BigCollection = 'attempts' | 'notes' | 'vocab' | 'dialogue'

const DB_NAME = 'zhidu_bigstore'
const DB_VERSION = 1
const COLLECTIONS: BigCollection[] = ['attempts', 'notes', 'vocab', 'dialogue']

let opening: Promise<IDBDatabase | null> | null = null

export function bigStoreSupported(): boolean {
  try {
    return typeof indexedDB !== 'undefined' && indexedDB !== null
  } catch {
    return false
  }
}

function openDb(): Promise<IDBDatabase | null> {
  if (!bigStoreSupported()) return Promise.resolve(null)
  if (!opening) {
    opening = new Promise<IDBDatabase | null>((resolve) => {
      let request: IDBOpenDBRequest
      try {
        const slot=typeof localStorage==='undefined'?'':localStorage.getItem('zhidu.study.slot.v1')
        request = indexedDB.open(slot?DB_NAME+'_'+slot:DB_NAME, DB_VERSION)
      } catch {
        resolve(null)
        return
      }
      request.onupgradeneeded = () => {
        const db = request.result
        for (const name of COLLECTIONS) {
          if (!db.objectStoreNames.contains(name)) db.createObjectStore(name, { keyPath: 'id' })
        }
      }
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => {
        opening = null
        resolve(null)
      }
      request.onblocked = () => {
        opening = null
        resolve(null)
      }
    })
  }
  return opening
}

/** Resolves to null when IndexedDB is unavailable; callers then keep localStorage. */
export async function readAll<T>(name: BigCollection): Promise<T[] | null> {
  const db = await openDb()
  if (!db) return null
  return new Promise<T[] | null>((resolve) => {
    let tx: IDBTransaction
    try {
      tx = db.transaction(name, 'readonly')
    } catch {
      resolve(null)
      return
    }
    const request = tx.objectStore(name).getAll()
    request.onsuccess = () => resolve((request.result as T[]) ?? [])
    request.onerror = () => resolve(null)
    tx.onabort = () => resolve(null)
  })
}

async function write(
  name: BigCollection,
  body: (store: IDBObjectStore) => void
): Promise<boolean> {
  const db = await openDb()
  if (!db) return false
  return new Promise<boolean>((resolve) => {
    let tx: IDBTransaction
    try {
      tx = db.transaction(name, 'readwrite')
    } catch {
      resolve(false)
      return
    }
    try {
      body(tx.objectStore(name))
    } catch {
      resolve(false)
      return
    }
    tx.oncomplete = () => resolve(true)
    tx.onerror = () => resolve(false)
    tx.onabort = () => resolve(false)
  })
}

export async function putMany<T extends { id: string }>(
  name: BigCollection,
  items: T[]
): Promise<boolean> {
  if (!items.length) return true
  return write(name, (store) => {
    for (const item of items) store.put(item)
  })
}

export async function deleteMany(name: BigCollection, ids: string[]): Promise<boolean> {
  if (!ids.length) return true
  return write(name, (store) => {
    for (const id of ids) store.delete(id)
  })
}

export async function clearCollection(name: BigCollection): Promise<boolean> {
  return write(name, (store) => {
    store.clear()
  })
}

export async function countAll(name: BigCollection): Promise<number> {
  const db = await openDb()
  if (!db) return -1
  return new Promise<number>((resolve) => {
    let tx: IDBTransaction
    try {
      tx = db.transaction(name, 'readonly')
    } catch {
      resolve(-1)
      return
    }
    const request = tx.objectStore(name).count()
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => resolve(-1)
  })
}

/** Recovery never clears or replaces a store. All upserts succeed together. */
export async function persistStudyUnion(state:import('../types/storage').AppState) {
  const db=await openDb()
  if(!db)throw Error('无法打开当前账号的完整记录库。原备份仍保留。')
  return new Promise<void>((resolve,reject)=>{
    const tx=db.transaction(['attempts','vocab','notes'],'readwrite')
    tx.oncomplete=()=>resolve()
    tx.onabort=()=>reject(Error('完整记录写入失败，请检查空间。原备份仍保留。'))
    try {
      for(const row of state.attemptHistory||[])tx.objectStore('attempts').put(row)
      for(const row of state.vocabBook)tx.objectStore('vocab').put(row)
      for(const row of state.customNotes||[])tx.objectStore('notes').put(row)
    } catch(e){tx.abort();reject(e)}
  })
}

// Only used when the retained guest snapshot explicitly points at the legacy
// unsuffixed database. Do not migrate, upgrade, clear, create stores or read chat.
export async function readRetainedCollections(){
  if(!bigStoreSupported())return null
  if(typeof indexedDB.databases==='function'){
    const list=await indexedDB.databases()
    if(!list.some(row=>row.name===DB_NAME))return null
  }
  return new Promise<Pick<import('../types/storage').AppState,'attemptHistory'|'vocabBook'|'customNotes'>|null>((resolve,reject)=>{
    const open=indexedDB.open(DB_NAME)
    let missing=false
    open.onupgradeneeded=()=>{missing=true;open.transaction?.abort()}
    open.onerror=()=>missing?resolve(null):reject(Error('无法只读打开旧记录库，原件未动。'))
    open.onsuccess=()=>{
      const db=open.result
      const names=['attempts','notes','vocab'].filter(k=>db.objectStoreNames.contains(k))
      if(!names.length){db.close();resolve(null);return}
      const tx=db.transaction(names,'readonly')
      const rows=names.map(k=>tx.objectStore(k).getAll())
      tx.onabort=()=>{db.close();reject(Error('读取原学习记录失败，原件未动。'))}
      tx.oncomplete=()=>{
        const get=(k:string)=>rows[names.indexOf(k)]?.result||[]
        db.close();resolve({attemptHistory:get('attempts'),vocabBook:get('vocab'),customNotes:get('notes')})
      }
    }
  })
}
