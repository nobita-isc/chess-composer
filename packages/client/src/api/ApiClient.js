/**
 * ApiClient.js
 * HTTP client for communicating with the chess composer server API
 *
 * This replaces the direct database access with server API calls.
 */

import { uploadFile } from './file-upload.js'

export class ApiError extends Error {
  constructor(message, status, data) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.data = data;
  }
}

export class ApiClient {
  constructor(baseUrl = '/api') {
    this.baseUrl = baseUrl;
    this._authManager = null;
  }

  setAuthManager(authManager) {
    this._authManager = authManager;
  }

  _getAuthHeaders() {
    if (!this._authManager) return {};
    const token = this._authManager.getAccessToken();
    if (!token) return {};
    return { 'Authorization': `Bearer ${token}` };
  }

  /**
   * Make an HTTP request
   */
  async request(endpoint, options = {}, _isRetry = false) {
    const url = `${this.baseUrl}${endpoint}`;

    const config = {
      headers: {
        'Content-Type': 'application/json',
        ...this._getAuthHeaders(),
        ...options.headers
      },
      ...options
    };

    try {
      const response = await fetch(url, config);
      const data = await response.json();

      if (!response.ok) {
        if (response.status === 401 && !_isRetry && this._authManager) {
          try {
            const refreshed = await this._authManager.refreshAccessToken();
            if (refreshed) {
              return this.request(endpoint, options, true);
            }
          } catch {
            // Refresh failed, fall through to logout
          }
          this._authManager.logout();
        }

        throw new ApiError(
          data.error || 'Request failed',
          response.status,
          data
        );
      }

      return data;
    } catch (error) {
      if (error instanceof ApiError) {
        throw error;
      }
      throw new ApiError('Network request failed', 0, { originalError: error.message });
    }
  }

  /**
   * GET request
   */
  get(endpoint, params = {}) {
    const queryString = new URLSearchParams(params).toString();
    const url = queryString ? `${endpoint}?${queryString}` : endpoint;
    return this.request(url, { method: 'GET' });
  }

  /**
   * POST request
   */
  post(endpoint, body) {
    return this.request(endpoint, {
      method: 'POST',
      body: JSON.stringify(body)
    });
  }

  /**
   * PUT request
   */
  put(endpoint, body = {}) {
    return this.request(endpoint, {
      method: 'PUT',
      body: JSON.stringify(body)
    });
  }

  /**
   * DELETE request
   */
  delete(endpoint) {
    return this.request(endpoint, { method: 'DELETE' });
  }

  // ==================== Puzzle API ====================

  /**
   * Generate puzzles with filters
   * @param {object} options - { theme, count, minRating, maxRating, minPopularity }
   */
  async generatePuzzles(options = {}) {
    const response = await this.post('/puzzles/generate', options);
    return response.data;
  }

  /**
   * Get puzzle by ID
   * @param {string} id - Puzzle ID
   */
  async getPuzzle(id) {
    const response = await this.get(`/puzzles/${id}`);
    return response.data;
  }

  /**
   * Block a puzzle
   * @param {string} id - Puzzle ID
   */
  async blockPuzzle(id) {
    const response = await this.put(`/puzzles/${id}/block`);
    return response.data;
  }

  /**
   * Unblock a puzzle
   * @param {string} id - Puzzle ID
   */
  async unblockPuzzle(id) {
    const response = await this.put(`/puzzles/${id}/unblock`);
    return response.data;
  }

  /**
   * Update puzzle FEN
   * @param {string} id - Puzzle ID
   * @param {string} fen - New FEN
   */
  async updatePuzzleFEN(id, fen) {
    const response = await this.put(`/puzzles/${id}/fen`, { fen });
    return response.data;
  }

  /**
   * Create a new custom puzzle
   * @param {object} puzzleData - { id?, fen, moves, source, themes?, rating?, game_url? }
   */
  async createPuzzle(puzzleData) {
    const response = await this.post('/puzzles', puzzleData);
    return response.data;
  }

