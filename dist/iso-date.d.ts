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
export interface MonthlyOrdinalOptions {
    rollForwardToday?: string;
    recurringRefToday?: string;
}
/** Resolves Danish monthly ordinal weekday phrases ("sidste fredag i hver måned", "den første onsdag i måneden", "hver måneds fjerde fredag", "sidste fredag i januar"). */
export declare function resolveMonthlyOrdinalWeekday(text: string, todayIso: string, options?: MonthlyOrdinalOptions): string | null;
/** Resolves only recurring monthly ordinal weekday phrases ("i hver måned" / "i måneden" / "hver måneds ...") to their next occurrence on or after `todayIso`. */
export declare function resolveRecurringMonthlyWeekday(text: string, todayIso: string): string | null;
/** Returns the normalized monthly ordinal weekday phrase if present (e.g. "sidste fredag i hver måned"). */
export declare function extractMonthlyOrdinalPhrase(text: string): string | null;
