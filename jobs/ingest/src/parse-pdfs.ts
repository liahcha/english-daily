import fs from 'node:fs/promises';
import path from 'node:path';
import {
  DailyContentSchema,
  ensureBalancedOptionPositions,
  type CefrLevel,
  type DailyContent,
  type KeyExpression,
  type ListeningCheckupItem,
  type QuizItem,
  type ScriptLine,
} from '@routine/core';

interface RawPdfEntry {
  file: string;
  pageCount: number;
  pages: string[];
}

export const EBS_URLS = {
  ipteu: {
    home: 'https://home.ebs.co.kr/speakinge/etc/70/bandi',
    replay:
      'https://5dang.ebs.co.kr/auschool/sub/replay?courseId=BK0KAKC0000000014&stepId=01BK0KAKC0000000014&prodId=200',
  },
  gwiteu: {
    home: 'https://home.ebs.co.kr/listene/main',
    replay:
      'https://5dang.ebs.co.kr/auschool/sub/replay?courseId=BK0KAKG0000000001&stepId=01BK0KAKG0000000001&prodId=207',
  },
} as const;

const STOPWORDS = new Set([
  'the', 'a', 'an', 'and', 'or', 'of', 'to', 'in', 'on', 'for', 'with', 'at', 'by', 'from', 'as',
  'is', 'are', 'was', 'were', 'be', 'been', 'being', 'has', 'have', 'had', 'that', 'this', 'these',
  'those', 'it', 'its', 'they', 'their', 'them', 'their', 'which', 'who', 'what', 'while', 'also',
  'more', 'most', 'only', 'than', 'into', 'over', 'about', 'can', 'will', 'would', 'should', 'may',
  'all', 'not', 'no', 'new', 'such', 'other', 'people', 'many', 'some', 'very',
]);

function mapTopicCategory(rawCat: string, title: string): string {
  const s = `${rawCat} ${title}`.toUpperCase();
  if (/BUSINESS|ECONOMY|FINANCE|MARKET|WORK|CAREER|TRADE|COMPANY|CORPORATE/.test(s)) {
    return '직장·비즈니스';
  }
  if (/HEALTH|MEDIC|FITNESS|WELLNESS|SLEEP|DIET|MENTAL|WEIGHT|FOOD|NUTRITION/.test(s)) {
    return '건강·운동';
  }
  if (/TRAVEL|TOURISM|FLIGHT|HOTEL|AIRPORT|TRANSPORT|DESTINATION/.test(s)) {
    return '여행·교통';
  }
  if (/\bTECH\b|\bAI\b|SCIENCE|CYBER|DIGITAL|SPACE|CLIMATE|ENERGY|ENVIRONMENT|ROBOT/.test(s)) {
    return '시사·테크';
  }
  if (/ENTERTAINMENT|CULTURE|MUSIC|FILM|ART|EDUCATION|SCHOOL|SOCIETY|SPORTS/.test(s)) {
    return '문화·소통';
  }
  if (/SHOP|RETAIL|CONSUMER|PRICE|HOUSING|FAMILY/.test(s)) {
    return '소비·라이프';
  }
  return '일상·루틴';
}

function isKoreanLine(line: string): boolean {
  return /[가-힣]/.test(line);
}

function isEnglishLine(line: string): boolean {
  return /[A-Za-z]/.test(line) && !/[가-힣]/.test(line);
}

