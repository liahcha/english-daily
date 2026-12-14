import { z } from 'zod';

export const CourseSchema = z.enum(['ipteu', 'gwiteu']);
export type Course = z.infer<typeof CourseSchema>;

export const ThemePreferenceSchema = z.enum(['light', 'dark', 'system']);
export type ThemePreference = z.infer<typeof ThemePreferenceSchema>;

export const ResolvedThemeSchema = z.enum(['clarity', 'midnight']);
export type ResolvedTheme = z.infer<typeof ResolvedThemeSchema>;

export const ContentStatusSchema = z.enum([
  'collecting',
  'ai_draft',
  'verified',
  'no_broadcast',
  'failed',
]);
export type ContentStatus = z.infer<typeof ContentStatusSchema>;

export const CefrLevelSchema = z.enum(['A2', 'B1', 'B2', 'C1']);
export type CefrLevel = z.infer<typeof CefrLevelSchema>;

export const ScriptHighlightSchema = z.object({
  s: z.number().int().nonnegative(),
  e: z.number().int().nonnegative(),
  expId: z.string().min(1),
});
export type ScriptHighlight = z.infer<typeof ScriptHighlightSchema>;

export const ScriptSectionSchema = z.enum([
  'monologue',
  'dialogue',
  'listening',
  'briefing',
  'part1',
  'part2',
  'part3',
]);
export type ScriptSection = z.infer<typeof ScriptSectionSchema>;

export const ScriptLineSchema = z.object({
  idx: z.number().int().nonnegative(),
  speaker: z.string().min(1),
  section: ScriptSectionSchema.optional(),
  en: z.string().min(1),
  ko: z.string().min(1),
  startMs: z.number().int().nonnegative(),
  endMs: z.number().int().nonnegative(),
  highlights: z.array(ScriptHighlightSchema).default([]),
  chunks: z.array(z.string()).optional(),
  linkedNote: z.string().optional(),
});
export type ScriptLine = z.infer<typeof ScriptLineSchema>;

export const KeyExpressionSchema = z.object({
  id: z.string().min(1),
  expr: z.string().min(1),
  meaningKo: z.string().min(1),
  nuanceKo: z.string().min(1),
  examples: z.array(z.string().min(1)).min(1).max(4),
  level: CefrLevelSchema,
});
export type KeyExpression = z.infer<typeof KeyExpressionSchema>;

export const SentencePatternSchema = z.object({
  frame: z.string().min(1),
  slots: z.array(z.string().min(1)).min(1),
  examples: z.array(z.string().min(1)).min(1),
});
export type SentencePattern = z.infer<typeof SentencePatternSchema>;

export const PronunciationPointSchema = z.object({
  text: z.string().min(1),
  tip: z.string().min(1),
  ipa: z.string().min(1),
});
export type PronunciationPoint = z.infer<typeof PronunciationPointSchema>;

export const StudyNoteSchema = z.object({
  summaryKo: z.string().min(1),
  keyExpressions: z.array(KeyExpressionSchema).min(1).max(30),
  patterns: z.array(SentencePatternSchema).min(1).max(6),
  pronunciation: z.array(PronunciationPointSchema).min(1).max(6),
});
export type StudyNote = z.infer<typeof StudyNoteSchema>;

export const QuizTypeSchema = z.enum(['Q1', 'Q2', 'Q3', 'Q4', 'Q5', 'Q6', 'Q7']);
export type QuizType = z.infer<typeof QuizTypeSchema>;

export const WritingRubricSpecSchema = z.object({
  expression: z.number().default(40),
  grammar: z.number().default(30),
  naturalness: z.number().default(20),
  task: z.number().default(10),
  targetExpression: z.string().min(1),
});
export type WritingRubricSpec = z.infer<typeof WritingRubricSpecSchema>;

export const QuizItemSchema = z.object({
  id: z.string().min(1),
  type: QuizTypeSchema,
  prompt: z.string().min(1),
  promptKo: z.string().optional(),
  options: z.array(z.string().min(1)).optional(),
  answer: z.string().min(1),
  explanationKo: z.string().min(1),
  audioStartMs: z.number().int().nonnegative().optional(),
  audioEndMs: z.number().int().nonnegative().optional(),
  targetExpId: z.string().optional(),
  tokens: z.array(z.string().min(1)).optional(),
  rubric: WritingRubricSpecSchema.optional(),
});
export type QuizItem = z.infer<typeof QuizItemSchema>;

export const ReviewEditSchema = z.object({
  field: z.string().min(1),
  before: z.string(),
  after: z.string(),
  editedAt: z.string().optional(),
});
export type ReviewEdit = z.infer<typeof ReviewEditSchema>;

export const ContentReviewSchema = z.object({
  reviewerType: z.enum(['ai', 'human']).default('ai'),
  verifiedBy: z.string().optional(),
  verifiedAt: z.string().optional(),
  checklistScore: z.number().int().min(0).max(7).optional(),
  checklistPassed: z.boolean().optional(),
  edits: z.array(ReviewEditSchema).default([]),
  comment: z.string().optional(),
});
export type ContentReview = z.infer<typeof ContentReviewSchema>;

