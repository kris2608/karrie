const MONTHS = ["jan", "feb", "mrt", "apr", "mei", "jun", "jul", "aug", "sep", "okt", "nov", "dec"];

function dayStart(date: Date): number {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
}

/** Short Dutch day label for a saved list: vandaag, gisteren, "18 dec" or, from another year, "dec 2025". Empty when the time is missing. */
export function listDateLabel(timestamp: number | undefined, now: number = Date.now()): string {
  if (typeof timestamp !== "number" || !Number.isFinite(timestamp) || timestamp <= 0) return "";
  const date = new Date(timestamp);
  const today = new Date(now);
  const days = Math.round((dayStart(today) - dayStart(date)) / 86_400_000);
  if (days <= 0) return "vandaag";
  if (days === 1) return "gisteren";
  if (date.getFullYear() !== today.getFullYear()) return `${MONTHS[date.getMonth()]} ${date.getFullYear()}`;
  return `${date.getDate()} ${MONTHS[date.getMonth()]}`;
}
