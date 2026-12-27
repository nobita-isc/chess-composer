/** avatar-image.js - Makes a small square photo of any picture. The place where it was taken is not kept. */

const PIXELS = 256
const MAX_FILE_MB = 15
const MAX_LENGTH = 64 * 1024 // as data URL; the server allows as many bytes
export const PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp']

/** The middle square of a picture. */
export function middleSquare(width, height) {
  const side = Math.min(width, height)
  return { x: (width - side) / 2, y: (height - side) / 2, side }
}

/**
 * @param {File} file
 * @returns {Promise<string>} JPEG as data URL
 * @throws {Error} with a message for the person
 */
export async function makeAvatar(file) {
  if (!PHOTO_TYPES.includes(file.type)) throw new Error('Choose a JPEG, PNG or WebP picture')
  if (file.size > MAX_FILE_MB * 1024 * 1024) throw new Error(`The picture is larger than ${MAX_FILE_MB} MB`)
  const picture = await createImageBitmap(file).catch(() => { throw new Error('This picture cannot be read. Try another one') })
  try {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = PIXELS
    const context = canvas.getContext('2d')
    context.fillStyle = '#ffffff' // JPEG has no transparent parts
    context.fillRect(0, 0, PIXELS, PIXELS)
    context.imageSmoothingQuality = 'high'
    const { x, y, side } = middleSquare(picture.width, picture.height)
    context.drawImage(picture, x, y, side, side, 0, 0, PIXELS, PIXELS)
    for (const quality of [0.85, 0.7, 0.5]) {
      const image = canvas.toDataURL('image/jpeg', quality)
      if (image.length <= MAX_LENGTH) return image
    }
    throw new Error('This picture cannot be made small enough. Try another one')
  } finally {
    picture.close()
  }
}
