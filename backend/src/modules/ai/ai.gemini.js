import { env } from '../../config/env.js';

export class LlmError extends Error {
  constructor(message, status) {
    super(message);
    this.name = 'LlmError';
    this.status = status;
  }
}

/**
 * Minimal Gemini generateContent client (REST, server-side only). The API key
 * is sent in a header and never leaves the backend.
 * Tests replace the implementation with setLlmClient().
 */
async function geminiGenerate({ systemInstruction, contents, tools, signal }) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(env.ai.geminiModel)}:generateContent`;
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': env.ai.geminiApiKey },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: systemInstruction }] },
      contents,
      tools: [{ functionDeclarations: tools }],
      toolConfig: { functionCallingConfig: { mode: 'AUTO' } },
      generationConfig: { temperature: 0.2, maxOutputTokens: 4096 },
    }),
    signal,
  });
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new LlmError(data?.error?.message || `Gemini returned ${res.status}`, res.status);
  const content = data?.candidates?.[0]?.content;
  if (!content?.parts?.length) {
    throw new LlmError(`Gemini returned no content (${data?.candidates?.[0]?.finishReason || data?.promptFeedback?.blockReason || 'unknown'})`);
  }
  return content; // { role: 'model', parts: [...] }
}

let client = geminiGenerate;
export function setLlmClient(fn) {
  client = fn ?? geminiGenerate;
}
export function llmGenerate(args) {
  return client(args);
}
