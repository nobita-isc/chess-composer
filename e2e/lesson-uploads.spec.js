/** A teacher uploads through the two dialogs; the files open. */
import { expect, test } from '@playwright/test'
import fs from 'fs'
import { API_BASE } from './helpers/ports.js'

const { adminToken } = JSON.parse(fs.readFileSync(new URL('./.auth/state.json', import.meta.url), 'utf-8'))
const headers = { Authorization: `Bearer ${adminToken}` }

test('a video for the library and a PDF for a lesson', async ({ page }) => {
  const created = async (path, data) => (await (await page.request.post(`${API_BASE}${path}`, { headers, data })).json()).data.id
  const course = await created('/courses', { title: `Uploads ${Date.now()}` })
  const lesson = await created(`/courses/${course}/lessons`, { title: 'One' })
  await page.addInitScript((value) => localStorage.setItem('chess_access_token', value), adminToken)

  await page.goto('/#/videos')
  await page.getByRole('button', { name: 'Upload videos' }).first().click()
  const name = `clip-${Date.now()}.mp4`
  await page.locator('#upload-files').setInputFiles({ name, mimeType: 'video/mp4', buffer: Buffer.alloc(13 * 1024 * 1024, 'v') }) // more than other requests may have
  await page.locator('[data-action="upload"]').click()
  await expect(page.locator('#upload-queue')).toContainText('Uploaded')
  await page.locator('[data-dialog-close]').last().click()
  await expect(page.getByText(name)).toBeVisible()

  await page.goto(`/#/courses/${course}/lessons/${lesson}`)
  await page.getByRole('button', { name: 'Add PDF' }).click()
  await page.locator('#uc-file').setInputFiles({ name: 'sheet.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4') })
  await page.locator('[data-action="add"]').click()
  await expect(page.locator('#uc-file')).toBeHidden()
  const { data: [{ file_path: video }] } = await (await page.request.get(`${API_BASE}/videos?q=${name}`, { headers })).json()
  await created(`/lessons/${lesson}/content`, { content_type: 'video', title: 'Clip', video_url: video })
  const { lessons } = (await (await page.request.get(`${API_BASE}/courses/${course}/preview`, { headers })).json()).data
  const [sheet, clip] = lessons[0].content
  expect((await (await page.request.get(sheet.file_path)).body()).toString()).toBe('%PDF-1.4')
  expect((await (await page.request.get(clip.video_url)).body()).length).toBe(13 * 1024 * 1024)
  await page.request.delete(`${API_BASE}/courses/${course}`, { headers })
})
