/** A lesson item may point to a web address or to a file of the video library, and to nothing else. */
import { describe, expect, it, vi } from 'vitest'
import { Hono } from 'hono'

const { updateContent } = vi.hoisted(() => ({ updateContent: vi.fn(async () => ({ success: true })) }))
vi.mock('../src/lessons/CourseRepository.js', () => ({ courseRepository: { updateContent } }))
const { default: routes } = await import('../src/routes/lesson-content.js')

const app = new Hono()
app.use('*', async (c, next) => { c.set('user', { id: 'u', role: 'admin' }); await next() })
app.route('/', routes)
const save = async (video_url) => (await app.request('/content/c1', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ video_url }) })).status

describe('video address of a lesson item', () => {
  it.each(['https://youtu.be/x', '/uploads/videos/17_ab.mp4', '/uploads/courses/a.mp4', ''])('%j is accepted', async (url) => {
    expect(await save(url)).toBe(200)
  })
  it.each(['javascript:alert(1)', '/uploads/videos/../../.env', '/uploads/answer.pdf', '//evil.example/x', 'clip'])('%j is refused', async (url) => {
    expect(await save(url)).toBe(400)
  })
})
