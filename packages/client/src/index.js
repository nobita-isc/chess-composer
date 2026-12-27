/**
 * Chess Trainer Composer - Bootstrap Entry Point
 *
 * Initializes auth, determines user role, sets up hash-based routing.
 */

import { apiClient } from './api/ApiClient.js'
import { renderAdminPage } from './reports/AdminPanel.js'
import { renderExercisePage } from './exercises/ExercisePanel.js'
import { authManager } from './auth/AuthManager.js'
import { renderLoginView } from './auth/LoginView.js'
import { renderStudentDashboard } from './auth/StudentDashboard.js'
import { renderUsersPage } from './auth/UserManagementPanel.js'
import { renderCoursesPage } from './lessons/CourseManagementPage.js'
import { renderProfilePage } from './profile/profile-page.js'
import { renderVideoManagerPage } from './lessons/video-manager-page.js'
import { renderAnalysisPage } from './analysis/analysis-page.js'
import { HashRouter } from './core/HashRouter.js'
import {
  createAdminRoutes,
  createStudentRoutes,
  createLoginRoutes,
  ADMIN_DEFAULT_PATH,
  STUDENT_DEFAULT_PATH,
  LOGIN_PATH
} from './core/routeConfig.js'
import { ADMIN_NAV, bindFrame, setCurrentRoute, showMyProfile, sidebarHtml } from './core/app-frame.js'
import { ChessQuizComposer } from './views/GenerateView.js'
import { initSyncManager } from './shared/sync-manager.js'

document.addEventListener('DOMContentLoaded', async () => {
  apiClient.setAuthManager(authManager)

  // Initialize offline sync manager
  initSyncManager({
    isSignedIn: () => authManager.isAuthenticated(),
    send: ({ url, method, body }) => apiClient.request(url.replace(apiClient.baseUrl, ''), { method, body: JSON.stringify(body) })
  })

  // Unauthenticated: show login
  if (!authManager.isAuthenticated()) {
    const loginRoutes = createLoginRoutes({
      renderLogin: (container) => {
        return renderLoginView(container, () => {
          window.location.hash = ''
          window.location.reload()
        })
      }
    })

    const app = document.getElementById('app')
    app.className = ''
    app.innerHTML = '<div id="login-root"></div>'

    const router = new HashRouter({
      routes: loginRoutes,
      onNavigate: ({ route }) => {
        const container = document.getElementById('login-root')
        if (container) route.render(container)
      },
      defaultPath: LOGIN_PATH
    })
    router.start()
    return
  }

  const user = authManager.getCurrentUser()

  // Student flow
  if (user.role === 'student') {
    document.documentElement.classList.add('role-student')
    const app = document.getElementById('app')
    app.className = ''
    app.innerHTML = '<div id="student-root"></div>'

    let currentCleanup = null

    const studentRoutes = createStudentRoutes({
      renderMyExercises: (container) => {
        return renderStudentDashboard(container, apiClient, { initialTab: 'exercises' })
      },
      renderCourses: (container) => {
        return renderStudentDashboard(container, apiClient, { initialTab: 'courses' })
      },
      renderPerformance: (container) => {
        return renderStudentDashboard(container, apiClient, { initialTab: 'performance' })
      },
      renderAnalysis: (container) => {
        return renderStudentDashboard(container, apiClient, { initialTab: 'analysis' })
      },
      renderProfile: (container) => {
        return renderStudentDashboard(container, apiClient, { initialTab: 'profile' })
      }
    })

    const router = new HashRouter({
      routes: studentRoutes,
      onNavigate: ({ route }) => {
        if (currentCleanup && typeof currentCleanup === 'function') {
          try { currentCleanup() } catch { /* cleanup error */ }
        }
        const container = document.getElementById('student-root')
        if (container) {
          container.innerHTML = ''
          currentCleanup = route.render(container) || null
        }
      },
      defaultPath: STUDENT_DEFAULT_PATH
    })
    router.start()
    return
  }

  // Admin flow
  const sidebar = document.getElementById('sidebar')
  sidebar.innerHTML = sidebarHtml({ items: ADMIN_NAV, active: 'generate', username: user.username, roleLabel: 'Administrator' })
  bindFrame(sidebar, ADMIN_NAV, {
    // The hash, not the router: the router does not exist until the theme list has loaded.
    onNavigate: (path) => { window.location.hash = path },
    onLogout: () => authManager.logout()
  })
  showMyProfile(sidebar, apiClient)

  // Initialize puzzle generator
  const app = new ChessQuizComposer()
  await app.initialize()
  window.chessApp = app

  // Set up hash router
  const generateView = document.getElementById('view-generate')
  const viewContainer = document.getElementById('view-container')
  let currentCleanup = null

  const adminRoutes = createAdminRoutes({
    renderGenerate: () => null, // special case: show/hide static DOM
    renderExercises: (container) => {
      return renderExercisePage(
        container,
        apiClient,
        () => app.puzzles,
        (newPuzzles) => { app.puzzles = newPuzzles }
      )
    },
    renderReports: (container) => renderAdminPage(container, apiClient),
    renderCourses: (container) => renderCoursesPage(container, apiClient),
    renderUsers: (container) => renderUsersPage(container, apiClient),
    renderVideos: (container) => renderVideoManagerPage(container),
    renderAnalysis: (container) => renderAnalysisPage(container, apiClient),
    renderProfile: (container) => { renderProfilePage(container, apiClient, authManager) }
  })

  const router = new HashRouter({
    routes: adminRoutes,
    onNavigate: ({ route }) => {
      // Cleanup previous view
      if (currentCleanup && typeof currentCleanup === 'function') {
        try { currentCleanup() } catch { /* cleanup error */ }
        currentCleanup = null
      }

      setCurrentRoute(sidebar, route.name)

      // Generate view: show/hide static DOM element
      if (route.name === 'generate') {
        generateView.style.display = ''
        viewContainer.style.display = 'none'
        return
      }

      // All other views: hide generate, render into container
      generateView.style.display = 'none'
      viewContainer.style.display = ''
      viewContainer.innerHTML = ''
      viewContainer.className = 'ct-page'
      currentCleanup = route.render(viewContainer) || null
      window.scrollTo(0, 0)
    },
    defaultPath: ADMIN_DEFAULT_PATH
  })

  router.start()
})
