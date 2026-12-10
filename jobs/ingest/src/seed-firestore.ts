import fs from 'node:fs/promises';
import path from 'node:path';
import { DailyContentSchema, type DailyContent } from '@routine/core';
import { upsertContentsToFirestore } from './firestoreRest';

async function loadNovemberContents(): Promise<DailyContent[]> {
  const dataDir = path.resolve(process.cwd(), '../../data/contents/2026-11');
  const [ipteuRaw, gwiteuRaw] = await Promise.all([
    fs.readFile(path.join(dataDir, 'ipteu.json'), 'utf-8'),
    fs.readFile(path.join(dataDir, 'gwiteu.json'), 'utf-8'),
  ]);
  const all = [
    ...(JSON.parse(ipteuRaw) as unknown[]),
    ...(JSON.parse(gwiteuRaw) as unknown[]),
  ];
  return all.map((item) => DailyContentSchema.parse(item));
}

async function main(): Promise<void> {
  const contents = await loadNovemberContents();
  const saJson = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;

  if (!saJson) {
    console.log(
      `[Dry-Run] Validated ${contents.length} November episodes (ipteu + gwiteu). Set FIREBASE_SERVICE_ACCOUNT_JSON to upload to Firestore.`,
    );
    return;
  }

  const res = await upsertContentsToFirestore(contents, saJson);
  console.log(
    `✓ Successfully seeded ${res.count} November episodes into Firestore project "${res.projectId}" (contents/{course}_{yyyymmdd}).`,
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
