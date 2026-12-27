/** A student opens an assigned course and gets every kind of item from the real server. */
import { expect, test } from '@playwright/test'
import fs from 'fs'
import { tokenFor } from '../packages/server/test-utils/sign-test-token.js'
import { API_BASE } from './helpers/ports.js'
import { seedLesson } from './helpers/seed-lesson.js'

test('a student opens a course with a video, a PDF, a quiz and a puzzle in two parts', async ({ page }) => {
  const { adminToken } = JSON.parse(fs.readFileSync(new URL('./.auth/state.json', import.meta.url), 'utf-8'))
  const seed = await seedLesson(adminToken)
  const add = async (data) => {
    const res = await page.request.post(`${API_BASE}/lessons/${seed.lessonId}/content`, { headers: { Authorization: `Bearer ${adminToken}` }, data })
    expect(res.status()).toBe(201)
  }
  const upload = async (name, mimeType, buffer) => {
    const res = await page.request.post(`${API_BASE}/content/upload`, { headers: { Authorization: `Bearer ${adminToken}` }, multipart: { file: { name, mimeType, buffer } } })
    return (await res.json()).data.file_path
  }
  const video = await upload('clip.mp4', 'video/mp4', Buffer.from('clip'))
  const pdf = await upload('sheet.pdf', 'application/pdf', Buffer.from('%PDF-1.4'))
  await add({ content_type: 'video', title: 'Watch', video_url: video, description: 'Remember the **fork**' })
  await add({ content_type: 'pdf', title: 'Read', file_path: pdf })
  await add({ content_type: 'puzzle', title: 'Explained', puzzle_fen: '6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1', puzzle_moves: 'Ra8#', puzzle_video_url: video })
  await add({ content_type: 'quiz', title: 'Answer', quiz_data: [{ question: 'Which piece forks best?', options: ['Knight', 'King'], correctIndex: 0 }] })

  const token = tokenFor({ id: seed.userId, username: 'e2e_course_student', role: 'student', student_id: seed.studentId })
  await page.addInitScript((value) => localStorage.setItem('chess_access_token', value), token)
  await page.goto('/#/courses')
  await page.locator(`[data-course-id="${seed.courseId}"]`).click()

  const player = page.getByRole('dialog', { name: 'E2E Lesson Test Course' })
  const open = (title) => player.locator('aside').getByRole('button', { name: title }).click()
  await open('Multi-Challenge Puzzle')
  await expect(player.getByText('2 puzzles')).toBeVisible()
  await open('Watch')
  const fileStatus = async (url) => (await page.request.get(url)).status()
  const videoLink = await player.locator('video').getAttribute('src')
  expect([videoLink.split('?')[0], await fileStatus(videoLink), await fileStatus(video)]).toEqual([video, 200, 403])
  await expect(player.locator('.lp-description strong')).toHaveText('fork')
  await open('Read')
  const pdfLink = await player.locator('iframe.ct-lesson-pdf').getAttribute('src')
  expect([pdfLink.split('?')[0], await fileStatus(pdfLink), await fileStatus(pdf)]).toEqual([pdf, 200, 403])

  await open('Explained')
  await player.getByRole('button', { name: 'Solve the puzzle' }).click()
  const popup = page.waitForEvent('popup')
  await page.getByRole('button', { name: 'Video' }).click()
  expect(await fileStatus((await popup).url())).toBe(200)
  await page.getByRole('button', { name: 'Back', exact: true }).click()

  await open('Answer')
  await player.getByText('Knight').click()
  await player.getByRole('button', { name: 'Check answer' }).click()
  await expect(player.getByText('You finished this quiz.')).toBeVisible()
  await expect(player.getByText('1 of 7')).toBeVisible()
  await player.getByRole('button', { name: 'My courses' }).first().click()
  await expect(page.locator(`[data-course-id="${seed.courseId}"]`)).toContainText('1 of 7')
})

test('a teacher takes a course away and gives it back; a single course has a card of normal size', async ({ page, browser }) => {
  const { adminToken } = JSON.parse(fs.readFileSync(new URL('./.auth/state.json', import.meta.url), 'utf-8'))
  const seed = await seedLesson(adminToken)
  const token = tokenFor({ id: seed.userId, username: 'e2e_course_student', role: 'student', student_id: seed.studentId })
  const student = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage()
  await student.addInitScript((value) => localStorage.setItem('chess_access_token', value), token)
  await student.goto('/#/courses')
  const card = student.locator(`[data-course-id="${seed.courseId}"]`)
  await expect(card).toBeVisible()
  expect(await student.locator('[data-course-id]').count()).toBe(1)
  expect((await card.boundingBox()).width).toBeLessThan(400)

  await page.addInitScript((value) => localStorage.setItem('chess_access_token', value), adminToken)
  await page.goto('/#/courses')
  const box = page.locator(`.ct-choice input[value="${seed.studentId}"]`)
  const save = page.getByRole('button', { name: 'Save', exact: true })
  const openAssign = async () => {
    await page.locator(`[data-id="${seed.courseId}"] [data-action="more"]`).click()
    await page.getByRole('menuitem', { name: 'Assign to students' }).click()
  }
  await openAssign()
  await expect(box).toBeChecked()
  await expect(save).toBeDisabled()
  await box.uncheck()
  await save.click()
  await page.getByRole('button', { name: 'Remove course' }).click()
  await expect(page.getByText('Assignments saved')).toBeVisible()
  await student.reload()
  await expect(student.getByText('No courses yet')).toBeVisible()

  await openAssign()
  await expect(box).not.toBeChecked()
  await box.check()
  await save.click()
  await expect(box).toHaveCount(0)
  await student.reload()
  await expect(card).toBeVisible()
  await student.context().close()
})
