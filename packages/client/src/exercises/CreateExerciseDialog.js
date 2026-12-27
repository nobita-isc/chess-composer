/**
 * CreateExerciseDialog.js
 * Dialog for creating a weekly exercise from generated puzzles.
 * Handles three entry states:
 *   1. No puzzles exist - shows inline generate form
 *   2. Puzzles exist - shows confirmation with option to regenerate
 *   3. Ready - normal exercise creation form
 */

import {
  getThemeDataForMultiSelect,
  buildGenerateParams,
  processPuzzles,
  RATING_RANGE_OPTIONS
} from '../puzzles/puzzleGeneration.js';
import { createThemeMultiSelect } from '../shared/theme-multi-select.js';
import { openDialog } from '../shared/dialog.js';
import { banner, button, escapeHtml, loadingState } from '../shared/ui-parts.js';
import { renderPuzzleThumbnail, attachThumbnailZoom } from '../puzzles/staticBoard.js';

/**
 * Show the create exercise dialog
 * @param {ApiClient} apiClient - API client instance
 * @param {object[]} initialPuzzles - Current generated puzzles (may be empty)
 * @param {Function} onPuzzlesUpdated - Callback when puzzles are generated in-dialog
 * @returns {Promise<object|null>} - Created exercise or null if cancelled
 */
