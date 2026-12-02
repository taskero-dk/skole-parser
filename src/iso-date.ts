const MS_PER_DAY = 86_400_000;

const NULL_TOKENS = new Set([
  "",
  "null",
  "none",
  "n/a",
  "ikke angivet",
  "ukendt",
]);

export interface IsoParts {
  year: number;
  month: number;
  day: number;
}

const pad2 = (n: number): string => String(n).padStart(2, "0");

const formatIso = (year: number, month: number, day: number): string =>
  `${year}-${pad2(month)}-${pad2(day)}`;

/** Parses a strict `YYYY-MM-DD` UTC calendar date into year/month/day parts. */
export function parseIsoParts(iso: string): IsoParts | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso.trim());
  if (!m?.[1] || !m[2] || !m[3]) return null;
  const [year, month, day] = [Number(m[1]), Number(m[2]), Number(m[3])];
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  const d = new Date(Date.UTC(year, month - 1, day));
  if (
    d.getUTCFullYear() !== year ||
    d.getUTCMonth() !== month - 1 ||
    d.getUTCDate() !== day
  ) {
    return null;
  }
  return { year, month, day };
}

/** Normalizes empty or sentinel null strings (`"null"`, `"none"`, `"ikke angivet"`) to `null`. */
export function coerceNullString(val: unknown): string | null {
  if (val === null || val === undefined) return null;
  const trimmed = String(val).trim();
  return NULL_TOKENS.has(trimmed.toLowerCase()) ? null : trimmed;
}

/** Pure UTC calendar date addition by `days` days. */
export function addDaysIso(isoDate: string, days: number): string {
  const parts = parseIsoParts(isoDate);
  if (!parts) throw new Error(`Invalid ISO date: ${isoDate}`);
  const d = new Date(
    Date.UTC(parts.year, parts.month - 1, parts.day) + days * MS_PER_DAY,
  );
  return formatIso(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
}

/** Pure UTC calendar difference `(aIso - bIso)` in whole days. */
export function diffDaysIso(aIso: string, bIso: string): number {
  const a = parseIsoParts(aIso);
  const b = parseIsoParts(bIso);
  if (!a || !b) {
    throw new Error(`Invalid ISO date comparison: ${aIso} vs ${bIso}`);
  }
  return Math.round(
    (Date.UTC(a.year, a.month - 1, a.day) -
      Date.UTC(b.year, b.month - 1, b.day)) /
      MS_PER_DAY,
  );
}

/** Resolves a Danish day/month (and optional year) against the active school year around `todayIso`. */
export function resolveSchoolYearDate(
  month: number,
  day: number,
  todayIso: string,
  explicitYear?: number,
): string | null {
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  const today = parseIsoParts(todayIso);
  if (!today) return null;

  if (explicitYear !== undefined) {
    const year = explicitYear < 100 ? 2000 + explicitYear : explicitYear;
    const candidate = formatIso(year, month, day);
    return parseIsoParts(candidate) ? candidate : null;
  }

  const todayMs = Date.UTC(today.year, today.month - 1, today.day);
  const baseMs = Date.UTC(today.year, month - 1, day);
  const approxDiffDays = Math.round((baseMs - todayMs) / MS_PER_DAY);

  let targetYear = today.year;
  if (approxDiffDays < -60) targetYear += 1;
  else if (approxDiffDays > 300) targetYear -= 1;

  const resolved = formatIso(targetYear, month, day);
  return parseIsoParts(resolved) ? resolved : null;
}
