/**
 * AdminPanel.js
 * Puzzle reports: what was reported, and what to do with the puzzle.
 */

import { Chess } from 'chess.js';
import { showCreatePuzzleDialog } from '../puzzles/CreatePuzzleDialog.js';
import { openActionMenu } from '../shared/action-menu.js';
import { openDialog } from '../shared/dialog.js';
import { rowMoreButton } from '../shared/row-more-button.js';
import { showToast } from '../shared/toast.js';
import { badge, button, emptyState, errorState, escapeHtml, loadingState, pageHead, statCard, table } from '../shared/ui-parts.js';
import { shortDate } from '../shared/week-format.js';

const PAGE_SIZE = 20;

const REASONS = {
  wrong_solution: 'Wrong solution',
  duplicate: 'Duplicate',
  broken_position: 'Broken position',
  other: 'Other'
};

const COLUMNS = [
  { label: 'Puzzle', width: 16 },
  { label: 'Reason', width: 22 },
  { label: 'Reported', width: 17 },
  { label: 'Status', width: 17 },
  { label: 'Actions', width: 28, end: true }
];

const ACTIONS = {
  dismiss: { label: 'Dismiss', icon: 'check', kind: 'quiet' },
  edit: { label: 'Edit FEN', icon: 'edit' },
  block: { label: 'Block', icon: 'x', kind: 'danger' },
  unblock: { label: 'Unblock', icon: 'check' }
};

/** Buttons shown on the row, and the rest of what the report allows, for the menu. */
export function reportActions(report) {
  const shown = report.blocked ? ['unblock'] : report.dismissed ? ['edit'] : ['dismiss', 'edit', 'block'];
  const allowed = [!report.dismissed && 'dismiss', 'edit', report.blocked ? 'unblock' : 'block'].filter(Boolean);
  return { shown, more: allowed.filter(a => !shown.includes(a)) };
}

function reportRow(report) {
  const { shown, more } = reportActions(report);
  const status = report.blocked ? badge('Blocked', 'danger') : report.dismissed ? badge('Dismissed') : badge('Pending', 'warning');
  return {
    attrs: { 'data-report-id': report.id },
    cells: [
      `${escapeHtml(report.puzzle_id)}${report.notes ? `<div class="ct-table-sub">${escapeHtml(report.notes)}</div>` : ''}`,
      escapeHtml(REASONS[report.reason] || report.reason),
      escapeHtml(shortDate(report.reported_at)),
      status,
      `<div class="ct-row-actions">${more.length ? rowMoreButton(report.puzzle_id) : ''}${shown
        .map(a => button(ACTIONS[a].label, { size: 32, kind: ACTIONS[a].kind, attrs: { 'data-action': a } })).join('')}</div>`
    ]
  };
}

/**
 * Render the reports page inside a container.
 * @returns {Function} cleanup function to call when navigating away
 */
