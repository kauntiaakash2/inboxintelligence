import { CacheError, ensure, type Code } from './contracts'
export const databaseName = 'inbox-intelligence-mail'
function failure(e: unknown) {
  if (e instanceof CacheError) return e
  let code: Code = 'unavailable'
  if (e instanceof DOMException) {
    if (e.name === 'QuotaExceededError') code = 'quota'
    if (e.name === 'VersionError') code = 'upgrade'
    if (e.name === 'AbortError') code = 'aborted'
  }
  return new CacheError(code)
}
export function connect(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    try {
      const request = indexedDB.open(databaseName, 1)
      let blocked = false
      request.onblocked = () => {
        blocked = true
        reject(new CacheError('blocked'))
      }
      request.onerror = () => reject(failure(request.error))
      request.onupgradeneeded = (event) => {
        if (blocked || event.oldVersion !== 0) {
          request.transaction?.abort()
          return
        }
        const db = request.result
        db.createObjectStore('control', { keyPath: 'key' }).add({
          key: 'root',
          epoch: crypto.randomUUID(),
        })
        const store = db.createObjectStore('entries', {
          keyPath: ['partition', 'id'],
        })
        store.createIndex('byDate', ['partition', 'internalMs', 'id'])
      }
      request.onsuccess = () => {
        const db = request.result
        db.onversionchange = () => db.close()
        if (blocked) {
          db.close()
          return
        }
        try {
          ensure(db.objectStoreNames.length === 2, 'upgrade')
          const tx = db.transaction(['control', 'entries'])
          const entries = tx.objectStore('entries')
          const index = entries.index('byDate')
          ensure(
            tx.objectStore('control').keyPath === 'key' &&
              JSON.stringify(entries.keyPath) === '["partition","id"]' &&
              entries.indexNames.length === 1 &&
              !index.unique &&
              JSON.stringify(index.keyPath) ===
                '["partition","internalMs","id"]',
            'upgrade',
          )
          resolve(db)
        } catch {
          db.close()
          reject(new CacheError('upgrade'))
        }
      }
    } catch (e) {
      reject(failure(e))
    }
  })
}
// Only IDB request promises belong in this callback. A successful request may
// still be followed by an abort, so publish only after the complete event.
export function request<T>(r: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    r.onsuccess = () => resolve(r.result)
    r.onerror = () => reject(failure(r.error))
  })
}
export type Stores = { control: IDBObjectStore; entries: IDBObjectStore }
export function transaction<T>(
  db: IDBDatabase,
  mode: IDBTransactionMode,
  fn: (s: Stores) => Promise<T>,
  signal?: AbortSignal,
): Promise<T> {
  return new Promise((resolve, reject) => {
    try {
      ensure(!signal?.aborted, 'locked')
      const tx = db.transaction(['control', 'entries'], mode)
      let result: T
      let error: CacheError | undefined
      function abort() {
        try {
          tx.abort()
        } catch {
          /* commit already in progress */
        }
      }
      function cleanup() {
        signal?.removeEventListener('abort', abort)
      }
      signal?.addEventListener('abort', abort, { once: true })
      tx.onabort = () => {
        cleanup()
        reject(
          signal?.aborted
            ? new CacheError('locked')
            : (error ??
                failure(tx.error ?? new DOMException('', 'AbortError'))),
        )
      }
      tx.oncomplete = () => {
        cleanup()
        if (error || signal?.aborted) reject(error ?? new CacheError('locked'))
        else resolve(result)
      }
      fn({
        control: tx.objectStore('control'),
        entries: tx.objectStore('entries'),
      }).then(
        (value) => {
          result = value
        },
        (e) => {
          error = failure(e)
          abort()
        },
      )
    } catch (e) {
      reject(failure(e))
    }
  })
}
