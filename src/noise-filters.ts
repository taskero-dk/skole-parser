import {
  ACTION_CUE_NON_BDAY_RE,
  ACTION_CUE_RE,
  HARD_DEADLINE_RE,
  MENU_DOC_RE,
  MENU_SHOP_ONLY_RE,
  PHOTO_EVENT_CUE_RE,
  ROUTINE_HOMEWORK_RE,
  TOPIC_SPLIT_RE,
} from "./action-cues.ts";
import {
  DEFAULT_CALENDAR_LOOKAHEAD_DAYS,
  HARD_FUTURE_ACTION_RE,
  IN_SCHOOL_VISITOR_RE,
  isActionableCalendarEntry,
  isConditionalReassuranceNoise,
  isSaveTheDateMereInfo,
  isWithinCalendarHorizon,
} from "./calendar-noise.ts";
import { extractExplicitDates } from "./danish-date.ts";
import {
  isRoutineHomeworkExcursionLine,
  stripQuotedTitles,
} from "./excursion-guards.ts";
import {
  BLANK_FORM_OCR_RE,
  COZY_NOISE_RE,
  isConversationalNoNewsIntro,
  isPastRecapNoise,
  isProceedsToClassFundOnly,
  isPureVikarStaffingNoise,
  isUndatedCozyAnticipationNoise,
  OPTIONAL_FLYER_RE,
  stripClassFundWords,
  stripGiftBudgetCaps,
  UNIT_PRICE_LINE_RE,
  UNIT_PRICE_OVERRIDE_RE,
} from "./noise-recap-guards.ts";
import {
  isBioExcursionText,
  NON_PE_MOVEMENT_RE,
  PE_UGEPLAN_PRESENCE_RE,
} from "./skema-rules.ts";
import {
  isStandingPolicyRule,
  isUnanchoredTripCancellation,
} from "./standing-rule-guard.ts";
import { UB_END, UB_START, ubRegExp, wordWrap } from "./unicode-boundary.ts";

export {
  ACTION_CUE_RE,
  BLANK_FORM_OCR_RE,
  COZY_NOISE_RE,
  DEFAULT_CALENDAR_LOOKAHEAD_DAYS,
  HARD_DEADLINE_RE,
  IN_SCHOOL_VISITOR_RE,
  isActionableCalendarEntry,
  isProceedsToClassFundOnly,
  isSaveTheDateMereInfo,
  isStandingPolicyRule,
  isWithinCalendarHorizon,
  MENU_DOC_RE,
  MENU_SHOP_ONLY_RE,
  OPTIONAL_FLYER_RE,
  PHOTO_EVENT_CUE_RE,
  ROUTINE_HOMEWORK_RE,
  TOPIC_SPLIT_RE,
  UNIT_PRICE_LINE_RE,
};

