import { UB_END, UB_START, ubRegExp, ubWrap } from "./unicode-boundary.ts";

const SAME_SENT = String.raw`(?:[^.!?\n]|\.(?!\s+[A-ZÆØÅ]|$))`;

const GROUP_SUBJ = String.raw`(?:(?:hele|alle)\s+)?(?:\d\.?\s*[a-zæøå]|klassen|børn(?:ene)?|eleverne|gruppen|stuen|børnehaven|vuggestuen|sfo(?:'?en)?|klubben|årgangen|\d\.?\s*årgang|holdet|vi)`;

const NON_CLOSURE_LUKKET_PRE_RE = ubRegExp(
  String.raw`${UB_START}(?:en|et)\s+lukket${UB_END}`,
  "gi",
);

const NON_CLOSURE_LUKKET_POST_RE = ubRegExp(
  String.raw`${UB_START}lukket(?=\s+(?:plast)?(?:bøtte|pose|beholder|boks|dåse|glas|flaske|madkasse|kasse|æske|emballage|sko)\w*${UB_END})`,
  "gi",
);

const EXTRA_SCHEDULE_CHANGE_RE = ubRegExp(
  [
    ubWrap("(?:er|bliver|holder)\\s+låst"),
    ubWrap(
      "låst\\s+(?:mellem|fra|hele|indtil|til\\s+kl\\.?|pga\\.?|grundet|kl\\.?)",
    ),
    String.raw`${UB_START}ikke\s+(?:længere|mere|alligevel)\s+(?:skal|behøver|må)\s+(?:at\s+)?give\s+[^.!?\n]{0,40}${UB_START}med${UB_END}`,
    ubWrap("ingen\\s+turmadpakke\\w*"),
    String.raw`${UB_START}(?:spiser|bliver)\s+[^.!?\n]{0,30}${UB_START}hjemme${UB_END}[^.!?\n]{0,30}${UB_START}i\s+stedet${UB_END}`,
  ].join("|"),
  "i",
);

const EXTRA_EXPLICIT_RSVP_FORM_RE = ubRegExp(
  [
    String.raw`${UB_START}(?:udfylde?|aflevere?|indsende?)\s+${SAME_SENT}{0,70}(?:seddel|sedlen|skema\w*|erklæring\w*|modul\w*)${UB_END}${SAME_SENT}{0,80}${UB_START}(?:senest|inden|frist\w*)${UB_END}`,
    String.raw`${UB_START}(?:senest|inden|frist\w*)${UB_END}${SAME_SENT}{0,80}${UB_START}(?:udfylde?|aflevere?|indsende?)\s+${SAME_SENT}{0,70}(?:seddel|sedlen|skema\w*|erklæring\w*|modul\w*)${UB_END}`,
  ].join("|"),
  "i",
);

const EXTRA_BIRTHDAY_RE = ubRegExp(
  String.raw`(?:${UB_START}(?:invitation|inviterer|tillykke|fylder)[^\n.!?]{0,45}\d{1,2}\s*år${UB_END}|${UB_START}gaveønske(?:r)?${UB_END})`,
  "i",
);

const EXTRA_EXCURSION_RE = ubRegExp(
  [
    String.raw`${UB_START}(?:tager|kører)\s+${GROUP_SUBJ}\s+(?:(?:med|i)\s+(?:bus(?:sen)?|tog(?:et)?|rutebil(?:en)?)\s+)?(?:afsted\s+|ud\s+)?(?:til|på)${UB_END}(?!\s+(?:at|hjem|ferie\w*|juleferie\w*|vinterferie\w*|påskeferie\w*|sommerferie\w*|kl\.?|d\.?)${UB_END})`,
    String.raw`${UB_START}går\s+${GROUP_SUBJ}\s+i\s+\p{L}*biograf\w*${UB_END}`,
    ubWrap("børnebiograf\\w*"),
  ].join("|"),
  "i",
);

const BARE_EMAIL_SUBJECT_RE = /^\s*Emne\s*:\s*[^\n]+$/i;

const ECHO_PICKUP_BY_TIME_RE =
  /^\s*(?:alle\s+)?børn(?:ene)?\s+(?:skal|bedes)\s+hente[ts]\s+senest\s+kl\.?\s*\d{1,2}(?:[.:]\d{2})?\s*\.?\s*$/i;

const UNDATED_RSVP_POSTER_TITLE_RE = ubRegExp(
  String.raw`^\s*(?:tilmelding|indskrivning)\s+(?:til|i|for)\s+(?:juleferie\w*|vinterferie\w*|påskeferie\w*|sommerferie\w*|efterårsferie\w*|feriepasning\w*|sfo(?:'?en)?|fritids\w*)(?:\s+\d\.?\s*[a-zæøå])?\s*$`,
  "i",
);

/** Masks non-closure adjective uses of `lukket` (e.g. `en lukket plastbøtte`) before closure matching. */
export function stripNonClosureLukket(text: string): string {
  return text
    .replace(NON_CLOSURE_LUKKET_PRE_RE, " ")
    .replace(NON_CLOSURE_LUKKET_POST_RE, " ");
}

/** True when text expresses door lock, catering transition, or home-lunch trip replacement. */
export function hasExtraScheduleOrCateringChange(text: string): boolean {
  return EXTRA_SCHEDULE_CHANGE_RE.test(text);
}

/** True when text requests filling/submitting a slip, form, or module with an explicit deadline. */
export function hasExtraExplicitRsvpFormCue(text: string): boolean {
  return EXTRA_EXPLICIT_RSVP_FORM_RE.test(text);
}

/** True when text carries birthday invitation cues (age-year invitation or gift wish). */
export function hasExtraBirthdayCue(text: string): boolean {
  return EXTRA_BIRTHDAY_RE.test(text);
}

/** True when text matches general V2/group excursion cues not covered by base action cues. */
export function hasExtraExcursionClassificationCue(text: string): boolean {
  return EXTRA_EXCURSION_RE.test(text);
}

/** Filters bare email `Emne:` echoes, clock-only pickup echo lines, and undated RSVP poster headings. */
export function isExtraHardEvalNoise(
  trimmed: string,
  meta?: { date?: string | null; deadline?: string | null },
): boolean {
  if (BARE_EMAIL_SUBJECT_RE.test(trimmed)) return true;
  if (ECHO_PICKUP_BY_TIME_RE.test(trimmed)) return true;
  const isUndated = meta ? !meta.date && !meta.deadline : true;
  if (isUndated && UNDATED_RSVP_POSTER_TITLE_RE.test(trimmed)) return true;
  return false;
}
