const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;

// Asia/Dhaka is fixed UTC+06:00 year-round (no DST)
export const DHAKA_OFFSET_MS = 6 * 60 * 60 * 1000;

export function getDhakaTodayDate(now: Date = new Date()): string {
  const dhaka = new Date(now.getTime() + DHAKA_OFFSET_MS);
  const y = dhaka.getUTCFullYear();
  const m = String(dhaka.getUTCMonth() + 1).padStart(2, "0");
  const d = String(dhaka.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function getUtcTodayDate(now: Date = new Date()): string {
  return getDhakaTodayDate(now);
}

export function isValidDateString(date: string): boolean {
  const match = DATE_RE.exec(date);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const dt = new Date(Date.UTC(year, month - 1, day));
  return (
    dt.getUTCFullYear() === year &&
    dt.getUTCMonth() === month - 1 &&
    dt.getUTCDate() === day
  );
}

export function isValidTimeString(time: string): boolean {
  return TIME_RE.test(time);
}

/**
 * Converts an Asia/Dhaka (UTC+06:00) date & time into a true UTC Date for MySQL storage.
 */
export function parseDhakaDateTimeToUtc(date: string, time: string): Date {
  if (!isValidDateString(date)) {
    throw new Error("Invalid date format (expected YYYY-MM-DD)");
  }
  if (!isValidTimeString(time)) {
    throw new Error("Invalid time format (expected HH:mm)");
  }
  const [y = 0, m = 1, d = 1] = date.split("-").map(Number);
  const [hh = 0, mm = 0] = time.split(":").map(Number);
  const dhakaWallMs = Date.UTC(y, m - 1, d, hh, mm, 0, 0);
  return new Date(dhakaWallMs - DHAKA_OFFSET_MS);
}

export function parseUtcDateTime(date: string, time: string): Date {
  return parseDhakaDateTimeToUtc(date, time);
}

export function formatUtcToDhaka(utcDate: Date): { date: string; time: string } {
  const dhaka = new Date(utcDate.getTime() + DHAKA_OFFSET_MS);
  const y = dhaka.getUTCFullYear();
  const m = String(dhaka.getUTCMonth() + 1).padStart(2, "0");
  const d = String(dhaka.getUTCDate()).padStart(2, "0");
  const hh = String(dhaka.getUTCHours()).padStart(2, "0");
  const mm = String(dhaka.getUTCMinutes()).padStart(2, "0");
  return { date: `${y}-${m}-${d}`, time: `${hh}:${mm}` };
}

export function parseBookingWindowUtc(
  date: string,
  startTime: string,
  endTime: string
): { startAt: Date; endAt: Date } {
  const startAt = parseDhakaDateTimeToUtc(date, startTime);
  const endAt = parseDhakaDateTimeToUtc(date, endTime);
  if (endAt.getTime() <= startAt.getTime()) {
    throw new Error("endTime must be after startTime");
  }
  return { startAt, endAt };
}
