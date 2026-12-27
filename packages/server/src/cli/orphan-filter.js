/**
 * Leaves out rows whose parent row is gone. SQLite can hold such rows from times without foreign key
 * checks; Postgres refuses them. A row under a left-out row is left out too.
 */

const quoted = (name) => `"${name.replaceAll('"', '""')}"`

/**
 * @param {import('better-sqlite3').Database} source
 * @param {string} table
 * @param {string} [alias] - how the condition names the table
 * @returns {string} SQL condition that holds for rows that can be copied
 */
export function copyableRows(source, table, alias = 't0') {
  const links = source.pragma(`foreign_key_list(${quoted(table)})`)
  if (links.length === 0) return '1'
  return links.map(({ from, table: parent, to }, index) => {
    const column = `${alias}.${quoted(from)}`
    if (parent === table) throw new Error(`Table "${table}" refers to itself: the copy tool does not support this`)
    const parentAlias = `${alias}_${index}`
    return `(${column} IS NULL OR EXISTS (SELECT 1 FROM ${quoted(parent)} ${parentAlias}
      WHERE ${parentAlias}.${quoted(to ?? 'id')} = ${column} AND ${copyableRows(source, parent, parentAlias)}))`
  }).join(' AND ')
}

/** @returns {{ total: number, orphans: number }} zero for a table the source does not have */
export function countSourceRows(source, table) {
  if (!hasTable(source, table)) return { total: 0, orphans: 0 }
  const total = source.prepare(`SELECT COUNT(*) AS n FROM ${quoted(table)}`).get().n
  const condition = copyableRows(source, table)
  if (condition === '1') return { total, orphans: 0 }
  const kept = source.prepare(`SELECT COUNT(*) AS n FROM ${quoted(table)} t0 WHERE ${condition}`).get().n
  return { total, orphans: total - kept }
}

export function hasTable(source, table) {
  return Boolean(source.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(table))
}
