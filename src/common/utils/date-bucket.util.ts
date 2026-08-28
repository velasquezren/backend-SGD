export interface DailyBucket {
  /** `YYYY-MM-DD`, UTC. */
  date: string;
  count: number;
}

/**
 * Buckets a list of timestamps into daily counts covering the last `days`
 * days (including today), UTC — every day in the range appears in the
 * result even with a zero count, so a chart never has to fill gaps itself.
 * Used by `DocumentsService.getStats()`; kept here rather than inline
 * since any future "activity over time" chart needs the same shape.
 */
export function bucketByDay(dates: Date[], days: number): DailyBucket[] {
  const buckets = new Map<string, number>();
  const today = new Date();
  for (let i = days - 1; i >= 0; i -= 1) {
    const day = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate() - i));
    buckets.set(toDateKey(day), 0);
  }

  for (const date of dates) {
    const key = toDateKey(date);
    if (buckets.has(key)) {
      buckets.set(key, (buckets.get(key) ?? 0) + 1);
    }
  }

  return Array.from(buckets.entries()).map(([date, count]) => ({ date, count }));
}

function toDateKey(date: Date): string {
  return date.toISOString().slice(0, 10);
}
