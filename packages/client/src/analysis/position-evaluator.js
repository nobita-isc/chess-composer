/**
 * position-evaluator.js
 * Engine results for the positions a review asks for, each searched once. The engine is shared with
 * "Analyze all", so closing only drops the waiting requests: it never stops a running search.
 */

/** @param {{ getEngine: () => Promise<{ analyze: Function }>, depth: number }} opts */
export function createPositionEvaluator({ getEngine, depth }) {
  const results = new Map() // fen -> promise
  let last = Promise.resolve()
  let closed = false

  return {
    /** @returns {Promise<object>} the engine result; rejects when it failed or the review was closed */
    evaluate(fen) {
      if (results.has(fen)) return results.get(fen)
      const result = last.then(async () => {
        const engine = await getEngine()
        if (closed) throw new Error('closed')
        return engine.analyze(fen, { depth, multipv: 2 })
      })
      last = result.catch(() => { results.delete(fen) }) // a later visit tries again
      results.set(fen, result)
      return result
    },
    close() { closed = true }
  }
}
