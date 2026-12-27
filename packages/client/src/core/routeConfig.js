/**
 * routeConfig.js
 * Route definitions and guard functions for admin and student roles.
 */

import { authManager } from '../auth/AuthManager.js'

export const ADMIN_DEFAULT_PATH = '/generate'
export const STUDENT_DEFAULT_PATH = '/my-exercises'
export const LOGIN_PATH = '/login'

export function authGuard() {
  return authManager.isAuthenticated() ? true : LOGIN_PATH
}

export function adminGuard() {
  return authManager.isAdmin() ? true : STUDENT_DEFAULT_PATH
}

export function studentGuard() {
  return authManager.isStudent() ? true : ADMIN_DEFAULT_PATH
}

export function createAdminRoutes({ renderGenerate, renderExercises, renderReports, renderUsers, renderCourses, renderVideos, renderAnalysis, renderProfile }) {
  const guards = [authGuard, adminGuard]
  return [
    {
      path: '/analysis',
      name: 'analysis',
      render: renderAnalysis,
      guards
    },
    {
      path: '/generate',
      name: 'generate',
      render: renderGenerate,
      guards
    },
    {
      path: '/exercises',
      name: 'exercises',
      render: renderExercises,
      guards
    },
    {
      path: '/reports',
      name: 'reports',
      render: renderReports,
      guards
    },
    {
      path: '/courses',
      nested: true, // /courses/<id>/lessons/<id>
      name: 'courses',
      render: renderCourses,
      guards
    },
    {
      path: '/users',
      name: 'users',
      render: renderUsers,
      guards
    },
    {
      path: '/videos',
      name: 'videos',
      render: renderVideos,
      guards
    },
    {
      path: '/profile',
      name: 'profile',
      render: renderProfile,
      guards
    }
  ]
}

export function createStudentRoutes({ renderMyExercises, renderPerformance, renderCourses, renderAnalysis, renderProfile }) {
  const guards = [authGuard, studentGuard]
  return [
    {
      path: '/my-exercises',
      name: 'my-exercises',
      render: renderMyExercises,
      guards
    },
    {
      path: '/analysis',
      name: 'analysis',
      render: renderAnalysis,
      guards
    },
    {
      path: '/courses',
      name: 'courses',
      render: renderCourses,
      guards
    },
    {
      path: '/performance',
      name: 'performance',
      render: renderPerformance,
      guards
    },
    {
      path: '/profile',
      name: 'profile',
      render: renderProfile,
      guards
    }
  ]
}

export function createLoginRoutes({ renderLogin }) {
  return [
    {
      path: '/login',
      name: 'login',
      render: renderLogin,
      guards: []
    }
  ]
}
