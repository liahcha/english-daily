import fs from 'node:fs/promises';
import path from 'node:path';
import { DailyContentSchema, type DailyContent } from '@routine/core';
import { upsertContentsToFirestore } from './firestoreRest';

async function loadParsedH1Contents(): Promise<DailyContent[]> {
  const dataDir = path.resolve(process.cwd(), '../../private-materials/parsed');
  const [gwiteuRaw, ipteuRaw] = await Promise.all([
    fs.readFile(path.join(dataDir, 'gwiteu-2026-h1.json'), 'utf-8'),
    fs.readFile(path.join(dataDir, 'ipteu-2026-h1.json'), 'utf-8'),
  ]);
  const all = [
    ...(JSON.parse(gwiteuRaw) as unknown[]),
    ...(JSON.parse(ipteuRaw) as unknown[]),
  ];
  return all.map((item) => DailyContentSchema.parse(item));
}

async function resolveServiceAccountJson(): Promise<string | null> {
  if (process.env.FIREBASE_SERVICE_ACCOUNT_JSON) {
    return process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  }
  const localPath = path.resolve(process.cwd(), '../../.firebase-sa.json');
  try {
    return await fs.readFile(localPath, 'utf-8');
  } catch {
    return null;
  }
}

async function main(): Promise<void> {
  const yearArg = process.argv.find((a) => a.startsWith('--year='))?.split('=')[1];
  const yearsSet = yearArg ? new Set(yearArg.split(',').map((y) => y.trim())) : null;
  const allContents = await loadParsedH1Contents();
  const contents = yearsSet
    ? allContents.filter((c) => yearsSet.has(c.date.slice(0, 4)))
    : allContents;
  const saJson = await resolveServiceAccountJson();

  if (!saJson) {
    console.log(
      `[Dry-Run] Validated ${contents.length} episodes${yearArg ? ` (year=${yearArg})` : ''}. Place .firebase-sa.json in repo root or set FIREBASE_SERVICE_ACCOUNT_JSON to upload.`,
    );
    return;
  }

  const CHUNK_SIZE = 40;
  let uploaded = 0;
  let projectId = '';

  for (let i = 0; i < contents.length; i += CHUNK_SIZE) {
    const slice = contents.slice(i, i + CHUNK_SIZE);
    const res = await upsertContentsToFirestore(slice, saJson);
    projectId = res.projectId;
    uploaded += res.count;
    console.log(`  Uploaded ${uploaded} / ${contents.length} docs...`);
  }

  console.log(
    `✓ Successfully seeded ${uploaded} episodes${yearArg ? ` (year=${yearArg})` : ''} into Firestore project "${projectId}".`,
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