  /**
   * Get custom puzzle statistics
   */
  async getCustomPuzzleStats() {
    const response = await this.get('/puzzles/custom/stats');
    return response.data;
  }

  // ==================== Lichess API ====================

  /**
   * Fetch puzzle data from Lichess
   * @param {string} puzzleId - Lichess puzzle ID
   */
  async fetchLichessPuzzle(puzzleId) {
    const response = await this.get(`/lichess/puzzle/${puzzleId}`);
    return response.data;
  }

  /**
   * Get daily puzzle from Lichess
   */
  async getLichessDaily() {
    const response = await this.get('/lichess/daily');
    return response.data;
  }

  // ==================== Theme API ====================

  /**
   * Get all available themes
   */
  async getThemes() {
    const response = await this.get('/themes');
    return response.data;
  }

  /**
   * Get themes grouped by category
   */
  async getThemesWithCategories() {
    const response = await this.get('/themes/categories');
    return response.data;
  }

  /**
   * Get theme statistics
   */
  async getStats() {
    const response = await this.get('/themes/stats');
    return response.data;
  }

  // ==================== Report API ====================

  /**
   * Report a puzzle
   * @param {string} puzzleId - Puzzle ID
   * @param {string} reason - Report reason
   * @param {string} notes - Optional notes
   */
  async reportPuzzle(puzzleId, reason, notes = '') {
    const response = await this.post('/reports', { puzzleId, reason, notes });
    return response;
  }

  /**
   * Get reports with pagination
   * @param {object} options - { page, pageSize, includeDismissed }
   */
  async getReports(options = {}) {
    const response = await this.get('/reports', options);
    return response.data;
  }

  /**
   * Get report statistics
   */
  async getReportStats() {
    const response = await this.get('/reports/stats');
    return response.data;
  }

  /**
   * Dismiss a report
   * @param {number} reportId - Report ID
   */
  async dismissReport(reportId) {
    const response = await this.put(`/reports/${reportId}/dismiss`);
    return response;
  }

  /**
   * Delete a report
   * @param {number} reportId - Report ID
   */
  async deleteReport(reportId) {
    const response = await this.delete(`/reports/${reportId}`);
    return response;
  }

  // ==================== Student API ====================

  /**
   * Get all students
   */
  async getStudents() {
    const response = await this.get('/students');
    return response.data;
  }

  /**
   * Get a student by ID
   * @param {string} id - Student ID
   */
  async getStudent(id) {
    const response = await this.get(`/students/${id}`);
    return response.data;
  }

  /**
   * Create a new student
   * @param {object} data - { name, email?, skill_level?, notes? }
   */
  async createStudent(data) {
    const response = await this.post('/students', data);
    return response.data;
  }

  /**
   * Update a student
   * @param {string} id - Student ID
   * @param {object} data - Updated fields
   */
  async updateStudent(id, data) {
    const response = await this.put(`/students/${id}`, data);
    return response.data;
  }

  /**
   * Delete a student
   * @param {string} id - Student ID
   */
  async deleteStudent(id) {
    const response = await this.delete(`/students/${id}`);
    return response;
  }

  /**
   * Get a student's exercise assignments
   * @param {string} id - Student ID
   */
  async getStudentExercises(id) {
    const response = await this.get(`/students/${id}/exercises`);
    return response.data;
  }

  /**
   * Get a student's performance summary
   * @param {string} id - Student ID
   */
  async getStudentPerformance(id) {
    const response = await this.get(`/students/${id}/performance`);
    return response.data;
  }

  /**
   * Get per-theme accuracy analytics for a student
   * @param {string} id - Student ID
   */
  async getStudentThemeAnalytics(id) {
    const response = await this.get(`/students/${id}/theme-analytics`);
    return response.data;
  }

  // ==================== Course API ====================

