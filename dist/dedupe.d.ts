import type { ExtractedAction } from "./types.ts";
export declare function buildSmsRsvpHref(phone: string | null, title: string, date: string | null): string | null;
export declare function mergePhotoEventAndRsvp(items: ExtractedAction[]): ExtractedAction[];
export declare function dedupeActions(items: ExtractedAction[]): ExtractedAction[];
export declare function buildTomorrowSummary(actions: ExtractedAction[], todayIso: string): string;
