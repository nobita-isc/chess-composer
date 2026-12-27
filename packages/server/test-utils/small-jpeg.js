/** The smallest thing that says it is a JPEG of this size; no program can show it. @returns {string} data URL */
export function jpegOf(width, height, extraBytes = 0) {
  const frame = Buffer.from([0xff, 0xc0, 0, 11, 8, height >> 8, height & 255, width >> 8, width & 255, 1, 1, 0x11, 0])
  return `data:image/jpeg;base64,${Buffer.concat([Buffer.from([0xff, 0xd8]), frame, Buffer.alloc(extraBytes, 1), Buffer.from([0xff, 0xd9])]).toString('base64')}`
}
