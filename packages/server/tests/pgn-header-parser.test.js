/**
 * Tests for analysis/pgn-header-parser.js — multi-game split + header extraction.
 */

import { describe, it, expect } from 'vitest'
import { splitGames, parseGame, parsePgnText } from '../src/analysis/pgn-header-parser.js'

const TWO_GAMES = `[Event "G1"]
[White "Alice"]
[Black "Bob"]
[Result "1-0"]

1. e4 e5 2. Qh5 Nc6 3. Bc4 Nf6 4. Qxf7# 1-0

[Event "G2"]
[White "Carol"]
[Black "Dave"]
[Result "0-1"]

1. d4 d5 2. c4 e6 0-1`

describe('splitGames', () => {
  it('splits a multi-game PGN into individual games', () => {
    expect(splitGames(TWO_GAMES)).toHaveLength(2)
  })

  it('returns a single entry for one game', () => {
    expect(splitGames('[Event "x"]\n\n1. e4 e5 *')).toHaveLength(1)
  })

  it('returns empty for blank input', () => {
    expect(splitGames('')).toHaveLength(0)
  })
})

describe('parseGame', () => {
  it('extracts header metadata', () => {
    const g = parseGame(splitGames(TWO_GAMES)[0])
    expect(g).toMatchObject({ white: 'Alice', black: 'Bob', result: '1-0', title: 'Alice vs Bob' })
  })

  it('rejects invalid / move-less PGN', () => {
    expect(parseGame('not a pgn')).toBeNull()
    expect(parseGame('[Event "empty"]\n\n*')).toBeNull()
  })
})

describe('parsePgnText', () => {
  it('parses all valid games and drops invalid ones', () => {
    const games = parsePgnText(TWO_GAMES)
    expect(games).toHaveLength(2)
    expect(games[1].result).toBe('0-1')
  })
})
