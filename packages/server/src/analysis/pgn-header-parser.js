/**
 * pgn-header-parser.js
 * Splits a (possibly multi-game) PGN text into individual games and extracts header metadata.
 * Uses chess.js to validate each game and read its Seven Tag Roster.
 */

import { Chess } from 'chess.js'

/**
 * Split a PGN containing one or more games into an array of single-game PGN strings.
 * A new game begins at an `[Event ...]` tag that follows previous movetext.
 * @param {string} text
 * @returns {string[]}
 */
export function splitGames(text) {
  if (!text || typeof text !== 'string') return []
  const lines = text.replace(/\r\n/g, '\n').split('\n')
  const games = []
  let current = []
  let seenMoves = false

  for (const line of lines) {
    const isTag = /^\s*\[/.test(line)
    if (/^\s*\[Event[\s"]/.test(line) && seenMoves) {
      games.push(current.join('\n').trim())
      current = []
      seenMoves = false
    }
    if (/\S/.test(line) && !isTag) seenMoves = true
    current.push(line)
  }
  if (current.join('').trim()) games.push(current.join('\n').trim())
  return games.filter((g) => g.trim().length > 0)
}

/**
 * Validate a single-game PGN and extract metadata.
 * @param {string} pgn
 * @returns {{ title, white, black, result, eco, pgn }|null} null if invalid / no moves
 */
export function parseGame(pgn) {
  const chess = new Chess()
  try {
    chess.loadPgn(pgn)
  } catch {
    return null
  }
  if (chess.history().length === 0) return null

  const h = (typeof chess.header === 'function' ? chess.header() : {}) || {}
  const white = h.White || '?'
  const black = h.Black || '?'
  return {
    title: `${white} vs ${black}`,
    white,
    black,
    result: h.Result || '*',
    eco: h.ECO || '',
    pgn: pgn.trim()
  }
}

/**
 * Split + parse a PGN blob into valid games.
 * Games are sliced to `maxGames` BEFORE chess.js validation to bound parsing work.
 * @param {string} text
 * @param {number} [maxGames=Infinity]
 * @returns {Array<object>} parsed games (invalid ones dropped)
 */
export function parsePgnText(text, maxGames = Infinity) {
  return splitGames(text)
    .slice(0, maxGames)
    .map(parseGame)
    .filter(Boolean)
}
