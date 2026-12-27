/** What people change about themselves: display name and photo. */

const MAX_NAME = 50
export const AVATAR_PIXELS = 256
const MAX_AVATAR_BYTES = 64 * 1024
const JPEG = /^data:image\/jpeg;base64,([A-Za-z0-9+/]+={0,2})$/

/** Size of the picture, from its frame header. @returns {{ width: number, height: number }|null} null: no JPEG */
export function jpegSize(bytes) {
  if (bytes.length < 4 || bytes.readUInt16BE(0) !== 0xffd8) return null
  let at = 2
  while (at + 9 <= bytes.length) {
    if (bytes[at] !== 0xff) return null
    const marker = bytes[at + 1]
    const isFrame = marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)
    if (isFrame) return { height: bytes.readUInt16BE(at + 5), width: bytes.readUInt16BE(at + 7) }
    const length = bytes.readUInt16BE(at + 2)
    if (length < 2 || marker === 0xda) return null // the picture itself begins without a frame header
    at += 2 + length
  }
  return null
}

/** @returns {{ value: string|null }|{ error: string }} null removes the name */
export function checkDisplayName(name) {
  if (name !== null && typeof name !== 'string') return { error: 'The display name must be a text' }
  const value = (name ?? '').trim()
  if ([...value].length > MAX_NAME) return { error: `The display name can have at most ${MAX_NAME} characters` }
  if (/[\p{Cc}\p{Cf}\p{Co}\p{Cs}]/u.test(value.replaceAll('\u200d', ''))) return { error: 'The display name contains a character that is not allowed' } // emoji may be joined
  if (value && !/[^\s\u2800\p{Default_Ignorable_Code_Point}]/u.test(value)) return { error: 'The display name needs a character that can be seen' }
  return { value: value || null }
}

/** Only small JPEGs, as the page makes them: they are shown to admins, in lists. @returns {{ value: string }|{ error: string }} */
export function checkAvatar(image) {
  const data = typeof image === 'string' && image.length < MAX_AVATAR_BYTES * 2 ? JPEG.exec(image)?.[1] : null
  const bytes = data ? Buffer.from(data, 'base64') : null
  if (!bytes || bytes.length > MAX_AVATAR_BYTES || bytes.toString('base64') !== data) return { error: `The photo must be a JPEG of at most ${MAX_AVATAR_BYTES / 1024} KB` }
  const size = jpegSize(bytes)
  if (size?.width !== AVATAR_PIXELS || size.height !== AVATAR_PIXELS) return { error: `The photo must be ${AVATAR_PIXELS} x ${AVATAR_PIXELS} pixels` }
  return { value: image }
}
