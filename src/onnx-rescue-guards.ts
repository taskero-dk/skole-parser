import { datedCoversUndatedChild } from "./dedupe-helpers.ts";
import { classifyItemType } from "./item-classifier.ts";
import { isSpecialBringDayCovered } from "./standing-rule-guard.ts";
import type { ExtractedAction, ItemType } from "./types.ts";
import { wordWrap } from "./unicode-boundary.ts";

const CANCELLATION_AENDRING_RE = wordWrap(
  "aflys\\w*|aflyst|aflysning|udgår|lukkedag\\w*|lukket|ingen\\s+(?:idræt|svømning|gymnastik|tur|skovtur|udflugt|skole|undervisning)",
);
const RESCHEDULE_TARGET_RE = wordWrap(
  "(?:flyttet|rykket|udsættes|udskudt)\\s+til",
);
const FOOD_CLOSURE_CUE_RE = wordWrap(
  "kantine\\w*|salatbar\\w*|køkken\\w*|skolebod\\w*",
);
const NON_FOOD_EVENT_CLOSURE_RE = wordWrap(
  "skole[n]?|sfo(?:'?en)?|børnehav\\w*|vuggestu\\w*|svøm\\w*|idræt|gymnastik|tur\\w*|skovtur\\w*|udflugt\\w*",
);

function normSnippet(raw: string): string {
  return raw.toLowerCase().replace(/\s+/g, " ").trim();
}

/** True when a rescue segment is already covered by an existing extracted action. */
export function isCoveredByExisting(
  seg: string,
  existingActions: ExtractedAction[],
): boolean {
  const normSeg = normSnippet(seg);
  if (normSeg.length < 14) return true;
  const segHead = normSeg.slice(0, Math.min(28, normSeg.length));
  return existingActions.some((a) => {
    const q = normSnippet(a.quote || a.title);
    if (!q) return false;
    const qHead = q.slice(0, Math.min(28, q.length));
    if (q.includes(segHead) || normSeg.includes(qHead)) return true;
    return isSpecialBringDayCovered(seg, `${a.title} ${a.quote}`);
  });
}

/** Collects dates with an active `aendring` cancellation (excluding food-only closures and rescheduled target dates). */
export function collectCancelledActionDates(
  existingActions: ExtractedAction[],
  targetChild?: string,
): Set<string> {
  const cancelled = new Set<string>();
  for (const action of existingActions) {
    if (action.type !== "aendring" || !action.date) continue;
    if (
      targetChild &&
      action.child &&
      !datedCoversUndatedChild(action.child, targetChild) &&
      !datedCoversUndatedChild(targetChild, action.child)
    ) {
      continue;
    }
    const text = `${action.title} ${action.quote}`;
    if (!CANCELLATION_AENDRING_RE.test(text)) continue;
    if (RESCHEDULE_TARGET_RE.test(text)) continue;
    if (
      FOOD_CLOSURE_CUE_RE.test(text) &&
      !NON_FOOD_EVENT_CLOSURE_RE.test(text)
    ) {
      continue;
    }
    cancelled.add(action.date);
  }
  return cancelled;
}

/** True when a trip/pack rescue candidate falls on a date that already has a cancellation. */
export function isTripOrPackBlockedByCancellation(
  candidateDate: string | null,
  candidateType: ItemType,
  cancelledDates: ReadonlySet<string>,
): boolean {
  if (!candidateDate || cancelledDates.size === 0) return false;
  if (candidateType !== "tur" && candidateType !== "husk") return false;
  return cancelledDates.has(candidateDate);
}

/** Maps a non-noise ONNX gate label + segment into a parser `ItemType`. */
export function mapOnnxLabelToItemType(
  label: "stoej" | "pakke" | "opgave" | "aendring",
  seg: string,
): ItemType {
  const heuristicType = classifyItemType(seg);
  if (
    heuristicType === "aendring" ||
    heuristicType === "tur" ||
    heuristicType === "betaling" ||
    heuristicType === "foedselsdag"
  ) {
    return heuristicType;
  }
  if (label === "aendring") return "aendring";
  if (label === "pakke") return "husk";
  return "svarfrist";
}
