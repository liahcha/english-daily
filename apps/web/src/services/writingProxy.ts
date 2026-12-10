import {
  WritingGradeResponseSchema,
  gradeWritingFallback,
  sanitizeWritingInput,
  type QuizItem,
  type WritingGradeResponse,
} from '@routine/core';

export interface GradeWritingOptions {
  item: QuizItem;
  myAnswer: string;
  timeoutMs?: number;
}

export interface GradeWritingOutcome {
  result: WritingGradeResponse;
  source: 'proxy' | 'fallback';
  timedOut?: boolean;
  errorMessage?: string;
}

/**
 * Calls the server-side Q7 writing grading proxy (Cloudflare Workers -> Gemini 2.5 Pro).
 * NEVER exposes or calls Gemini directly from the browser (Spec 3.6 & QA-SEC-02).
 * Handles >8s latency timeout gracefully with retry + local fallback (QA-QZ-06).
 */
export async function requestWritingGrade({
  item,
  myAnswer,
  timeoutMs = 8000,
}: GradeWritingOptions): Promise<GradeWritingOutcome> {
  const cleanAnswer = sanitizeWritingInput(myAnswer);
  const proxyUrl = import.meta.env.VITE_WRITING_PROXY_URL as string | undefined;

  if (!proxyUrl || (typeof navigator !== 'undefined' && !navigator.onLine)) {
    return {
      result: gradeWritingFallback(item, cleanAnswer),
      source: 'fallback',
    };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await fetch(proxyUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify({
        prompt: item.prompt,
        targetExpression: item.rubric?.targetExpression ?? '',
        myAnswer: cleanAnswer,
        referenceAnswer: item.answer,
      }),
    });

    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }

    const json = (await res.json()) as unknown;
    const parsed = WritingGradeResponseSchema.parse(json);
    return { result: parsed, source: 'proxy' };
  } catch (err) {
    const isAbort = err instanceof DOMException && err.name === 'AbortError';
    return {
      result: gradeWritingFallback(item, cleanAnswer),
      source: 'fallback',
      timedOut: isAbort,
      errorMessage: isAbort
        ? 'AI 첨삭 응답이 8초를 초과해 기본 채점으로 안내했습니다. 다시 시도할 수 있습니다.'
        : '네트워크 문제로 기본 채점으로 안내했습니다. 다시 시도할 수 있습니다.',
    };
  } finally {
    clearTimeout(timer);
  }
}