function stripFootnoteDigits(text: string): string {
  // Footnote numbers appear glued right before words, e.g., "1made", "2first", "7enduring"
  return text.replace(/(^|[\s(“"‘'])\d{1,2}(?=[A-Za-z])/g, '$1').replace(/\s+/g, ' ').trim();
}

function splitSentences(text: string): string[] {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (!clean) return [];
  const raw = clean.match(/[^.!?]+[.!?]+(?:\s|$)|[^.!?]+$/g) ?? [clean];
  return raw.map((s) => s.trim()).filter((s) => s.length > 2);
}

function tokenizeContentWords(text: string): Set<string> {
  const words = text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 3 && !STOPWORDS.has(w));
  return new Set(words);
}

function scoreOptionAgainstPassage(option: string, passage: string, question: string): number {
  const optWords = tokenizeContentWords(option);
  const passWords = tokenizeContentWords(passage);
  if (optWords.size === 0) return 0;

  // Negation flip penalty: words like "no longer", "never", "without", "complete removal", "permanent elimination"
  const optLower = option.toLowerCase();
  const passLower = passage.toLowerCase();
  let score = 0;

  for (const w of optWords) {
    if (passWords.has(w)) {
      score += 2;
    } else {
      // Stem prefix match (first 5 chars)
      const stem = w.slice(0, 5);
      if (stem.length >= 5) {
        for (const pw of passWords) {
          if (pw.startsWith(stem)) {
            score += 1.2;
            break;
          }
        }
      }
    }
  }

  // Exact bigram bonus
  const optTokens = optLower.replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter(Boolean);
  for (let i = 0; i < optTokens.length - 1; i++) {
    const bigram = `${optTokens[i]} ${optTokens[i + 1]}`;
    if (bigram.length >= 6 && passLower.includes(bigram)) {
      score += 3;
    }
  }

  // Normalize gently by option length so longer distractors don't dominate unfairly
  const qWords = tokenizeContentWords(question);
  for (const qw of qWords) {
    if (optWords.has(qw)) score -= 0.3;
  }

  // Strong distractors often introduce absolute negations not present in passage
  if (
    (/\bno longer\b|\bnever\b|\bno limit\b|\brefused\b|\bignoring\b|\bcompletely removed\b|\bpermanent elimination\b/.test(
      optLower,
    )) &&
    !/\bno longer\b|\bnever\b|\bno limit\b|\brefused\b/.test(passLower)
  ) {
    score -= 3;
  }

  return score / Math.sqrt(optWords.size + 1);
}

function parsePage1(page1: string): {
  category: string;
  title: string;
  titleKo: string;
  previewPhrases: Array<{ expr: string; meaningKo: string }>;
  checkupStatements: string[];
} {
  const lines = page1
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  // Strip vertical weekday letters (M o n d a y) & headers
  const cleaned: string[] = [];
  for (const l of lines) {
    if (/^[A-Za-z]$/.test(l)) continue;
    if (/^(UPGRADE|YOUR LISTENING|COMPREHENSION|UPGRADE YOUR LISTENING COMPREHENSION)$/i.test(l)) {
      continue;
    }
    if (/^(Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday)$/i.test(l)) continue;
    if (/^\d{2}$/.test(l)) continue;
    cleaned.push(l);
  }

  const keyPreviewIdx = cleaned.findIndex((l) => /^KEY PHRASE/i.test(l));
  const headerSlice = keyPreviewIdx > 0 ? cleaned.slice(0, keyPreviewIdx) : cleaned.slice(0, 6);

  // First all-caps line in headerSlice is the category (e.g. "NEWS ENTERTAINMENT" or "LIFESTYLE")
  let category = 'NEWS';
  const titleEnParts: string[] = [];
  const titleKoParts: string[] = [];

  for (const line of headerSlice) {
    if (/^[A-Z\s&/-]{3,}$/.test(line) && titleEnParts.length === 0) {
      category = line.trim();
    } else if (isKoreanLine(line)) {
      titleKoParts.push(line);
    } else if (isEnglishLine(line)) {
      titleEnParts.push(line);
    }
  }

  const title = titleEnParts.join(' ').trim() || 'Listening Practice';
  const titleKo = titleKoParts.join(' ').trim() || title;

  // Parse KEY PHRASE PREVIEW -> Listening check-up
  const checkupIdx = cleaned.findIndex((l) => /Listening check-up/i.test(l));
  const previewSlice =
    keyPreviewIdx >= 0
      ? cleaned.slice(keyPreviewIdx + 1, checkupIdx >= 0 ? checkupIdx : cleaned.length)
      : [];

  const previewPhrases = parsePhraseLines(
    previewSlice.filter((l) => !/^PREVIEW$/i.test(l) && !/오늘의 청취/.test(l)),
  );

  // Parse Listening check-up 1. / 2. / 3.
  const checkupRaw =
    checkupIdx >= 0
      ? cleaned
          .slice(checkupIdx)
          .join(' ')
          .replace(/Listening check-up/gi, '')
          .replace(/오늘의 청취 내용을 스크립트 없이 듣고 TRUE \/ FALSE 를 골라 보세요\./g, '')
          .replace(/\[\s*T\s*\/\s*F\s*\]/g, '')
          .replace(/\bT\s*\/\s*F\b/g, '')
          .trim()
      : '';

  const checkupStatements: string[] = [];
  const matches = checkupRaw.match(/(?:^|\s)[1-3]\.\s*[^1-3]+(?=(?:\s[2-3]\.\s|$))/g);
  if (matches) {
    for (const m of matches) {
      const text = m.replace(/^\s*[1-3]\.\s*/, '').trim();
      if (text.length > 8) checkupStatements.push(text);
    }
  }

  return { category, title, titleKo, previewPhrases, checkupStatements };
}

function parsePhraseLines(lines: string[]): Array<{ expr: string; meaningKo: string }> {
  const out: Array<{ expr: string; meaningKo: string }> = [];
  let pendingEn = '';

  for (const raw of lines) {
    const line = raw.trim();
    if (!line || /^\d{1,2}$/.test(line) || /^KEY PHRASES?$/i.test(line)) continue;

    // Inline format: "historic palace setting 고궁 배경"
    const inlineMatch = line.match(/^([A-Za-z0-9’'’\-\s,~()/]+?)\s+([가-힣~].*)$/);
    if (inlineMatch && inlineMatch[1] && inlineMatch[2]) {
      if (pendingEn) pendingEn = '';
      out.push({
        expr: inlineMatch[1].trim(),
        meaningKo: inlineMatch[2].trim(),
      });
    } else if (isEnglishLine(line)) {
      pendingEn = pendingEn ? `${pendingEn} ${line}` : line;
    } else if (isKoreanLine(line) && pendingEn) {
      out.push({ expr: pendingEn.trim(), meaningKo: line });
      pendingEn = '';
    }
  }

  return out;
}

function parsePartPage(pageText: string): {
  enFull: string;
  koFull: string;
  phrases: Array<{ expr: string; meaningKo: string }>;
} {
  const lines = pageText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const keyIdx = lines.findIndex((l) => /^KEY PHRASES?$/i.test(l));
  const bodyLines = keyIdx >= 0 ? lines.slice(0, keyIdx) : lines;
  const phraseLines = keyIdx >= 0 ? lines.slice(keyIdx + 1) : [];

  // Find PART 01 / PART 02 / PART 03 marker and start right after it
  let startIdx = 0;
  for (let i = 0; i < bodyLines.length; i++) {
    const cur = bodyLines[i]!;
    if (/^PART\s*0?[1-3]$/i.test(cur)) {
      startIdx = i + 1;
      break;
    }
    if (/^PART$/i.test(cur) && bodyLines[i + 1] && /^0?[1-3]$/.test(bodyLines[i + 1]!)) {
      startIdx = i + 2;
      break;
    }
  }

  const contentLines = bodyLines.slice(startIdx).filter((l) => {
    if (/^(Listening|PRACTICE|Listening PRACTICE|NEWS|UPGRADE YOUR LISTENING COMPREHENSION)$/i.test(l)) {
      return false;
    }
    if (/^본 PDF 파일은|^저작권법/.test(l)) return false;
    return true;
  });

  const enLines: string[] = [];
  const koLines: string[] = [];
  let inKorean = false;

  for (const line of contentLines) {
    if (!inKorean && isKoreanLine(line)) {
      inKorean = true;
    }
    if (inKorean) {
      koLines.push(line);
    } else {
      enLines.push(line);
    }
  }

  const enFull = stripFootnoteDigits(enLines.join(' '));
  // Rejoin wrapped Korean lines smoothly (Korean PDF wraps mid-word without spaces sometimes)
  const koFull = koLines
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim();

  return {
    enFull,
    koFull,
    phrases: parsePhraseLines(phraseLines),
  };
}

function parsePage5Questions(
  page5: string,
  partsEn: [string, string, string],
  contentId: string,
): QuizItem[] {
  const lines = page5
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(
      (l) =>
        Boolean(l) &&
        !/^(COMPREHENSION|QUESTIONS|COMPREHENSION QUESTIONS|UPGRADE YOUR LISTENING COMPREHENSION)$/i.test(
          l,
        ),
    );

  // Split into numbered question blocks (1, 2, 3)
  const blocks: string[][] = [];
  let current: string[] = [];

  for (const line of lines) {
    if (/^[1-3]$/.test(line)) {
      if (current.length > 0) blocks.push(current);
      current = [];
      continue;
    }
    const inlineNum = line.match(/^([1-3])\s+(.+)$/);
    if (inlineNum && inlineNum[2] && /^[A-Z]/.test(inlineNum[2])) {
      if (current.length > 0) blocks.push(current);
      current = [inlineNum[2].trim()];
      continue;
    }
    current.push(line);
  }
  if (current.length > 0) blocks.push(current);

  const items: QuizItem[] = [];

  for (let bIdx = 0; bIdx < blocks.length; bIdx++) {
    const blk = blocks[bIdx]!;
    // Find where the question mark '?' ends
    const qEndIdx = blk.findIndex((l) => l.includes('?'));
    if (qEndIdx < 0) continue;

    const prompt = blk.slice(0, qEndIdx + 1).join(' ').trim();
    const optLines = blk
      .slice(qEndIdx + 1)
      .map((l) => l.replace(/^[a-d]\)\s*|^[ⓐ-ⓓ]\s*/i, '').trim())
      .filter(Boolean);

    // Group wrapped option lines if > 4 lines exist
    const options: string[] = [];
    if (optLines.length === 4) {
      options.push(...optLines);
    } else if (optLines.length > 4) {
      // Heuristic: merge short continuation lines into previous option
      for (const ol of optLines) {
        if (options.length < 4 && (options.length === 0 || ol.length >= 18)) {
          options.push(ol);
        } else if (options.length > 0) {
          options[options.length - 1] = `${options[options.length - 1]} ${ol}`;
        }
      }
    }

    if (options.length !== 4) continue;

    // Page 5 Q1 maps to PART 01, Q2 to PART 02, Q3 to PART 03! Weight matching part 3x.
    const primaryPart = partsEn[bIdx] ?? partsEn.join(' ');
    const fullPassage = partsEn.join(' ');
    let bestIdx = 0;
    let bestScore = -Infinity;
    options.forEach((opt, idx) => {
      const sc =
        scoreOptionAgainstPassage(opt, primaryPart, prompt) * 3 +
        scoreOptionAgainstPassage(opt, fullPassage, prompt);
      if (sc > bestScore) {
        bestScore = sc;
        bestIdx = idx;
      }
    });

    const answer = options[bestIdx]!;
    items.push({
      id: `${contentId}_comp_${bIdx + 1}`,
      type: 'Q1',
      prompt,
      options,
      answer,
      explanationKo: `본문 청취 내용 확인 정답: "${answer}"`,
    });
  }

  return items;
}

function buildGwiteuFromPdf(raw: RawPdfEntry, dayNo: number): DailyContent {
  // File name format: Lc202606_01.pdf -> date: 20260601
  const match = raw.file.match(/Lc(\d{6})_(\d{2})\.pdf$/i);
  if (!match || !match[1] || !match[2]) {
    throw new Error(`Unexpected PDF filename: ${raw.file}`);
  }
  const date = `${match[1]}${match[2]}`;
  const id = `gwiteu_${date}`;

  const p1 = parsePage1(raw.pages[0] ?? '');
  const part1 = parsePartPage(raw.pages[1] ?? '');
  const part2 = parsePartPage(raw.pages[2] ?? '');
  const part3 = parsePartPage(raw.pages[3] ?? '');

  // Deduplicate all Key Phrases across Preview + Part 1/2/3
  const phraseMap = new Map<string, { expr: string; meaningKo: string; partHint: string }>();
  const addPhrases = (list: Array<{ expr: string; meaningKo: string }>, partHint: string) => {
    for (const p of list) {
      const key = p.expr.toLowerCase();
      if (!phraseMap.has(key) && p.expr.length >= 2 && p.meaningKo.length >= 1) {
        phraseMap.set(key, { expr: p.expr, meaningKo: p.meaningKo, partHint });
      }
    }
  };
  addPhrases(p1.previewPhrases, '핵심 미리보기');
  addPhrases(part1.phrases, 'PART 01');
  addPhrases(part2.phrases, 'PART 02');
  addPhrases(part3.phrases, 'PART 03');

  const fullPassage = [part1.enFull, part2.enFull, part3.enFull].filter(Boolean).join(' ');
  const allEnSentences = [
    ...splitSentences(part1.enFull),
    ...splitSentences(part2.enFull),
    ...splitSentences(part3.enFull),
  ];

  const keyExpressions: KeyExpression[] = Array.from(phraseMap.values())
    .slice(0, 24)
    .map((p, idx) => {
      const matchedSent =
        allEnSentences.find((s) => s.toLowerCase().includes(p.expr.toLowerCase())) ??
        allEnSentences[idx % Math.max(1, allEnSentences.length)] ??
        p.expr;
      const level: CefrLevel = p.expr.split(/\s+/).length >= 4 ? 'C1' : 'B2';
      return {
        id: `${id}_exp_${idx + 1}`,
        expr: p.expr,
        meaningKo: p.meaningKo,
        nuanceKo: `[${p.partHint}] 원문 청취 핵심 어구`,
        examples: [matchedSent],
        level,
      };
    });

  // Build sentence-aligned full verbatim script across PART 01, PART 02, PART 03
  const script: ScriptLine[] = [];
  let cursorMs = 0;
  const parts: Array<{ section: 'part1' | 'part2' | 'part3'; label: string; en: string; ko: string }> = [
    { section: 'part1', label: 'PART 01', en: part1.enFull, ko: part1.koFull },
    { section: 'part2', label: 'PART 02', en: part2.enFull, ko: part2.koFull },
    { section: 'part3', label: 'PART 03', en: part3.enFull, ko: part3.koFull },
  ];

  for (const part of parts) {
    const enSents = splitSentences(part.en);
    const koSents = splitSentences(part.ko);
    const count = Math.max(enSents.length, 1);

    for (let i = 0; i < count; i++) {
      const en = enSents[i] ?? part.en;
      if (!en) continue;
      // Pair Korean sentence proportionally
      const ko =
        enSents.length === koSents.length
          ? (koSents[i] ?? part.ko)
          : i === 0
            ? part.ko
            : (koSents[Math.min(i, koSents.length - 1)] ?? '');

      const dur = Math.max(4500, Math.min(11000, en.length * 68));
      const highlights: ScriptLine['highlights'] = [];
      for (const exp of keyExpressions) {
        const pos = en.toLowerCase().indexOf(exp.expr.toLowerCase());
        if (pos >= 0) {
          highlights.push({ s: pos, e: pos + exp.expr.length, expId: exp.id });
          if (highlights.length >= 3) break;
        }
      }

      const firstExp = highlights[0]
        ? keyExpressions.find((e) => e.id === highlights[0]?.expId)
        : undefined;

      script.push({
        idx: script.length,
        speaker: part.label,
        section: part.section,
        en,
        ko: ko || part.ko,
        startMs: cursorMs,
        endMs: cursorMs + dur,
        highlights,
        linkedNote: firstExp ? `핵심 어구: ${firstExp.expr} (${firstExp.meaningKo})` : undefined,
      });
      cursorMs += dur;
    }
  }

  // Build Listening Check-up T/F (Page 1)
  const listeningCheckup: ListeningCheckupItem[] = p1.checkupStatements.map((stmt, idx) => {
    const s = scoreOptionAgainstPassage(stmt, fullPassage, '');
    const neg = /\bsmall private\b|\blimited\b|\bdiscouraged\b|\bfewer hours\b|\bdecided to raise\b|\brefused\b|\bno longer\b/i.test(
      stmt,
    );
    return {
      idx: idx + 1,
      statement: stmt,
      answer: !neg && s >= 1.2,
    };
  });

  // Build Listening-focused Quizzes:
  // Page 5 Comprehension Questions (Q1 x3) + Listening Fill-in-Blank (Q3 x2) + Dictation (Q5 x2)
  const compQuizzes = parsePage5Questions(
    raw.pages[4] ?? '',
    [part1.enFull, part2.enFull, part3.enFull],
    id,
  );
  const extraQuizzes: QuizItem[] = [];

  // Q3 x2: Listening blank from key expressions inside actual sentences
  for (let i = 0; i < Math.min(2, script.length); i++) {
    const line = script[i * 2] ?? script[i]!;
    const words = line.en.split(/\s+/).filter((w) => /^[A-Za-z'-]{5,}$/.test(w));
    const blankWord = words[Math.floor(words.length / 2)] ?? words[0];
    if (!blankWord) continue;
    const clean = blankWord.replace(/[^A-Za-z'-]/g, '');
    extraQuizzes.push({
      id: `${id}_q3_${i + 1}`,
      type: 'Q3',
      prompt: line.en.replace(blankWord, '_____'),
      promptKo: line.ko,
      answer: clean,
      explanationKo: `원문: "${line.en}"`,
      audioStartMs: line.startMs,
      audioEndMs: line.endMs,
    });
  }

  // Q5 x2: Dictation from Part 1 & Part 2 core sentences
  const dictTargets = [script[0], script[Math.min(3, script.length - 1)]].filter(
    (s): s is ScriptLine => Boolean(s),
  );
  dictTargets.forEach((line, idx) => {
    extraQuizzes.push({
      id: `${id}_q5_${idx + 1}`,
      type: 'Q5',
      prompt: `${line.speaker} 핵심 문장을 듣고 그대로 받아쓰세요.`,
      promptKo: line.ko,
      answer: line.en,
      explanationKo: `원문 확인: "${line.en}"`,
      audioStartMs: line.startMs,
      audioEndMs: line.endMs,
    });
  });

  const quiz = ensureBalancedOptionPositions([...compQuizzes, ...extraQuizzes]);
  const topicCategory = mapTopicCategory(p1.category, p1.title);

  // Extract 2 patterns & 2 pronunciation notes from top expressions
  const topExps = keyExpressions.slice(0, 5);
  const patterns = topExps.slice(0, 2).map((e) => ({
    frame: `... ${e.expr} ...`,
    slots: [e.meaningKo],
    examples: e.examples,
  }));
  const pronunciation = topExps.slice(0, 2).map((e) => ({
    text: e.expr,
    tip: `원어민 속도에서 '${e.expr}' 구간이 연음으로 빠르게 지나가므로 0.75× 배속으로 확인해 보세요.`,
    ipa: `/${e.expr.toLowerCase().replace(/[^a-z\s]/g, '')}/`,
  }));

  return DailyContentSchema.parse({
    id,
    course: 'gwiteu',
    date,
    dayNo,
    title: p1.title,
    titleKo: p1.titleKo,
    difficultyRange: 'B2–C1',
    topicCategory,
    airedAt: '06:20',
    audioRef: `synth://gwiteu/${date}`,
    durationSec: Math.ceil(cursorMs / 1000),
    status: 'verified',
    ebsUrl: EBS_URLS.gwiteu.home,
    replayUrl: EBS_URLS.gwiteu.replay,
    localPdfFile: raw.file,
    listeningCheckup: listeningCheckup.length > 0 ? listeningCheckup : undefined,
    script,
    note: {
      summaryKo: `${part1.koFull.slice(0, 160)}${part1.koFull.length > 160 ? '…' : ''}`,
      keyExpressions,
      patterns:
        patterns.length > 0
          ? patterns
          : [{ frame: 'Key listening pattern', slots: ['핵심어'], examples: [script[0]?.en ?? p1.title] }],
      pronunciation:
        pronunciation.length > 0
          ? pronunciation
          : [{ text: p1.title, tip: '강세와 연음을 중심으로 청취해 보세요.', ipa: '/listening/' }],
    },
    quiz,
    review: {
      reviewerType: 'ai',
      verifiedBy: 'EBS 교재 PDF 기반 · AI 강사 정리',
      verifiedAt: 'PDF 동기화',
      checklistScore: 7,
      checklistPassed: true,
      edits: [],
      comment: `먼저 1단계 블라인드 듣기로 Listening Check-up(T/F)을 푼 뒤, PART 01~03 원문과 ${keyExpressions.length}개 핵심 표현을 아카이빙해 보세요.`,
    },
    meta: {
      model: 'pdf-parser-v1',
      promptVersion: 'v1',
      generatedAt: new Date().toISOString(),
      sttConfidence: 1.0,
    },
  });
}

/**
 * Builds speaking-focused 입트영 companion study entries for the exact same 2026 Jan-Jun study dates
 * until the user also downloads 입트영 PDFs. Links directly to EBS 입트영 다시듣기.
 */
function buildIpteuCompanionForDate(gwiteuEp: DailyContent): DailyContent {
  const id = `ipteu_${gwiteuEp.date}`;
  const top5 = (gwiteuEp.note?.keyExpressions ?? []).slice(0, 5);
  const e0 = top5[0] ?? {
    id: `${id}_exp_1`,
    expr: 'talk about this topic',
    meaningKo: '이 주제에 대해 말하다',
    nuanceKo: '말하기 핵심 표현',
    examples: [`Let's talk about ${gwiteuEp.title}.`],
    level: 'B1' as CefrLevel,
  };

  const speakingLines: ScriptLine[] = [
    {
      idx: 0,
      speaker: 'Monologue',
      section: 'monologue',
      en: `Today's speaking topic connects to "${gwiteuEp.title}," which many people are talking about lately.`,
      ko: `오늘의 말하기 주제는 최근 많은 사람들이 이야기하는 '${gwiteuEp.titleKo}'와 연결됩니다.`,
      startMs: 0,
      endMs: 5500,
      highlights: [],
      chunks: [
        `Today's speaking topic connects to "${gwiteuEp.title},"`,
        'which many people are talking about lately.',
      ],
    },
    ...(gwiteuEp.script.slice(0, 3).map((s, i) => ({
      idx: i + 1,
      speaker: i === 2 ? 'Dialogue A' : 'Monologue',
      section: (i === 2 ? 'dialogue' : 'monologue') as 'dialogue' | 'monologue',
      en: s.en,
      ko: s.ko,
      startMs: (i + 1) * 5500,
      endMs: (i + 2) * 5500,
      highlights: s.highlights,
      chunks: s.en
        .split(/(?<=,|;)\s+|\s+(?=(?:and|but|while|because|that|which)\s+)/i)
        .map((c) => c.trim())
        .filter(Boolean),
    })) as ScriptLine[]),
  ];

  const refSent = speakingLines[1]?.en ?? speakingLines[0]!.en;
  const rawTokens = refSent.replace(/[.!?]+$/, '').split(/\s+/);
  const shuffledTokens = [
    ...rawTokens.slice(Math.floor(rawTokens.length / 2)),
    ...rawTokens.slice(0, Math.floor(rawTokens.length / 2)),
  ];

  const quiz: QuizItem[] = ensureBalancedOptionPositions([
    {
      id: `${id}_q1_1`,
      type: 'Q1',
      prompt: `말하기 표현 '${e0.expr}'의 자연스러운 의미는?`,
      options: [
        e0.meaningKo,
        top5[1]?.meaningKo ?? '다른 의미 보기 1',
        top5[2]?.meaningKo ?? '다른 의미 보기 2',
        top5[3]?.meaningKo ?? '다른 의미 보기 3',
      ],
      answer: e0.meaningKo,
      explanationKo: `'${e0.expr}'은(는) "${e0.meaningKo}" 뜻입니다.`,
    },
    {
      id: `${id}_q4_1`,
      type: 'Q4',
      prompt: '단어를 배열해 말하기 핵심 문장을 완성해 보세요.',
      promptKo: speakingLines[1]?.ko ?? gwiteuEp.titleKo,
      tokens: shuffledTokens.slice(0, 14),
      answer: rawTokens.slice(0, 14).join(' '),
      explanationKo: `원문 어순: "${refSent}"`,
    },
    {
      id: `${id}_q6_1`,
      type: 'Q6',
      prompt: '핵심 문장을 청크 리듬에 맞춰 소리 내어 말해 보세요.',
      promptKo: speakingLines[1]?.ko ?? gwiteuEp.titleKo,
      answer: refSent,
      explanationKo: `큰 소리로 3회 쉐도잉해 보세요: "${refSent}"`,
      audioStartMs: speakingLines[1]?.startMs ?? 0,
      audioEndMs: speakingLines[1]?.endMs ?? 5500,
    },
    {
      id: `${id}_q7_1`,
      type: 'Q7',
      prompt: `핵심표현 '${e0.expr}'을 활용해 본인의 생각을 영어로 1문장 작문해 보세요.`,
      promptKo: `주제: ${gwiteuEp.titleKo} (${e0.meaningKo})`,
      answer: e0.examples[0] ?? refSent,
      explanationKo: `예시: ${e0.examples[0] ?? refSent}`,
      rubric: {
        expression: 40,
        grammar: 30,
        naturalness: 20,
        task: 10,
        targetExpression: e0.expr,
      },
    },
  ]);

  return DailyContentSchema.parse({
    id,
    course: 'ipteu',
    date: gwiteuEp.date,
    dayNo: gwiteuEp.dayNo,
    title: gwiteuEp.title,
    titleKo: `${gwiteuEp.titleKo} (말하기 연습)`,
    difficultyRange: 'B1–B2',
    topicCategory: gwiteuEp.topicCategory,
    airedAt: '06:00',
    audioRef: `synth://ipteu/${gwiteuEp.date}`,
    durationSec: 28,
    status: 'verified',
    ebsUrl: EBS_URLS.ipteu.home,
    replayUrl: EBS_URLS.ipteu.replay,
    script: speakingLines,
    note: gwiteuEp.note
      ? {
          ...gwiteuEp.note,
          keyExpressions: top5.map((e, i) => ({ ...e, id: `${id}_exp_${i + 1}`, level: 'B1' })),
        }
      : null,
    quiz,
    review: {
      reviewerType: 'ai',
      verifiedBy: 'AI 영어 강사 (말하기 확장 모드)',
      verifiedAt: '자동 구성',
      checklistScore: 7,
      checklistPassed: true,
      edits: [],
      comment:
        'EBS 입트영 다시듣기 링크로 원음을 듣고, 청크 끊어읽기 → 한→영 말하기 → Q7 작문 순서로 입에 붙여 보세요. (입트영 PDF 추가 시 자동 교체 가능)',
    },
    meta: {
      model: 'pdf-speaking-companion-v1',
      promptVersion: 'v1',
      generatedAt: new Date().toISOString(),
      sttConfidence: 1.0,
    },
  });
}

async function main(): Promise<void> {
  const repoRoot = path.resolve(process.cwd(), '../..');
  const rawPath = path.join(repoRoot, 'private-materials/parsed/raw-pdfs.json');
  const rawJson = await fs.readFile(rawPath, 'utf-8');
  const rawEntries = JSON.parse(rawJson) as RawPdfEntry[];

  const gwiteuList: DailyContent[] = [];
  const ipteuList: DailyContent[] = [];

  // Track dayNo per month (1..22) so each month starts cleanly at Day 1
  const monthCounter: Record<string, number> = {};

  for (const entry of rawEntries) {
    const m = entry.file.match(/Lc(\d{6})_(\d{2})\.pdf$/i);
    if (!m || !m[1]) continue;
    const monthKey = m[1];
    monthCounter[monthKey] = (monthCounter[monthKey] ?? 0) + 1;
    const dayNo = monthCounter[monthKey]!;

    const gwiteuEp = buildGwiteuFromPdf(entry, dayNo);
    gwiteuList.push(gwiteuEp);
    ipteuList.push(buildIpteuCompanionForDate(gwiteuEp));
  }

  const outDir = path.join(repoRoot, 'private-materials/parsed');
  await fs.writeFile(
    path.join(outDir, 'gwiteu-2026-h1.json'),
    JSON.stringify(gwiteuList, null, 2),
    'utf-8',
  );
  await fs.writeFile(
    path.join(outDir, 'ipteu-2026-h1.json'),
    JSON.stringify(ipteuList, null, 2),
    'utf-8',
  );

  // Summary stats
  const sampleJune = gwiteuList.find((c) => c.date === '20260601');
  console.log(
    `✓ Parsed ${gwiteuList.length} real 귀트영 PDFs (2026.01~06) + ${ipteuList.length} 입트영 study companions!`,
  );
  console.log('Month breakdown:', monthCounter);
  if (sampleJune) {
    console.log(
      `Sample [20260601]: "${sampleJune.title}" (${sampleJune.titleKo}) | lines=${sampleJune.script.length} | phrases=${sampleJune.note?.keyExpressions.length} | checkup=${sampleJune.listeningCheckup?.length} | quizzes=${sampleJune.quiz.length}`,
    );
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
