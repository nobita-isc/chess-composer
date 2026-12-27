/** Markup of the lesson player: course contents, notes, and the pages of a video, PDF or puzzle. */

import { contentType, CONTENT_TYPES } from './lesson-content-types.js'
import { boardFrame, positionBoard } from '../shared/position-board.js'
import { safeMarkdown } from '../shared/safe-markdown.js'
import { icon } from '../shared/ui-icons.js'
import { button, emptyState, escapeHtml, progressCount, tabs } from '../shared/ui-parts.js'
import { resolveVideoUrl } from '../shared/video-url-resolver.js'

export const hasNotes = (item) => Boolean(item.description?.trim())

/** Several challenges, or the item itself when it holds a single puzzle. */
export function readChallenges(item) {
  try {
    const list = typeof item.puzzle_challenges === 'string' ? JSON.parse(item.puzzle_challenges) : item.puzzle_challenges
    if (Array.isArray(list) && list.length) return list
  } catch { /* a single puzzle */ }
  return [item]
}

function contentsHtml(lessons, items, current) {
  return lessons.map((lesson, n) => `<div class="ct-lesson-group"><div class="ct-lesson-name">${n + 1}. ${escapeHtml(lesson.title)}</div>${(lesson.content || []).map((item) => {
    const index = items.indexOf(item)
    return `<button type="button" class="ct-lesson-item" data-go="${index}"${index === current ? ' aria-current="true"' : ''}><span class="ct-lesson-check"${item.completed ? ' data-done role="img" aria-label="Done"' : ''}>${item.completed ? icon('check', 14) : ''}</span><span>${escapeHtml(item.title)}</span><span class="ct-lesson-kind">${icon(contentType(item), 18)}</span></button>`
  }).join('')}</div>`).join('')
}

function notesListHtml(items) {
  const list = items.map((item, i) => (hasNotes(item)
    ? `<button type="button" class="ct-lesson-item" data-go="${i}"><span>${escapeHtml(item.title)}<span class="ct-lesson-preview">${escapeHtml(item.description.replace(/[#*_[\]()`>]/g, '').trim().slice(0, 60))}…</span></span></button>` : '')).join('')
  return list ? `<div class="ct-lesson-group">${list}</div>` : '<div class="ct-lesson-name">No notes in this course yet</div>'
}

export function lessonSidebarHtml({ course, items, current, tab }) {
  return `<button type="button" class="ct-lesson-back" data-action="close">${icon('left', 20)}My courses</button>
    <div class="ct-lesson-course"><div class="ct-lesson-course-name">${escapeHtml(course.title)}</div>${progressCount(items.filter((i) => i.completed).length, items.length, 'items done')}</div>
    ${tabs([{ id: 'content', label: 'Content' }, { id: 'notes', label: 'Notes' }], tab, 'Course contents')}
    ${tab === 'notes' ? notesListHtml(items) : contentsHtml(course.lessons || [], items, current)}
    ${items.some(hasNotes) ? `<div class="ct-lesson-download">${button('Download all notes', { icon: 'download', size: 44, block: true, attrs: { 'data-action': 'download-all' } })}</div>` : ''}`
}

const titleHtml = (item) => `<div><div class="ct-eyebrow">${escapeHtml(CONTENT_TYPES[contentType(item)].label)}</div><h1 class="ct-learn-title">${escapeHtml(item.title)}</h1></div>`

function videoHtml(item) {
  const video = resolveVideoUrl(item.video_url || item.file_path || '')
  if (video.kind === 'youtube' && video.embedUrl) {
    return `<div class="ct-lesson-video"><iframe src="${escapeHtml(video.embedUrl)}" title="${escapeHtml(item.title)}" allow="accelerometer;autoplay;clipboard-write;encrypted-media;gyroscope;picture-in-picture" allowfullscreen></iframe></div>`
  }
  return video.playUrl
    ? `<div class="ct-lesson-video"><video src="${escapeHtml(video.playUrl)}" controls></video></div>`
    : emptyState('No video yet', 'Your teacher has not added the video.')
}

function puzzleHtml(item) {
  const challenges = readChallenges(item)
  const fen = challenges[0].puzzle_fen
  const flipped = fen?.split(' ')[1] === 'b'
  return `<div class="ct-lesson-split">
    ${fen ? `<div class="ct-lesson-board">${boardFrame(positionBoard(fen, { flipped, label: `${flipped ? 'Black' : 'White'} to move` }), flipped)}</div>` : ''}
    <div class="ct-quiz">${titleHtml(item)}
      ${item.puzzle_instruction ? `<div class="ct-lesson-lead">${escapeHtml(item.puzzle_instruction)}</div>` : ''}
      ${challenges.length > 1 ? `<div class="ct-lesson-lead">${challenges.length} puzzles</div>` : ''}
      ${button(challenges.length > 1 ? 'Solve the puzzles' : 'Solve the puzzle', { kind: 'primary', size: 44, icon: 'play', attrs: { 'data-action': 'solve' } })}
    </div></div>`
}

/** Page of an item, except a quiz, which lesson-quiz.js draws. */
export function lessonItemHtml(item) {
  if (item.content_type === 'puzzle') return puzzleHtml(item)
  if (item.content_type === 'video') return titleHtml(item) + videoHtml(item)
  if (item.content_type === 'pdf') {
    return titleHtml(item) + (item.file_path
      ? `<iframe class="ct-lesson-pdf" src="${escapeHtml(item.file_path)}" title="${escapeHtml(item.title)}"></iframe>`
      : emptyState('No PDF yet', 'Your teacher has not added the file.'))
  }
  return titleHtml(item)
}

export function notesHtml(item) {
  return hasNotes(item)
    ? `<section class="ct-card ct-lesson-notes"><div class="ct-lesson-notes-head"><h2 class="ct-h2">Notes</h2>${button('Save as PDF', { size: 32, icon: 'download', attrs: { 'data-action': 'download' } })}</div><div class="lp-description">${safeMarkdown(item.description)}</div></section>`
    : ''
}

/** @param {{ item: object, index: number, total: number, readOnly: boolean, blocked: boolean }} state - blocked: the quiz is not passed yet */
export function lessonFooterHtml({ item, index, total, readOnly, blocked }) {
  const last = index === total - 1
  const label = readOnly || item.completed || blocked ? (last && !blocked ? 'Finish' : 'Next') : last ? 'Complete and finish' : 'Complete and continue'
  return `<div class="ct-lesson-xp"><span>${icon('star', 18)}${Number(item.xp_reward) || 10} XP</span><span>Item ${index + 1} of ${total}</span>${item.completed && !readOnly ? button('Reset progress', { size: 32, kind: 'quiet', attrs: { 'data-action': 'reset' } }) : ''}</div>
    <div class="ct-lesson-nav">${button('Previous', { icon: 'left', size: 44, attrs: { 'data-action': 'prev', disabled: index === 0 } })}${button(label, { iconEnd: 'right', size: 44, kind: blocked ? 'secondary' : 'primary', attrs: { 'data-action': 'next', disabled: blocked } })}</div>`
}
