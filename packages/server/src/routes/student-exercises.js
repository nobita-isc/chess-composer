/**
 * student-exercises.js - Student exercise grading and PDF upload routes
 */

import { Hono } from 'hono';
import { exerciseService } from '../exercises/ExerciseService.js';
import { exerciseRepository } from '../exercises/ExerciseRepository.js';
import { requireRole } from '../middleware/roleMiddleware.js';
import path from 'path';
import { fileStore } from '../files/file-store.js';
import { discardFile, saveFile } from '../files/stored-files.js';

const studentExercises = new Hono();

const MAX_FILE_SIZE = 10 * 1024 * 1024; // 10MB
const PDF_MAGIC_BYTES = Buffer.from([0x25, 0x50, 0x44, 0x46]); // %PDF

/** A student reaches only their own assignments; admins reach all. */
const ownAssignmentOnly = async (c, next) => {
  const user = c.get('user');
  if (user?.role !== 'admin') {
    const assignment = await exerciseRepository.findStudentExerciseById(c.req.param('id'));
    if (!assignment) return c.json({ success: false, error: 'Assignment not found' }, 404);
    if (!user?.student_id || assignment.student_id !== user.student_id) {
      return c.json({ success: false, error: 'This exercise is not assigned to you' }, 403);
    }
  }
  await next();
};
studentExercises.use('/:id/*', ownAssignmentOnly); // also matches '/:id' itself

studentExercises.get('/:id', async (c) => {
  try {
    const id = c.req.param('id');
    const assignment = await exerciseRepository.findStudentExerciseById(id);

    if (!assignment) return c.json({ success: false, error: 'Assignment not found' }, 404);
    return c.json({ success: true, data: assignment });
  } catch (error) {
    return c.json({ success: false, error: error.message }, 500);
  }
});

studentExercises.put('/:id/grade', requireRole('admin'), async (c) => {
  try {
    const id = c.req.param('id');
    const body = await c.req.json();
    const { score, notes, puzzleResults } = body;

    if (score === undefined || score === null) return c.json({ success: false, error: 'Score is required' }, 400);
    if (typeof score !== 'number' || score < 0) return c.json({ success: false, error: 'Score must be a non-negative number' }, 400);
    if (!Number.isInteger(score * 4)) return c.json({ success: false, error: 'Score must be in steps of 0.25' }, 400);

    if (puzzleResults !== undefined && puzzleResults !== null) {
      if (typeof puzzleResults !== 'string' || !/^[01,]*$/.test(puzzleResults)) {
        return c.json({ success: false, error: 'Invalid puzzleResults format' }, 400);
      }
    }

    const result = await exerciseService.gradeExercise(id, score, notes, puzzleResults || null);

    if (!result.success) return c.json({ success: false, error: result.error }, 400);
    return c.json({ success: true, data: result.data });
  } catch (error) {
    return c.json({ success: false, error: error.message }, 500);
  }
});

studentExercises.put('/:id/attempt', async (c) => {
  try {
    const id = c.req.param('id');
    const body = await c.req.json();
    const { puzzleResults, puzzleHints, puzzleWrongs } = body; // the score follows from them

    if (puzzleResults !== undefined && puzzleResults !== null) {
      if (typeof puzzleResults !== 'string' || !/^[01,]*$/.test(puzzleResults)) {
        return c.json({ success: false, error: 'Invalid puzzleResults format' }, 400);
      }
    }

    if (puzzleHints !== undefined && puzzleHints !== null) {
      if (typeof puzzleHints !== 'string' || !/^[012,]*$/.test(puzzleHints)) {
        return c.json({ success: false, error: 'Invalid puzzleHints format' }, 400);
      }
    }

    if (puzzleWrongs !== undefined && puzzleWrongs !== null) {
      if (typeof puzzleWrongs !== 'string' || !/^[0-9,]*$/.test(puzzleWrongs)) {
        return c.json({ success: false, error: 'Invalid puzzleWrongs format' }, 400);
      }
    }

    const result = await exerciseService.saveStudentAttempt(id, { results: puzzleResults, help: puzzleHints, wrongs: puzzleWrongs });

    if (!result.success) return c.json({ success: false, error: result.error }, 400);
    return c.json({ success: true, data: result.data });
  } catch (error) {
    return c.json({ success: false, error: error.message }, 500);
  }
});

