import { recordingFileName, type Recording } from './recordings'

// Recordings made in the app, kept on this phone until they're added to a set or deleted. Audio is
// written in small pieces as it's recorded, so a crash or a flat battery loses only the last few
// seconds. This has its own database, apart from the one shared with the service worker.
const DB_NAME = 'comedy-recordings'
const RECORDINGS = 'recordings'
const PIECES = 'pieces'
const SETTINGS = 'settings'

export interface Piece { id: string; index: number; blob: Blob }

let opening: Promise<IDBDatabase> | null = null
function openDatabase() {
  opening ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1)
    request.onupgradeneeded = () => {
      request.result.createObjectStore(RECORDINGS, { keyPath: 'id' })
      request.result.createObjectStore(PIECES, { keyPath: ['id', 'index'] })
      request.result.createObjectStore(SETTINGS)
    }
    request.onsuccess = () => {
      request.result.onclose = () => { opening = null }
      resolve(request.result)
    }
    request.onerror = () => { opening = null; reject(request.error) }
  })
  return opening
}

// Resolves once the transaction is complete, so a saved piece really is on disk.
async function run<T>(stores: string | string[], mode: IDBTransactionMode, action: (transaction: IDBTransaction) => IDBRequest<T>) {
  const transaction = (await openDatabase()).transaction(stores, mode)
  return new Promise<T>((resolve, reject) => {
    const request = action(transaction)
    transaction.oncomplete = () => resolve(request.result)
    transaction.onerror = transaction.onabort = () => reject(transaction.error ?? new Error('Could not use this phone\'s storage'))
  })
}

const piecesOf = (id: string) => IDBKeyRange.bound([id, 0], [id, Infinity])

export const putRecording = (recording: Recording) => run(RECORDINGS, 'readwrite', transaction => transaction.objectStore(RECORDINGS).put(recording))
export const putPiece = (piece: Piece) => run(PIECES, 'readwrite', transaction => transaction.objectStore(PIECES).put(piece))
const getRecording = (id: string) => run<Recording | undefined>(RECORDINGS, 'readonly', transaction => transaction.objectStore(RECORDINGS).get(id))
const countPieces = (id: string) => run(PIECES, 'readonly', transaction => transaction.objectStore(PIECES).count(piecesOf(id)))

export interface StoredRecording { recording: Recording; pieces: number }

/** Every recording that isn't on a set yet, newest first. */
export async function listRecordings(): Promise<StoredRecording[]> {
  if (!('indexedDB' in globalThis)) return []
  const recordings = await run<Recording[]>(RECORDINGS, 'readonly', transaction => transaction.objectStore(RECORDINGS).getAll())
  const counted = await Promise.all(recordings.map(async recording => ({ recording, pieces: await countPieces(recording.id) })))
  return counted.filter(({ pieces }) => pieces > 0).sort((left, right) => right.recording.startedAt - left.recording.startedAt)
}

export async function loadRecording(id: string): Promise<(StoredRecording & { file: File }) | null> {
  const recording = await getRecording(id)
  if (!recording) return null
  const pieces = await run<Piece[]>(PIECES, 'readonly', transaction => transaction.objectStore(PIECES).getAll(piecesOf(id)))
  if (!pieces.length) return null
  const file = new File(pieces.map(piece => piece.blob), recordingFileName(recording), { type: recording.type, lastModified: recording.startedAt })
  return { recording, pieces: pieces.length, file }
}

export async function markSaved(id: string, savedTo: string) {
  const recording = await getRecording(id)
  if (recording) await putRecording({ ...recording, savedTo })
}

export const deleteRecording = (id: string) => run([RECORDINGS, PIECES], 'readwrite', transaction => {
  transaction.objectStore(PIECES).delete(piecesOf(id))
  return transaction.objectStore(RECORDINGS).delete(id)
})

export const getSetting = <T>(key: string) => run<T | undefined>(SETTINGS, 'readonly', transaction => transaction.objectStore(SETTINGS).get(key))
export const putSetting = (key: string, value: unknown) => run(SETTINGS, 'readwrite', transaction => transaction.objectStore(SETTINGS).put(value, key))
