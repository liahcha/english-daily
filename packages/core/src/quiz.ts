import type {
  Course,
  DailyContent,
  ErrorTag,
  QuizItem,
  WritingDiffPart,
  WritingGradeResponse,
} from './schemas';

export interface WordDiffToken {
  type: 'equal' | 'missing' | 'extra' | 'wrong';
  expected?: string;
  actual?: string;
}

export interface QuizGradeResult {
  correct: boolean;
  accuracy: number; // 0..1
  normalizedExpected: string;
  normalizedActual: string;
  wordDiff?: WordDiffToken[];
  missedWords?: string[];
  writingResult?: WritingGradeResponse;
  errorTag?: ErrorTag;
}

const PREPOSITIONS = new Set([
  'in',
  'on',
  'at',
  'to',
  'for',
  'with',
  'by',
  'from',
  'of',
  'about',
  'into',
  'onto',
  'over',
  'under',
  'up',
  'out',
  'off',
  'through',
  'around',
  'after',
  'before',
  'between',
]);

const TENSE_MARKERS = new Set([
  'was',
  'were',
  'had',
  'has',
  'have',
  'been',
  'will',
  'would',
  'did',
  'does',
  'do',
  'am',
  'is',
  'are',
]);

/**
 * Normalizes English text for grading: lowercase, strips punctuation (keeping apostrophes inside words),
 * and collapses whitespace (QA-QZ-02).
 */
