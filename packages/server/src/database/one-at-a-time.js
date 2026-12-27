/** SQLite has one connection, and a transaction on it must end before the next one begins. */

/** @returns {(work: () => Promise<any>) => Promise<any>} runs each work after the earlier ones have ended, also when they failed */
export function oneAtATime() {
  let last = Promise.resolve()
  return (work) => {
    const result = last.then(work)
    last = result.catch(() => {})
    return result
  }
}
