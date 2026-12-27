/** Student skill levels and how the screens show them. */

import { badge } from '../shared/ui-parts.js'

export const SKILL_LEVEL_LABELS = { beginner: 'Beginner', intermediate: 'Intermediate', advanced: 'Advanced' }

export const skillBadge = (level) => badge(SKILL_LEVEL_LABELS[level] || level || 'Not set')
