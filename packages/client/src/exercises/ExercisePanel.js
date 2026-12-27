/**
 * ExercisePanel.js
 * Exercise management page: weekly exercises, students, performance.
 */

import { showCreateExerciseDialog } from './CreateExerciseDialog.js'
import { renderPerformanceTab } from './performance-tab.js'
import { renderStudentsTab } from './students-tab.js'
import { renderWeeklyExercisesTab } from './weekly-exercises-tab.js'
import { showToast } from '../shared/toast.js'
import { button, loadingState, pageHead, setActiveTab, tabs } from '../shared/ui-parts.js'

const TABS = [
  { id: 'exercises', label: 'Weekly exercises', render: renderWeeklyExercisesTab },
  { id: 'students', label: 'Students', render: renderStudentsTab },
  { id: 'performance', label: 'Performance', render: renderPerformanceTab }
]

/**
 * Render the exercise page inside a container.
 * @param {HTMLElement} container
 * @param {ApiClient} apiClient
 * @param {Function} getCurrentPuzzles - puzzles from the Generate screen, offered for a new exercise
 * @returns {Function} cleanup function to call when navigating away
 */
export function renderExercisePage(container, apiClient, getCurrentPuzzles, onPuzzlesUpdated = () => {}) {
  let active = TABS[0]
  const openDialogs = new Set()
  let left = false

  container.innerHTML = `
    ${pageHead('Exercise management', 'Create and manage weekly chess exercises', button('Create exercise', { kind: 'primary', icon: 'plus', attrs: { id: 'page-create-btn' } }))}
    ${tabs(TABS, active.id)}
    <div class="ct-stack ct-stack--24" id="tab-content"></div>
  `
  const tabsEl = container.querySelector('.ct-tabs')

  const render = () => {
    if (left) return
    // A new element per render: a slow answer for the previous tab then lands nowhere.
    const content = container.querySelector('#tab-content')
    const fresh = content.cloneNode(false)
    fresh.innerHTML = loadingState()
    content.replaceWith(fresh)
    active.render(fresh, apiClient, { refresh: render, openDialogs })
  }

  tabsEl.addEventListener('click', (e) => {
    const id = e.target.closest('[data-tab]')?.dataset.tab
    if (!id) return
    active = TABS.find((t) => t.id === id)
    setActiveTab(tabsEl, id)
    render()
  })

  container.querySelector('#page-create-btn').addEventListener('click', async () => {
    const result = await showCreateExerciseDialog(apiClient, getCurrentPuzzles() || [], onPuzzlesUpdated)
    if (result) {
      showToast('Exercise created')
      render()
    }
  })

  render()

  return () => {
    left = true
    ;[...openDialogs].forEach((d) => d.close())
    document.body.style.overflow = ''
  }
}
