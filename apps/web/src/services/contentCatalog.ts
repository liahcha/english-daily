import type { DailyContent } from '@routine/core';

/**
 * EBS PDF contents are private (gitignored) and loaded from the user's Firestore DB.
 * This module intentionally returns an empty list so no copyrighted text is bundled publicly.
 */
export async function fetchBundledCatalogContents(): Promise<DailyContent[]> {
  return [];
}
