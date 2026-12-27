/**
 * sync-manager.js
 * Processes the offline sync queue when connection restores.
 * Cross-browser: uses online/offline events (no Background Sync API needed).
 */

import { getSyncQueue, clearSyncQueueItem } from './offline-storage.js'
import { showToast } from './toast.js'

/** The server will never accept these: the exercise is final, or gone. */
const REFUSED = [400, 404]

let client = null
let running = null
let retryTimer = null
const held = new Set()

/**
 * Initialize the sync manager.
 * @param {{ isSignedIn: () => boolean, send: (item: { url, method, body }) => Promise }} sender
 *   send() renews an expired token and rejects with an error that has the HTTP status
 */
export function initSyncManager(sender) {
  client = sender

  window.addEventListener('online', () => {
    hideOfflineBanner()
    flushSyncQueue()
  })

  window.addEventListener('offline', () => {
    showOfflineBanner()
  })

  // Flush on startup if online
  if (navigator.onLine) {
    flushSyncQueue()
  } else {
    showOfflineBanner()
  }
}

/** Addresses a screen is sending to itself. @returns {() => void} release */
export function holdUrl(url) {
  held.add(url)
  return () => held.delete(url)
}

/**
 * Process all queued API requests. A call during a run waits for that run.
 */
export function flushSyncQueue() {
  running ||= sendQueue().catch(() => {}).finally(() => { running = null })
  return running
}

async function sendQueue() {
  let others = 0 // answers of another student on this device: they wait until that student signs in
  const queue = await getSyncQueue()
  if (queue.length && client?.isSignedIn()) {
    let sent = 0
    let refused = 0
    for (const item of queue) {
      if (!navigator.onLine) break // stop if went offline during processing
      if (held.has(item.url)) continue
      try {
        await client.send(item)
        sent++
      } catch (error) {
        if (error.status === 403) { others++; continue }
        if (!REFUSED.includes(error.status)) break // no connection or a server problem: try again later
        refused++
      }
      await clearSyncQueueItem(item.id)
    }
    if (sent) showToast(`${sent} saved answer${sent > 1 ? 's' : ''} sent`)
    if (refused) showToast('Some answers came after the exercise was closed and are not counted', 'error')
  }

  const remaining = (await getSyncQueue()).length - others
  updateSyncBadge(remaining)
  if (remaining > 0 && navigator.onLine) scheduleRetry()
}

function scheduleRetry() {
  if (retryTimer) return
  retryTimer = setTimeout(() => {
    retryTimer = null
    flushSyncQueue()
  }, 30000) // retry every 30s
}

// ==================== UI Indicators ====================

function showOfflineBanner() {
  if (document.getElementById('offline-banner')) return
  const banner = document.createElement('div')
  banner.id = 'offline-banner'
  banner.className = 'ct-offline'
  banner.setAttribute('role', 'status')
  banner.textContent = 'You are offline. Your progress is kept on this device.'
  document.body.prepend(banner)
}

function hideOfflineBanner() {
  document.getElementById('offline-banner')?.remove()
}

function updateSyncBadge(count) {
  let badge = document.getElementById('sync-badge')
  if (count === 0) {
    badge?.remove()
    return
  }
  if (!badge) {
    badge = document.createElement('button')
    badge.type = 'button'
    badge.id = 'sync-badge'
    badge.className = 'ct-btn ct-unsaved'
    badge.title = 'Try to save now'
    badge.addEventListener('click', () => flushSyncQueue())
    document.body.appendChild(badge)
  }
  badge.textContent = `${count} unsaved`
}
