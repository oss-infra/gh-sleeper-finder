import type { GitHubEvent } from "./types.js";
import { format } from "timeago.js";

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

/**
 * Format date with both absolute and relative time
 * @param date - The date to format
 * @returns Formatted string like "2024-01-15 (2 months ago)"
 */
export function formatDateTime(date: string | Date): string {
  const dateObj = new Date(date);
  const absolute = dateObj.toLocaleDateString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
  const relative = format(dateObj);
  return `${absolute} (${relative})`;
}

/**
 * Format date as relative time only
 * @param date - The date to format
 * @returns Relative time string like "2 months ago"
 */
export function formatTimeAgo(date: string | Date): string {
  return format(new Date(date));
}