export function normalizeEnglish(text: string): string {
  return text
    .toLowerCase()
    .replace(/[’‘]/g, "'")
    .replace(/[^a-z0-9'\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function tokenizeEnglish(text: string): string[] {
  const norm = normalizeEnglish(text);
  return norm ? norm.split(' ') : [];
}

/**
 * Levenshtein edit distance for Q3 spelling tolerance (±1 char).
 */
export function levenshteinDistance(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;

  const prev = new Array<number>(n + 1);
  const curr = new Array<number>(n + 1);

  for (let j = 0; j <= n; j++) prev[j] = j;

  for (let i = 1; i <= m; i++) {
    curr[0] = i;
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(
        (prev[j] ?? 0) + 1,
        (curr[j - 1] ?? 0) + 1,
        (prev[j - 1] ?? 0) + cost,
      );
    }
    for (let j = 0; j <= n; j++) {
      prev[j] = curr[j] ?? 0;
    }
  }
  return prev[n] ?? 0;
}

/**
 * LCS-based token-level diff between expected and actual English sentences.
 * Used for Q5 dictation, Q6 shadowing/STT, and Q7 writing diff (QA-QZ-04).
 */
export function diffWords(expectedText: string, actualText: string): WordDiffToken[] {
  const exp = tokenizeEnglish(expectedText);
  const act = tokenizeEnglish(actualText);
  const m = exp.length;
  const n = act.length;

  const dp: number[][] = Array.from({ length: m + 1 }, () => new Array<number>(n + 1).fill(0));
  for (let i = m - 1; i >= 0; i--) {
    for (let j = n - 1; j >= 0; j--) {
      if (exp[i] === act[j]) {
        dp[i]![j] = (dp[i + 1]?.[j + 1] ?? 0) + 1;
      } else {
        dp[i]![j] = Math.max(dp[i + 1]?.[j] ?? 0, dp[i]?.[j + 1] ?? 0);
      }
    }
  }

  const raw: WordDiffToken[] = [];
  let i = 0;
  let j = 0;
  while (i < m && j < n) {
    if (exp[i] === act[j]) {
      raw.push({ type: 'equal', expected: exp[i], actual: act[j] });
      i++;
      j++;
    } else if ((dp[i + 1]?.[j] ?? 0) >= (dp[i]?.[j + 1] ?? 0)) {
      raw.push({ type: 'missing', expected: exp[i] });
      i++;
    } else {
      raw.push({ type: 'extra', actual: act[j] });
      j++;
    }
  }
  while (i < m) {
    raw.push({ type: 'missing', expected: exp[i] });
    i++;
  }
  while (j < n) {
    raw.push({ type: 'extra', actual: act[j] });
    j++;
  }

  // Merge adjacent missing + extra into 'wrong' substitution when they align
  const merged: WordDiffToken[] = [];
  for (let k = 0; k < raw.length; k++) {
    const cur = raw[k]!;
    const next = raw[k + 1];
    if (cur.type === 'missing' && next && next.type === 'extra') {
      merged.push({ type: 'wrong', expected: cur.expected, actual: next.actual });
      k++;
    } else {
      merged.push(cur);
    }
  }

  return merged;
}

/**
 * Infers an automatic error category tag for F7 Mistake Notebook & Monthly/Weekly reports.
 */
export function inferErrorTag(item: QuizItem, userAnswer: string): ErrorTag {
  if (item.type === 'Q4') return 'wordorder';
  if (item.type === 'Q5') return 'listening';
  if (item.type === 'Q6') return 'pronunciation';

  const diff = diffWords(item.answer, userAnswer);
  for (const token of diff) {
    if (token.type === 'equal') continue;
    const exp = token.expected ?? '';
    const act = token.actual ?? '';
    if (PREPOSITIONS.has(exp) || PREPOSITIONS.has(act)) {
      return 'preposition';
    }
    if (
      TENSE_MARKERS.has(exp) ||
      TENSE_MARKERS.has(act) ||
      (exp.endsWith('ed') && !act.endsWith('ed')) ||
      (exp.endsWith('ing') && !act.endsWith('ing'))
    ) {
      return 'tense';
    }
  }
  return 'vocab';
}

/**
 * Grades Q1 through Q6 locally (and provides local fallback grading for Q7 when proxy is offline).
 */
export function gradeQuizItem(
  item: QuizItem,
  userAnswer: string | string[],
  externalWritingResult?: WritingGradeResponse,
): QuizGradeResult {
  const answerStr = Array.isArray(userAnswer) ? userAnswer.join(' ') : userAnswer;
  const normalizedExpected = normalizeEnglish(item.answer);
  const normalizedActual = normalizeEnglish(answerStr);

  switch (item.type) {
    case 'Q1':
    case 'Q2': {
      const exact =
        answerStr.trim().toLowerCase() === item.answer.trim().toLowerCase() ||
        (normalizedExpected.length > 0 && normalizedActual === normalizedExpected);
      return {
        correct: exact,
        accuracy: exact ? 1 : 0,
        normalizedExpected,
        normalizedActual,
        errorTag: exact ? undefined : 'vocab',
      };
    }

    case 'Q3': {
      // Allow spelling tolerance ±1 char, ignoring case & punctuation (QA-QZ-02)
      const dist = levenshteinDistance(normalizedExpected, normalizedActual);
      const tolerance = normalizedExpected.length >= 4 ? 1 : 0;
      const correct = normalizedActual.length > 0 && dist <= tolerance;
      const accuracy =
        normalizedExpected.length === 0
          ? 0
          : Math.max(0, 1 - dist / Math.max(normalizedExpected.length, 1));
      return {
        correct,
        accuracy,
        normalizedExpected,
        normalizedActual,
        errorTag: correct ? undefined : inferErrorTag(item, answerStr),
      };
    }

    case 'Q4': {
      const expectedTokens = tokenizeEnglish(item.answer);
      const actualTokens = Array.isArray(userAnswer)
        ? tokenizeEnglish(userAnswer.join(' '))
        : tokenizeEnglish(userAnswer);
      const correct =
        expectedTokens.length === actualTokens.length &&
        expectedTokens.every((t, idx) => t === actualTokens[idx]);
      const diff = diffWords(item.answer, answerStr);
      const equalCount = diff.filter((d) => d.type === 'equal').length;
      const accuracy = expectedTokens.length > 0 ? equalCount / expectedTokens.length : 0;
      return {
        correct,
        accuracy,
        normalizedExpected,
        normalizedActual,
        wordDiff: diff,
        errorTag: correct ? undefined : 'wordorder',
      };
    }

    case 'Q5': {
      const diff = diffWords(item.answer, answerStr);
      const expectedCount = tokenizeEnglish(item.answer).length;
      const equalCount = diff.filter((d) => d.type === 'equal').length;
      const accuracy = expectedCount > 0 ? equalCount / expectedCount : 0;
      // Dictation passes if exact or ≥ 85% token accuracy with at most 1 minor typo
      const wrongOrMissing = diff.filter((d) => d.type !== 'equal');
      const correct =
        wrongOrMissing.length === 0 ||
        (accuracy >= 0.85 &&
          wrongOrMissing.every(
            (w) =>
              w.type === 'wrong' &&
              w.expected &&
              w.actual &&
              levenshteinDistance(w.expected, w.actual) <= 1,
          ));
      const missedWords = diff
        .filter((d) => d.type === 'missing' || d.type === 'wrong')
        .map((d) => d.expected)
        .filter((w): w is string => Boolean(w));
      return {
        correct,
        accuracy,
        normalizedExpected,
        normalizedActual,
        wordDiff: diff,
        missedWords,
        errorTag: correct ? undefined : 'listening',
      };
    }

    case 'Q6': {
      const diff = diffWords(item.answer, answerStr);
      const expectedCount = tokenizeEnglish(item.answer).length;
      const equalCount = diff.filter((d) => d.type === 'equal').length;
      const accuracy = expectedCount > 0 ? equalCount / expectedCount : 0;
      const missedWords = diff
        .filter((d) => d.type === 'missing' || d.type === 'wrong')
        .map((d) => d.expected)
        .filter((w): w is string => Boolean(w));
      // Shadowing passes at >= 75% word match; focus UX on missedWords rather than harsh score
      const correct = accuracy >= 0.75;
      return {
        correct,
        accuracy,
        normalizedExpected,
        normalizedActual,
        wordDiff: diff,
        missedWords,
        errorTag: correct ? undefined : 'pronunciation',
      };
    }

    case 'Q7': {
      const writingResult = externalWritingResult ?? gradeWritingFallback(item, answerStr);
      const correct = writingResult.score >= 70;
      return {
        correct,
        accuracy: writingResult.score / 100,
        normalizedExpected,
        normalizedActual,
        writingResult,
        errorTag: correct ? undefined : inferErrorTag(item, answerStr),
      };
    }
  }
}

/**
 * Sanitizes user writing input before sending to the Q7 grading proxy (QA-SEC-03).
 */
export function sanitizeWritingInput(input: string): string {
  let cleaned = '';
  for (let i = 0; i < input.length; i++) {
    const code = input.charCodeAt(i);
    cleaned += code < 32 || code === 127 ? ' ' : input[i];
  }
  return cleaned.replace(/\s+/g, ' ').trim().slice(0, 400);
}

/**
 * Deterministic local rubric fallback for Q7 when Gemini proxy is unreachable/offline.
 * Always produces all required Spec F4 fields: score, corrected, diff[], feedbackKo (<=2 sentences), betterExample.
 */
export function gradeWritingFallback(item: QuizItem, rawAnswer: string): WritingGradeResponse {
  const answer = sanitizeWritingInput(rawAnswer);
  const targetExpr = item.rubric?.targetExpression ?? '';
  const normAns = normalizeEnglish(answer);
  const normTarget = normalizeEnglish(targetExpr);
  const words = tokenizeEnglish(answer);

  const hasTarget = normTarget.length > 0 && normAns.includes(normTarget);
  const exprScore = hasTarget ? 40 : partialExpressionOverlap(normAns, normTarget) ? 24 : 10;

  const hasCapitalStart = /^[A-Z]/.test(answer);
  const hasEndPunct = /[.!?]$/.test(answer);
  const grammarScore = Math.min(
    30,
    (words.length >= 4 ? 18 : 10) + (hasCapitalStart ? 6 : 0) + (hasEndPunct ? 6 : 0),
  );

  const naturalnessScore = words.length >= 5 && words.length <= 24 ? 17 : 12;
  const taskScore = words.length >= 3 ? 9 : 4;
  const score = Math.min(100, exprScore + grammarScore + naturalnessScore + taskScore);

  let corrected = answer || item.answer;
  if (answer) {
    corrected = answer.charAt(0).toUpperCase() + answer.slice(1);
    if (!/[.!?]$/.test(corrected)) corrected += '.';
  }

  const diff: WritingDiffPart[] = buildWritingDiff(answer, corrected);

  const feedbackKo = hasTarget
    ? `목표 표현 '${targetExpr}'을 문맥에 맞게 잘 활용하셨어요! 문장 첫 글자와 마침표까지 깔끔하게 정리하면 더욱 자연스럽습니다.`
    : `문장을 직접 써보신 점이 아주 좋습니다! 다만 핵심 표현 '${targetExpr}'을 문장에 꼭 넣어 다시 한 번 만들어 보세요.`;

  return {
    score,
    breakdown: {
      expression: exprScore,
      grammar: grammarScore,
      naturalness: naturalnessScore,
      task: taskScore,
    },
    corrected,
    diff,
    feedbackKo,
    betterExample: item.answer,
  };
}

function partialExpressionOverlap(normAns: string, normTarget: string): boolean {
  const targetTokens = normTarget.split(' ').filter((w) => w.length > 2);
  if (targetTokens.length === 0) return false;
  const matched = targetTokens.filter((t) => normAns.includes(t)).length;
  return matched >= Math.ceil(targetTokens.length * 0.5);
}

function buildWritingDiff(original: string, corrected: string): WritingDiffPart[] {
  if (!original) {
    return [{ type: 'insert', text: corrected }];
  }
  if (original === corrected) {
    return [{ type: 'equal', text: corrected }];
  }
  const tokens = diffWords(corrected, original);
  const parts: WritingDiffPart[] = [];
  for (const t of tokens) {
    if (t.type === 'equal' && t.expected) {
      parts.push({ type: 'equal', text: t.expected });
    } else if (t.type === 'missing' && t.expected) {
      parts.push({ type: 'insert', text: t.expected });
    } else if (t.type === 'extra' && t.actual) {
      parts.push({ type: 'delete', text: t.actual });
    } else if (t.type === 'wrong') {
      if (t.actual) parts.push({ type: 'delete', text: t.actual });
      if (t.expected) parts.push({ type: 'insert', text: t.expected });
    }
  }
  return parts;
}

/**
 * Ensures multiple-choice quiz items (Q1/Q2) never have the same correct answer index
 * 3 times in a row (Spec 3.6 & QA-QZ-09).
 */
export function ensureBalancedOptionPositions(items: QuizItem[]): QuizItem[] {
  const result = items.map((item) => ({
    ...item,
    options: item.options ? [...item.options] : undefined,
  }));

  const recentIndices: number[] = [];

  for (const item of result) {
    if (!item.options || item.options.length < 2) continue;
    let ansIdx = item.options.findIndex((opt) => opt === item.answer);
    if (ansIdx < 0) continue;

    if (
      recentIndices.length >= 2 &&
      recentIndices[recentIndices.length - 1] === ansIdx &&
      recentIndices[recentIndices.length - 2] === ansIdx
    ) {
      const targetIdx = (ansIdx + 1) % item.options.length;
      const tmp = item.options[targetIdx]!;
      item.options[targetIdx] = item.options[ansIdx]!;
      item.options[ansIdx] = tmp;
      ansIdx = targetIdx;
    }

    recentIndices.push(ansIdx);
  }

  return result;
}

/**
 * Validates that no 3 consecutive multiple-choice questions share the same correct option index.
 */
export function hasOptionPositionStreak(items: QuizItem[]): boolean {
  const indices: number[] = [];
  for (const item of items) {
    if (!item.options || item.options.length < 2) continue;
    const idx = item.options.findIndex((o) => o === item.answer);
    if (idx >= 0) indices.push(idx);
  }
  for (let i = 2; i < indices.length; i++) {
    if (indices[i] === indices[i - 1] && indices[i - 1] === indices[i - 2]) {
      return true;
    }
  }
  return false;
}

/**
 * Rule-based Q1~Q4 fallback quiz generator when Gemini quota is exceeded (Spec 3.2 & R5).
 */
export function generateRuleBasedFallbackQuizzes(
  content: Pick<DailyContent, 'id' | 'course' | 'script' | 'note'>,
): QuizItem[] {
  const note = content.note;
  if (!note || note.keyExpressions.length < 2) return [];

  const exps = note.keyExpressions;
  const quizzes: QuizItem[] = [];

  // Q1 x2: expression -> meaningKo
  for (let i = 0; i < Math.min(2, exps.length); i++) {
    const target = exps[i]!;
    const distractors = exps
      .filter((e) => e.id !== target.id)
      .slice(0, 3)
      .map((e) => e.meaningKo);
    while (distractors.length < 3) {
      distractors.push(`다른 의미 보기 ${distractors.length + 1}`);
    }
    const options = rotateOptions([target.meaningKo, ...distractors], i);
    quizzes.push({
      id: `${content.id}_fb_q1_${i + 1}`,
      type: 'Q1',
      prompt: `'${target.expr}'의 의미로 가장 알맞은 것은?`,
      options,
      answer: target.meaningKo,
      explanationKo: `'${target.expr}'은(는) "${target.meaningKo}" 뜻으로, ${target.nuanceKo}`,
      targetExpId: target.id,
    });
  }

  // Q2 x1: meaningKo -> expression
  const q2Target = exps[Math.min(2, exps.length - 1)]!;
  const q2Distractors = exps
    .filter((e) => e.id !== q2Target.id)
    .slice(0, 3)
    .map((e) => e.expr);
  while (q2Distractors.length < 3) {
    q2Distractors.push(`alternative expression ${q2Distractors.length + 1}`);
  }
  quizzes.push({
    id: `${content.id}_fb_q2_1`,
    type: 'Q2',
    prompt: `"${q2Target.meaningKo}"에 해당하는 영어 표현을 고르세요.`,
    options: rotateOptions([q2Target.expr, ...q2Distractors], 2),
    answer: q2Target.expr,
    explanationKo: `예문: ${q2Target.examples[0] ?? q2Target.expr}`,
    targetExpId: q2Target.id,
  });

  // Q3 x2: fill in the blank from script lines
  for (let i = 0; i < Math.min(2, content.script.length); i++) {
    const line = content.script[i]!;
    const words = line.en.split(/\s+/).filter((w) => /^[A-Za-z']{4,}$/.test(w));
    const blankWord = words[Math.floor(words.length / 2)] ?? words[0];
    if (!blankWord) continue;
    const cleanBlank = blankWord.replace(/[^A-Za-z']/g, '');
    const promptSentence = line.en.replace(blankWord, '_____');
    quizzes.push({
      id: `${content.id}_fb_q3_${i + 1}`,
      type: 'Q3',
      prompt: promptSentence,
      promptKo: line.ko,
      answer: cleanBlank,
      explanationKo: `원문: "${line.en}" (${line.ko})`,
      audioStartMs: line.startMs,
      audioEndMs: line.endMs,
    });
  }

  // Q4 x1: word order from first pattern or script
  const patternSentence = note.patterns[0]?.examples[0] ?? content.script[0]?.en;
  if (patternSentence) {
    const rawTokens = patternSentence.replace(/[.!?]+$/, '').split(/\s+/);
    const shuffled = [...rawTokens].reverse();
    quizzes.push({
      id: `${content.id}_fb_q4_1`,
      type: 'Q4',
      prompt: '단어를 올바른 순서로 배열해 문장을 완성하세요.',
      promptKo: content.script[0]?.ko,
      tokens: shuffled,
      answer: patternSentence,
      explanationKo: `자연스러운 어순은 "${patternSentence}"입니다.`,
    });
  }

  return ensureBalancedOptionPositions(quizzes);
}

export function getRecommendedQuizComposition(course: Course): Record<string, number> {
  if (course === 'ipteu') {
    // 입트영 (말하기·출력 중심): 의미1 + 어순2 + 쉐도잉말하기2 + 작문1
    return { Q1: 1, Q4: 2, Q6: 2, Q7: 1 };
  }
  // 귀트영 (고급 청취·이해 중심): 문맥이해2 + 청취빈칸2 + 정밀받아쓰기2 + 역매칭1
  return { Q1: 2, Q3: 2, Q5: 2, Q2: 1 };
}

function rotateOptions(options: string[], shift: number): string[] {
  const len = options.length;
  if (len === 0) return [];
  const offset = shift % len;
  return [...options.slice(len - offset), ...options.slice(0, len - offset)];
}
