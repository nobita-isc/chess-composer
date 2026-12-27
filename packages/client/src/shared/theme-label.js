/** Theme names as the screens show them: sentence case. Stored names stay as they are. */
export function themeLabel(name) {
  const text = String(name || '').trim()
  if (/^back rank mate$/i.test(text)) return 'Back-rank mate'
  return text.charAt(0) + text.slice(1).toLowerCase()
}
