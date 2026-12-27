/** Left pane of the course editor: all courses. */

import { listItem, paneHtml } from './course-pane-parts.js'
import { SKILL_LEVEL_LABELS } from '../exercises/skill-levels.js'
import { emptyState } from '../shared/ui-parts.js'

const lessons = (n) => `${n} lesson${n === 1 ? '' : 's'}`

export function courseListHtml(courses, selectedId) {
  return paneHtml('Courses', '', courses.length
    ? courses.map((c) => listItem({
        id: c.id, title: c.title, selected: c.id === selectedId,
        note: [lessons(Number(c.lesson_count) || 0), SKILL_LEVEL_LABELS[c.skill_level]].filter(Boolean).join(', ')
      })).join('')
    : emptyState('No courses yet', 'Create the first one.'))
}