  async getCourses() { return (await this.get('/courses')).data; }
  async getCourse(id) { return (await this.get(`/courses/${id}`)).data; }
  async createCourse(data) { return (await this.post('/courses', data)).data; }
  async updateCourse(id, data) { return await this.put(`/courses/${id}`, data); }
  async deleteCourse(id) { return await this.delete(`/courses/${id}`); }
  async getCourseLessons(id) { return (await this.get(`/courses/${id}/lessons`)).data; }
  async createLesson(courseId, data) { return (await this.post(`/courses/${courseId}/lessons`, data)).data; }
  async updateLesson(id, data) { return await this.put(`/lessons/${id}`, data); }
  async deleteLesson(id) { return await this.delete(`/lessons/${id}`); }
  async getLessonContent(lessonId) { return (await this.get(`/lessons/${lessonId}/content`)).data; }
  async createContent(lessonId, data) { return (await this.post(`/lessons/${lessonId}/content`, data)).data; }
  async updateContent(id, data) { return await this.put(`/content/${id}`, data); }
  async deleteContent(id) { return await this.delete(`/content/${id}`); }
  async reorderContent(lessonId, orderedIds) { return await this.put(`/lessons/${lessonId}/reorder`, { orderedIds }); }
  async assignCourse(courseId, studentIds) { return await this.post(`/courses/${courseId}/assign`, { studentIds }); }
  async unassignCourse(courseId, studentId) { return await this.delete(`/courses/${courseId}/assignments/${studentId}`); }
  async getCourseAssignments(id) { return (await this.get(`/courses/${id}/assignments`)).data; }
  async previewCourse(id) { return (await this.get(`/courses/${id}/preview`)).data; }
  async getMyCourses() { return (await this.get('/my/courses')).data; }
  async getMyCourse(id) { return (await this.get(`/my/courses/${id}`)).data; }
  async markContentComplete(contentId, data = {}) { return await this.put(`/my/content/${contentId}/complete`, data); }
  async resetContentProgress(contentId) { return await this.put(`/my/content/${contentId}/reset`, {}); }
  async getMyGamification() { return (await this.get('/my/gamification')).data; }

  // ==================== Exercise API ====================

  /**
   * Get all weekly exercises
   */
  async getExercises() {
    const response = await this.get('/exercises');
    return response.data;
  }

  /**
   * Get current week info
   */
  async getCurrentWeek() {
    const response = await this.get('/exercises/current-week');
    return response.data;
  }

  /**
   * Get an exercise with puzzles
   * @param {string} id - Exercise ID
   */
  async getExercise(id) {
    const response = await this.get(`/exercises/${id}`);
    return response.data;
  }

  /**
   * Create a new weekly exercise
   * @param {object} data - { puzzleIds, filters?, name?, weekStart? }
   */
  async createExercise(data) {
    const response = await this.post('/exercises', data);
    return response.data;
  }

  /**
   * Update exercise name
   * @param {string} id - Exercise ID
   * @param {string} name - New name
   */
  async updateExercise(id, name) {
    const response = await this.put(`/exercises/${id}`, { name });
    return response;
  }

  /**
   * Delete an exercise
   * @param {string} id - Exercise ID
   */
  async deleteExercise(id) {
    const response = await this.delete(`/exercises/${id}`);
    return response;
  }

  /**
   * Assign exercise to students
   * @param {string} exerciseId - Exercise ID
   * @param {string[]} studentIds - Array of student IDs
   */
  async assignExercise(exerciseId, studentIds) {
    const response = await this.post(`/exercises/${exerciseId}/assign`, { studentIds });
    return response.data;
  }

  /**
   * Get exercise PDF download URL
   * @param {string} id - Exercise ID
   */
  getExercisePdfUrl(id) {
    const token = this._authManager?.getAccessToken() || '';
    return `${this.baseUrl}/exercises/${id}/pdf?token=${encodeURIComponent(token)}`;
  }

