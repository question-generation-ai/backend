import { createInterface } from 'node:readline';
import type { Readable } from 'node:stream';

export type QuestionPreview = (index: number, text: string) => void;
export interface GenerationOptions {
  temperature?: number;
  maxTokens?: number;
  preview?: QuestionPreview;
  signal?: AbortSignal;
  budget?: { remaining: number };
}

// Only reveal complete question strings. Answers, reasoning and incomplete JSON
// stay private until the normal parser and validator finish.
export async function readQuestions(stream: Readable, provider: 'gemini' | 'openai', preview: QuestionPreview) {
  let text = '';
  let offset = 0;
  let index = 0;
  const field = /"question"\s*:\s*("(?:[^"\\]|\\.)*")/g;
  const lines = createInterface({ input: stream, crlfDelay: Infinity });
  try {
    for await (const line of lines) {
      if (!line.startsWith('data:')) continue;
      const data = line.slice(5).trim();
      if (data === '[DONE]') break;
      if (!data) continue;
      const event = JSON.parse(data);
      if (event.error) throw new Error('Provider stream failed');
      const delta = provider === 'openai'
        ? event.choices?.[0]?.delta?.content
        : event.candidates?.[0]?.content?.parts?.filter((p: any) => !p.thought).map((p: any) => p.text).join('');
      if (!delta) continue;
      text += delta;
      field.lastIndex = offset;
      let match;
      while ((match = field.exec(text))) {
        offset = field.lastIndex;
        preview(index++, JSON.parse(match[1]));
      }
    }
  } finally {
    lines.close();
    stream.destroy();
  }
  if (!text) throw new Error('Empty question stream');
  return provider === 'openai'
    ? { choices: [{ message: { content: text } }] }
    : { candidates: [{ content: { parts: [{ text }] } }] };
}

// Axios returns a readable stream for non-2xx responses too. Keep the small
// provider error body for rate-limit hints and parameter compatibility.
export async function unpackProviderError(error: any) {
  const body = error.response?.data;
  if (!body?.pipe) return;
  let text = '';
  try {
    body.setEncoding('utf8');
    for await (const chunk of body) {
      text += chunk;
      if (text.length > 8192) break;
    }
    error.response.data = JSON.parse(text);
  } catch {
    error.response.data = text.slice(0, 8192);
  } finally {
    body.destroy();
  }
}
