import fs from 'node:fs/promises';
import path from 'node:path';
import {
  DailyContentSchema,
  LlmAiReviewOutputSchema,
  LlmQuizOutputSchema,
  LlmScriptOutputSchema,
  StudyNoteSchema,
  ensureBalancedOptionPositions,
  generateRuleBasedFallbackQuizzes,
  getKstParts,
  hasOptionPositionStreak,
  pad2,
  toKstDateKey,
  type ContentReview,
  type ContentStatus,
  type Course,
  type DailyContent,
  type QuizItem,
  type ScriptLine,
  type StudyNote,
} from '@routine/core';

export interface RawTranscriptSegment {
  text: string;
  startMs: number;
  endMs: number;
  confidence: number;
}

export interface IngestDependencies {
  fetchTranscript: (course: Course, dateKey: string) => Promise<{
    holiday?: boolean;
    dayNo: number;
    title: string;
    titleKo: string;
    audioRef: string;
    durationSec: number;
    segments: RawTranscriptSegment[];
  }>;
  callGeminiJson: (params: {
    model: string;
    systemPrompt: string;
    userPayload: string;
    temperature: number;
  }) => Promise<unknown>;
  upsertContent: (content: DailyContent) => Promise<void>;
  notifyOps: (message: string) => Promise<void>;
  retryDelayMs?: number;
  promptVersion?: string;
}

const MAX_STREAM_RETRIES = 3;
const STT_CONFIDENCE_THRESHOLD = 0.7;

export async function loadPromptFile(promptVersion: string, filename: string): Promise<string> {
  const promptPath = path.resolve(process.cwd(), '../../prompts', promptVersion, filename);
  return fs.readFile(promptPath, 'utf-8');
}

export function applySttConfidenceFilter(segments: RawTranscriptSegment[]): {
  sanitizedText: string;
  avgConfidence: number;
  lowConfidenceCount: number;
} {
  if (segments.length === 0) {
    return { sanitizedText: '', avgConfidence: 0, lowConfidenceCount: 0 };
  }
  let sum = 0;
  let lowCount = 0;
  const lines = segments.map((seg, idx) => {
    sum += seg.confidence;
    if (seg.confidence < STT_CONFIDENCE_THRESHOLD) {
      lowCount += 1;
      return `[${idx}|${seg.startMs}-${seg.endMs}] [불명] ${seg.text}`;
    }
    return `[${idx}|${seg.startMs}-${seg.endMs}] ${seg.text}`;
  });
  return {
    sanitizedText: lines.join('\n'),
    avgConfidence: Math.round((sum / segments.length) * 100) / 100,
    lowConfidenceCount: lowCount,
  };
}

/**
 * Calls Gemini with Zod schema validation and 1 retry at temperature 0.0 (Spec 3.2 & 3.6).
 */
async function callWithSchemaRetry<T>(
  deps: IngestDependencies,
  params: {
    model: string;
    systemPrompt: string;
    userPayload: string;
    schema: { parse: (v: unknown) => T };
    initialTemp?: number;
  },
): Promise<T> {
  try {
    const raw = await deps.callGeminiJson({
      model: params.model,
      systemPrompt: params.systemPrompt,
      userPayload: params.userPayload,
      temperature: params.initialTemp ?? 0.2,
    });
    return params.schema.parse(raw);
  } catch {
    const retryRaw = await deps.callGeminiJson({
      model: params.model,
      systemPrompt: params.systemPrompt,
      userPayload: params.userPayload,
      temperature: 0.0,
    });
    return params.schema.parse(retryRaw);
  }
}

/**
 * Deterministic 7-point quality check used as safety guard alongside P5 AI Instructor Review.
 */
export function runDeterministicChecklist(params: {
  script: ScriptLine[];
  note: StudyNote | null;
  quiz: QuizItem[];
  lowConfidenceCount: number;
}): { score: number; passed: boolean; reasons: string[] } {
  const reasons: string[] = [];
  let score = 0;

  // 1. Script present & no excessive unclear markers
  if (params.script.length >= 2 && params.lowConfidenceCount === 0) score += 1;
  else reasons.push('STT 신뢰도 미달 구간 존재');

  // 2. Korean translations present
  if (params.script.every((l) => l.ko.trim().length >= 3 && !l.ko.includes('준비 중'))) score += 1;
  else reasons.push('한국어 대역 보강 필요');

  // 3. Key expressions present
  if (params.note && params.note.keyExpressions.length >= 3) score += 1;
  else reasons.push('핵심표현 부족');

  // 4. Examples present
  if (params.note && params.note.keyExpressions.every((e) => e.examples.length >= 1)) score += 1;
  else reasons.push('예문 누락');

  // 5. Quiz unique answer & no 3-streak index bias
  const quizValid =
    params.quiz.length >= 4 &&
    params.quiz.every((q) => !q.options || q.options.includes(q.answer)) &&
    !hasOptionPositionStreak(params.quiz);
  if (quizValid) score += 1;
  else reasons.push('퀴즈 정답·보기 균형 검토 필요');

  // 6. Korean explanations present
  if (params.quiz.length > 0 && params.quiz.every((q) => q.explanationKo.trim().length >= 4)) {
    score += 1;
  } else {
    reasons.push('퀴즈 해설 부족');
  }

  // 7. Valid CEFR levels
  if (params.note && params.note.keyExpressions.every((e) => ['A2', 'B1', 'B2', 'C1'].includes(e.level))) {
    score += 1;
  } else {
    reasons.push('CEFR 레벨 표기 누락');
  }

  return { score, passed: score >= 6, reasons };
}

