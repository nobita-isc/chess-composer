// @vitest-environment jsdom
/** The assign dialog saves what the check marks say, also after a save that failed halfway. */
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { showAssignDialog } from '../src/lessons/course-mgmt-dialogs.js'

const STUDENTS = ['a', 'b', 'c'].map((id) => ({ id, name: `Student ${id}` }))
let has, client
const box = (id) => document.querySelector(`.ct-choice input[value="${id}"]`)
const save = () => document.querySelector('[data-action="save"]')
const set = (id, checked) => { box(id).checked = checked; box(id).dispatchEvent(new Event('change', { bubbles: true })) }
const confirmRemoval = async () => (await vi.waitFor(() => document.querySelector('[data-action="confirm"]') ?? Promise.reject(new Error('no question')))).click()

beforeEach(async () => {
  has = new Set(['b', 'c'])
  client = {
    getStudents: async () => STUDENTS,
    getCourseAssignments: vi.fn(async () => [...has].map((id) => ({ student_id: id }))),
    assignCourse: vi.fn(async (_course, ids) => ids.forEach((id) => has.add(id))),
    unassignCourse: vi.fn(async (_course, id) => { has.delete(id) })
  }
  await showAssignDialog(client, 'course')
})
afterEach(() => { document.body.innerHTML = '' })

it('starts from the real assignments again after a save that failed halfway', async () => {
  client.unassignCourse.mockRejectedValueOnce(new Error('connection lost'))
  set('a', true)
  set('b', false)
  save().click()
  await confirmRemoval()
  await vi.waitFor(() => expect(client.getCourseAssignments).toHaveBeenCalledTimes(2))
  await vi.waitFor(() => expect(box('a').disabled).toBe(false))
  expect([box('a').checked, box('b').checked, box('c').checked]).toEqual([true, false, true])

  set('a', false) // was already added by the failed save
  save().click()
  await confirmRemoval()
  await vi.waitFor(() => expect(box('a')).toBeNull())
  expect([...has]).toEqual(['c'])
})

it('takes no other choice while it saves', async () => {
  let finish
  client.assignCourse.mockReturnValueOnce(new Promise((resolve) => { finish = resolve }))
  set('a', true)
  save().click()
  await vi.waitFor(() => expect(client.assignCourse).toHaveBeenCalled())
  expect([box('a'), box('b'), save()].map((el) => el.disabled)).toEqual([true, true, true])
  finish()
  await vi.waitFor(() => expect(box('a')).toBeNull())
})

it('changes nothing when the removal is not confirmed', async () => {
  set('b', false)
  save().click()
  await vi.waitFor(() => expect(document.querySelector('[data-action="cancel"]')).not.toBeNull())
  document.querySelector('[data-action="cancel"]').click()
  await vi.waitFor(() => expect(document.querySelector('[data-action="confirm"]')).toBeNull())
  expect(client.unassignCourse).not.toHaveBeenCalled()
  expect(save().disabled).toBe(false)
})
