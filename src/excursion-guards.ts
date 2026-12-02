import { UB_END, UB_START, ubRegExp, wordWrap } from "./unicode-boundary.ts";

export interface LessonSlotMinutes {
  start: number;
  end: number;
}

const QUOTED_TITLE_RE =
  /"[^"\n]*"|“[^“”\n]*[“”]|”[^”\n]*”|„[^“”\n]*[“”]|»[^«»\n]*[«»]|«[^«»\n]*[«»]/g;

export const ROUTINE_HOMEWORK_EXCURSION_SKIP_RE = wordWrap([
  "læsebogen",
  "arbejdsbog\\w*",
  "læses\\s+hjemmefra",
  "laves\\s+(?:hjemme|på\\s+klassen)",
  "s\\.\\s*\\d+\\s*[-–]\\s*\\d+",
]);

/** Strips quoted book/story/film titles before excursion cue detection. */
export function stripQuotedTitles(text: string): string {
  return text.replace(QUOTED_TITLE_RE, " ").replace(/\s+/g, " ").trim();
}

/** True on routine textbook/workbook homework lines that must not mark excursion days. */
export function isRoutineHomeworkExcursionLine(text: string): boolean {
  return ROUTINE_HOMEWORK_EXCURSION_SKIP_RE.test(text);
}

const LESSON_SLOT_RE = ubRegExp(
  String.raw`(?<!${UB_START}d\.?\s*)${UB_START}(\d{1,2})([:.])(\d{2})\s*[-–]\s*(\d{1,2})([:.])(\d{2})${UB_END}`,
  "i",
);

/** Parses `HH:MM-HH:MM` or `HH.MM-HH.MM` lesson/event time slots into minutes since midnight. */
export function parseLessonSlotMinutes(
  text?: string | null,
): LessonSlotMinutes | null {
  if (!text) return null;
  const m = LESSON_SLOT_RE.exec(text);
  if (!m?.[1] || !m[3] || !m[4] || !m[6]) return null;
  const h1 = Number(m[1]);
  const m1 = Number(m[3]);
  const h2 = Number(m[4]);
  const m2 = Number(m[6]);
  if (h1 > 23 || m1 > 59 || h2 > 23 || m2 > 59) return null;
  const start = h1 * 60 + m1;
  const end = h2 * 60 + m2;
  return end > start ? { start, end } : null;
}

/** True only when both slots exist and do not overlap (`endA <= startB || endB <= startA`). */
export function areLessonSlotsDisjoint(
  a: LessonSlotMinutes | null,
  b: LessonSlotMinutes | null,
): boolean {
  if (!a || !b) return false;
  return a.end <= b.start || b.end <= a.start;
}

const NEGATED_PACKING_RE = wordWrap([
  `(?:skal|behøver|må)\\s+(?:alligevel\\s+|dog\\s+|heller\\s+)?ikke\\s+(?:længere\\s+|mere\\s+|alligevel\\s+)?(?:at\\s+)?(?:medbring\\w*|pakke[rs]?|pakkes|tages\\s+med|(?:have|tage)${UB_END}[^.!?\\n]{0,40}${UB_START}med)`,
  `ikke\\s+(?:længere\\s+|alligevel\\s+)?(?:skal|behøver|må)\\s+(?:at\\s+)?(?:medbring\\w*|pakke[rs]?|pakkes|tages\\s+med|(?:have|tage)${UB_END}[^.!?\\n]{0,40}${UB_START}med)`,
  `ikke\\s+nødvendig[t]?\\s+(?:at\\s+)?(?:medbring\\w*|pakke\\w*|(?:have|tage)${UB_END}[^.!?\\n]{0,30}${UB_START}med)`,
  `slipper\\s+for\\s+(?:at\\s+)?(?:medbring\\w*|pakke\\w*|(?:have|tage)${UB_END}[^.!?\\n]{0,30}${UB_START}med)`,
  "medbring\\s+ikke",
  `tag\\s+ikke${UB_END}[^.!?\\n]{0,30}${UB_START}med`,
]);

const NEGATED_BARE_MED_RE = ubRegExp(
  String.raw`${UB_START}skal\s+(?:alligevel\s+|dog\s+|heller\s+)?ikke\s+(?:længere\s+|mere\s+)?med(?=\s|$|[.,!?])`,
  "i",
);

const HVIS_WORD_RE = wordWrap(["hvis"]);

/** True when text explicitly says gear/items do NOT need to be brought. */
export function isNegatedPackingText(text: string): boolean {
  if (NEGATED_PACKING_RE.test(text)) return true;
  return NEGATED_BARE_MED_RE.test(text) && !HVIS_WORD_RE.test(text);
}

const SUBJECT_SWAP_CUE_RE = wordWrap(["byttet\\s+rundt"]);

const SWAP_PACK_ITEM_RE = ubRegExp(
  String.raw`${UB_START}(?:husk(?:e)?|medbring\w*|skal\s+(?!ikke${UB_END})(?:[\p{L}\d]+\s+){0,2}have)${UB_END}[\s\S]{0,45}${UB_START}(biblioteksbøger\w*|idrætstøj|gymnastiktøj|svømmetøj|badetøj|udetøj|regntøj|termotøj|skiftetøj|[a-zæøå]{3,}bøger(?:ne)?|[a-zæøå]+bog(?:en)?)${UB_END}`,
  "i",
);

/** Extracts the concrete packing item when a segment combines a schedule swap with a bag requirement. */
export function extractSubjectSwapPackingItem(text: string): string | null {
  if (!SUBJECT_SWAP_CUE_RE.test(text) || isNegatedPackingText(text)) {
    return null;
  }
  const match = SWAP_PACK_ITEM_RE.exec(text);
  const item = match?.[1]?.trim().toLowerCase();
  return item || null;
}
