import {
  assess,
  checkOptions,
  diagramConflict,
  moderate,
  syllabus,
  Verdict,
} from '../src/services/academicValidation';
import { GeminiAIService } from '../src/services/ai.service';
import { generateQuestions } from '../src/services/question.service';
jest.mock('../src/services/ai.service', () => ({ GeminiAIService: { generateContent: jest.fn() } }));
jest.mock('../src/services/qualityMonitoring.service', () => ({
  QualityMonitoringService: { trackQuestionQuality: jest.fn() },
}));
const provider = GeminiAIService.generateContent as jest.Mock;
const params = {
  type: 'multiple-choice',
  difficulty: 'medium',
  subject: 'Physics',
  chapter: 'Electricity',
  classLevel: '10',
  board: 'icse',
  count: 2,
};
const base = {
  type: 'multiple-choice',
  question: 'Which device measures current in a circuit?',
  correct_answer: 'B) Ammeter',
  options: ['A) Voltmeter', 'B) Ammeter', 'C) Balance', 'D) Stopwatch'],
  explanation: 'Because an ammeter measures the flow of charge per second.',
  difficulty_score: 3,
};
const verdict: Verdict = {
  id: 0,
  answers: [1],
  alignment: 'yes',
  diagram: 'yes',
  level: 3,
  uncertain: false,
};
const respond = (...questions: any[]) => ({
  candidates: [{ content: { parts: [{ text: JSON.stringify({ questions }) }] } }],
});
const original = process.env;
beforeEach(() => {
  provider.mockReset();
  process.env = { ...original, GEMINI_API_KEY: 'synthetic', QUESTION_REVIEW: 'on' };
});
afterEach(() => {
  process.env = original;
});
test('rejects equivalent, conflicting, ambiguous and multiple choices', () => {
  expect(checkOptions(['A. 1/2', 'B. 50%', 'C. 1', 'D. 3'], 'B').error).toBeTruthy();
  expect(checkOptions(['A) Red', 'B) red', 'Green', 'Yellow'], 'Red').error).toBeTruthy();
  expect(checkOptions(base.options, 'A) Ammeter').error).toBeTruthy();
  expect(checkOptions(base.options, 'meter').error).toBeTruthy();
  expect(checkOptions(base.options, 'A and B').error).toBeTruthy();
  expect(checkOptions(base.options, '(B)').index).toBe(1);
  expect(checkOptions(['1 A', '1 a', '20 A', '50 A'], '1 A').index).toBe(0);
});
test('matches SVG data to stem values, shapes and topology', () => {
  const circuit: any = {
    type: 'circuit',
    elements: ['battery', 'parallel_branch', 'resistor'],
    labels: ['12 V', '4 Ω', '6 Ω'],
  };
  expect(diagramConflict('Parallel 12 V with 4 Ω and 6 Ω', circuit)).toBeUndefined();
  expect(diagramConflict('Parallel 9 V with 4 Ω and 6 Ω', circuit)).toBeTruthy();
  expect(diagramConflict('Series connection', circuit)).toBeTruthy();
  expect(
    diagramConflict('Plot y = -2x + 1.', {
      type: 'coordinate_graph',
      labels: [],
      elements: ['line'],
      data: { coefficients: [2, 1] },
    }),
  ).toBeTruthy();
  expect(
    diagramConflict('Triangle with legs 5 and 6', {
      type: 'geometry',
      elements: ['right_triangle'],
      labels: [],
      data: { legs: [3, 4] },
    }),
  ).toBeTruthy();
});
test('flags mismatched scope, ambiguous keys and difficulty without confusing boards', () => {
  expect(syllabus({ ...params, board: 'cbse' })).toEqual([]);
  expect(assess(base, params, 3, { ...verdict, alignment: 'no' }).failed).toHaveLength(1);
  expect(assess(base, params, 3, { ...verdict, answers: [1, 2] }).failed).toHaveLength(1);
  expect(assess(base, params, 3, { ...verdict, level: 5 }).failed).toHaveLength(1);
  expect(assess(base, params, 3, { ...verdict, level: 2 }).warnings.join()).toContain('easy');
});
test('only regenerates the failing item, without giving the reviewer the proposed key', async () => {
  const second = { ...base, question: 'Which instrument measures the rate of charge flow?' };
  const replacement = {
    ...base,
    question: 'Which instrument should be wired in series to measure electric current?',
  };
  provider
    .mockResolvedValueOnce(respond(base, second))
    .mockResolvedValueOnce(respond(verdict, { ...verdict, id: 1, answers: [0, 1] }))
    .mockResolvedValueOnce(respond(replacement))
    .mockResolvedValueOnce(respond(verdict));
  const result = await generateQuestions(params);
  expect(result.questions.map((q) => q.question)).toEqual([base.question, replacement.question]);
  expect(result.questions[1].validation.regenerated).toBe(true);
  expect(provider.mock.calls[1][0]).not.toContain('correct_answer');
  expect(provider.mock.calls[1][0]).not.toContain(base.explanation);
  expect(provider.mock.calls[2][0]).toContain('Multiple defensible options');
  expect(provider).toHaveBeenCalledTimes(4);
});
test('invalid reviews and unavailable reviewers are never treated as passes', async () => {
  provider.mockResolvedValueOnce(respond(verdict, verdict));
  expect(await moderate([base, base], params)).toEqual([]);
  provider.mockResolvedValueOnce(respond(base)).mockRejectedValueOnce(Error('quota'));
  const result = await generateQuestions({ ...params, count: 1 });
  expect(result.questions[0].validation.confidence).toBe('low');
});
test('persistent disagreement exhausts the retry limit without returning rejected questions', async () => {
  for (let i = 0; i < 3; i++)
    provider
      .mockResolvedValueOnce(respond(base))
      .mockResolvedValueOnce(respond({ ...verdict, answers: [0] }));
  const result = await generateQuestions({ ...params, count: 1 });
  expect(result.questions).toHaveLength(0);
  expect(provider).toHaveBeenCalledTimes(6);
});