  /**
   * Get assignments for an exercise
   * @param {string} exerciseId - Exercise ID
   */
  async getExerciseAssignments(exerciseId) {
    const response = await this.get(`/exercises/${exerciseId}/assignments`);
    return response.data;
  }

  // ==================== Student Exercise API ====================

  /**
   * Grade a student's exercise
   * @param {string} studentExerciseId - Student exercise ID
   * @param {number} score - Score
   * @param {string} notes - Optional notes
   * @param {string} puzzleResults - Optional comma-separated results (1=correct, 0=wrong)
   */
  async gradeExercise(studentExerciseId, score, notes, puzzleResults = null) {
    const body = { score, notes };
    if (puzzleResults !== null) {
      body.puzzleResults = puzzleResults;
    }
    const response = await this.put(`/student-exercises/${studentExerciseId}/grade`, body);
    return response.data;
  }

  /**
   * Mark a student exercise as final (no further solving allowed)
   * @param {string} studentExerciseId - Student exercise ID
   */
  async markStudentExerciseAsFinal(studentExerciseId) {
    const response = await this.put(`/student-exercises/${studentExerciseId}/mark-final`);
    return response.data;
  }

  /**
   * Reset a student exercise score back to 0
   * @param {string} studentExerciseId - Student exercise ID
   */
  async resetStudentExerciseScore(studentExerciseId) {
    const response = await this.put(`/student-exercises/${studentExerciseId}/reset-score`);
    return response.data;
  }

  /** The points so far become the grade. */
  async finalizeExerciseScore(studentExerciseId) {
    return (await this.put(`/student-exercises/${studentExerciseId}/finalize`)).data;
  }

  /**
   * Save what a student did; the server works out the score.
   * @param {string} studentExerciseId
   * @param {object} answers - one place per puzzle, comma separated, empty means unchanged
   * @param {string} answers.puzzleResults - 1 solved, 0 solution opened
   * @param {string} answers.puzzleHints - 1 hint, 2 solution opened
   * @param {string} [answers.puzzleWrongs] - wrong moves so far
   * @returns {Promise<object>} the row as it is stored now
   */
  async saveStudentAttempt(studentExerciseId, { puzzleResults, puzzleHints, puzzleWrongs }) {
    return (await this.put(`/student-exercises/${studentExerciseId}/attempt`, { puzzleResults, puzzleHints, puzzleWrongs })).data;
  }

  /**
   * Upload answer PDF for a student exercise
   * @param {string} studentExerciseId - Student exercise ID
   * @param {File} file - PDF file
   */
  async uploadAnswerPdf(studentExerciseId, file) {
    const formData = new FormData();
    formData.append('file', file);

    const url = `${this.baseUrl}/student-exercises/${studentExerciseId}/upload`;
    const response = await fetch(url, {
      method: 'POST',
      headers: this._getAuthHeaders(),
      body: formData
    });

    const data = await response.json();

    if (!response.ok) {
      throw new ApiError(data.error || 'Upload failed', response.status, data);
    }

    return data.data;
  }

  /**
   * Get answer PDF download URL
   * @param {string} studentExerciseId - Student exercise ID
   */
  getAnswerPdfUrl(studentExerciseId) {
    const token = this._authManager?.getAccessToken() || '';
    return `${this.baseUrl}/student-exercises/${studentExerciseId}/download?token=${encodeURIComponent(token)}`;
  }

  // ==================== Video API ====================

  /** List videos. opts: { folder?, q?, limit?, offset? } */
  async getVideos(opts = {}) {
    const params = {}
    if (opts.folder) params.folder = opts.folder
    if (opts.q) params.q = opts.q
    if (opts.limit != null) params.limit = opts.limit
    if (opts.offset != null) params.offset = opts.offset
    return (await this.get('/videos', params)).data
  }

  /** Get distinct folder strings */
  async getVideoFolders() {
    return (await this.get('/videos/folders')).data
  }

