import { Router } from 'express';
import { generateQuestions, searchQuestions, bulkGenerateQuestions, getQuestionTemplates, updateQuestionFeedback } from '../../services/question.service';
import { HtmlPdfService } from '../../services/htmlPdf.service';
import { z } from 'zod';
import { validate } from '../../middleware/validate';
import path from 'path';
import fs from 'fs';
import { QuestionValidatorService } from '../../services/questionValidator.service';

const router = Router();

const printFields = {
  schoolName: z.string().optional(), examDate: z.string().optional(),
  session: z.string().optional(), duration: z.string().optional(),
  maxMarks: z.union([z.number().positive(), z.string()]).optional(),
  instructions: z.array(z.string()).optional(),
};

function printOptions(body: any) {
  const { classLevel, schoolName, examDate, duration, session, maxMarks, instructions } = body;
  return { classLevel, schoolName, examDate, duration, session, maxMarks, instructions };
}

const generateSchema = z.object({
  board: z.enum(['icse','cbse','state']).optional(),
  syllabus: z.array(z.string().max(300)).max(300).optional(),
  ...printFields,
  customTitle: z.string().optional(),
  includeAnswers: z.boolean().optional(),
  includeExplanations: z.boolean().optional(),
  subject: z.string(),
  chapter: z.string(),
  difficulty: z.enum(['easy', 'medium', 'hard']),
  type: z.enum(['multiple-choice', 'short-answer', 'true-false', 'long-answer', 'reasoning-based', 'application-based', 'analytical', 'fill-in-the-blank', 'case-study', 'problem-solving']),
  count: z.number().int().min(1).max(100),
  concepts: z.array(z.string()).optional(),
  exclude_patterns: z.array(z.string()).optional(),
  classLevel: z.union([z.string(), z.number().transform(String)]).optional(),
  extraCommands: z.string().optional(),
  enableVisuals: z.boolean().optional(),
  visualStyle: z.enum(['auto', 'vector', 'biology-color']).optional(),
  title: z.string().optional(),
  provider: z.enum(['gemini', 'openai']).optional(),
});