const BDAY_DAY_RE = wordWrap(
  "mandag|tirsdag|onsdag|torsdag|fredag|lørdag|søndag|i\\s+morgen|næste\\s+uge",
);
const BDAY_CUE_RE = wordWrap(
  "kl\\.?\\s*\\d|inviter\\w*|invitation|\\d+\\s*års\\s+fødselsdag|hold(?:er)?\\s+fødselsdag|har\\s+fødselsdag|skal\\s+(?:til|fejre\\s+\\p{L}+s)\\s+fødselsdag|deler\\s+ud|gave",
);
const STORY_WORD_RE = wordWrap(
  "læs(?:e|er|te)|historie[rn]?|kapitel|teksten|bogen",
);
const EXT_FLYER_GROUP_RE = wordWrap(
  "(?:information|opslag|nyheder)\\s+udefra|ekstern(?:e)?\\s+(?:info|tilbud|opslag)",
);
const LLM_ROUTINE_LESSON_RE = ubRegExp(
  String.raw`^\s*(?:[-•*]\s*)?(?:10['’]?er\s+mad|12['’]?er\s+mad|stille\s+morgen|vælg\s+selv|frikvarter|spisepause|morgensamling|julematematik|julebreve)${UB_END}`,
  "i",
);
const LLM_MUNICIPAL_INFO_RE = wordWrap(
  "pasningstakst\\w*|nye\\s+takster|hvad\\s+koster\\s+pasning|forældrebetaling\\w*\\s+(?:stiger|ændres|i\\s+det\\s+nye\\s+år)",
);
const LLM_NO_ACTION_SENTINEL_RE = ubRegExp(
  String.raw`^\s*(?:ingen\s+(?:specifik\s+|konkret\s+|særlig\s+)?(?:handling|opgave|ting|aktivitet|ændring)|intet\s+(?:at\s+huske|særligt|nyt|relevant)|ikke\s+relevant|no\s+action|none)${UB_END}`,
  "i",
);
const LLM_ROUTINE_CLASSWORK_RE = ubRegExp(
  String.raw`^\s*(?:vi\s+(?:laver|skriver|arbejder\s+med|læser|hygger|leger|starter\s+med\s+at|skal\s+(?:arbejde\s+med|lave|læse|skrive|øve|gå\s+til\s+fællessamling))|arbejde\s+med\s+emnet${UB_END})|${UB_START}kig\s+gerne${UB_END}|${UB_START}se\s+(?:[\p{L}\d]+\s+){0,3}i\s+garderoben${UB_END}`,
  "i",
);
const LLM_BARE_SUBJECT_RE =
  /^\s*(?:dansk|matematik|engelsk|historie|musik|billedkunst|natur\/?teknologi|kristendom(?:skundskab)?|tysk|fransk|samfundsfag|biologi|geografi|fysik\/?kemi|madkundskab|håndværk\s+og\s+design|fagdag|værksteder|sfo|mini\s*sfo|børnehaveklassen|usu|trivsel(?:\/tirsdag\s+på\s+tværs)?|tirsdag\s+på\s+tværs|stationsundervisning|bevægelse\w*|bevægelsesbånd\w*|bevægelsesrum\w*|motion\w*|sport)\s*\.?\s*$/i;
const GENERELT_BANNER_TITLE_RE =
  /^(?:\d{4}-\d{2}-\d{2}\s*[·:-]\s*)?generelt\s+om\s+ugen(?:\s*\([^)]*\)|\s*[-–:]\s*(?:for\s+)?uge\s*\d{1,2})?\s*:?\s*$/i;
const PHYSICAL_OR_ADMIN_ACTION_CUE_RE = wordWrap(
  "medbring\\w*|idrætstøj|gymnastiktøj|svømmetøj|badetøj|håndklæde|udetøj|regntøj|termotøj|biblioteksbøger\\w*|konserves\\s*glas|vinkelmåler|tegnetrekant|passer|lineal|chromebook|oplader|genbrugsmaterialer|mælkekarton\\w*|madpakke|drikkedunk|kostume|penalhus|aflyst|aflysning|lukket|udflugt|ekskursion|lejrskole|mobilepay|klassekasse|tilmelding|book(?:e)?|\\d+\\s*(?:,-|kr\\.?|dkk)",
);
const BARE_HEADER_TERM_RE = wordWrap(
  "ugemenu|uge-?menu|madplan|mad-?plan|menuplan|ugens\\s+(?:menu|mad(?:plan)?|plan|brev|info)|frokostmenu|frokostplan|skolemad|madordning\\w*|kantine(?:ns?)?(?:\\s+menu)?|skolebod(?:en)?(?:\\s+menu)?|salatbar(?:en)?|diner|menu|ugeplan|ugebrev|skoleskema|tidsskema|skema|månedsplan|årsplan|aktivitetsplan|nyhedsbrev|generelt\\s+om\\s+ugen|til\\s+kalenderen|klassens\\s+kalender|vigtige\\s+datoer|dagens\\s+ret|ugens\\s+ret",
);
const BARE_HEADER_QUALIFIER_RE = wordWrap(
  "(?:for|i|til|fra|af|med|og|den|det|på|om|se|her|er|ny|opdateret|vedhæftet|vedhæftede)|(?:for\\s+)?uge\\s*\\d{1,2}|\\d{1,2}\\.?\\s*[a-zæøå]|\\d{1,2}\\.\\s*klasse|20\\d{2}|(?:januar|februar|marts|april|maj|juni|juli|august|september|oktober|november|december|jan|feb|mar|apr|jun|jul|aug|sep|sept|okt|nov|dec)|[a-zæøå]*(?:skole\\w*|børnehave\\w*|sfo\\w*|fritids\\w*|klub\\w*)",
  "gi",
);
const HEADER_LEAD_VERB_RE =
  /^(?:husk(?:\s+at)?|se|tjek|læs|info\s+om|orientering\s+om)\s+/i;
