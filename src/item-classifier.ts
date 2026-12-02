import { coerceNullString } from "./danish-date.ts";
import {
  extractSubjectSwapPackingItem,
  isNegatedPackingText,
} from "./excursion-guards.ts";
import {
  isProceedsToClassFundOnly,
  stripGiftBudgetCaps,
} from "./noise-recap-guards.ts";
import { isBioExcursionText } from "./skema-rules.ts";
import {
  CAMP_RETURN_CUE_RE,
  COMPOUND_TUR_RE,
  isEarlyDismissalOrClosure,
} from "./standing-rule-guard.ts";
import type { ItemType } from "./types.ts";
import { UB_END, UB_START, ubRegExp, wordWrap } from "./unicode-boundary.ts";

export const LEAD_DAYS_BY_TYPE: Record<ItemType, number> = {
  husk: 1,
  tur: 1,
  aendring: 1,
  betaling: 2,
  svarfrist: 2,
  foedselsdag: 4,
};

const VALID_TYPES = new Set<ItemType>([
  "husk",
  "tur",
  "foedselsdag",
  "betaling",
  "svarfrist",
  "aendring",
]);

const CANCEL_OR_REFUND_RE = wordWrap(
  "aflyst|aflysning|aflyses|annulleret|annulleres|udgår|refunderes|tilbagebetales",
);
const SVARFRIST_LEAD_RE = ubRegExp(String.raw`^\s*svarfrist${UB_END}`, "i");
const DIRECT_PAYMENT_TYPE_RE = ubRegExp(
  String.raw`mobilepay|(?:box|boks)\s*[:#-]?\s*\d{4}[a-z]{0,3}|${UB_START}\d+\s*(?:,-|kr\.?|dkk)(?=$|[^\p{L}\d_])|indbetal|betaling|betales`,
  "i",
);
const KLASSEKASSE_TYPE_RE = /klassekasse/i;
const HARD_CHANGE_RE = ubRegExp(
  String.raw`aflyst|aflysning|${UB_START}udgår${UB_END}|ingen\s+(?:idræt|svømning|gymnastik|udeskole|bibliotek\w*|mini-?bib\w*)|lukket|erstatningsfri\w*|skemaændring`,
  "i",
);
const SWAPPED_AROUND_RE = wordWrap("byttet\\s+rundt");
const SU_TOKEN_RE = ubRegExp(String.raw`${UB_START}su(?=\.|\s|$)`, "i");
const INVITE_ONLY_RE = wordWrap(
  "inviterer(?:\\s+til)?|invitation|velkommen\\s+til",
);
const LEAD_RSVP_RE = ubRegExp(String.raw`^\s*(?:su|svarfrist)${UB_END}`, "i");
const MEDBRING_RE = wordWrap("medbring\\w*");
const EXCURSION_TYPE_RE = ubRegExp(
  String.raw`udflugt|lejrskole|ekskursion|fagdag\s+ud\s+af\s+huset|ud\s+af\s+huset|vi\s+tager\s+(?:bussen|toget)|cykle\w*\s+rundt|${UB_START}på\s+tur${UB_END}|besøg\s+(?:i|på)\s+(?:.*kirke|museum|bibliotek|teater|svømmehal|skov|bondegård|zoo|akvarium|biograf|rådhus)|${UB_START}tur\s+(?:til(?!\s+at${UB_END})|i)${UB_END}|forældrefest`,
  "i",
);
const GIVE_BESKED_RSVP_RE = ubRegExp(
  String.raw`${UB_START}giv(?:e|er)?\s+(?:gerne\s+)?(?:os\s+|mig\s+)?besked\s+til\s+(?:os|mig|stuen|vuggestuen|børnehaven|sfo\w*|pædagog\w*|lærer\w*|kontoret|klassen)${UB_END}`,
  "i",
);

/** Classifies a Danish school action item while guarding proceeds-only `klassekasse` chatter against false `betaling`. */
export function classifyItemType(
  text: string,
  llmType?: string | null,
): ItemType {
  const normalizedLlm = coerceNullString(llmType)?.toLowerCase() as
    | ItemType
    | undefined;
  if (
    /f[øo]dselsdag|foedselsdag/i.test(text) &&
    !SVARFRIST_LEAD_RE.test(text) &&
    normalizedLlm !== "svarfrist"
  ) {
    return "foedselsdag";
  }
  if (CANCEL_OR_REFUND_RE.test(text)) {
    return "aendring";
  }
  if (
    DIRECT_PAYMENT_TYPE_RE.test(stripGiftBudgetCaps(text)) ||
    (KLASSEKASSE_TYPE_RE.test(text) && !isProceedsToClassFundOnly(text))
  ) {
    return "betaling";
  }
  const swapPackItem = extractSubjectSwapPackingItem(text);
  const hasHardChangeOrCancel =
    HARD_CHANGE_RE.test(text) ||
    isEarlyDismissalOrClosure(text) ||
    isNegatedPackingText(text);
  if (
    hasHardChangeOrCancel ||
    (!swapPackItem && SWAPPED_AROUND_RE.test(text))
  ) {
    return "aendring";
  }
  const hasRsvpCue =
    /svarfrist|tilmelding|indskrivning|sidste\s+frist|deadline\s+for/i.test(
      text,
    ) ||
    GIVE_BESKED_RSVP_RE.test(text) ||
    (SU_TOKEN_RE.test(text) &&
      (!INVITE_ONLY_RE.test(text) || LEAD_RSVP_RE.test(text)) &&
      !MEDBRING_RE.test(text));
  if (hasRsvpCue) {
    return "svarfrist";
  }
  if (swapPackItem) {
    return "husk";
  }
  if (
    EXCURSION_TYPE_RE.test(text) ||
    COMPOUND_TUR_RE.test(text) ||
    CAMP_RETURN_CUE_RE.test(text) ||
    isBioExcursionText(text)
  ) {
    return "tur";
  }
  if (
    normalizedLlm === "tur" &&
    !/juleklip\w*|informationsmøde|julehygge|julefrokost|forældrekaffe|bedsteforældredag|lucia(?:optog)?|fastelavn/i.test(
      text,
    )
  ) {
    return "tur";
  }
  if (
    normalizedLlm &&
    VALID_TYPES.has(normalizedLlm) &&
    normalizedLlm !== "foedselsdag" &&
    normalizedLlm !== "betaling" &&
    normalizedLlm !== "tur"
  ) {
    return normalizedLlm;
  }
  return "husk";
}