export function renderAdminPage(container, apiClient) {
  let currentPage = 1;
  let includeDismissed = true;
  const openDialogs = [];

  container.innerHTML = `
    ${pageHead('Puzzle reports', 'Review and manage reported puzzles', button('Create puzzle', { kind: 'primary', icon: 'plus', attrs: { id: 'create-puzzle-btn' } }))}
    <div class="ct-grid" id="admin-stats"></div>
    <div id="reports-list">${loadingState('Loading reports…')}</div>
    <div class="ct-pager">
      <label class="ct-check"><input type="checkbox" id="include-dismissed" checked>Show dismissed reports</label>
      <span class="ct-spacer"></span>
      <span id="pagination" class="ct-pager"></span>
    </div>
  `;
  const statsEl = container.querySelector('#admin-stats');
  const listEl = container.querySelector('#reports-list');
  const pagerEl = container.querySelector('#pagination');

  const renderStats = async () => {
    try {
      const stats = await apiClient.getReportStats();
      statsEl.innerHTML =
        statCard('Total reports', stats.totalReports, `${stats.dismissedReports ?? 0} dismissed`) +
        statCard('Pending', stats.pendingReports, stats.pendingReports > 0 ? 'Needs review' : 'All reviewed', stats.pendingReports > 0 ? 'warning' : '') +
        statCard('Blocked puzzles', stats.blockedPuzzles, 'Removed from the pool');
    } catch (error) {
      statsEl.innerHTML = errorState(error.message);
    }
  };

  const run = async (action, report) => {
    if (action === 'edit') return showEditFENDialog(report.puzzle_id);
    try {
      if (action === 'dismiss') await apiClient.dismissReport(report.id);
      if (action === 'block') await apiClient.blockPuzzle(report.puzzle_id);
      if (action === 'unblock') await apiClient.unblockPuzzle(report.puzzle_id);
      showToast({ dismiss: 'Report dismissed', block: 'Puzzle blocked', unblock: 'Puzzle unblocked' }[action]);
      await Promise.all([renderStats(), renderReports()]);
    } catch (error) {
      showToast(error.message, 'error');
    }
  };

  const renderReports = async () => {
    try {
      const { reports, total } = await apiClient.getReports({ page: currentPage, pageSize: PAGE_SIZE, includeDismissed });
      listEl.innerHTML = reports.length
        ? table(COLUMNS, reports.map(reportRow), { min: 780 })
        : emptyState('No reports', 'Puzzles that students or teachers report show up here.');
      listEl.querySelectorAll('[data-action]').forEach(btn => {
        const report = reports.find(r => String(r.id) === btn.closest('tr').dataset.reportId);
        btn.addEventListener('click', () => {
          if (btn.dataset.action !== 'more') return run(btn.dataset.action, report);
          openActionMenu(btn, reportActions(report).more.map(a => ({
            label: ACTIONS[a].label, icon: ACTIONS[a].icon, danger: a === 'block', onSelect: () => run(a, report)
          })));
        });
      });
      renderPager(Math.ceil(total / PAGE_SIZE));
    } catch (error) {
      listEl.innerHTML = errorState(error.message);
    }
  };

  const renderPager = (pages) => {
    pagerEl.innerHTML = pages <= 1 ? '' :
      button('Previous', { size: 32, icon: 'left', attrs: { 'data-page': currentPage - 1, disabled: currentPage === 1 } }) +
      `<span>Page ${currentPage} of ${pages}</span>` +
      button('Next', { size: 32, iconEnd: 'right', attrs: { 'data-page': currentPage + 1, disabled: currentPage === pages } });
    pagerEl.querySelectorAll('[data-page]').forEach(btn => btn.addEventListener('click', () => {
      currentPage = Number(btn.dataset.page);
      renderReports();
    }));
  };

  const showEditFENDialog = async (puzzleId) => {
    let currentFen = '';

    try {
      const puzzle = await apiClient.getPuzzle(puzzleId);
      currentFen = puzzle.fen || '';
    } catch (error) {
      currentFen = '';
    }

    const { el: dialog, close } = openDialog({
      title: `Edit position ${puzzleId}`,
      bodyHtml: `<div class="ct-field"><label for="fen-input">Position (FEN)</label><textarea id="fen-input" class="ct-input ct-input--code" rows="3">${escapeHtml(currentFen)}</textarea><div id="fen-validation" class="validation-msg" role="status"></div></div>`,
      footerHtml: button('Cancel', { attrs: { 'data-dialog-close': true } }) + button('Save', { kind: 'primary', className: 'save-btn', attrs: { disabled: true } }),
      onClose: () => openDialogs.splice(openDialogs.indexOf(close), 1)
    });
    openDialogs.push(close);

    const fenInput = dialog.querySelector('#fen-input');
    const validation = dialog.querySelector('#fen-validation');
    const saveBtn = dialog.querySelector('.save-btn');

    const validateFEN = (fen) => {
      try {
        new Chess(fen);
        validation.innerHTML = '<span class="valid">This position is valid</span>';
        validation.className = 'validation-msg valid';
        saveBtn.disabled = false;
        return true;
      } catch (error) {
        validation.innerHTML = '<span class="invalid">This is not a valid position</span>';
        validation.className = 'validation-msg invalid';
        saveBtn.disabled = true;
        return false;
      }
    };

    fenInput.addEventListener('input', () => validateFEN(fenInput.value));
    validateFEN(currentFen);

    saveBtn.addEventListener('click', async () => {
      const newFen = fenInput.value.trim();
      if (!validateFEN(newFen)) return;

      try {
        saveBtn.disabled = true;
        saveBtn.textContent = 'Saving…';
        await apiClient.updatePuzzleFEN(puzzleId, newFen);
        showToast('FEN updated');
        close();
      } catch (error) {
        showToast(error.message, 'error');
        saveBtn.disabled = false;
        saveBtn.textContent = 'Save';
      }
    });
  };

  container.querySelector('#include-dismissed').addEventListener('change', (e) => {
    includeDismissed = e.target.checked;
    currentPage = 1;
    renderReports();
  });
  container.querySelector('#create-puzzle-btn').addEventListener('click', () => showCreatePuzzleDialog(apiClient));

  renderStats();
  renderReports();

  return () => {
    [...openDialogs].forEach((close) => close());
  };
}
