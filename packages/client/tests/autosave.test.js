/** Text typed in the course editor is never lost because a save was slow or failed. */
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../src/shared/toast.js', () => ({ showToast: vi.fn() }))
const { createAutosave, dropDraft } = await import('../src/shared/autosave.js')

let n = 0
let key
beforeEach(() => { key = `lesson:${++n}` })
const open = (send, onState = () => {}) => createAutosave(key, { send, onState })

describe('createAutosave', () => {
  it('keeps text whose save failed after the form closed, and sends it again', async () => {
    const first = open(async () => { throw new Error('offline') })
    first.set('description', 'new')
    await first.close()
    const send = vi.fn(async () => {})
    const second = open(send)
    expect(second.draft()).toEqual({ description: 'new' })
    await second.flush()
    expect(send).toHaveBeenCalledWith({ description: 'new' })
    expect(second.draft()).toEqual({})
  })

  it('tries a failed save again on the next blur, with no typing in between', async () => {
    const send = vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValue()
    const form = open(send)
    form.set('title', 'A')
    await form.flush()
    await form.flush()
    expect(send).toHaveBeenCalledTimes(2)
  })

  it('shows text that is still on its way when the form opens again, and sends changes in order', async () => {
    const sent = []
    let arrive
    const first = open((fields) => new Promise((resolve) => { sent.push(fields.title); arrive = resolve }))
    first.set('title', 'one')
    first.close()
    const states = []
    const second = open(async (fields) => { sent.push(fields.title) }, (s) => states.push(s))
    expect(second.draft()).toEqual({ title: 'one' })
    second.set('title', 'two')
    const done = second.flush()
    expect(sent).toEqual(['one'])
    arrive()
    await done
    expect(sent).toEqual(['one', 'two'])
    expect(states.at(-1)).toBe('saved')
  })

  it('saves the other fields when the server refuses one, and does not send that one again', async () => {
    const sent = []
    const states = []
    const form = open(async (fields) => {
      sent.push(Object.keys(fields).join())
      if (fields.video_url) throw Object.assign(new Error('bad address'), { status: 400 })
    }, (s) => states.push(s))
    form.set('video_url', 'x')
    form.set('title', 'T')
    await form.flush()
    form.set('title', 'T2')
    await form.flush()
    expect(sent).toEqual(['video_url,title', 'video_url', 'title', 'title'])
    expect(form.draft()).toEqual({ video_url: 'x' })
    expect(states.at(-1)).toBe('failed')
  })

  it('does not bring back an old title after a rename', async () => {
    const form = open(async () => { throw new Error('offline') })
    form.set('title', 'old')
    await form.close()
    dropDraft(key, 'title')
    expect(open(async () => {}).draft()).toEqual({})
  })

  it('keeps text that is not valid yet until it is fixed', async () => {
    const form = open(async () => {})
    form.keepUnfinished('quiz_data', '[{')
    await form.close()
    const again = open(async () => {})
    expect(again.unfinished()).toEqual({ quiz_data: '[{' })
    again.set('quiz_data', '[]')
    expect(again.unfinished()).toEqual({})
  })
})
