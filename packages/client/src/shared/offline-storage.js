/**
 * offline-storage.js
 * IndexedDB queue of answers that have not reached the server yet.
 */

const DB_NAME = 'chess-trainer-offline'
const DB_VERSION = 1
const PROGRESS_STORE = 'puzzle-progress'
const SYNC_QUEUE_STORE = 'sync-queue'

let dbInstance = null

/**
 * Open (or create) the IndexedDB database.
 * @returns {Promise<IDBDatabase>}
 */
function openDB() {
  if (dbInstance) return Promise.resolve(dbInstance)

  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION)

    request.onupgradeneeded = (event) => {
      const db = event.target.result

      if (!db.objectStoreNames.contains(PROGRESS_STORE)) {
        const store = db.createObjectStore(PROGRESS_STORE, { keyPath: 'studentExerciseId' })
        store.createIndex('synced', 'synced', { unique: false })
      }

      if (!db.objectStoreNames.contains(SYNC_QUEUE_STORE)) {
        db.createObjectStore(SYNC_QUEUE_STORE, { keyPath: 'id', autoIncrement: true })
      }
    }

    request.onsuccess = (event) => {
      dbInstance = event.target.result
      resolve(dbInstance)
    }

    request.onerror = () => reject(request.error)
  })
}

/**
 * Add a failed API request to the sync queue.
 * @param {object} request - { url, method, body }
 * @returns {Promise<number>} its key in the queue
 */
export async function addToSyncQueue(request) {
  const db = await openDB()
  return new Promise((resolve, reject) => {
    const tx = db.transaction(SYNC_QUEUE_STORE, 'readwrite')
    const added = tx.objectStore(SYNC_QUEUE_STORE).add({
      ...request,
      timestamp: Date.now(),
      retryCount: 0
    })
    tx.oncomplete = () => resolve(added.result)
    tx.onerror = () => reject(tx.error)
  })
}

/**
 * Get all items in the sync queue.
 * @returns {Promise<object[]>}
 */
export async function getSyncQueue() {
  const db = await openDB()
  return new Promise((resolve, reject) => {
    const tx = db.transaction(SYNC_QUEUE_STORE, 'readonly')
    const request = tx.objectStore(SYNC_QUEUE_STORE).getAll()
    request.onsuccess = () => resolve(request.result || [])
    request.onerror = () => reject(request.error)
  })
}

/**
 * Remove a successfully synced item from the queue.
 * @param {number} id - Auto-incremented key
 */
export async function clearSyncQueueItem(id) {
  const db = await openDB()
  return new Promise((resolve, reject) => {
    const tx = db.transaction(SYNC_QUEUE_STORE, 'readwrite')
    tx.objectStore(SYNC_QUEUE_STORE).delete(id)
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error)
  })
}
