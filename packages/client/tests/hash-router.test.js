// @vitest-environment jsdom
/** Which page an address opens. */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { HashRouter } from '../src/core/HashRouter.js'
import { createAdminRoutes } from '../src/core/routeConfig.js'

vi.mock('../src/auth/AuthManager.js', () => ({ authManager: { isAuthenticated: () => true, isAdmin: () => true } }))

let router
const go = (hash) => { history.replaceState(null, '', hash); window.dispatchEvent(new Event('hashchange')) }
const start = (hash) => {
  const pages = []
  history.replaceState(null, '', hash)
  router = new HashRouter({ routes: createAdminRoutes({}), onNavigate: ({ route }) => pages.push(route.name), defaultPath: '/generate' })
  router.start()
  return pages
}
afterEach(() => router.destroy())

describe('admin addresses', () => {
  it.each(['#/courses', '#/courses/c1', '#/courses/c1/lessons/l2'])('%s opens Courses and keeps the address', (hash) => {
    expect(start(hash)).toEqual(['courses'])
    expect(location.hash).toBe(hash)
  })

  it('moving between lessons does not draw the page again', () => {
    const pages = start('#/courses/c1/lessons/l1')
    go('#/courses/c1/lessons/l2')
    expect(pages).toEqual(['courses'])
    go('#/users')
    go('#/courses/c1')
    expect(pages).toEqual(['courses', 'users', 'courses'])
  })

  it.each(['#/coursesx', '#/users/u1', '#/nope'])('%s goes to the default page', (hash) => {
    start(hash)
    expect(location.hash).toBe('#/generate')
  })
})
