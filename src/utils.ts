import type { GitHubEvent } from "./types.js";

export function calculateDaysDifference(date1: Date, date2: Date): number {
  const diffTime = Math.abs(date2.getTime() - date1.getTime());
  return Math.floor(diffTime / (1000 * 60 * 60 * 24));
}

export function getLastActivityDate(events: GitHubEvent[]): Date | null {
  if (events.length === 0) return null;
  return new Date(events[0].created_at);
}

export function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function getMostRecentDate(dates: (Date | null)[]): Date | null {
  const validDates = dates.filter((d): d is Date => d !== null);
  if (validDates.length === 0) return null;
  return new Date(Math.max(...validDates.map((d) => d.getTime())));
}