// Quality validation for a single question
router.post('/validate-question', async (req, res) => {
  try {
    const { question, type } = req.body;

    if (!question || !type) {
      return res.status(400).json({
        error: 'Question object and type are required'
      });
    }

    const validation = await QuestionValidatorService.validate(question, type);

    res.json({
      success: true,
      validation,
      summary: QuestionValidatorService.getSummary(validation),
      suggestions: validation.issues
        .filter(i => i.severity === 'critical' || i.severity === 'warning')
        .map(i => i.suggestion)
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

const bulkGenerateSchema = z.object({
  requests: z.array(generateSchema),
  batch_id: z.string(),
});

const feedbackSchema = z.object({
  rating: z.number().int().min(1).max(5),
  comments: z.string().optional(),
  quality_issues: z.array(z.string()).optional(),
});

const mixedQuestionSchema = z.object({
  syllabus: z.array(z.string().max(300)).max(300).optional(),
  ...printFields,
  board: z.enum(['icse', 'cbse', 'state']).optional(),
  examMode: z.enum(['board', 'jee', 'neet']).optional(),
  subject: z.string(),
  chapter: z.string(),
  difficulty: z.enum(['easy', 'medium', 'hard']),
  classLevel: z.union([z.string(), z.number().transform(String)]).optional(),
  concepts: z.array(z.string()).optional(),
  extraCommands: z.string().optional(),
  title: z.string().optional(),
  customTitle: z.string().optional(),
  includeAnswers: z.boolean().optional(),
  includeExplanations: z.boolean().optional(),
  enableVisuals: z.boolean().optional(),
  visualStyle: z.enum(['auto', 'vector', 'biology-color']).optional(),
  provider: z.enum(['gemini', 'openai']).optional(),
  questionTypes: z.array(z.object({
    type: z.enum(['multiple-choice', 'short-answer', 'true-false', 'long-answer', 'reasoning-based', 'application-based', 'analytical', 'fill-in-the-blank', 'case-study', 'problem-solving']),
    count: z.number().int().min(1).max(100)
  })).min(1)
});

// A/B testing schema (same as generateSchema but without provider override)
const abGenerateSchema = z.object({
  subject: z.string(),
  chapter: z.string(),
  difficulty: z.enum(['easy', 'medium', 'hard']),
  type: z.enum(['multiple-choice', 'short-answer', 'true-false', 'long-answer', 'reasoning-based', 'application-based', 'analytical', 'fill-in-the-blank', 'case-study', 'problem-solving']),
  count: z.number().int().min(1).max(100),
  concepts: z.array(z.string()).optional(),
  exclude_patterns: z.array(z.string()).optional(),
  classLevel: z.union([z.string(), z.number().transform(String)]).optional(),
  extraCommands: z.string().optional(),
  title: z.string().optional(),
});

const abFeedbackSchema = z.object({
  selection: z.enum(['gemini', 'openai']),
  reason: z.string().optional(),
});

router.post('/generate', validate(generateSchema), async (req, res) => {
  try {
    const params = req.body;
    const result = await generateQuestions(params);
    res.json(result);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Mixed question types generation
router.post('/generate-mixed', validate(mixedQuestionSchema), async (req, res) => {
  try {
    const params = req.body;
    const { generateMixedQuestions } = await import('../../services/question.service');
    if (req.headers.accept === 'application/x-ndjson') {
      res.set({ 'Cache-Control': 'no-store, no-transform', 'X-Accel-Buffering': 'no' });
      res.type('application/x-ndjson').flushHeaders();
      const controller = new AbortController();
      const cancel = () => controller.abort();
      res.once('close', cancel);
      const heartbeat = setInterval(() => { if (!res.destroyed) res.write('\n'); }, 10000);
      try {
        const seen = new Map<number, string>();
        const data = await generateMixedQuestions(params, (index, text) => {
          if (res.destroyed || !text || seen.get(index) === text) return;
          seen.set(index, text);
          res.write(JSON.stringify({ type: 'draft', index, title: 'Question ' + (index + 1), text }) + '\n');
        }, controller.signal);
        if (res.destroyed) return;
        res.end(JSON.stringify({ type: data.metadata.source === 'error' ? 'error' : 'result', data }) + '\n');
      } catch {
        if (!res.destroyed) res.end('{"type":"error"}\n');
      } finally {
        clearInterval(heartbeat);
        res.off('close', cancel);
      }
      return;
    }
    const result = await generateMixedQuestions(params);
    res.json(result);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// A/B generate: returns two sets, one from Gemini and one from OpenAI
router.post('/ab-generate', validate(abGenerateSchema), async (req, res) => {
  try {
    const baseParams = req.body;
    const [gemini, openai] = await Promise.all([
      generateQuestions({ ...baseParams, provider: 'gemini' }),
      generateQuestions({ ...baseParams, provider: 'openai' }),
    ]);
    res.json({ gemini, openai });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// A/B feedback placeholder
router.post('/ab-feedback', validate(abFeedbackSchema), async (req, res) => {
  try {
    const { selection, reason } = req.body;
    console.log('[AB Feedback]', { selection, reason });
    res.json({ success: true });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

router.get('/search', async (req, res) => {
  try {
    const query = req.query;
    const questions = await searchQuestions(query);
    res.json({ questions });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

router.post('/bulk-generate', validate(bulkGenerateSchema), async (req, res) => {
  try {
    const { requests, batch_id } = req.body;
    const result = await bulkGenerateQuestions(requests, batch_id);
    res.json(result);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Quality report for an array of questions
router.post('/quality-report', async (req, res) => {
  try {
    const { questions, type } = req.body;

    if (!Array.isArray(questions) || questions.length === 0) {
      return res.status(400).json({
        error: 'Questions array is required'
      });
    }

    const validations = await Promise.all(
      questions.map(q => QuestionValidatorService.validate(q, type))
    );

    const report = {
      totalQuestions: questions.length,
      validQuestions: validations.filter(v => v.isValid).length,
      invalidQuestions: validations.filter(v => !v.isValid).length,
      averageScore: validations.reduce((sum, v) => sum + v.score, 0) / validations.length,
      averageMetrics: {
        clarity: validations.reduce((sum, v) => sum + v.metrics.clarity, 0) / validations.length,
        pedagogicalValue: validations.reduce((sum, v) => sum + v.metrics.pedagogicalValue, 0) / validations.length,
        technicalCorrectness: validations.reduce((sum, v) => sum + v.metrics.technicalCorrectness, 0) / validations.length
      },
      criticalIssues: validations.flatMap(v => v.issues.filter(i => i.severity === 'critical')).length,
      warnings: validations.flatMap(v => v.issues.filter(i => i.severity === 'warning')).length,
      detailedResults: validations.map((v, idx) => ({
        questionNumber: idx + 1,
        isValid: v.isValid,
        score: v.score,
        summary: QuestionValidatorService.getSummary(v),
        topIssues: v.issues.slice(0, 3)
      }))
    };

    res.json({
      success: true,
      report
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Visual question generation endpoint
router.post('/generate-visual', validate(generateSchema), async (req, res) => {
  try {
    const params = { ...req.body, enableVisuals: req.body.enableVisuals ?? true };
    const result = await generateQuestions(params);
    res.json(result);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

router.get('/templates', async (req, res) => {
  try {
    const result = await getQuestionTemplates();
    res.json(result);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// System diagnostics endpoint
router.get('/diagnostics', async (req, res) => {
  try {
    const { DiagnosticsService } = await import('../../services/diagnostics.service');
    const result = await DiagnosticsService.runCompleteDiagnostics();
    res.json(result);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// System status endpoint
router.get('/status', async (req, res) => {
  try {
    const { DiagnosticsService } = await import('../../services/diagnostics.service');
    const result = await DiagnosticsService.getSystemStatus();
    res.json(result);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

router.put('/:id/feedback', validate(feedbackSchema), async (req, res) => {
  try {
    const { id } = req.params;
    const feedback = req.body;
    const result = await updateQuestionFeedback(id, feedback);
    res.json(result);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

router.post('/deck-handout', validate(z.object({
  title: z.string(), subject: z.string().optional(), grade: z.string().optional(),
  slides: z.array(z.object({
    title: z.string(), content: z.string().nullish(), slideType: z.string().nullish(),
    headline: z.string().nullish(), objective: z.string().nullish(),
    speakerNotes: z.string().nullish(), bloom_level: z.string().nullish(),
  })).min(1),
})), async (req,res,next) => {
  try {
    const { title, slides, subject, grade } = req.body;
    res.type('application/pdf').send(await HtmlPdfService.generateDeckPDF(title, slides, subject, grade));
  } catch (error) { next(error); }
});

// Create PDF from existing questions (no new generation)
router.post('/create-pdf', async (req, res) => {
  try {
    const { questions, subject, chapter, difficulty, customTitle, includeAnswers = false, includeExplanations = false } = req.body;

    if (!questions || !Array.isArray(questions) || questions.length === 0) {
      return res.status(400).json({ error: 'Questions array is required' });
    }

    // Generate PDF from provided questions
    const pdfBuffer = await HtmlPdfService.generateQuestionPDF(questions, {
      ...printOptions(req.body),
      title: req.body.title || 'Chapter Test',
      subject,
      chapter,
      difficulty,
      includeAnswers,
      includeExplanations,
      customTitle
    });

    // Generate filename for download
    const timestamp = Date.now();
    const filename = `questions_${timestamp}.pdf`;

    // Set headers for direct PDF download
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.setHeader('Content-Length', pdfBuffer.length.toString());

    console.log(`[Create PDF Route] Sending PDF directly - Size: ${pdfBuffer.length} bytes`);

    // Send PDF buffer directly
    res.send(pdfBuffer);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Generate PDF with questions
router.post('/generate-pdf', validate(generateSchema), async (req, res) => {
  try {
    const params = req.body;
    const { includeAnswers = false, includeExplanations = false, subject, chapter, difficulty, customTitle } = req.body;

    // Generate questions
    const result = await generateQuestions(params);
    const questions = Array.isArray(result.questions) ? result.questions : [result.questions];

    // Generate PDF
    const pdfBuffer = await HtmlPdfService.generateQuestionPDF(questions, {
      ...printOptions(req.body),
      title: req.body.title || 'Chapter Test',
      subject,
      chapter,
      difficulty,
      includeAnswers,
      includeExplanations,
      customTitle
    });

    // Generate filename for download
    const timestamp = Date.now();
    const filename = `questions_${timestamp}.pdf`;

    // Set headers for direct PDF download
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.setHeader('Content-Length', pdfBuffer.length.toString());

    console.log(`[PDF Route] Sending PDF directly - Size: ${pdfBuffer.length} bytes`);

    // Send PDF buffer directly
    res.send(pdfBuffer);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Create answer key PDF from existing questions
router.post('/create-answer-key', async (req, res) => {
  try {
    const { questions, subject, chapter, difficulty, customTitle } = req.body;

    if (!questions || !Array.isArray(questions) || questions.length === 0) {
      return res.status(400).json({ error: 'Questions array is required' });
    }

    // Generate answer key PDF from provided questions
    const pdfBuffer = await HtmlPdfService.generateAnswerKeyPDF(questions, {
      ...printOptions(req.body),
      title: req.body.title || 'Chapter Test',
      subject,
      chapter,
      difficulty,
      customTitle
    });

    // Generate filename for download
    const timestamp = Date.now();
    const filename = `answer_key_${timestamp}.pdf`;

    // Set headers for direct PDF download
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.setHeader('Content-Length', pdfBuffer.length.toString());

    console.log(`[Create Answer Key Route] Sending PDF directly - Size: ${pdfBuffer.length} bytes`);

    // Send PDF buffer directly
    res.send(pdfBuffer);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Generate answer key PDF
router.post('/generate-answer-key', validate(generateSchema), async (req, res) => {
  try {
    const params = req.body;

    // Generate questions
    const result = await generateQuestions(params);
    const questions = Array.isArray(result.questions) ? result.questions : [result.questions];

    // Generate answer key PDF
    const { subject, chapter, difficulty, customTitle } = req.body;

    const pdfBuffer = await HtmlPdfService.generateAnswerKeyPDF(questions, {
      ...printOptions(req.body),
      title: req.body.title || 'Chapter Test',
      subject,
      chapter,
      difficulty,
      customTitle
    });

    // Generate filename for download
    const timestamp = Date.now();
    const filename = `answer_key_${timestamp}.pdf`;

    // Set headers for direct PDF download
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.setHeader('Content-Length', pdfBuffer.length.toString());

    console.log(`[Answer Key Route] Sending PDF directly - Size: ${pdfBuffer.length} bytes`);

    // Send PDF buffer directly
    res.send(pdfBuffer);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Only pass printable fields to Chromium. Never load a URL supplied by a client.
const answerValue = z.union([z.string(), z.number(), z.boolean(), z.array(z.string())]).nullish();
const mixedExportSchema = mixedQuestionSchema.extend({
  questions: z.array(z.object({
    question: z.string().min(1),
    marks: z.number().positive().optional(),
    type: z.union([mixedQuestionSchema.shape.questionTypes.element.shape.type,z.literal('questions')]),
    options: z.array(z.string()).nullish(),
    answer: answerValue,
    correct_answer: answerValue,
    explanation: z.string().nullish(),
    hint: z.string().nullish(),
    imageUrl: z.string().regex(/^data:image\/(?:svg\+xml|png|jpeg|webp);base64,[A-Za-z0-9+/]+=*$/).nullish(),
  })).min(1).optional(),
});

async function exportQuestions(params: any) {
  if (params.questions) return params.questions;
  // Compatibility for older clients which download directly without a preview.
  const { generateMixedQuestions } = await import('../../services/question.service');
  const result = await generateMixedQuestions(params);
  if (!result.questions.length) throw new Error('No questions available for export');
  return result.questions;
}

// Generate PDF with mixed question types
router.post('/generate-mixed-pdf', validate(mixedExportSchema), async (req, res) => {
  try {
    const params = req.body;
    const { includeAnswers = false, includeExplanations = false, subject, chapter, difficulty, customTitle } = req.body;

    const questions = await exportQuestions(params);

    // Generate PDF
    const pdfBuffer = await HtmlPdfService.generateQuestionPDF(questions, {
      ...printOptions(req.body),
      title: req.body.title || 'Chapter Test',
      subject,
      chapter,
      difficulty,
      includeAnswers,
      includeExplanations,
      customTitle
    });

    // Generate filename for download
    const timestamp = Date.now();
    const filename = `mixed_questions_${timestamp}.pdf`;

    // Set headers for direct PDF download
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.setHeader('Content-Length', pdfBuffer.length.toString());

    console.log(`[Mixed PDF Route] Sending PDF directly - Size: ${pdfBuffer.length} bytes`);

    // Send PDF buffer directly
    res.send(pdfBuffer);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Generate answer key PDF for mixed questions
router.post('/generate-mixed-answer-key', validate(mixedExportSchema), async (req, res) => {
  try {
    const params = req.body;

    const questions = await exportQuestions(params);

    // Generate answer key PDF
    const { subject, chapter, difficulty, customTitle } = req.body;

    const pdfBuffer = await HtmlPdfService.generateAnswerKeyPDF(questions, {
      ...printOptions(req.body),
      title: req.body.title || 'Chapter Test',
      subject,
      chapter,
      difficulty,
      customTitle
    });

    // Generate filename for download
    const timestamp = Date.now();
    const filename = `mixed_answer_key_${timestamp}.pdf`;

    // Set headers for direct PDF download
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.setHeader('Content-Length', pdfBuffer.length.toString());

    console.log(`[Mixed Answer Key Route] Sending PDF directly - Size: ${pdfBuffer.length} bytes`);

    // Send PDF buffer directly
    res.send(pdfBuffer);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Legacy download endpoint - no longer needed with direct streaming
// Keeping for backward compatibility but will return 404
router.get('/download-pdf/:filename', async (req, res) => {
  console.log(`[Download] Legacy endpoint called - PDFs now stream directly`);
  res.status(404).json({
    error: 'File-based downloads no longer supported. PDFs are now streamed directly.',
    message: 'Please regenerate your PDF to download.'
  });
});

export default router;
