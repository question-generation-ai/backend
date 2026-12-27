import { PassThrough } from 'node:stream';
import { readQuestions } from '../src/services/questionStream';

it.each(['gemini', 'openai'] as const)('streams individual %s questions before the response ends', async provider => {
  const stream = new PassThrough();
  const preview = jest.fn();
  const result = readQuestions(stream, provider, preview);
  const send = (text: string) => {
    const event = provider === 'openai'
      ? { choices: [{ delta: { content: text } }] }
      : { candidates: [{ content: { parts: [{ text }] } }] };
    const line = 'data: ' + JSON.stringify(event) + '\r\n\r\n';
    stream.write(line.slice(0, 10));
    stream.write(line.slice(10));
  };
  send('{"questions":[{"ques');
  send('tion":"What is \\"g\\"?","correct_answer":"secret"},');
  await new Promise(resolve => setImmediate(resolve));
  expect(preview.mock.calls).toEqual([[0, 'What is "g"?']]);
  send('{"question":"Second?"}]}');
  stream.end('data: [DONE]\n\n');
  await result;
  expect(preview.mock.calls[1]).toEqual([1, 'Second?']);
});
