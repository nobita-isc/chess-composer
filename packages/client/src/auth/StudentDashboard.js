/**
 * StudentDashboard.js
 * Full student dashboard: exercises, performance, grades
 */

import { authManager } from './AuthManager.js';
import { openExercisePuzzleViewer } from '../exercises/ExercisePuzzleViewer.js';
import { renderStudentCourses } from '../lessons/student-courses-page.js';
import { renderAnalysisPage } from '../analysis/analysis-page.js';

const STATUS_LABELS = {
  'assigned': 'Assigned',
  'submitted': 'Submitted',
  'graded': 'Graded'
};

const STATUS_COLORS = {
  'assigned': '#6366f1',
  'submitted': '#f59e0b',
  'graded': '#22c55e'
};

export function renderStudentDashboard(container, apiClient, { initialTab = 'exercises' } = {}) {
  const user = authManager.getCurrentUser();
  const studentId = user.student_id;
  let activeTab = initialTab;

  const pageTitle = activeTab === 'performance' ? 'Performance' : 'My Exercises';
  const pageSubtitle = activeTab === 'performance'
    ? 'Track your progress over time'
    : 'Track your exercises and improve your chess skills';

  container.innerHTML = `
    <div class="student-layout">
      <aside class="sidebar student-sidebar">
        <div class="sidebar-brand">
          <span class="sidebar-logo student-logo">&#9819;</span>
          <span class="sidebar-title">Chess Trainer</span>
        </div>
        <nav class="sidebar-nav">
          <button class="sidebar-nav-item student-nav-item ${activeTab === 'exercises' ? 'active' : ''}" data-tab="exercises" title="My Exercises">
            <svg class="sidebar-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 19.5A2.5 2.5 0 016.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 014 19.5v-15A2.5 2.5 0 016.5 2z"/></svg>
            <span class="sidebar-label">My Exercises</span>
          </button>
          <button class="sidebar-nav-item student-nav-item ${activeTab === 'courses' ? 'active' : ''}" data-tab="courses" title="Courses">
            <svg class="sidebar-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z"/><path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"/></svg>
            <span class="sidebar-label">Courses</span>
          </button>
          <button class="sidebar-nav-item student-nav-item ${activeTab === 'performance' ? 'active' : ''}" data-tab="performance" title="Performance">
            <svg class="sidebar-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="23 6 13.5 15.5 8.5 10.5 1 18"/><polyline points="17 6 23 6 23 12"/></svg>
            <span class="sidebar-label">Performance</span>
          </button>
          <button class="sidebar-nav-item student-nav-item ${activeTab === 'analysis' ? 'active' : ''}" data-tab="analysis" title="Game Analysis">
            <svg class="sidebar-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="6" y1="20" x2="6" y2="14"/></svg>
            <span class="sidebar-label">Analysis</span>
          </button>
        </nav>
        <div class="sidebar-footer">
          <div class="sidebar-user">
            <div class="sidebar-avatar student-avatar">${escapeHtml((user.username || 'S').charAt(0).toUpperCase())}</div>
            <div>
              <div class="sidebar-username">${escapeHtml(user.username)}</div>
              <div class="sidebar-role">Student</div>
            </div>
          </div>
          <button id="dashboard-logout-btn" class="sidebar-logout-btn" title="Logout">
            <svg class="sidebar-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 21H5a2 2 0 01-2-2V5a2 2 0 012-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/></svg>
            <span class="sidebar-label">Logout</span>
          </button>
        </div>
      </aside>
      <main class="student-main">
        <div class="main-header">
          <h1 class="page-title">${escapeHtml(pageTitle)}</h1>
          <p class="page-subtitle">${escapeHtml(pageSubtitle)}</p>
        </div>
        <div class="dashboard-content" id="dashboard-content">
          <div class="loading-cell">Loading...</div>
        </div>
      </main>
      <nav class="mobile-tab-bar">
        <div class="mobile-tab-pill">
          <button class="mobile-tab ${activeTab === 'exercises' ? 'mobile-tab-active' : ''}" data-tab="exercises">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 19.5A2.5 2.5 0 016.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 014 19.5v-15A2.5 2.5 0 016.5 2z"/></svg>
            <span>EXERCISES</span>
          </button>
          <button class="mobile-tab ${activeTab === 'performance' ? 'mobile-tab-active' : ''}" data-tab="performance">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="23 6 13.5 15.5 8.5 10.5 1 18"/><polyline points="17 6 23 6 23 12"/></svg>
            <span>STATS</span>
          </button>
          <button class="mobile-tab" id="mobile-logout-btn">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M9 21H5a2 2 0 01-2-2V5a2 2 0 012-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/></svg>
            <span>LOGOUT</span>
          </button>
        </div>
      </nav>
    </div>
  `;

  container.querySelector('#dashboard-logout-btn').addEventListener('click', () => {
    authManager.logout();
  });

  const mobileLogout = container.querySelector('#mobile-logout-btn');
  if (mobileLogout) {
    mobileLogout.addEventListener('click', () => authManager.logout());
  }

  // Both sidebar nav and mobile tab bar navigation
  container.querySelectorAll('[data-tab]').forEach(btn => {
    btn.addEventListener('click', () => {
      const tab = btn.dataset.tab;
      if (['exercises', 'performance', 'courses', 'analysis'].includes(tab)) {
        const hashByTab = { performance: '/performance', courses: '/courses', analysis: '/analysis', exercises: '/my-exercises' };
        const newHash = hashByTab[tab];
        if (window.location.hash !== `#${newHash}`) {
          window.location.hash = newHash;
        }
      }
    });
  });

  const contentEl = container.querySelector('#dashboard-content');
  let pageCleanup = null;

  async function renderTab() {
    contentEl.innerHTML = '<div class="loading-cell">Loading...</div>';

    try {
      if (activeTab === 'exercises') {
        await renderExercisesTab();
      } else if (activeTab === 'courses') {
        await renderStudentCourses(contentEl, apiClient);
      } else if (activeTab === 'performance') {
        await renderPerformanceTab();
      } else if (activeTab === 'analysis') {
        pageCleanup = renderAnalysisPage(contentEl, apiClient);
      }
    } catch (error) {
      contentEl.innerHTML = `<div class="error-message">Failed to load data: ${escapeHtml(error.message)}</div>`;
    }
  }

  async function renderExercisesTab() {
    const exercises = await apiClient.getStudentExercises(studentId);

    if (!exercises || exercises.length === 0) {
      contentEl.innerHTML = `
        <div class="empty-state">
          <p>No exercises assigned yet.</p>
          <p class="empty-hint">Your teacher will assign exercises for you to solve.</p>
        </div>
      `;
      return;
    }

    const sortedExercises = [...exercises].sort((a, b) =>
      (b.week_start || '').localeCompare(a.week_start || '')
    );

    contentEl.innerHTML = `
      <div class="exercise-list">
        ${sortedExercises.map(ex => renderExerciseCard(ex)).join('')}
      </div>
    `;

    contentEl.querySelectorAll('.exercise-card-clickable').forEach(card => {
      card.addEventListener('click', async () => {
        const exerciseId = card.dataset.exerciseId;
        const studentExerciseId = card.dataset.studentExerciseId;
        const status = card.dataset.status;
        const weekEnd = card.dataset.weekEnd;
        const isFinal = card.dataset.isFinal === '1';
        const puzzleResults = card.dataset.puzzleResults || null;
        const puzzleHints = card.dataset.puzzleHints || null;
        await launchPuzzlePlayer(exerciseId, studentExerciseId, status, weekEnd, isFinal, puzzleResults, puzzleHints);
      });
    });
  }

  function isPastDeadline(weekEnd) {
    if (!weekEnd) return false;
    const deadline = new Date(weekEnd + 'T23:59:59');
    return new Date() > deadline;
  }

  function renderExerciseCard(exercise) {
    const status = exercise.status || 'assigned';
    const statusLabel = STATUS_LABELS[status] || status;
    const badgeCls = status === 'graded' ? 'badge-beginner' : status === 'submitted' ? 'badge-theme' : 'badge-intermediate';
    const weekLabel = exercise.week_label || `${exercise.week_start || 'Unknown'} - ${exercise.week_end || ''}`;
    const pastDeadline = isPastDeadline(exercise.week_end);
    const isFinal = exercise.is_final === 1;
    const isLocked = isFinal || pastDeadline;
    const hasScore = exercise.score != null;
    const totalPuzzles = exercise.total_puzzles || 0;

    const hasPuzzleResults = exercise.puzzle_results && exercise.puzzle_results.length > 0;
    const correctCount = hasPuzzleResults
      ? exercise.puzzle_results.split(',').filter(r => r === '1').length
      : 0;

    // Progress bar for assigned (unsolved) exercises
    const progressHtml = !hasScore && totalPuzzles > 0
      ? `<div class="sd-progress">
           <div class="sd-progress-bar"><div class="sd-progress-fill" style="width: ${Math.round((correctCount / totalPuzzles) * 100)}%"></div></div>
           <span class="sd-progress-text">${correctCount}/${totalPuzzles} completed</span>
         </div>`
      : '';

    // Score + dots for graded exercises
    const scoreHtml = hasScore
      ? `<div class="sd-score-row">
           <span class="sd-score-value">Score: ${exercise.score}/${totalPuzzles}</span>
           ${hasPuzzleResults ? `<div class="puzzle-dots">${exercise.puzzle_results.split(',').map(r =>
             `<span class="dot ${r === '1' ? 'dot-correct' : r === '0' ? 'dot-wrong' : 'dot-unknown'}"></span>`
           ).join('')}</div>` : ''}
         </div>`
      : '';

    const notesHtml = exercise.notes
      ? `<div class="sd-notes"><strong>Feedback:</strong> ${escapeHtml(exercise.notes)}</div>`
      : '';

    const btnLabel = isFinal ? 'Review (Final)' : isLocked ? 'Review' : hasScore ? 'Review' : 'Start Solving';
    const btnCls = hasScore || isLocked ? 'sd-btn-outline' : 'sd-btn-primary';
    const cardBorder = status === 'graded' ? 'border-color: var(--color-success-500);' : '';

    return `
      <div class="sd-card exercise-card-clickable" style="${cardBorder}"
           data-exercise-id="${exercise.exercise_id}"
           data-student-exercise-id="${exercise.id}"
           data-status="${status}"
           data-week-end="${exercise.week_end || ''}"
           data-is-final="${exercise.is_final || 0}"
           data-puzzle-results="${escapeHtml(exercise.puzzle_results || '')}"
           data-puzzle-hints="${escapeHtml(exercise.puzzle_hints || '')}">
        <div class="sd-card-top">
          <span class="sd-card-name">${escapeHtml(exercise.name || weekLabel)}</span>
          <span class="badge ${badgeCls}">${statusLabel}</span>
        </div>
        <div class="sd-card-meta">${weekLabel} &middot; ${totalPuzzles} puzzles</div>
        ${progressHtml}
        ${scoreHtml}
        ${notesHtml}
        <button class="sd-card-btn ${btnCls}">${btnLabel}</button>
      </div>
    `;
  }

  async function launchPuzzlePlayer(exerciseId, studentExerciseId, status, weekEnd, isFinal, puzzleResults, puzzleHints) {
    try {
      const exerciseData = await apiClient.getExercise(exerciseId);

      if (!exerciseData || !exerciseData.puzzles) {
        throw new Error('Failed to load exercise puzzles');
      }

      // Use modern puzzle viewer for all modes
      openExercisePuzzleViewer(exerciseData, {
        onGraded: () => renderTab()
      });
    } catch (error) {
      contentEl.innerHTML = `<div class="error-message">Failed to load exercise: ${escapeHtml(error.message)}</div>`;
    }
  }

  async function renderPerformanceTab() {
    const [performance, themeData] = await Promise.all([
      apiClient.getStudentPerformance(studentId),
      apiClient.getStudentThemeAnalytics(studentId).catch(() => null)
    ]);

    if ((!performance || !performance.history || performance.history.length === 0) && !themeData?.themes?.length) {
      contentEl.innerHTML = `
        <div class="empty-state">
          <p>No graded exercises yet.</p>
          <p class="empty-hint">Complete exercises to see your performance history.</p>
        </div>
      `;
      return;
    }

    const summary = themeData?.summary || {};
    const themes = themeData?.themes || [];
    const avgScore = performance?.average_score != null
      ? `${Math.round(performance.average_score)}%`
      : (summary.average_score != null ? `${summary.average_score}%` : 'N/A');

    const accuracyBar = (accuracy) => {
      const color = accuracy < 50 ? '#dc2626' : accuracy < 75 ? '#f59e0b' : '#059669';
      const bg = accuracy < 50 ? '#fee2e2' : accuracy < 75 ? '#fef3c7' : '#dcfce7';
      return `<div style="position:relative;height:20px;background:${bg};border-radius:6px;overflow:hidden;flex:1">
        <div style="width:${accuracy}%;height:100%;background:${color};border-radius:6px"></div>
        <span style="position:absolute;left:8px;top:2px;font-size:11px;font-weight:600;color:#fff">${accuracy}%</span>
      </div>`;
    };

    contentEl.innerHTML = `
      <div class="sd-stats-row">
        <div class="sd-stat-card">
          <span class="sd-stat-label">Completed</span>
          <span class="sd-stat-value">${summary.total_exercises || performance?.total_exercises || 0}</span>
        </div>
        <div class="sd-stat-card">
          <span class="sd-stat-label">Avg Score</span>
          <span class="sd-stat-value sd-stat-primary">${avgScore}</span>
        </div>
        <div class="sd-stat-card">
          <span class="sd-stat-label">Strongest</span>
          <span class="sd-stat-value" style="font-size:14px;color:var(--color-success-600)">${summary.strongest ? `${escapeHtml(summary.strongest.theme)} (${summary.strongest.accuracy}%)` : '-'}</span>
        </div>
        <div class="sd-stat-card">
          <span class="sd-stat-label">Weakest</span>
          <span class="sd-stat-value" style="font-size:14px;color:var(--color-error-600)">${summary.weakest ? `${escapeHtml(summary.weakest.theme)} (${summary.weakest.accuracy}%)` : '-'}</span>
        </div>
      </div>

      ${themes.length > 0 ? `
      <div class="sd-history-card">
        <h3 class="sd-history-title">Theme Breakdown</h3>
        <div class="ep-table-wrap"><table class="ep-table"><thead><tr>
          <th style="width:140px">Theme</th>
          <th style="width:60px;text-align:center">Tried</th>
          <th style="width:60px;text-align:center">Correct</th>
          <th>Accuracy</th>
        </tr></thead><tbody>
          ${themes.map(t => `<tr>
            <td style="font-weight:500">${escapeHtml(t.label)}</td>
            <td style="text-align:center;color:var(--color-gray-500)">${t.attempted}</td>
            <td style="text-align:center;color:var(--color-gray-500)">${t.correct}</td>
            <td>${accuracyBar(t.accuracy)}</td>
          </tr>`).join('')}
        </tbody></table></div>
      </div>` : ''}

      ${performance?.history?.length > 0 ? `
      <div class="sd-history-card">
        <h3 class="sd-history-title">Exercise History</h3>
        <div class="sd-history-table">
          ${performance.history.map(h => {
            const pct = h.total_puzzles > 0 ? Math.round((h.score / h.total_puzzles) * 100) : 0;
            const barColor = pct >= 80 ? 'var(--color-success-500)' : pct >= 50 ? 'var(--color-warning-500)' : 'var(--color-error-500)';
            return `
              <div class="sd-history-row">
                <span class="sd-history-week">${escapeHtml(h.week_label || h.week_start || '')}</span>
                <span class="sd-history-score">${h.score}/${h.total_puzzles}</span>
                <div class="sd-history-bar-wrap">
                  <div class="sd-history-bar">
                    <div class="sd-history-fill" style="width: ${pct}%; background: ${barColor}"></div>
                  </div>
                  <span class="sd-history-pct">${pct}%</span>
                </div>
              </div>
            `;
          }).join('')}
        </div>
      </div>` : ''}
    `;
  }

  renderTab();

  return () => {
    if (pageCleanup) { try { pageCleanup(); } catch { /* ignore */ } pageCleanup = null; }
    container.innerHTML = '';
  };
}

function escapeHtml(str) {
  if (!str) return '';
  const div = document.createElement('div');
  div.textContent = str;
  return div.innerHTML;
}