export const LlmAiReviewOutputSchema = z.object({
  approved: z.boolean(),
  checklistScore: z.number().int().min(0).max(7),
  comment: z.string().min(1),
  edits: z.array(ReviewEditSchema).default([]),
  patchedScript: z.array(ScriptLineSchema).optional(),
  patchedNote: StudyNoteSchema.optional(),
  patchedQuiz: z.array(QuizItemSchema).optional(),
});
export type LlmAiReviewOutput = z.infer<typeof LlmAiReviewOutputSchema>;

export const ContentMetaSchema = z.object({
  model: z.string().min(1),
  promptVersion: z.string().min(1),
  generatedAt: z.string().min(1),
  sttConfidence: z.number().min(0).max(1),
});
export type ContentMeta = z.infer<typeof ContentMetaSchema>;

export const ListeningCheckupItemSchema = z.object({
  idx: z.number().int().positive(),
  statement: z.string().min(1),
  answer: z.boolean(),
});
export type ListeningCheckupItem = z.infer<typeof ListeningCheckupItemSchema>;

export const DailyContentSchema = z.object({
  id: z.string().min(1),
  course: CourseSchema,
  date: z.string().regex(/^\d{8}$/),
  dayNo: z.number().int().positive(),
  title: z.string().min(1),
  titleKo: z.string().min(1),
  difficultyRange: z.string().default('B1–B2'),
  topicCategory: z.string().default('일상·루틴'),
  airedAt: z.string().min(1),
  audioRef: z.string(),
  durationSec: z.number().nonnegative(),
  status: ContentStatusSchema,
  ebsUrl: z.string().url().optional(),
  replayUrl: z.string().url().optional(),
  localPdfFile: z.string().optional(),
  listeningCheckup: z.array(ListeningCheckupItemSchema).optional(),
  script: z.array(ScriptLineSchema),
  note: StudyNoteSchema.nullable(),
  quiz: z.array(QuizItemSchema),
  review: ContentReviewSchema,
  meta: ContentMetaSchema,
});
export type DailyContent = z.infer<typeof DailyContentSchema>;

export const WritingDiffPartSchema = z.object({
  type: z.enum(['equal', 'insert', 'delete']),
  text: z.string(),
});
export type WritingDiffPart = z.infer<typeof WritingDiffPartSchema>;

export const WritingGradeResponseSchema = z.object({
  score: z.number().min(0).max(100),
  breakdown: z
    .object({
      expression: z.number().min(0).max(40),
      grammar: z.number().min(0).max(30),
      naturalness: z.number().min(0).max(20),
      task: z.number().min(0).max(10),
    })
    .optional(),
  corrected: z.string().min(1),
  diff: z.array(WritingDiffPartSchema),
  feedbackKo: z.string().min(1),
  betterExample: z.string().min(1),
});
export type WritingGradeResponse = z.infer<typeof WritingGradeResponseSchema>;

export const SrsGradeSchema = z.enum(['again', 'hard', 'good', 'easy']);
export type SrsGrade = z.infer<typeof SrsGradeSchema>;

export const SrsCardStateSchema = z.enum(['learning', 'review', 'mastered']);
export type SrsCardState = z.infer<typeof SrsCardStateSchema>;

export const ArchiveItemTypeSchema = z.enum(['word', 'idiom', 'expression', 'pattern']);
export type ArchiveItemType = z.infer<typeof ArchiveItemTypeSchema>;

export const ARCHIVE_TOPICS = [
  '일상·루틴',
  '직장·비즈니스',
  '건강·운동',
  '여행·교통',
  '소비·라이프',
  '문화·소통',
  '시사·테크',
  '기타',
] as const;

export const SrsCardSchema = z.object({
  id: z.string().min(1),
  expr: z.string().min(1),
  meaningKo: z.string().min(1),
  nuanceKo: z.string().optional(),
  example: z.string().min(1),
  audioRef: z.string().optional(),
  sourceContentId: z.string().min(1),
  sourceDate: z.string().regex(/^\d{8}$/),
  course: CourseSchema,
  itemType: ArchiveItemTypeSchema.default('expression'),
  topic: z.string().default('일상·루틴'),
  tags: z.array(z.string()).max(10).default([]),
  box: z.number().int().min(0).max(4),
  ease: z.number().min(1.3).max(2.8),
  reps: z.number().int().nonnegative(),
  lapses: z.number().int().nonnegative(),
  dueAt: z.number().int(),
  lastAt: z.number().int().nullable(),
  createdAt: z.number().int(),
  updatedAt: z.number().int(),
  state: SrsCardStateSchema,
});
export type SrsCard = z.infer<typeof SrsCardSchema>;

export const ErrorTagSchema = z.enum([
  'vocab',
  'preposition',
  'tense',
  'wordorder',
  'listening',
  'pronunciation',
]);
export type ErrorTag = z.infer<typeof ErrorTagSchema>;

