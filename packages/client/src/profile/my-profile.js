/** my-profile.js - The own profile: loaded once, shared by the app frame and the profile page. */

let profile = null
let loading = null
const listeners = new Set()

/** @returns {object|null} null until it has loaded */
export const myProfile = () => profile

export function setMyProfile(next) {
  profile = next
  listeners.forEach((listener) => listener(profile))
}

/** @returns {Promise<object>} @throws when it cannot be loaded; the next call tries again */
export function loadMyProfile(apiClient) {
  if (profile) return Promise.resolve(profile)
  loading ??= apiClient.getProfile()
    .then((data) => { setMyProfile(data); return data })
    .finally(() => { loading = null })
  return loading
}

/** After the account was changed somewhere else, for example under Users. */
export async function reloadMyProfile(apiClient) {
  setMyProfile(await apiClient.getProfile())
}

/** @returns {() => void} stops listening */
export function onMyProfile(listener) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}
