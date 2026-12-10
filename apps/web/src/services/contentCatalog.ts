import { DailyContentSchema, type DailyContent } from '@routine/core';

/**
 * Loads the static November 2026 initial DB JSON files (ipteu 21 + gwiteu 21 = 42 episodes)
 * served from GitHub Pages / Vite public dir (`public/data/contents/2026-11/*.json`).
 */
export async function fetchBundledNovemberContents(): Promise<DailyContent[]> {
  const base = import.meta.env.BASE_URL || '/';
  const urls = [
    `${base}data/contents/2026-11/ipteu.json`,
    `${base}data/contents/2026-11/gwiteu.json`,
  ];

  const results = await Promise.all(
    urls.map(async (url) => {
      try {
        const res = await fetch(url);
        if (!res.ok) return [];
        const raw = (await res.json()) as unknown[];
        const valid: DailyContent[] = [];
        for (const item of raw) {
          const parsed = DailyContentSchema.safeParse(item);
          if (parsed.success) valid.push(parsed.data);
        }
        return valid;
      } catch {
        return [];
      }
    }),
  );

  return results.flat();
}