studentExercises.post('/:id/upload', async (c) => {
  try {
    const id = c.req.param('id');

    const assignment = await exerciseRepository.findStudentExerciseById(id);
    if (!assignment) return c.json({ success: false, error: 'Assignment not found' }, 404);

    const formData = await c.req.formData();
    const file = formData.get('file');

    if (!file || !(file instanceof File)) return c.json({ success: false, error: 'PDF file is required' }, 400);
    if (!file.name.toLowerCase().endsWith('.pdf')) return c.json({ success: false, error: 'Only PDF files are allowed' }, 400);
    if (file.size > MAX_FILE_SIZE) {
      return c.json({ success: false, error: `File size exceeds maximum allowed (${MAX_FILE_SIZE / 1024 / 1024}MB)` }, 400);
    }

    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);

    if (!buffer.subarray(0, 4).equals(PDF_MAGIC_BYTES)) {
      return c.json({ success: false, error: 'Invalid PDF file format' }, 400);
    }

    const timestamp = Date.now();
    const filename = `answer_${id}_${timestamp}.pdf`;
    await saveFile(`answers/${filename}`, buffer);

    const result = await exerciseService.uploadAnswerPdf(id, filename, { byStudent: c.get('user').role !== 'admin' })
      .catch(async (error) => { await discardFile(`answers/${filename}`); throw error; });

    if (!result.success) {
      await discardFile(`answers/${filename}`);
      return c.json({ success: false, error: result.error }, 400);
    }

    return c.json({ success: true, data: { ...result.data, filename } });
  } catch (error) {
    return c.json({ success: false, error: error.message }, 500);
  }
});

studentExercises.get('/:id/download', async (c) => {
  try {
    const id = c.req.param('id');
    const assignment = await exerciseRepository.findStudentExerciseById(id);

    if (!assignment) return c.json({ success: false, error: 'Assignment not found' }, 404);
    if (!assignment.answer_pdf_path) return c.json({ success: false, error: 'No answer PDF uploaded' }, 404);

    const name = path.basename(assignment.answer_pdf_path);
    return await fileStore.respond(c, `answers/${name}`, {
      stream: true, // personal: never a link that works without a login
      headers: { 'Content-Disposition': `attachment; filename="${name.replace(/[^a-zA-Z0-9._-]/g, '_')}"` }
    });
  } catch (error) {
    return c.json({ success: false, error: error.message }, 500);
  }
});

studentExercises.put('/:id/notes', async (c) => {
  try {
    const id = c.req.param('id');
    const body = await c.req.json();
    const { notes } = body;

    const result = await exerciseRepository.updateStudentExercise(id, { notes }, { onlyOpen: c.get('user').role !== 'admin' });

    if (!result.success) return c.json({ success: false, error: result.error }, 400);
    return c.json({ success: true, data: result.data });
  } catch (error) {
    return c.json({ success: false, error: error.message }, 500);
  }
});

studentExercises.put('/:id/finalize', requireRole('admin'), async (c) => {
  try {
    const result = await exerciseService.finalizeScore(c.req.param('id'));

    if (!result.success) return c.json({ success: false, error: result.error }, 400);
    return c.json({ success: true, data: result.data });
  } catch (error) {
    return c.json({ success: false, error: error.message }, 500);
  }
});

studentExercises.put('/:id/mark-final', requireRole('admin'), async (c) => {
  try {
    const id = c.req.param('id');
    const result = await exerciseService.markExerciseAsFinal(id);

    if (!result.success) return c.json({ success: false, error: result.error }, 400);
    return c.json({ success: true, data: result.data });
  } catch (error) {
    return c.json({ success: false, error: error.message }, 500);
  }
});

studentExercises.put('/:id/reset-score', requireRole('admin'), async (c) => {
  try {
    const id = c.req.param('id');
    const result = await exerciseService.resetExerciseScore(id);

    if (!result.success) return c.json({ success: false, error: result.error }, 400);
    return c.json({ success: true, data: result.data });
  } catch (error) {
    return c.json({ success: false, error: error.message }, 500);
  }
});

export default studentExercises;
