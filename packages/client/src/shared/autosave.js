/**
 * autosave.js
 * Saves the fields of one record shortly after typing. What the server has not confirmed yet
 * outlives the form, so a failed or slow save is still there when the record is opened again.
 */

import { showToast } from './toast.js'

const records = new Map()
const isEmpty = (o) => Object.keys(o).length === 0
const isUnsaved = (r) => Boolean(r.sending) || !isEmpty(r.pending) || !isEmpty(r.refused) || !isEmpty(r.unfinished)

if (typeof window !== 'undefined') {
  window.addEventListener('beforeunload', (e) => { if ([...records.values()].some(isUnsaved)) e.preventDefault() })
}

/** A field was saved another way: an older draft must not replace it. */
export function dropDraft(key, field) {
  const record = records.get(key)
  if (record) { delete record.pending[field]; delete record.refused[field] }
}

/**
 * @param {string} key - the same for every form of the same record
 * @param {object} opts
 * @param {(fields: object) => Promise} opts.send
 * @param {(state: 'saving'|'saved'|'failed') => void} opts.onState
 * @param {number} [opts.delay]
 */
export function createAutosave(key, { send, onState, delay = 500 }) {
  const record = records.get(key) || {
    pending: {}, // to send
    refused: {}, // the server does not accept the value: kept for the form, not sent again until it changes
    unfinished: {}, // text that is not a valid value yet
    sending: null, timer: 0, running: null
  }
  records.set(key, record)
  Object.assign(record, { send, onState })
  const waits = () => !isEmpty(record.pending)

  // One field the server refuses must not hold back the others.
  async function sendFields(fields) {
    try {
      await record.send(fields)
    } catch (error) {
      if (error.status !== 400) throw error
      const names = Object.keys(fields)
      if (names.length > 1) {
        for (const name of names) {
          await sendFields({ [name]: fields[name] })
          delete fields[name]
        }
        return
      }
      if (!(names[0] in record.pending)) record.refused[names[0]] = fields[names[0]]
      showToast(`Not saved: ${error.message}`, 'error')
    }
  }

  // One request at a time; a change made meanwhile is sent when it returns.
  async function run() {
    while (waits()) {
      record.sending = record.pending
      record.pending = {}
      record.onState('saving')
      try {
        await sendFields(record.sending)
      } catch (error) {
        record.pending = { ...record.sending, ...record.pending }
        record.onState('failed')
        showToast(`Not saved: ${error.message}`, 'error')
        return
      } finally {
        record.sending = null
      }
      if (!waits()) record.onState(isEmpty(record.refused) ? 'saved' : 'failed')
    }
  }

  const flush = () => {
    clearTimeout(record.timer)
    record.running ||= run().finally(() => { record.running = null })
    return record.running
  }

  return {
    /** @returns {object} what was typed and is not confirmed by the server */
    draft: () => ({ ...record.refused, ...record.sending, ...record.pending }),
    set(field, value) {
      delete record.refused[field]
      delete record.unfinished[field]
      record.pending[field] = value
      clearTimeout(record.timer)
      record.timer = setTimeout(flush, delay)
    },
    listen(fn) { record.onState = fn },
    unset(field) { delete record.pending[field]; delete record.refused[field] },
    /** Keep text that cannot be saved as it is. */
    keepUnfinished(field, text) { this.unset(field); record.unfinished[field] = text },
    unfinished: () => ({ ...record.unfinished }),
    flush,
    /** The record is deleted: nothing to save any more. */
    forget() {
      clearTimeout(record.timer)
      Object.assign(record, { pending: {}, refused: {}, unfinished: {} })
      records.delete(key)
    },
    /** The form goes away: send the rest, keep what fails. */
    close() {
      record.onState = () => {}
      return flush().then(() => {
        if (!isUnsaved(record) && !record.running && records.get(key) === record && record.send === send) records.delete(key)
      })
    }
  }
}