  /**
   * Upload a video for the library.
   * @param {File} file
   * @param {string} [folder]
   * @param {(pct: number) => void} [onProgress]
   */
  uploadVideo(file, folder, onProgress) {
    return uploadFile(this, 'video', file, { onProgress, finish: (id) => this.post('/videos', { id, folder }) })
  }

  /** Upload a video or PDF for a lesson. @returns {Promise<{ file_path, file_name, file_size }>} */
  uploadLessonFile(file, onProgress) {
    return uploadFile(this, 'lesson', file, { onProgress, finish: (id) => this.post('/content/files', { id }) })
  }

  /** Update video fields. fields: { title?, description?, folder? } */
  async updateVideo(id, fields) {
    return (await this.put(`/videos/${id}`, fields)).data
  }

  /** Delete a video by id */
  async deleteVideo(id) {
    return this.delete(`/videos/${id}`)
  }

  // ==================== Own profile ====================
  // The password: AuthManager.changePassword, because it replaces the tokens.

  async getProfile() {
    return (await this.get('/profile')).data
  }

  async updateProfile(data) {
    return (await this.put('/profile', data)).data
  }

  /** @param {string} image - JPEG as data URL */
  async setAvatar(image) {
    return (await this.put('/profile/avatar', { image })).data
  }

  async removeAvatar() {
    return (await this.delete('/profile/avatar')).data
  }

  // ==================== User Management API (Admin) ====================

  async getUsers() {
    const response = await this.get('/users');
    return response.data;
  }

  async getUser(id) {
    const response = await this.get(`/users/${id}`);
    return response.data;
  }

  async createUser(data) {
    const response = await this.post('/users', data);
    return response.data;
  }

  async updateUser(id, data) {
    const response = await this.put(`/users/${id}`, data);
    return response.data;
  }

  async deleteUser(id) {
    const response = await this.delete(`/users/${id}`);
    return response;
  }

  // ==================== Game Analysis API ====================

  /** List the current user's game analyses (summaries; admins see all). */
  async listGameAnalyses(params = {}) {
    return (await this.get('/game-analyses', params)).data
  }

  /** Get one game analysis (full row incl. pgn + analysis_json). */
  async getGameAnalysis(id) {
    return (await this.get(`/game-analyses/${id}`)).data
  }

  /** Create game record(s) from pasted PGN text (single or multi-game). */
  async createGameAnalyses(pgn) {
    return (await this.post('/game-analyses', { pgn })).data
  }

  /** Persist computed analysis: { analysis, accuracyWhite, accuracyBlack, engine, depth }. */
  async saveGameAnalysis(id, payload) {
    return (await this.put(`/game-analyses/${id}/analysis`, payload)).data
  }

  /** Delete a game analysis by id. */
  async deleteGameAnalysis(id) {
    return this.delete(`/game-analyses/${id}`)
  }

  /** Upload one or more .pgn files (XHR for progress reporting). */
  uploadPgnFiles(files, onProgress) {
    return new Promise((resolve, reject) => {
      const formData = new FormData()
      for (const f of files) formData.append('file', f)

      const xhr = new XMLHttpRequest()
      xhr.open('POST', `${this.baseUrl}/game-analyses/upload`)
      const token = this._authManager?.getAccessToken()
      if (token) xhr.setRequestHeader('Authorization', `Bearer ${token}`)
      if (onProgress) {
        xhr.upload.addEventListener('progress', (e) => {
          if (e.lengthComputable) onProgress(Math.round((e.loaded / e.total) * 100))
        })
      }
      xhr.onload = () => {
        try {
          const data = JSON.parse(xhr.responseText)
          if (xhr.status >= 200 && xhr.status < 300) resolve(data.data || data)
          else reject(new Error(data.error || `Upload failed (${xhr.status})`))
        } catch { reject(new Error('Invalid server response')) }
      }
      xhr.onerror = () => reject(new Error('Network error during upload'))
      xhr.send(formData)
    })
  }
}

// Singleton instance
export const apiClient = new ApiClient();

export default ApiClient;