const KL_OR_PHONE_OR_URL_RE = ubRegExp(
  String.raw`${UB_START}kl\.?\s*\d|${UB_START}\d{8}${UB_END}|https?:\/\/|\.[a-z]{2,}\/`,
  "i",
);
const LEKTIER_WORD_RE = wordWrap("lektie[rn]?");
const PAY_GUARD_RE = wordWrap("mobilepay|klassekasse|indbetal");
const AMOUNT_DKK_RE = ubRegExp(
  String.raw`(?<![\p{L}\d]|\d\.)(\d{1,3}(?:\.\d{3})+|\d{1,5})(?:[,.]00)?\s*(?:,-|kr\.?|dkk)(?=$|[^\p{L}\d_])`,
  "i",
);
const BARE_DK_URL_RE = ubRegExp(
  String.raw`${UB_START}([a-z0-9-]+(?:\.[a-z0-9-]+)*\.dk(?:\/[^\s)>,\]"']*)?)`,
  "i",
);

function isActionableBirthdaySegment(seg: string): boolean {
  if (ACTION_CUE_NON_BDAY_RE.test(seg)) return true;
  if (extractExplicitDates(seg, "2026-01-01").length > 0) return true;
  if (BDAY_DAY_RE.test(seg)) return true;
  return BDAY_CUE_RE.test(seg);
}

/** Filters conversational chatter, in-school visitor FYIs, canteen prices, external flyers, and blank forms. */
export function isNoiseSegment(segment: string): boolean {
  const trimmed = segment.trim();
  if (trimmed.length < 6) return true;
  if (isStandingPolicyRule(trimmed)) return true;
  if (
    isUnanchoredTripCancellation(trimmed) &&
    !HARD_FUTURE_ACTION_RE.test(trimmed)
  )
    return true;
  if (
    (ROUTINE_HOMEWORK_RE.test(trimmed) ||
      isRoutineHomeworkExcursionLine(trimmed)) &&
    !HARD_DEADLINE_RE.test(trimmed)
  )
    return true;
  if (OPTIONAL_FLYER_RE.test(trimmed) || BLANK_FORM_OCR_RE.test(trimmed))
    return true;
  if (
    IN_SCHOOL_VISITOR_RE.test(trimmed) &&
    !HARD_FUTURE_ACTION_RE.test(trimmed)
  )
    return true;
  if (UNIT_PRICE_LINE_RE.test(trimmed) && !UNIT_PRICE_OVERRIDE_RE.test(trimmed))
    return true;
  if (isPastRecapNoise(trimmed) || isConversationalNoNewsIntro(trimmed))
    return true;
  if (isUndatedCozyAnticipationNoise(trimmed)) return true;
  if (COZY_NOISE_RE.test(trimmed) && !HARD_FUTURE_ACTION_RE.test(trimmed))
    return true;
  if (isConditionalReassuranceNoise(trimmed)) return true;
  if (isSaveTheDateMereInfo(trimmed)) return true;
  const unquotedTrimmed = stripQuotedTitles(trimmed);
  const baseCueTarget = STORY_WORD_RE.test(unquotedTrimmed)
    ? unquotedTrimmed
    : trimmed;
  const cueTarget = isProceedsToClassFundOnly(trimmed)
    ? stripClassFundWords(baseCueTarget)
    : baseCueTarget;
  const hasCue = ACTION_CUE_RE.test(cueTarget) || isBioExcursionText(cueTarget);
  if (MENU_DOC_RE.test(trimmed) && !hasCue && !HARD_DEADLINE_RE.test(trimmed))
    return true;
  if (!hasCue) return true;
  if (
    /fødselsdag|foedselsdag/i.test(trimmed) &&
    !isActionableBirthdaySegment(trimmed)
  )
    return true;
  return false;
}

