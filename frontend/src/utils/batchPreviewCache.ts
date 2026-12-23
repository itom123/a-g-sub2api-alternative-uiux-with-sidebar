const databaseName = 'sub2api-batch-image-preview-cache'
const storeName = 'thumbnails'
const maxAge = 3 * 24 * 60 * 60 * 1000
const maxEntries = 120
const maxBytes = 48 * 1024 * 1024

interface PreviewRecord {
  key: string
  blob: Blob
  size: number
  createdAt: number
  lastAccessedAt: number
}

/** Keep the existing cache format. Unavailable storage must never prevent a preview. */
export function createBatchPreviewCache() {
  const supported = typeof window !== 'undefined' && 'indexedDB' in window
  let closed = false
  let opening: Promise<IDBDatabase | null> | undefined
  let database: IDBDatabase | undefined

  function open() {
    if (closed || !supported) return null
    if (opening) return opening
    opening = new Promise<IDBDatabase | null>((resolve) => {
      const request = window.indexedDB.open(databaseName, 1)
      let blocked = false
      request.onupgradeneeded = () => {
        const db = request.result
        if (!db.objectStoreNames.contains(storeName)) {
          const store = db.createObjectStore(storeName, { keyPath: 'key' })
          store.createIndex('lastAccessedAt', 'lastAccessedAt', { unique: false })
        }
      }
      request.onsuccess = () => {
        if (closed || blocked) {
          request.result.close()
          resolve(null)
          return
        }
        database = request.result
        database.onversionchange = close
        resolve(database)
      }
      request.onerror = () => resolve(null)
      request.onblocked = () => {
        blocked = true
        resolve(null)
      }
    })
    return opening
  }

  async function read(key: string, signal: AbortSignal): Promise<Blob | null> {
    try {
      const db = await open()
      if (!db || closed || signal.aborted) return null
      return await new Promise<Blob | null>(resolve => {
        const tx = db.transaction(storeName, 'readwrite')
        const store = tx.objectStore(storeName)
        const get = store.get(key)
        tx.onabort = () => resolve(null)
        get.onerror = () => resolve(null)
        get.onsuccess = () => {
          const record: PreviewRecord | undefined = get.result
          if (!record?.blob || closed || signal.aborted) return resolve(null)
          const now = Date.now()
          if (now - record.createdAt > maxAge) {
            store.delete(key)
            resolve(null)
          } else {
            record.lastAccessedAt = now
            store.put(record)
            resolve(record.blob)
          }
        }
      })
    } catch {
      return null
    }
  }

  // Visit the newest thumbnails first. The cursor holds one record at a time.
  function trim(store: IDBObjectStore) {
    const now = Date.now()
    let count = 0
    let bytes = 0
    const request = store.index('lastAccessedAt').openCursor(null, 'prev')
    request.onsuccess = () => {
      const cursor = request.result
      if (!cursor || closed) return
      const record: PreviewRecord = cursor.value
      if (now - record.createdAt > maxAge) {
        cursor.delete()
      } else {
        count++
        bytes += record.size || record.blob?.size || 0
        if (count > maxEntries || bytes > maxBytes) cursor.delete()
      }
      cursor.continue()
    }
  }

  async function prune(record?: PreviewRecord) {
    try {
      const db = await open()
      if (!db || closed) return
      const tx = db.transaction(storeName, 'readwrite')
      const store = tx.objectStore(storeName)
      if (record) store.put(record)
      trim(store)
    } catch {
      // A closed or restricted database must not block the UI.
    }
  }

  function put(key: string, blob: Blob) {
    const now = Date.now()
    return prune({ key, blob, size: blob.size, createdAt: now, lastAccessedAt: now })
  }

  function close() {
    closed = true
    database?.close()
    database = undefined
    opening = undefined
  }

  return { supported, read, put, prune: () => prune(), close }
}
