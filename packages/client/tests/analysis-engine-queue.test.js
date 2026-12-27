/** One engine serves the open review and "Analyze all": searches wait for each other. */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createPositionEvaluator } from '../src/analysis/position-evaluator.js'
import { StockfishEngine } from '../src/analysis/stockfish-engine.js'

const FEN = '8/8/8/8/8/8/8/K1k5 w - - 0 1'
function fakeEngine() {
  const engine = new StockfishEngine()
  const sent = []
  engine.worker = { postMessage: (cmd) => sent.push(cmd), terminate() {} }
  return { engine, searches: () => sent.filter((c) => c.startsWith('go')).length, sent, say: (...lines) => lines.forEach((l) => engine._onLine?.(l)) }
}
const settle = () => vi.advanceTimersByTimeAsync(0)
afterEach(() => vi.useRealTimers())

describe('the engine', () => {
  it('starts the next search when the one before it has ended', async () => {
    vi.useFakeTimers()
    const { engine, searches, say } = fakeEngine()
    const results = [engine.analyze(FEN), engine.analyze(FEN)]
    await settle()
    expect(searches()).toBe(1)
    say('info depth 5 score cp 10 pv a1a2', 'bestmove a1a2')
    await settle()
    expect(searches()).toBe(2)
    say('info depth 5 score cp 99 pv a1b1', 'bestmove a1b1')
    expect((await Promise.all(results)).map((r) => r.evalCp)).toEqual([10, 99])
  })

  it('does not take the late answer of a stopped search for the next one', async () => {
    vi.useFakeTimers()
    const { engine, searches, sent, say } = fakeEngine()
    const slow = engine.analyze(FEN).catch((e) => e.message)
    const next = engine.analyze(FEN)
    await vi.advanceTimersByTimeAsync(60000)
    expect(await slow).toBe('analyze timeout')
    expect([sent.at(-1), searches()]).toEqual(['stop', 1])
    say('bestmove a1a2')
    await settle()
    say('info depth 5 score cp 99 pv a1b1', 'bestmove a1b1')
    expect((await next).evalCp).toBe(99)
  })
})

describe('an engine that stops answering', () => {
  it('is given up a while after it was told to stop, so nothing waits forever', async () => {
    vi.useFakeTimers()
    const { engine } = fakeEngine()
    engine.isReady = true
    const all = [engine.analyze(FEN), engine.analyze(FEN)].map((p) => p.catch((e) => e.message))
    await vi.advanceTimersByTimeAsync(65000)
    expect(await Promise.all(all)).toEqual(['analyze timeout', 'engine not initialized'])
    expect(engine.isReady).toBe(false)
  })

  it('fails at once when it crashes', async () => {
    const { engine } = fakeEngine()
    const search = engine.analyze(FEN).catch((e) => e.message)
    await Promise.resolve()
    await Promise.resolve()
    engine._crash('out of memory')
    expect([await search, engine.isReady]).toEqual(['out of memory', false])
  })
})

describe('the evaluator of a review', () => {
  it('searches a position once, tries again after a failure, and drops waiting requests on close', async () => {
    const analyze = vi.fn(async (fen) => fen)
    analyze.mockRejectedValueOnce(new Error('no'))
    const evaluator = createPositionEvaluator({ getEngine: async () => ({ analyze }), depth: 14 })
    await expect(evaluator.evaluate('a')).rejects.toThrow('no')
    expect(await Promise.all([evaluator.evaluate('a'), evaluator.evaluate('a'), evaluator.evaluate('b')])).toEqual(['a', 'a', 'b'])
    expect(analyze).toHaveBeenCalledTimes(3)
    const waiting = evaluator.evaluate('c')
    evaluator.close()
    await expect(waiting).rejects.toThrow('closed')
    expect(analyze).toHaveBeenCalledTimes(3)
  })
})
