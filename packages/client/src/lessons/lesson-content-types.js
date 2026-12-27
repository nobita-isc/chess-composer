/** The kinds of lesson content, in the order the editor offers them. */
export const CONTENT_TYPES = {
  video: { label: 'Video', noun: 'video' },
  pdf: { label: 'PDF', noun: 'PDF' },
  quiz: { label: 'Quiz', noun: 'quiz' },
  puzzle: { label: 'Puzzle', noun: 'puzzle' }
}

export const contentType = (item) => (CONTENT_TYPES[item.content_type] ? item.content_type : 'video')

/** "Video, 10 XP" */
export function contentNote(item) {
  const { label } = CONTENT_TYPES[contentType(item)]
  return item.xp_reward ? `${label}, ${Number(item.xp_reward)} XP` : label
}
