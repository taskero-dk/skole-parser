export interface IsoParts {
    year: number;
    month: number;
    day: number;
}
/** Parses a strict `YYYY-MM-DD` UTC calendar date into year/month/day parts. */
export declare function parseIsoParts(iso: string): IsoParts | null;
/** Normalizes empty or sentinel null strings (`"null"`, `"none"`, `"ikke angivet"`) to `null`. */
export declare function coerceNullString(val: unknown): string | null;
/** Pure UTC calendar date addition by `days` days. */
export declare function addDaysIso(isoDate: string, days: number): string;
/** Pure UTC calendar difference `(aIso - bIso)` in whole days. */
export declare function diffDaysIso(aIso: string, bIso: string): number;
/** Resolves a Danish day/month (and optional year) against the active school year around `todayIso`. */
export declare function resolveSchoolYearDate(month: number, day: number, todayIso: string, explicitYear?: number): string | null;