export const MistakeRecordSchema = z.object({
  id: z.string().min(1),
  quizId: z.string().min(1),
  type: QuizTypeSchema,
  prompt: z.string().min(1),
  myAnswer: z.string(),
  correctAnswer: z.string().min(1),
  explanationKo: z.string().min(1),
  errorTag: ErrorTagSchema,
  contentId: z.string().min(1),
  course: CourseSchema,
  sourceDate: z.string().regex(/^\d{8}$/),
  createdAt: z.number().int(),
  updatedAt: z.number().int(),
  retryCount: z.number().int().nonnegative(),
  consecutiveCorrect: z.number().int().nonnegative().default(0),
  resolved: z.boolean(),
});
export type MistakeRecord = z.infer<typeof MistakeRecordSchema>;

export const StudyModeSchema = z.enum(['read', 'hide-ko', 'hide-en', 'shadow']);
export type StudyMode = z.infer<typeof StudyModeSchema>;

export const DailyProgressSchema = z.object({
  id: z.string().min(1), // {course}_{contentDate}
  date: z.string().regex(/^\d{8}$/), // Broadcast / episode date (e.g. 20260101)
  studiedDate: z.string().regex(/^\d{8}$/).optional(), // Actual KST study date (e.g. 20261214) for past-curriculum heatmap & streak!
  course: CourseSchema,
  completed: z.boolean(),
  completedAt: z.number().int().nullable(),
  minutes: z.number().nonnegative(),
  quizScore: z.number().int().nonnegative(),
  quizTotal: z.number().int().nonnegative(),
  shadowCount: z.number().int().nonnegative(),
  modesUsed: z.array(StudyModeSchema),
  personalMemo: z.string().default(''),
  updatedAt: z.number().int(),
});
export type DailyProgress = z.infer<typeof DailyProgressSchema>;

export const StreakInfoSchema = z.object({
  current: z.number().int().nonnegative(),
  best: z.number().int().nonnegative(),
  lastStudyDate: z.string().regex(/^\d{8}$/).nullable(),
  freezeLeft: z.number().int().min(0).max(2),
  freezeMonth: z.string().regex(/^\d{6}$/), // YYYYMM in KST
  frozenDates: z.array(z.string().regex(/^\d{8}$/)).default([]),
});
export type StreakInfo = z.infer<typeof StreakInfoSchema>;

export const UserProfileSchema = z.object({
  uid: z.string().min(1),
  displayName: z.string(),
  email: z.string().nullable(),
  isAnonymous: z.boolean().default(true),
  createdAt: z.number().int(),
  updatedAt: z.number().int(),
  course: CourseSchema.default('ipteu'),
  theme: ThemePreferenceSchema.default('system'),
  notifyAt: z.string().regex(/^\d{2}:\d{2}$/).default('07:00'),
  reviewNotify: z.boolean().default(true),
  streak: StreakInfoSchema,
  scriptFontSize: z.union([z.literal(15), z.literal(17), z.literal(19)]).default(17),
  defaultSpeed: z.union([
    z.literal(0.6),
    z.literal(0.75),
    z.literal(1.0),
    z.literal(1.25),
    z.literal(1.5),
  ]).default(1.0),
});
export type UserProfile = z.infer<typeof UserProfileSchema>;

export const WeeklyReviewSchema = z.object({
  id: z.string().min(1), // yyyyWnn
  rangeStart: z.string().regex(/^\d{8}$/),
  rangeEnd: z.string().regex(/^\d{8}$/),
  cardIds: z.array(z.string()),
  quizIds: z.array(z.string()),
  mistakeIds: z.array(z.string()),
  completed: z.boolean(),
  score: z.number().int().nonnegative(),
  total: z.number().int().nonnegative(),
  weakTags: z.array(
    z.object({
      tag: ErrorTagSchema,
      count: z.number().int().positive(),
    }),
  ),
  reportKo: z.string(),
  createdAt: z.number().int(),
  updatedAt: z.number().int(),
});
export type WeeklyReview = z.infer<typeof WeeklyReviewSchema>;

export const WritingRecordSchema = z.object({
  id: z.string().min(1),
  contentId: z.string().min(1),
  prompt: z.string().min(1),
  myAnswer: z.string().min(1),
  corrected: z.string().min(1),
  score: z.number().min(0).max(100),
  feedbackKo: z.string().min(1),
  betterExample: z.string().min(1),
  createdAt: z.number().int(),
});
export type WritingRecord = z.infer<typeof WritingRecordSchema>;

export const LlmScriptOutputSchema = z.object({
  script: z.array(
    z.object({
      idx: z.number().int().nonnegative(),
      speaker: z.string().min(1),
      en: z.string().min(1),
      ko: z.string().min(1),
      startMs: z.number().int().nonnegative(),
      endMs: z.number().int().nonnegative(),
    }),
  ),
});

export const LlmQuizOutputSchema = z.object({
  quiz: z.array(QuizItemSchema).min(4).max(10),
});
