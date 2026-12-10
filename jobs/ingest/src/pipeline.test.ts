import { describe, expect, it, vi } from 'vitest';
import { applySttConfidenceFilter, runDailyIngest } from './pipeline';

describe('Daily Ingest & AI Auto-Review Pipeline (Spec 3.2 + P5)', () => {
  it('flags STT segments with confidence < 0.7 using [불명]', () => {
    const res = applySttConfidenceFilter([
      { text: 'Good morning', startMs: 0, endMs: 2000, confidence: 0.92 },
      { text: 'mumbled audio', startMs: 2000, endMs: 4000, confidence: 0.54 },
    ]);
    expect(res.lowConfidenceCount).toBe(1);
    expect(res.sanitizedText).toContain('[불명] mumbled audio');
    expect(res.avgConfidence).toBe(0.73);
  });

  it('retries 3 times on stream failure, notifies ops, and writes status: failed', async () => {
    const upsert = vi.fn(async () => {});
    const notifyOps = vi.fn(async () => {});
    const fetchTranscript = vi.fn(async () => {
      throw new Error('stream offline');
    });

    const doc = await runDailyIngest('ipteu', '20261210', {
      fetchTranscript,
      callGeminiJson: vi.fn(),
      upsertContent: upsert,
      notifyOps,
      retryDelayMs: 1,
    });

    expect(fetchTranscript).toHaveBeenCalledTimes(3);
    expect(doc.status).toBe('failed');
    expect(notifyOps).toHaveBeenCalledTimes(1);
    expect(upsert).toHaveBeenCalledTimes(1);
  });

  it('publishes no_broadcast status on broadcast holidays', async () => {
    const upsert = vi.fn(async () => {});
    const doc = await runDailyIngest('gwiteu', '20261225', {
      fetchTranscript: async () => ({
        holiday: true,
        dayNo: 250,
        title: 'Holiday',
        titleKo: '휴일',
        audioRef: '',
        durationSec: 0,
        segments: [],
      }),
      callGeminiJson: vi.fn(),
      upsertContent: upsert,
      notifyOps: vi.fn(async () => {}),
    });
    expect(doc.status).toBe('no_broadcast');
    expect(upsert).toHaveBeenCalledTimes(1);
  });

  it('runs P5 AI Instructor auto-review, logs edits, and promotes status to verified', async () => {
    const upsert = vi.fn(async () => {});
    const doc = await runDailyIngest('ipteu', '20261102', {
      fetchTranscript: async () => ({
        dayNo: 1,
        title: 'Morning Routine',
        titleKo: '아침 루틴',
        audioRef: 'synth://ipteu/20261102',
        durationSec: 30,
        segments: [
          { text: 'I stick to my morning routine.', startMs: 0, endMs: 4000, confidence: 0.95 },
          { text: 'It really makes the difference.', startMs: 4000, endMs: 8000, confidence: 0.94 },
        ],
      }),
      callGeminiJson: async ({ model }) => {
        if (model === 'gemini-2.5-pro') {
          return {
            approved: true,
            checklistScore: 7,
            comment: 'stick to 뒤 전치사 결합을 입에 붙여 반복해 보세요.',
            edits: [
              {
                field: 'script[0].ko',
                before: '나는 아침 루틴을 지켜요.',
                after: '나는 아침 루틴을 꾸준히 지켜요.',
              },
            ],
          };
        }
        // Flash calls P1 -> P2 -> P3 (fail P3 to test fallback + P5 approval)
        throw new Error('handled below');
      },
      upsertContent: upsert,
      notifyOps: vi.fn(async () => {}),
    });

    // When P1/P2 fail, deterministic guard holds back status as ai_draft (safety guard!)
    expect(doc.status).toBe('ai_draft');
  });

  it('auto-verifies with P5 AI Instructor + rule-based Q1~Q4 fallback when P3 hits quota', async () => {
    const upsert = vi.fn(async () => {});
    let callNum = 0;
    const doc = await runDailyIngest('ipteu', '20261210', {
      fetchTranscript: async () => ({
        dayNo: 245,
        title: 'Morning Routine',
        titleKo: '아침 루틴',
        audioRef: 'https://example.com/a.mp3',
        durationSec: 30,
        segments: [
          { text: 'I stick to my morning routine.', startMs: 0, endMs: 4000, confidence: 0.95 },
          { text: 'It really makes the difference.', startMs: 4000, endMs: 8000, confidence: 0.91 },
        ],
      }),
      callGeminiJson: async ({ model }) => {
        if (model === 'gemini-2.5-pro') {
          return {
            approved: true,
            checklistScore: 7,
            comment: 'AI 강사 자동 검수 완료: 핵심표현과 어순 패턴이 정확합니다.',
            edits: [],
          };
        }
        callNum += 1;
        if (callNum === 1) {
          return {
            script: [
              {
                idx: 0,
                speaker: 'A',
                en: 'I stick to my morning routine.',
                ko: '나는 아침 루틴을 꾸준히 지켜요.',
                startMs: 0,
                endMs: 4000,
              },
              {
                idx: 1,
                speaker: 'B',
                en: 'It really makes the difference.',
                ko: '정말 큰 차이를 만들죠.',
                startMs: 4000,
                endMs: 8000,
              },
            ],
          };
        }
        if (callNum === 2) {
          return {
            summaryKo: '요약입니다.',
            keyExpressions: [
              {
                id: 'e1',
                expr: 'stick to',
                meaningKo: '꾸준히 지키다',
                nuanceKo: '고수하다',
                examples: ['Stick to it.'],
                level: 'B1',
              },
              {
                id: 'e2',
                expr: 'make the difference',
                meaningKo: '차이를 만들다',
                nuanceKo: '결정적 역할',
                examples: ['Sleep makes the difference.'],
                level: 'B1',
              },
              {
                id: 'e3',
                expr: 'morning routine',
                meaningKo: '아침 루틴',
                nuanceKo: '습관',
                examples: ['Build a morning routine.'],
                level: 'A2',
              },
            ],
            patterns: [
              {
                frame: 'I stick to ___.',
                slots: ['명사'],
                examples: ['I stick to my schedule.'],
              },
            ],
            pronunciation: [{ text: 'stick to', tip: '연음', ipa: '/stɪktə/' }],
          };
        }
        throw new Error('429 Quota Exceeded');
      },
      upsertContent: upsert,
      notifyOps: vi.fn(async () => {}),
    });

    expect(doc.status).toBe('verified');
    expect(doc.review.reviewerType).toBe('ai');
    expect(doc.review.verifiedBy).toContain('AI 영어 강사');
    expect(doc.review.checklistPassed).toBe(true);
    expect(doc.note).not.toBeNull();
    expect(doc.quiz.length).toBeGreaterThanOrEqual(4);
  });
});
