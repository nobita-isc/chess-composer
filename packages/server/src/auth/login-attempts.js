/**
 * Counts failed logins, so passwords cannot be guessed without end.
 * In memory: one server instance, and a restart may forget them.
 */

const WINDOW_MS = 15 * 60_000
const BUSY_SECONDS = 5
const MAX_COUNTERS = 10_000 // of each kind
const PER_PERSON = 10
const PER_ADDRESS = 100 // a school shares one
const PER_USERNAME = 100 // many addresses, or many known browsers, against one account

const total = (counter) => counter.failures + counter.running

/** @param {{ now?: () => number }} [options] */
export function createLoginAttempts({ now = Date.now } = {}) {
  /** Counters by kind: key -> { failures, running, ends } */
  const kinds = { person: new Map(), address: new Map(), username: new Map(), browser: new Map(), knownUsername: new Map() }

  function makeRoom(counters) {
    if (counters.size < MAX_COUNTERS) return
    for (const [key, { ends }] of counters) if (ends <= now()) counters.delete(key)
    if (counters.size < MAX_COUNTERS) return
    // Lowest count first: a flood of new names must not reset a counter that is about to block.
    let lowest = null
    for (const [key, counter] of counters) if (!lowest || total(counter) < lowest.count) lowest = { key, count: total(counter) }
    counters.delete(lowest.key)
  }

  function find({ kind, key }) {
    const counter = kinds[kind].get(key)
    return counter && counter.ends > now() ? counter : null
  }

  function begin({ kind, key }) {
    let counter = find({ kind, key })
    if (!counter) {
      kinds[kind].delete(key)
      makeRoom(kinds[kind])
      counter = { failures: 0, running: 0, ends: now() + WINDOW_MS }
      kinds[kind].set(key, counter)
    }
    counter.running += 1
    return counter
  }

  /** Seconds to wait, or 0. Full only with attempts that are still running: their passwords may be right. */
  function wait(limit) {
    const counter = find(limit)
    if (!counter || total(counter) < limit.max) return 0
    return counter.failures >= limit.max ? Math.ceil((counter.ends - now()) / 1000) : BUSY_SECONDS
  }

  return {
    /**
     * Checks the limits and counts the attempt in one step. Call exactly one of the returned functions when it ended.
     * @param {{ username: string, address: string, browser?: string|null }} who - browser: id of a browser that logged in to this account before
     * @returns {{ retryAfter: number }|{ failed: () => void, succeeded: () => void, cancelled: () => void }} retryAfter in seconds
     */
    start({ username, address, browser = null }) {
      const name = username.trim().toLowerCase()
      const limits = browser
        ? [
            { kind: 'browser', key: browser, max: PER_PERSON },
            { kind: 'knownUsername', key: name, max: PER_USERNAME }
          ]
        : [
            { kind: 'person', key: `${address} ${name}`, max: PER_PERSON },
            { kind: 'address', key: address, max: PER_ADDRESS },
            { kind: 'username', key: name, max: PER_USERNAME }
          ]
      const retryAfter = Math.max(...limits.map(wait))
      if (retryAfter > 0) return { retryAfter }

      const counters = limits.map(begin)
      let open = true
      const end = (failures) => {
        if (!open) return
        open = false
        for (const counter of counters) {
          counter.running -= 1
          counter.failures += failures
        }
      }
      return {
        failed: () => end(1),
        cancelled: () => end(0),
        succeeded() {
          end(0)
          // A new counter instead of zero: attempts still running belong to the old one.
          const [{ kind, key }] = limits
          if (kinds[kind].get(key) === counters[0]) kinds[kind].delete(key)
        }
      }
    },
    size: () => Object.values(kinds).reduce((sum, counters) => sum + counters.size, 0)
  }
}
