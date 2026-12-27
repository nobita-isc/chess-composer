/**
 * ReportDialog.js
 * Modal dialog for submitting puzzle reports
 */

import { openDialog } from '../shared/dialog.js';
import { escapeHtml } from '../shared/ui-parts.js';
import { REPORT_REASONS, REPORT_REASON_LABELS } from './constants.js';


/**
 * Show the report dialog modal
 * @param {string} puzzleId - Puzzle ID being reported
 * @param {string} puzzleName - Display name/theme of the puzzle
 * @param {function} onSubmit - Callback function(puzzleId, reason, notes) called on submit
 */
export function showReportDialog(puzzleId, puzzleName, onSubmit) {
  // Generate radio buttons for reasons
  const reasonOptions = Object.entries(REPORT_REASONS)
    .map(([key, value]) => `
      <label class="ct-choice">
        <input type="radio" name="report-reason" value="${value}" required>
        <span class="reason-label">${REPORT_REASON_LABELS[value]}</span>
      </label>
    `).join('');

  const { el: overlay, close: closeDialog } = openDialog({
    title: 'Report a problem',
    zIndex: 55000, // above the puzzle viewer
    bodyHtml: `
      <p class="report-puzzle-info">Puzzle: <code>${escapeHtml(puzzleId)}</code> (${escapeHtml(puzzleName) || 'no theme'})</p>

      <form id="report-form" class="report-form">
        <div class="form-group">
          <label class="form-label">What is wrong?</label>
          <div class="ct-choice-list">
            ${reasonOptions}
          </div>
        </div>

        <div class="form-group">
          <label class="form-label" for="report-notes">Notes (optional)</label>
          <textarea
            id="report-notes"
            name="notes"
            class="report-notes"
            rows="3"
            maxlength="500"
            placeholder="Describe the problem"
          ></textarea>
          <span class="char-count"><span id="notes-count">0</span>/500</span>
        </div>

        <div class="dialog-actions form-actions">
          <button type="button" class="ct-btn cancel-btn">Cancel</button>
          <button type="submit" class="ct-btn ct-btn--primary submit-btn">Send report</button>
        </div>
      </form>`
  });

  // Add event listeners
  const form = overlay.querySelector('#report-form');
  const notesInput = overlay.querySelector('#report-notes');
  const notesCount = overlay.querySelector('#notes-count');
  const cancelBtn = overlay.querySelector('.cancel-btn');

  // Update character count
  notesInput.addEventListener('input', () => {
    notesCount.textContent = notesInput.value.length;
  });

  // Cancel button
  cancelBtn.addEventListener('click', closeDialog);

  // Form submission
  form.addEventListener('submit', async (e) => {
    e.preventDefault();

    const formData = new FormData(form);
    const reason = formData.get('report-reason');
    const notes = formData.get('notes') || '';

    if (!reason) {
      showFormError(form, 'Please select a reason for the report');
      return;
    }

    // Disable form while submitting
    const submitBtn = form.querySelector('.submit-btn');
    submitBtn.disabled = true;
    submitBtn.textContent = 'Sending…';

    try {
      await onSubmit(puzzleId, reason, notes);
      closeDialog();
    } catch (error) {
      showFormError(form, error.message || 'Failed to submit report');
      submitBtn.disabled = false;
      submitBtn.textContent = 'Send report';
    }
  });

  // Focus first radio button
  const firstRadio = overlay.querySelector('input[type="radio"]');
  if (firstRadio) {
    firstRadio.focus();
  }
}

/**
 * Show error message in form
 * @param {HTMLFormElement} form - Form element
 * @param {string} message - Error message
 */
function showFormError(form, message) {
  // Remove existing error
  const existingError = form.querySelector('.form-error');
  if (existingError) {
    existingError.remove();
  }

  // Create error element
  const errorDiv = document.createElement('div');
  errorDiv.className = 'form-error';
  errorDiv.textContent = message;

  // Insert before form actions
  const formActions = form.querySelector('.form-actions');
  form.insertBefore(errorDiv, formActions);

  // Auto-remove after 5 seconds
  setTimeout(() => {
    if (errorDiv.parentNode) {
      errorDiv.remove();
    }
  }, 5000);
}

export default showReportDialog;