/** Identifies third-party external community bulletin posts ("Information udefra" / external offers). */
export function isExternalFlyerGroups(groups: string[]): boolean {
  const nonEmpty = groups.map((g) => g.trim()).filter(Boolean);
  return (
    nonEmpty.length > 0 && nonEmpty.every((g) => EXT_FLYER_GROUP_RE.test(g))
  );
}

/** Returns true for bare document/menu/schedule header lines without actionable detail. */
export function isBarePhotoHeaderLine(line: string): boolean {
  const cleaned = line
    .replace(/^[-*•]+\s*/, "")
    .replace(/\s+/g, " ")
    .trim();
  if (!cleaned || cleaned.length > 80) return false;
  if (
    ACTION_CUE_RE.test(cleaned) ||
    HARD_DEADLINE_RE.test(cleaned) ||
    KL_OR_PHONE_OR_URL_RE.test(cleaned)
  ) {
    return false;
  }
  if (/^uge\s*\d{1,2}(?:\s*[-–/:]\s*\d{2,4})?\s*:?\s*$/i.test(cleaned))
    return true;
  if (!BARE_HEADER_TERM_RE.test(cleaned)) return false;
  const remainder = cleaned
    .replace(ubRegExp(BARE_HEADER_TERM_RE.source, "gi"), " ")
    .replace(BARE_HEADER_QUALIFIER_RE, " ")
    .replace(/[\d\p{P}\p{S}]+/gu, " ")
    .trim();
  return !remainder || remainder.split(/\s+/).filter(Boolean).length <= 1;
}

/** Rejects bare header-only items (e.g. "Ugemenu" / "Madplan") lacking actionable detail. */
export function isBarePhotoHeaderAction(action: {
  title: string;
  quote: string;
  deadline?: string | null;
  timePlace?: string | null;
  rsvpPhone?: string | null;
  mobilePayBox?: string | null;
  amountDkk?: number | null;
  url?: string | null;
}): boolean {
  if (
    action.deadline ||
    action.timePlace ||
    action.rsvpPhone ||
    action.mobilePayBox ||
    (action.amountDkk !== null && action.amountDkk !== undefined) ||
    action.url
  ) {
    return false;
  }
  if (
    ACTION_CUE_RE.test(action.quote) ||
    HARD_DEADLINE_RE.test(action.quote) ||
    KL_OR_PHONE_OR_URL_RE.test(action.quote)
  ) {
    return false;
  }
  const strippedTitle = action.title.replace(HEADER_LEAD_VERB_RE, "").trim();
  if (!isBarePhotoHeaderLine(strippedTitle)) return false;
  const quoteLines = action.quote
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (
    quoteLines.length === 0 ||
    quoteLines.every((l) => isBarePhotoHeaderLine(l))
  )
    return true;
  return MENU_DOC_RE.test(`${action.title} ${action.quote}`);
}

/** True when `text` retains a concrete non-fund action or excursion cue after stripping proceeds-only fund mentions. */
export function hasNonFundActionCue(text: string): boolean {
  const cleaned = stripClassFundWords(text);
  return (
    ACTION_CUE_RE.test(cleaned) ||
    HARD_DEADLINE_RE.test(cleaned) ||
    isBioExcursionText(cleaned)
  );
}

