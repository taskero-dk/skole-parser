import type { ExtractedAction } from "./types.ts";
export declare function isBringContinuation(segment: string, prevSegment: string): boolean;
export declare function isDeadlineContinuation(segment: string, prevSegment: string): boolean;
export declare function mondayOfDateIso(iso: string): string | undefined;
/** Strips stale "I dag får jeres børn en invitation/seddel med hjem…" handover openers. */
export declare function stripStaleHandoverPrefix(raw: string): string;
/** Resolves a clean subject-derived title when stripping a handover prefix leaves only a bare date or empty line. */
export declare function resolveStaleHandoverSubjectFallback(subjectHint: string | undefined, skipHintRe: RegExp): string | null;
/**
 * Anchors a stale-published segment with relative "i dag" and no explicit
 * future date to `publishedDateIso` instead of inheriting a future date nearby.
 */
export declare function resolveStaleRelativeTodayAnchor(seg: string, explicitDates: string[], options: {
    isStalePublishedDoc: boolean;
    publishedDateIso?: string;
    today: string;
}): string | null;
/** Advances segment date inheritance while keeping stale relative-"i dag" segments anchored to `publishedDateIso`. */
export declare function advanceSegmentDateState(params: {
    seg: string;
    explicitDates: string[];
    anchorToday: string;
    anchorWeekStart: string | undefined;
    rollForwardToday: string | undefined;
    isStalePublishedDoc: boolean;
    publishedDateIso: string | undefined;
    today: string;
    inheritedDate: string | null;
}): {
    staleTodayAnchor: string | null;
    inheritedDate: string | null;
    sawDate: boolean;
};
/** Resolves the inherited section date for a segment, prioritizing leading day headers over embedded deadline dates. */
export declare function resolveSegmentInheritedDate(seg: string, explicitDates: string[], anchorToday: string, anchorWeekStart: string | undefined, rollForwardToday: string | undefined): string | null;
/** Filters bare undated title echoes when `bodyText` is solely a recap, no-news intro, or undated anticipation. */
export declare function filterRecapTitleEchoes(actions: ExtractedAction[], bodyText: string, title: string): ExtractedAction[];
