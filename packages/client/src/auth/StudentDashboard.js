/**
 * StudentDashboard.js
 * The student's app frame: sidebar on a wide screen, header and tab bar on a phone. The pages
 * themselves live in src/student, src/lessons and src/analysis.
 */

import { authManager } from './AuthManager.js'
import { renderAnalysisPage } from '../analysis/analysis-page.js'
import { bindFrame, phoneHeadHtml, phoneTabsHtml, showMyProfile, sidebarHtml, STUDENT_NAV } from '../core/app-frame.js'
import { renderStudentCourses } from '../lessons/student-courses-page.js'
import { myProfile } from '../profile/my-profile.js'
import { renderProfilePage } from '../profile/profile-page.js'
import { errorState, loadingState } from '../shared/ui-parts.js'
import { renderExercisesPage } from '../student/exercises-page.js'
import { renderPerformancePage } from '../student/performance-page.js'

const PAGES = {
  exercises: { title: 'My exercises', subtitle: (name) => `Hi, ${name}`, render: renderExercisesPage },
  courses: { title: 'My courses', subtitle: () => 'Continue your learning journey', render: renderStudentCourses },
  performance: { title: 'Performance', subtitle: () => 'Track your progress over time', render: renderPerformancePage },
  analysis: { title: 'Game analysis', subtitle: () => 'Review your games move by move', render: renderAnalysisPage },
  profile: { title: 'My profile', subtitle: () => 'Your photo, name and password', render: (content, apiClient) => renderProfilePage(content, apiClient, authManager) }
}

/** @returns {() => void} cleanup */
export function renderStudentDashboard(container, apiClient, { initialTab = 'exercises' } = {}) {
  const user = authManager.getCurrentUser()
  const page = PAGES[initialTab] || PAGES.exercises
  container.innerHTML = `
    <div class="ct-app ct-app--student">
      <aside class="ct-sidebar">${sidebarHtml({ items: STUDENT_NAV, active: initialTab, username: user.username, roleLabel: 'Student' })}</aside>
      ${phoneHeadHtml(page.title, page.subtitle(myProfile()?.display_name || user.username), user.username, initialTab)}
      <div class="ct-main"><main class="ct-page" id="dashboard-content">${loadingState()}</main></div>
      ${phoneTabsHtml(STUDENT_NAV, initialTab)}
    </div>`
  bindFrame(container, STUDENT_NAV, {
    onNavigate: (path) => { window.location.hash = path },
    onLogout: () => authManager.logout()
  })
  const stopProfile = showMyProfile(container, apiClient)

  const content = container.querySelector('#dashboard-content')
  const context = {
    studentId: user.student_id,
    setPhoneSubtitle: (text) => { container.querySelector('[data-phone-subtitle]').textContent = text }
  }
  let closed = false
  let cleanup = null
  Promise.resolve()
    .then(() => (closed ? null : page.render(content, apiClient, context)))
    .then((result) => {
      if (typeof result !== 'function') return
      if (closed) result()
      else cleanup = result
    })
    .catch((error) => { if (!closed) content.innerHTML = errorState(error.message) })

  return () => {
    closed = true
    stopProfile()
    cleanup?.()
    container.innerHTML = ''
  }
}
