import { buildSampleContents, toKstDateKey, type Course, type DailyContent } from '@routine/core';
import { upsertContentsToFirestore } from './firestoreRest';
import { runDailyIngest, type IngestDependencies } from './pipeline';

async function callGeminiApi(params: {
  model: string;
  systemPrompt: string;
  userPayload: string;
  temperature: number;
}): Promise<unknown> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not set; running offline/fallback path');
  }

  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${params.model}:generateContent?key=${encodeURIComponent(apiKey)}`;
  const res = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: params.systemPrompt }] },
      contents: [{ role: 'user', parts: [{ text: params.userPayload }] }],
      generationConfig: {
        temperature: params.temperature,
        responseMimeType: 'application/json',
      },
    }),
  });

  if (!res.ok) {
    throw new Error(`Gemini API HTTP ${res.status}`);
  }
  const data = (await res.json()) as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
  };
  const text = data.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!text) throw new Error('Empty Gemini response');
  return JSON.parse(text) as unknown;
}

async function notifyOps(message: string): Promise<void> {
  const webhook = process.env.OPS_ALERT_WEBHOOK_URL;
  console.warn(message);
  if (!webhook) return;
  await fetch(webhook, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text: message }),
  });
}

async function main(): Promise<void> {
  const dateKey = process.env.INGEST_DATE || toKstDateKey(new Date());
  const targetCourse = process.env.INGEST_COURSE || 'all';
  const courses: Course[] =
    targetCourse === 'ipteu' || targetCourse === 'gwiteu' ? [targetCourse] : ['ipteu', 'gwiteu'];

  const samples = buildSampleContents(new Date());

  const deps: IngestDependencies = {
    promptVersion: process.env.PROMPT_VERSION || 'v1',
    retryDelayMs: 5000,
    fetchTranscript: async (course) => {
      const sample = samples.find((s) => s.course === course);
      if (!sample) throw new Error(`No transcript source configured for ${course}`);
      return {
        dayNo: sample.dayNo,
        title: sample.title,
        titleKo: sample.titleKo,
        audioRef: sample.audioRef,
        durationSec: sample.durationSec,
        segments: sample.script.map((line) => ({
          text: line.en,
          startMs: line.startMs,
          endMs: line.endMs,
          confidence: 0.95,
        })),
      };
    },
    callGeminiJson: callGeminiApi,
    upsertContent: async (content: DailyContent) => {
      const saJson = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
      if (saJson) {
        const res = await upsertContentsToFirestore([content], saJson);
        console.log(
          `[Ingest] Upserted ${content.id} to Firestore (${res.projectId}) — status=${content.status}, verifiedBy=${content.review.verifiedBy ?? 'none'}`,
        );
      } else {
        console.log(
          `[Ingest Dry-Run] Prepared ${content.id} (status=${content.status}, quiz=${content.quiz.length}, reviewer=${content.review.verifiedBy ?? 'none'})`,
        );
      }
    },
    notifyOps,
  };

  for (const course of courses) {
    await runDailyIngest(course, dateKey, deps);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
