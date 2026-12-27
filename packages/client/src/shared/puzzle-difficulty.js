/** Difficulty label for a puzzle rating. */
export function getDifficultyInfo(rating) {
  if (rating >= 2000) return { label: 'Advanced', cls: 'badge-advanced' }
  if (rating >= 1500) return { label: 'Intermediate', cls: 'badge-intermediate' }
  return { label: 'Beginner', cls: 'badge-beginner' }
}