export async function runDailyIngest(
  course: Course,
  dateKey: string = toKstDateKey(new Date()),
  deps: IngestDependencies,
): Promise<DailyContent> {
  const contentId = `${course}_${dateKey}`;
  const promptVersion = deps.promptVersion ?? 'v1';
  const airedAt = course === 'ipteu' ? '06:00' : '06:20';
  const ebsUrl =
    course === 'ipteu' ? 'https://home.ebs.co.kr/speakinge' : 'https://home.ebs.co.kr/listeninge';

  let acquired: Awaited<ReturnType<IngestDependencies['fetchTranscript']>> | null = null;
  let lastError: unknown = null;

  for (let attempt = 1; attempt <= MAX_STREAM_RETRIES; attempt++) {
    try {
      acquired = await deps.fetchTranscript(course, dateKey);
      break;
    } catch (err) {
      lastError = err;
      if (attempt < MAX_STREAM_RETRIES) {
        await sleep(deps.retryDelayMs ?? 100);
      }
    }
  }

  if (!acquired) {
    const failedDoc: DailyContent = {
      id: contentId,
      course,
      date: dateKey,
      dayNo: 1,
      title: 'Broadcast Capture Failed',
      titleKo: '콘텐츠 준비에 문제가 있어요',
      difficultyRange: course === 'ipteu' ? 'B1–B2' : 'B2–C1',
      topicCategory: '일상·루틴',
      airedAt,
      audioRef: '',
      durationSec: 0,
      status: 'failed',
      ebsUrl,
      script: [],
      note: null,
      quiz: [],
      review: { reviewerType: 'ai', edits: [], comment: `수집 실패: ${String(lastError)}` },
      meta: {
        model: 'gemini-2.5-flash',
        promptVersion,
        generatedAt: new Date().toISOString(),
        sttConfidence: 0,
      },
    };
    await deps.upsertContent(failedDoc);
    await deps.notifyOps(`[Routine Ingest FAILED] ${contentId}: ${String(lastError)}`);
    return failedDoc;
  }

  if (acquired.holiday) {
    const holidayDoc: DailyContent = {
      id: contentId,
      course,
      date: dateKey,
      dayNo: acquired.dayNo,
      title: 'No Broadcast Today',
      titleKo: '오늘은 방송 휴일입니다',
      difficultyRange: course === 'ipteu' ? 'B1–B2' : 'B2–C1',
      topicCategory: '일상·루틴',
      airedAt,
      audioRef: '',
      durationSec: 0,
      status: 'no_broadcast',
      ebsUrl,
      script: [],
      note: null,
      quiz: [],
      review: { reviewerType: 'ai', edits: [] },
      meta: {
        model: 'gemini-2.5-flash',
        promptVersion,
        generatedAt: new Date().toISOString(),
        sttConfidence: 1,
      },
    };
    await deps.upsertContent(holidayDoc);
    return holidayDoc;
  }

  const stt = applySttConfidenceFilter(acquired.segments);
  const p1Prompt = await safeLoadPrompt(promptVersion, 'p1-script-refine.md', 'Refine STT script.');
  const p2Prompt = await safeLoadPrompt(promptVersion, 'p2-study-note.md', 'Generate study note.');
  const p3Prompt = await safeLoadPrompt(promptVersion, 'p3-quiz-generate.md', 'Generate quizzes.');
  const p5Prompt = await safeLoadPrompt(
    promptVersion,
    'p5-ai-instructor-review.md',
    'Review and verify script, note, and quiz against 7-point checklist.',
  );

  // Step 1: Script refinement (P1)
  let script: ScriptLine[] = [];
  try {
    const refined = await callWithSchemaRetry(deps, {
      model: 'gemini-2.5-flash',
      systemPrompt: p1Prompt,
      userPayload: stt.sanitizedText,
      schema: LlmScriptOutputSchema,
    });
    script = refined.script.map((line) => ({ ...line, highlights: [] }));
  } catch {
    script = acquired.segments.map((seg, idx) => ({
      idx,
      speaker: idx % 2 === 0 ? 'A' : 'B',
      en: seg.confidence < STT_CONFIDENCE_THRESHOLD ? `[불명] ${seg.text}` : seg.text,
      ko: '한국어 대역 준비 중입니다.',
      startMs: seg.startMs,
      endMs: seg.endMs,
      highlights: [],
    }));
  }

  // Step 2: Study Note (P2)
  let note: StudyNote | null = null;
  try {
    note = await callWithSchemaRetry(deps, {
      model: 'gemini-2.5-flash',
      systemPrompt: p2Prompt,
      userPayload: JSON.stringify({ course, script }),
      schema: StudyNoteSchema,
    });
  } catch {
    note = null;
    await deps.notifyOps(`[Routine Ingest WARN] ${contentId}: P2 note failed; script-only fallback`);
  }

  // Step 3: Quizzes (P3) — rule-based Q1~Q4 fallback on quota/parse failure
  let quiz: QuizItem[] = [];
  try {
    const generatedQuiz = await callWithSchemaRetry(deps, {
      model: 'gemini-2.5-flash',
      systemPrompt: p3Prompt,
      userPayload: JSON.stringify({ course, script, note }),
      schema: LlmQuizOutputSchema,
    });
    quiz = ensureBalancedOptionPositions(generatedQuiz.quiz);
  } catch {
    quiz = generateRuleBasedFallbackQuizzes({ id: contentId, course, script, note });
  }

  // Step 4: Automated AI Instructor Review (P5 — replaces manual human review console)
  const kstNow = getKstParts(new Date());
  const verifiedAt = `${pad2(kstNow.hours)}:${pad2(kstNow.minutes)}`;
  let status: ContentStatus = 'ai_draft';
  let review: ContentReview = {
    reviewerType: 'ai',
    edits: [],
  };

  try {
    const aiReview = await callWithSchemaRetry(deps, {
      model: 'gemini-2.5-pro',
      systemPrompt: p5Prompt,
      userPayload: JSON.stringify({
        course,
        script,
        note,
        quiz,
        sttConfidence: stt.avgConfidence,
      }),
      schema: LlmAiReviewOutputSchema,
      initialTemp: 0.0,
    });

    if (aiReview.patchedScript) script = aiReview.patchedScript;
    if (aiReview.patchedNote) note = aiReview.patchedNote;
    if (aiReview.patchedQuiz) quiz = ensureBalancedOptionPositions(aiReview.patchedQuiz);

    const guard = runDeterministicChecklist({
      script,
      note,
      quiz,
      lowConfidenceCount: stt.lowConfidenceCount,
    });
    const finalApproved = aiReview.approved && guard.passed;
    status = finalApproved ? 'verified' : 'ai_draft';
    review = {
      reviewerType: 'ai',
      verifiedBy: finalApproved ? 'AI 영어 강사 (Gemini 2.5 Pro)' : undefined,
      verifiedAt: finalApproved ? verifiedAt : undefined,
      checklistScore: Math.min(aiReview.checklistScore, guard.score),
      checklistPassed: finalApproved,
      edits: aiReview.edits,
      comment: aiReview.comment,
    };
  } catch {
    // Graceful fallback when P5 Pro quota is unavailable: run deterministic 7-point quality gate
    const guard = runDeterministicChecklist({
      script,
      note,
      quiz,
      lowConfidenceCount: stt.lowConfidenceCount,
    });
    status = guard.passed ? 'verified' : 'ai_draft';
    review = {
      reviewerType: 'ai',
      verifiedBy: guard.passed ? 'AI 영어 강사 (자동 품질검증)' : undefined,
      verifiedAt: guard.passed ? verifiedAt : undefined,
      checklistScore: guard.score,
      checklistPassed: guard.passed,
      edits: [],
      comment: guard.passed
        ? '핵심표현과 연음 포인트를 소리 내어 3번 따라 말한 뒤 오늘의 퀴즈로 점검해 보세요.'
        : `[자동 검수 보류] ${guard.reasons.join(', ')}`,
    };
  }

  const finalDoc: DailyContent = DailyContentSchema.parse({
    id: contentId,
    course,
    date: dateKey,
    dayNo: acquired.dayNo,
    title: acquired.title,
    titleKo: acquired.titleKo,
    airedAt,
    audioRef: acquired.audioRef,
    durationSec: acquired.durationSec,
    status,
    ebsUrl,
    script,
    note,
    quiz,
    review,
    meta: {
      model: 'gemini-2.5-flash',
      promptVersion,
      generatedAt: new Date().toISOString(),
      sttConfidence: stt.avgConfidence,
    },
  });

  await deps.upsertContent(finalDoc);
  return finalDoc;
}

async function safeLoadPrompt(version: string, file: string, fallback: string): Promise<string> {
  try {
    return await loadPromptFile(version, file);
  } catch {
    return fallback;
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
