// @vitest-environment jsdom
/** A new password ends all sessions but this one, also when tokens are refreshed at the same moment. */
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { AuthManager } from '../src/auth/AuthManager.js'

const tokenOf = (name, seconds = 900) => ['{}', JSON.stringify({ name, exp: Math.floor(Date.now() / 1000) + seconds }), 'x'].map((part) => btoa(part)).join('.')
const pair = (name) => ({ access_token: tokenOf(`${name}-access`), refresh_token: tokenOf(`${name}-refresh`) })
const OLD = pair('old'), NEW = pair('new')
const answer = (status, body) => ({ ok: status < 300, status, json: async () => body })
let auth, calls, answers
const stored = () => ({ access_token: auth.getAccessToken(), refresh_token: auth.getRefreshToken() })

beforeEach(() => {
  calls = []
  answers = {}
  vi.stubGlobal('fetch', vi.fn((url, options) => {
    calls.push([url, JSON.parse(options.body)])
    return new Promise((resolve, reject) => { answers[url] = (status, body) => (status ? resolve(answer(status, body)) : reject(new TypeError('no connection'))) })
  }))
  auth = new AuthManager()
  auth.setTokens(OLD.access_token, OLD.refresh_token)
})
afterEach(() => { vi.unstubAllGlobals(); localStorage.clear() })

it('stores the new tokens; a refresh asked for meanwhile waits and uses them', async () => {
  const change = auth.changePassword('a', 'b')
  const refresh = auth.refreshAccessToken()
  await vi.waitFor(() => expect(calls).toHaveLength(1))
  answers['/api/auth/password'](200, { success: true, data: NEW })
  await change
  await vi.waitFor(() => expect(calls).toHaveLength(2))
  expect(calls[1]).toEqual(['/api/auth/refresh', { refresh_token: NEW.refresh_token }])
  answers['/api/auth/refresh'](200, { success: true, data: NEW })
  expect(await refresh).toBe(true)
  expect(stored()).toEqual(NEW)
})

it.each([[0], [401, { success: false }], [200, { success: true, data: OLD }]])('a late answer %i to a refresh does not touch newer tokens', async (status, body) => {
  const refresh = auth.refreshAccessToken()
  await vi.waitFor(() => expect(calls).toHaveLength(1))
  auth.setTokens(NEW.access_token, NEW.refresh_token) // another tab
  answers['/api/auth/refresh'](status, body)
  expect(await refresh).toBe(true)
  expect(stored()).toEqual(NEW)
})

it('a late answer does not sign in again who has signed out', async () => {
  const refresh = auth.refreshAccessToken()
  await vi.waitFor(() => expect(calls).toHaveLength(1))
  auth.clearTokens()
  answers['/api/auth/refresh'](200, { success: true, data: NEW })
  expect(await refresh).toBe(false)
  expect(auth.getRefreshToken()).toBeNull()
})

it('keeps the tokens and says why when the password is refused; the next try goes through', async () => {
  const change = auth.changePassword('a', 'b')
  await vi.waitFor(() => expect(calls).toHaveLength(1))
  answers['/api/auth/password'](400, { success: false, error: 'The current password is wrong' })
  await expect(change).rejects.toThrow('current password is wrong')
  expect(stored()).toEqual(OLD)
  const again = auth.changePassword('c', 'b')
  await vi.waitFor(() => expect(calls).toHaveLength(2))
  answers['/api/auth/password'](200, { success: true, data: NEW })
  await again
  expect(stored()).toEqual(NEW)
})

it('refreshes once and tries again when the server says the token has ended', async () => {
  const change = auth.changePassword('a', 'b')
  await vi.waitFor(() => expect(calls).toHaveLength(1))
  answers['/api/auth/password'](401, { success: false, error: 'Invalid or expired token' })
  await vi.waitFor(() => expect(calls).toHaveLength(2))
  answers['/api/auth/refresh'](200, { success: true, data: pair('middle') })
  await vi.waitFor(() => expect(calls).toHaveLength(3))
  answers['/api/auth/password'](200, { success: true, data: NEW })
  await change
  expect(stored()).toEqual(NEW)
})

it('works without AbortSignal.timeout, as on iOS 15', async () => {
  vi.stubGlobal('AbortSignal', undefined)
  const refresh = auth.refreshAccessToken()
  await vi.waitFor(() => expect(calls).toHaveLength(1))
  answers['/api/auth/refresh'](200, { success: true, data: NEW })
  expect(await refresh).toBe(true)
})
