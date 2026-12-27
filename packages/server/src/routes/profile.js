/**
 * The own profile, for every role. The account is the one of the token, never one of the request.
 * GET /api/profile
 * PUT /api/profile - { display_name }
 * PUT /api/profile/avatar - { image }, a JPEG as data URL
 * DELETE /api/profile/avatar
 * The password: PUT /api/auth/password
 */

import { Hono } from 'hono'
import { checkAvatar, checkDisplayName } from '../users/profile.js'
import { userRepository } from '../users/UserRepository.js'

const profile = new Hono()

async function answer(c) {
  const data = await userRepository.findProfile(c.get('user').id)
  return data ? c.json({ success: true, data }) : c.json({ success: false, error: 'User not found' }, 404)
}

/** @param {(input: any) => { value: any }|{ error: string }} check @param {(id: string, value: any) => Promise<void>} save */
const change = (field, check, save) => async (c) => {
  const body = await c.req.json().catch(() => null)
  if (body?.[field] === undefined) return c.json({ success: false, error: `${field} is required` }, 400)
  const { value, error } = check(body[field])
  if (error) return c.json({ success: false, error }, 400)
  await save(c.get('user').id, value)
  return answer(c)
}

profile.get('/', answer)
profile.put('/', change('display_name', checkDisplayName, (id, name) => userRepository.setDisplayName(id, name)))
profile.put('/avatar', change('image', checkAvatar, (id, image) => userRepository.setAvatar(id, image)))
profile.delete('/avatar', async (c) => {
  await userRepository.setAvatar(c.get('user').id, null)
  return answer(c)
})

export default profile
