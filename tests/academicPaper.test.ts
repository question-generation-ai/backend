import { paperBody, deckHandout } from '../src/services/academicPaper';

const questions = [
  {
    type: 'multiple-choice',
    question: 'How much is 3 < 4 worth?',
    options: ['A. One', '(b) Two'],
    marks: 1,
    answer: 'secret',
  },
  { type: 'short-answer', question: 'Explain your choice.', marks: 2, correct_answer: 'Example' },
];

it('keeps the paper and key in sync without disclosing answers', () => {
  const paper = paperBody(questions, { subject: 'Math', classLevel: 'Class 9' });
  expect(paper).toContain('Maximum Marks:</b> 3');
  expect(paper).toContain('Section B');
  expect(paper).toContain('<b>2.</b> Explain');
  expect(paper).toContain('3 &lt; 4');
  expect(paper).toContain('(a) One');
  expect(paper).toContain('(b) Two');
  expect(paper).not.toContain('secret');
  expect(paper).not.toContain('Class Class');
  const key = paperBody(questions, {}, true);
  expect(key.match(/secret/g)).toHaveLength(1);
  expect(key).toContain('<b>2.</b> Explain');
});

it('does not invent marks, dates, or time limits', () => {
  const html = paperBody([{ question: 'What is energy?' }], {});
  expect(html).not.toMatch(/Maximum Marks|Time Allowed|Session|100 marks/);
});

it('preserves diagrams and excludes remote image URLs', () => {
  const html = paperBody(
    [
      { question: 'Label it', imageUrl: 'data:image/svg+xml;base64,PHN2Zy8+' },
      { question: 'Other', imageUrl: 'https://example.org/diagram' },
    ],
    {},
  );
  expect(html).toContain('data:image/svg+xml;base64,PHN2Zy8+');
  expect(html).not.toContain('example.org');
});

it('prints teaching notes and escapes slide content', () => {
  const html = deckHandout('Physics', [
    { title: 'Motion', content: '<script>', speakerNotes: 'Ask the class.' },
  ]);
  expect(html).toContain('&lt;script&gt;');
  expect(html).toContain('Ask the class.');
});
