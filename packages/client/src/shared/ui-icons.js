/**
 * ui-icons.js
 * One icon set for the whole app. Icons are decorative: the control around them carries the name.
 */

const PATHS = {
  bolt: '<path d="M13 2 4 14h7l-1 8 9-12h-7z"/>',
  book: '<path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20V2H6.5A2.5 2.5 0 0 0 4 4.5v15A2.5 2.5 0 0 0 6.5 22H20v-5"/>',
  course: '<path d="M2 9l10-5 10 5-10 5z"/><path d="M6 11v5c3 3 9 3 12 0v-5"/>',
  flag: '<path d="M5 22V4h13l-3 4 3 4H5"/>',
  users: '<circle cx="9" cy="8" r="4"/><path d="M2 21c0-4 3-6 7-6s7 2 7 6"/><path d="M16 4a4 4 0 0 1 0 8M19 15c2 1 3 3 3 6"/>',
  video: '<rect x="2" y="5" width="14" height="14" rx="2"/><path d="m16 10 6-3v10l-6-3"/>',
  chart: '<path d="M3 17l6-6 4 4 8-9"/><path d="M15 6h6v6"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  check: '<path d="m5 12 5 5L20 7"/>',
  close: '<path d="M6 6l12 12M18 6 6 18"/>',
  left: '<path d="m15 5-7 7 7 7"/>',
  right: '<path d="m9 5 7 7-7 7"/>',
  first: '<path d="m18 5-7 7 7 7M6 5v14"/>',
  last: '<path d="m6 5 7 7-7 7M18 5v14"/>',
  chevronDown: '<path d="m5 9 7 7 7-7"/>',
  pdf: '<path d="M6 2h8l5 5v15H6z"/><path d="M14 2v5h5M9 13h7M9 17h7"/>',
  quiz: '<circle cx="12" cy="12" r="10"/><path d="M9 9a3 3 0 1 1 4 3c-1 .5-1 1-1 2M12 17.5v.1"/>',
  puzzle: '<circle cx="12" cy="6" r="3"/><path d="M9.5 9h5M10.5 9c0 4-1 6-3 9h9c-2-3-3-5-3-9M6 21h12"/>',
  edit: '<path d="M4 20h4L20 8l-4-4L4 16z"/>',
  trash: '<path d="M4 6h16M9 6V3h6v3M6 6l1 15h10l1-15"/>',
  flip: '<path d="M7 3v16l-4-4M17 21V5l4 4"/>',
  refresh: '<path d="M20 11a8 8 0 1 0-2 6"/><path d="M20 4v7h-7"/>',
  bulb: '<path d="M9 18h6M10 22h4M8 14a6 6 0 1 1 8 0c-1 1-1 2-1 4H9c0-2 0-3-1-4z"/>',
  eye: '<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  logout: '<path d="M9 3H4v18h5M15 7l5 5-5 5M20 12H9"/>',
  download: '<path d="M12 3v12M7 11l5 5 5-5M4 21h16"/>',
  grip: '<path d="M9 5v.1M15 5v.1M9 12v.1M15 12v.1M9 19v.1M15 19v.1"/>',
  alert: '<path d="M12 3 2 21h20z"/><path d="M12 10v5M12 18v.1"/>',
  print: '<path d="M6 9V3h12v6M6 18H3V9h18v9h-3M6 14h12v7H6z"/>',
  play: '<path d="M7 4v16l13-8z"/>',
  star: '<path d="m12 3 3 6 6 1-4.500 4.500 1 6.500-5.500-3-5.500 3 1-6.500L3 10l6-1z"/>',
  more: '<path d="M12 5v.1M12 12v.1M12 19v.1"/>',
  link: '<path d="M18 13v7H4V6h7M15 3h6v6M10 14 21 3"/>',
  external: '<path d="M14 4h6v6M20 4l-9 9M18 14v6H4V6h6"/>',
  copy: '<path d="M9 9h12v12H9z"/><path d="M5 15H3V3h12v2"/>',
  eyeOff: '<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><path d="M4 4l16 16"/>',
  folder: '<path d="M3 5h6l2 3h10v11H3z"/>',
  upload: '<path d="M12 16V4M7 8l5-5 5 5M4 21h16"/>'
}

export const ICON_NAMES = Object.keys(PATHS)

/**
 * @param {string} name - key of PATHS
 * @param {number} [size]
 * @returns {string} SVG markup
 */
export function icon(name, size = 18) {
  const path = PATHS[name]
  if (!path) throw new Error(`Unknown icon: ${name}`)
  return `<svg class="ct-icon" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${path}</svg>`
}

/** Product mark. */
export function crownMark(size = 28) {
  return `<svg class="ct-icon ct-crown" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><path d="M3 7l4.5 4L12 4l4.5 7L21 7l-2 10H5z"/><path d="M5 21h14"/></svg>`
}