export function showCreateExerciseDialog(apiClient, initialPuzzles, onPuzzlesUpdated = () => {}) {
  return new Promise((resolve) => {
    let activePuzzles = initialPuzzles || [];
    let closed = false;

    let answer = null;
    const { body: innerEl, close } = openDialog({
      title: 'Create weekly exercise',
      width: 720,
      onClose: () => { closed = true; resolve(answer); }
    });
    const closeDialog = (result) => {
      answer = result;
      close();
    };

    // ==================== State: No Puzzles (Generate Form) ====================

    let dlgThemeMultiSelect = null;

    const renderGenerateForm = async () => {
      innerEl.innerHTML = `
        ${banner('info', 'No puzzles yet', 'Choose what to generate for this exercise.')}
        <form id="dlg-generate-form" class="inline-generate-form">
          <div class="form-group">
            <label>Themes</label>
            <div id="dlg-theme-container"></div>
          </div>
          <div class="form-group">
            <label for="dlg-rating-range">Rating</label>
            <select id="dlg-rating-range">
              ${RATING_RANGE_OPTIONS.map(o =>
                `<option value="${escapeHtml(o.value)}">${escapeHtml(o.label)}</option>`
              ).join('')}
            </select>
          </div>
          <div class="form-group">
            <label for="dlg-puzzle-count">Number of puzzles (1 to 20)</label>
            <input type="number" id="dlg-puzzle-count" min="1" max="20" value="10">
          </div>
          <div class="form-error" id="dlg-gen-error"></div>
          <div class="dialog-actions">
            <button type="button" class="ct-btn cancel-btn">Cancel</button>
            <button type="submit" class="ct-btn ct-btn--primary">Generate puzzles</button>
          </div>
        </form>
      `;

      try {
        const themeData = await getThemeDataForMultiSelect(apiClient);
        dlgThemeMultiSelect = createThemeMultiSelect(innerEl.querySelector('#dlg-theme-container'), themeData);
      } catch {
        innerEl.querySelector('#dlg-theme-container').innerHTML = '<span class="form-error">Failed to load themes</span>';
      }

      innerEl.querySelector('.cancel-btn').addEventListener('click', () => closeDialog(null));

      innerEl.querySelector('#dlg-generate-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        const selectedThemes = dlgThemeMultiSelect ? dlgThemeMultiSelect.getSelected() : [];
        const ratingRange = innerEl.querySelector('#dlg-rating-range').value;
        const count = parseInt(innerEl.querySelector('#dlg-puzzle-count').value);
        const errorEl = innerEl.querySelector('#dlg-gen-error');

        if (isNaN(count) || count < 1 || count > 20) {
          errorEl.textContent = 'Enter a number between 1 and 20';
          return;
        }

        await runGenerate(selectedThemes, ratingRange, count);
      });
    };

    // ==================== State: Confirm Existing Puzzles ====================

    const renderConfirmExisting = () => {
      const n = activePuzzles.length;
      innerEl.innerHTML = `
        <div class="existing-puzzles-notice">
          <p>You have <strong>${n} puzzle${n !== 1 ? 's' : ''}</strong> already generated.</p>
          <div class="puzzle-thumbnail-grid">
            ${activePuzzles.map((p, i) => renderPuzzleThumbnail(p, i)).join('')}
          </div>
        </div>
        <div class="dialog-actions">
          ${button('Generate new puzzles', { attrs: { id: 'dlg-regenerate' } })}
          ${button(`Use these ${n} puzzle${n !== 1 ? 's' : ''}`, { kind: 'primary', attrs: { id: 'dlg-use-existing' } })}
        </div>
      `;

      attachThumbnailZoom(innerEl, activePuzzles);

      innerEl.querySelector('#dlg-use-existing').addEventListener('click', () => {
        renderExerciseForm(activePuzzles);
      });

      innerEl.querySelector('#dlg-regenerate').addEventListener('click', () => {
        renderGenerateForm();
      });
    };

    // ==================== State: Generating (Spinner) ====================

    const renderGenerating = (message) => {
      innerEl.innerHTML = loadingState(message);
    };

    // ==================== Generate Action ====================

    const runGenerate = async (themes, ratingRange, count) => {
      renderGenerating(`Generating ${count} puzzles…`);
      try {
        const params = buildGenerateParams(themes, ratingRange, count);
        const rawPuzzles = await apiClient.generatePuzzles(params);
        if (closed) return;
        const processed = processPuzzles(rawPuzzles, themes);
        activePuzzles = processed;
        onPuzzlesUpdated(processed);
        renderExerciseForm(processed);
      } catch (err) {
        if (closed) return;
        await renderGenerateForm();
        const errorEl = innerEl.querySelector('#dlg-gen-error');
        if (errorEl) {
          errorEl.textContent = err.message || 'Failed to generate puzzles';
        }
      }
    };

    // ==================== State: Exercise Creation Form ====================

    const renderExerciseForm = async (puzzles) => {
      let currentWeek = null;
      try {
        currentWeek = await apiClient.getCurrentWeek();
      } catch (error) {
        // Will use defaults
      }

      innerEl.innerHTML = `
        ${currentWeek?.has_exercise ? `
          ${banner('warning', `${currentWeek.week_label} already has an exercise`, 'Pick another week for this one.')}
        ` : ''}

        <form id="exercise-form" class="exercise-form">
          <div>
            <div class="form-group">
              <label for="exercise-name">Name (optional)</label>
              <input type="text" id="exercise-name"
                placeholder="${currentWeek ? `Week of ${escapeHtml(currentWeek.week_label)}` : 'Enter a name'}">
            </div>

            <div class="form-group">
              <label for="week-start">Week start (a Monday)</label>
              <input type="date" id="week-start"
                value="${currentWeek?.week_start || getDefaultMonday()}">
            </div>

            <div class="puzzles-summary">
              <h4>Puzzles (${puzzles.length})</h4>
              <div class="puzzle-thumbnail-grid">
                ${puzzles.map((p, i) => renderPuzzleThumbnail(p, i)).join('')}
              </div>
            </div>

            <div class="form-error" id="form-error"></div>
          </div>

          <div class="dialog-actions">
            <button type="button" class="ct-btn cancel-btn">Cancel</button>
            <button type="submit" class="ct-btn ct-btn--primary save-btn">Create exercise</button>
          </div>
        </form>
      `;

      innerEl.querySelector('.cancel-btn').addEventListener('click', () => closeDialog(null));
      attachThumbnailZoom(innerEl, puzzles);

      innerEl.querySelector('#exercise-form').addEventListener('submit', async (e) => {
        e.preventDefault();

        const name = innerEl.querySelector('#exercise-name').value.trim();
        const weekStart = innerEl.querySelector('#week-start').value;
        const errorEl = innerEl.querySelector('#form-error');
        const saveBtn = innerEl.querySelector('.save-btn');

        const [yr, mo, dy] = weekStart.split('-').map(Number);
        const weekDate = new Date(yr, mo - 1, dy);
        if (weekDate.getDay() !== 1) {
          errorEl.textContent = 'Week start must be a Monday';
          return;
        }

        try {
          errorEl.textContent = '';
          saveBtn.disabled = true;
          saveBtn.textContent = 'Creating…';

          const result = await apiClient.createExercise({
            puzzleIds: puzzles.map(p => p.id),
            name: name || null,
            weekStart,
            filters: { count: puzzles.length }
          });

          closeDialog(result);
        } catch (error) {
          errorEl.textContent = error.message;
          saveBtn.disabled = false;
          saveBtn.textContent = 'Create exercise';
        }
      });
    };

    // ==================== Entry Point ====================

    if (activePuzzles.length === 0) {
      renderGenerateForm();
    } else {
      renderConfirmExisting();
    }
  });
}

function getDefaultMonday() {
  const today = new Date();
  const day = today.getDay();
  const diff = day === 0 ? -6 : 1 - day;
  const monday = new Date(today.getFullYear(), today.getMonth(), today.getDate() + diff);
  const year = monday.getFullYear();
  const month = String(monday.getMonth() + 1).padStart(2, '0');
  const date = String(monday.getDate()).padStart(2, '0');
  return `${year}-${month}-${date}`;
}


export default showCreateExerciseDialog;
