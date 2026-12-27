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
  await add({ content_type: 'video', title: 'Watch', video_url: '/uploads/videos/none.mp4', description: 'Remember the **fork**' })
  await add({ content_type: 'pdf', title: 'Read', file_path: '/uploads/courses/none.pdf' })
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
  await expect(player.locator('video')).toHaveAttribute('src', '/uploads/videos/none.mp4')
  await expect(player.locator('.lp-description strong')).toHaveText('fork')
  await open('Read')
  await expect(player.locator('iframe.ct-lesson-pdf')).toHaveAttribute('src', '/uploads/courses/none.pdf')

  await open('Answer')
  await player.getByText('Knight').click()
  await player.getByRole('button', { name: 'Check answer' }).click()
  await expect(player.getByText('You finished this quiz.')).toBeVisible()
  await expect(player.getByText('1 of 6')).toBeVisible()
  await player.getByRole('button', { name: 'My courses' }).first().click()
  await expect(page.locator(`[data-course-id="${seed.courseId}"]`)).toContainText('1 of 6')
})
