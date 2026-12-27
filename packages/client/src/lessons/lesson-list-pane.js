/** Middle pane of the course editor: lessons of the selected course. */

import { listItem, paneHtml } from './course-pane-parts.js'
import { button, emptyState } from '../shared/ui-parts.js'

const items = (n) => `${n} item${n === 1 ? '' : 's'}`

export function lessonListHtml(course, selectedId) {
  if (!course) return paneHtml('Lessons', '', emptyState('No course selected', 'Choose a course to see its lessons.'))
  const add = button('', { icon: 'plus', kind: 'quiet', name: 'Add lesson', attrs: { 'data-action': 'add-lesson' } })
  return paneHtml('Lessons', add, course.lessons?.length
    ? course.lessons.map((l, i) => listItem({ id: l.id, title: l.title, number: i + 1, selected: l.id === selectedId, note: items(Number(l.content_count) || 0) })).join('')
    : emptyState('No lessons yet', 'Add the first one.'))
}
