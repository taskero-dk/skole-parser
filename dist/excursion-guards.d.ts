export interface LessonSlotMinutes {
    start: number;
    end: number;
}
export declare const ROUTINE_HOMEWORK_EXCURSION_SKIP_RE: RegExp;
/** Strips quoted book/story/film titles before excursion cue detection. */
export declare function stripQuotedTitles(text: string): string;
/** True on routine textbook/workbook homework lines that must not mark excursion days. */
export declare function isRoutineHomeworkExcursionLine(text: string): boolean;
/** Parses `HH:MM-HH:MM` or `HH.MM-HH.MM` lesson/event time slots into minutes since midnight. */
export declare function parseLessonSlotMinutes(text?: string | null): LessonSlotMinutes | null;
/** True only when both slots exist and do not overlap (`endA <= startB || endB <= startA`). */
export declare function areLessonSlotsDisjoint(a: LessonSlotMinutes | null, b: LessonSlotMinutes | null): boolean;
/** True when text explicitly says gear/items do NOT need to be brought. */
export declare function isNegatedPackingText(text: string): boolean;
/** Extracts the concrete packing item when a segment combines a schedule swap with a bag requirement. */
export declare function extractSubjectSwapPackingItem(text: string): string | null;
