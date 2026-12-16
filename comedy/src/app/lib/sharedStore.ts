// Browser side of the Web Share Target hand-off. public/app/sw.js writes 'pending-share';
// keep DB_NAME, STORE and KEY in step with it.
const DB_NAME = 'comedy-tracker'
const STORE = 'kv'
const KEY = 'pending-share'

export interface SharedItem { title: string; text: string; url: string; files: File[]; receivedAt: number }
// Shares made close together (the link, then the transcript) arrive as one, oldest in 'earlier'.
export interface PendingShare extends SharedItem { earlier?: SharedItem[] }

function openDatabase() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1)
    request.onupgradeneeded = () => request.result.createObjectStore(STORE)
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

async function run<T>(mode: IDBTransactionMode, action: (store: IDBObjectStore) => IDBRequest<T>) {
  const database = await openDatabase()
  try {
    return await new Promise<T>((resolve, reject) => {
      const request = action(database.transaction(STORE, mode).objectStore(STORE))
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    })
  } finally { database.close() }
}

export async function loadPendingShare() {
  if (!('indexedDB' in globalThis)) return null
  return (await run('readonly', store => store.get(KEY))) as PendingShare | null ?? null
}

export async function clearPendingShare() {
  if (!('indexedDB' in globalThis)) return
  await run('readwrite', store => store.delete(KEY))
}
