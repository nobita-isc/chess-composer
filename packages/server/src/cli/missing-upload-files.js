/** Finds files that rows name but the uploads folder does not hold. */

import fs from 'fs'
import path from 'path'
import { hasTable } from './orphan-filter.js'

const FILE_COLUMNS = [
  { table: 'lesson_content', column: 'file_path', folder: 'courses' },
  { table: 'videos', column: 'file_path', folder: 'videos' },
  { table: 'student_exercises', column: 'answer_pdf_path', folder: '' }
]

/**
 * @param {import('better-sqlite3').Database} source
 * @param {string} uploadsDir
 * @returns {string[]} paths relative to the uploads folder
 */
export function missingUploadFiles(source, uploadsDir) {
  return FILE_COLUMNS.filter(({ table }) => hasTable(source, table)).flatMap(({ table, column, folder }) =>
    source.prepare(`SELECT DISTINCT ${column} AS file FROM ${table} WHERE ${column} IS NOT NULL AND ${column} <> ''`).all()
      .map(({ file }) => file.startsWith('/uploads/') ? file.slice('/uploads/'.length) : path.join(folder, path.basename(file)))
  ).filter((file) => !fs.existsSync(path.join(uploadsDir, file)))
}