/** Rejects LLM-emitted no-action sentinels, routine menus/homework/classwork, bare subjects, visitor FYIs, flyers, and recaps. */
export function isLlmNoiseAction(action: {
  title: string;
  quote: string;
  type: string;
  deadline: string | null;
}): boolean {
  const text = `${action.title} ${action.quote}`.trim();
  if (!text) return true;
  if (
    isProceedsToClassFundOnly(action.quote) &&
    (action.type === "betaling" ||
      /klassekasse\w*|indsamling\w*|indbetal\w*/i.test(action.title) ||
      !hasNonFundActionCue(action.quote))
  ) {
    return true;
  }
  if (
    LLM_NO_ACTION_SENTINEL_RE.test(action.title) ||
    LLM_NO_ACTION_SENTINEL_RE.test(action.quote) ||
    GENERELT_BANNER_TITLE_RE.test(action.title.trim())
  ) {
    return true;
  }
  if (
    /(?:idrætstøj|gymnastiktøj)/i.test(action.title) &&
    NON_PE_MOVEMENT_RE.test(action.quote) &&
    !PE_UGEPLAN_PRESENCE_RE.test(action.quote)
  ) {
    return true;
  }
  if (isBarePhotoHeaderAction(action)) return true;
  if (
    LEKTIER_WORD_RE.test(text) &&
    !HARD_DEADLINE_RE.test(text) &&
    !PHYSICAL_OR_ADMIN_ACTION_CUE_RE.test(text)
  ) {
    return true;
  }
  const hasCue = ACTION_CUE_RE.test(text) || isBioExcursionText(text);
  if (MENU_DOC_RE.test(text) && !hasCue && !HARD_DEADLINE_RE.test(text))
    return true;
  if (
    LLM_BARE_SUBJECT_RE.test(action.title) &&
    !hasCue &&
    !HARD_DEADLINE_RE.test(text)
  )
    return true;
  if (
    (LLM_ROUTINE_LESSON_RE.test(action.title) ||
      LLM_ROUTINE_LESSON_RE.test(action.quote)) &&
    !HARD_DEADLINE_RE.test(text) &&
    !hasCue
  )
    return true;
  if (
    LLM_MUNICIPAL_INFO_RE.test(text) &&
    !HARD_DEADLINE_RE.test(text) &&
    !PAY_GUARD_RE.test(text)
  )
    return true;
  if (
    (LLM_ROUTINE_CLASSWORK_RE.test(action.title) ||
      LLM_ROUTINE_CLASSWORK_RE.test(action.quote)) &&
    !hasCue &&
    !HARD_DEADLINE_RE.test(text)
  )
    return true;
  if (
    (ROUTINE_HOMEWORK_RE.test(text) || isRoutineHomeworkExcursionLine(text)) &&
    !HARD_DEADLINE_RE.test(text)
  )
    return true;
  if (isPureVikarStaffingNoise(text, hasCue, HARD_DEADLINE_RE.test(text)))
    return true;
  if (IN_SCHOOL_VISITOR_RE.test(text) && !HARD_FUTURE_ACTION_RE.test(text))
    return true;
  if (OPTIONAL_FLYER_RE.test(text) || BLANK_FORM_OCR_RE.test(text)) return true;
  if (UNIT_PRICE_LINE_RE.test(text) && !UNIT_PRICE_OVERRIDE_RE.test(text))
    return true;
  if (isPastRecapNoise(text)) return true;
  if (
    isConversationalNoNewsIntro(
      text,
      Boolean(action.deadline) ||
        hasCue ||
        HARD_DEADLINE_RE.test(text) ||
        PHYSICAL_OR_ADMIN_ACTION_CUE_RE.test(text) ||
        KL_OR_PHONE_OR_URL_RE.test(text),
    )
  )
    return true;
  if (isUndatedCozyAnticipationNoise(text, action)) return true;
  if (COZY_NOISE_RE.test(text) && !HARD_FUTURE_ACTION_RE.test(text))
    return true;
  if (
    isConditionalReassuranceNoise(action.quote) ||
    isConditionalReassuranceNoise(text)
  )
    return true;
  if (isSaveTheDateMereInfo(action.quote) || isSaveTheDateMereInfo(text))
    return true;
  return (
    !action.deadline &&
    (isStandingPolicyRule(action.quote) || isStandingPolicyRule(text))
  );
}

/** Extracts monetary amount in DKK from Danish payment text. */
export function extractAmountDkk(text: string): number | null {
  const m = AMOUNT_DKK_RE.exec(stripGiftBudgetCaps(text));
  if (!m?.[1]) return null;
  const amount = Number(m[1].replaceAll(".", ""));
  return Number.isFinite(amount) && amount > 0 ? amount : null;
}

/** Extracts an http(s) or bare .dk URL from Danish school messages/slips. */
export function extractUrl(text: string): string | null {
  const full = /(https?:\/\/[^\s)>,\]"']+)/i.exec(text);
  if (full?.[1]) return full[1].replace(/[.,;!?]+$/, "");
  const bare = BARE_DK_URL_RE.exec(text);
  return bare?.[1] ? `https://${bare[1].replace(/[.,;!?]+$/, "")}` : null;
}
