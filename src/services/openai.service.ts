import { GenerationOptions, readQuestions, unpackProviderError } from './questionStream';
import axios from 'axios';
import logger from '../utils/logger';

const OPENAI_API_URL = process.env.OPENAI_API_URL || 'https://api.openai.com/v1/chat/completions';
const OPENAI_API_KEY = process.env.OPENAI_API_KEY;
const OPENAI_MODEL = process.env.OPENAI_MODEL || 'gpt-5.6-luna';

export class OpenAIService {
  static async generateContent(
    prompt: string,
    maxRetries = 3,
    options: GenerationOptions = {}
  ): Promise<any> {
    if (!OPENAI_API_KEY) {
      throw new Error('Missing OPENAI_API_KEY');
    }

    const tokenLimit = options.maxTokens ?? (process.env.MAX_TOKENS ? parseInt(process.env.MAX_TOKENS, 10) : 32768);
    let attempt = 0;
    let lastError: any = null;
    let useMaxCompletionTokens = true;

    while (attempt < maxRetries) {
      if (options.signal?.aborted) throw new Error('Generation cancelled');
      if (options.budget) options.budget.remaining--;
      try {
        // gpt-5.6-luna only supports the default temperature (1).
        // top_p and temperature are omitted intentionally.
        const payload: any = {
          model: OPENAI_MODEL,
          ...(options.preview ? { stream: true } : {}),
          messages: [
            {
              role: 'system',
              content: 'You are an expert educational question generator. Output strictly valid JSON as a single object with a top-level "questions" array, and do not include markdown or prose.'
            },
            { role: 'user', content: prompt }
          ],
          response_format: { type: 'json_object' },
        };

        if (useMaxCompletionTokens) {
          payload.max_completion_tokens = tokenLimit;
        } else {
          payload.max_tokens = tokenLimit;
        }

        const response = await axios.post(
          OPENAI_API_URL,
          payload,
          {
            ...(options.signal ? { signal: options.signal } : {}),
            ...(options.preview ? { responseType: 'stream' as const } : {}),
            timeout: 30000,
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${OPENAI_API_KEY}`
            }
          }
        );
        logger.info('OpenAI API success');
        if (options.preview && response.data?.pipe) {
          const contentType = response.headers?.['content-type'];
          if (typeof contentType === 'string' && contentType.includes('application/json')) {
            let body = '';
            response.data.setEncoding('utf8');
            for await (const chunk of response.data) body += chunk;
            return JSON.parse(body);
          }
          return await readQuestions(response.data, 'openai', options.preview);
        }
        return response.data;
      } catch (err: any) {
        lastError = err;
        await unpackProviderError(err);
        if (options.signal?.aborted) throw err;
        if (options.budget && options.budget.remaining <= 0) throw err;
        const detail = String(err?.response?.data ? JSON.stringify(err.response.data) : err.message);
        logger.error(`OpenAI API error (attempt ${attempt + 1}): ${detail}`);

        if (options.preview && err.response?.status === 400 && /stream.*(unsupported|not supported)|unsupported.*stream/i.test(detail)) {
          options = { ...options, preview: undefined };
        } else if (detail.includes('max_completion_tokens') && detail.includes('unsupported')) {
          useMaxCompletionTokens = false;
        } else if (detail.includes('max_tokens') && detail.includes('max_completion_tokens')) {
          useMaxCompletionTokens = !useMaxCompletionTokens;
        } else {
          const status = err.response?.status;
          if (status >= 400 && status < 500 && ![408, 429].includes(status)) throw err;
        }

        if (attempt === maxRetries - 1) throw err;
        await new Promise((res) => setTimeout(res, 1000 * Math.pow(2, attempt)));
      }
      attempt++;
    }
    throw lastError;
  }
}
