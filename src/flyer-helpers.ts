import {
  isNonDateDotPrefixBefore,
  isNonDateSlashUnitAfter,
  parseDanishDate,
} from "./danish-date.ts";
import {
  buildInvitationPosterTitle,
  extractAllCapsPosterMedbringTitle,
  extractBirthdaySender,
  INVITATION_FLYER_CUE_RE,
  joinSoftPosterLineWraps,
  LEADING_DECORATIVE_EMOJI_RE,
  stripLeadingEmojiAndInviteBoilerplate,
} from "./flyer-poster-title.ts";
import { isPlausibleDotTimeRange } from "./ocr-clean.ts";
import { isBioExcursionText } from "./skema-rules.ts";
import { UB_END, UB_START, ubRegExp, wordWrap } from "./unicode-boundary.ts";

export {
  buildInvitationPosterTitle,
  extractAllCapsPosterMedbringTitle,
  extractBirthdaySender,
  INVITATION_FLYER_CUE_RE,
  joinSoftPosterLineWraps,
  LEADING_DECORATIVE_EMOJI_RE,
  stripLeadingEmojiAndInviteBoilerplate,
};

export const SIGN_OFF_PARA_RE = ubRegExp(
  String.raw`^(?:mange\s+hilsner|kærlig\s+hilsen|venlig\s+hilsen|de\s+bedste\s+hilsner|hilsner|hilsen|mvh${UB_END}|kh${UB_END}|dbh${UB_END}|fra(?=\s*[:,-]?\s*(?:\n\s*)?[A-ZÆØÅ][a-zæøå]{1,24}\s*[!.]?\s*$))`,
  "i",
);
const DEADLINE_LEAD_RE = ubRegExp(
  String.raw`(?:s\.?u\.?|senest|svar\s+udbedes|sidste\s+frist|frist|inden)${UB_END}`,
  "i",
);
const MONTH_NAME_ALT =
  "januar|jan|februar|feb|marts|mar|april|apr|maj|juni|jun|juli|jul|august|aug|september|sept|sep|oktober|okt|november|nov|december|dec";
const EXPLICIT_DATE_TOKEN_RE = ubRegExp(
  String.raw`${UB_START}\d{4}-\d{2}-\d{2}${UB_END}|(?:^|[^\d])(\d{1,2}\/\d{1,2}(?:\/\d{2,4}|-(?:[2-9]\d|\d{4})(?![/.]\d))?)(?=$|[^\d])|(?:d\.\s*)?\d{1,2}\.?\s+(?:${MONTH_NAME_ALT})\.?(?:\s+\d{4})?(?=$|[^\p{L}\d_])|(?:^|[^\d])(?:[Dd]\.\s*)?\d{1,2}\.\d{1,2}(?:\.\d{2,4})?\.?(?=$|[^\d:])`,
  "gi",
);
const MASKED_DOT_ABBR_RE = ubRegExp(
  String.raw`${UB_START}(su|d|kl|nr|ca|evt|pga|bl\.a|f\.eks)\.`,
  "gi",
);
const BARE_DOT_TIME_RANGE_SCAN_RE =
  /(?<![\d.])(2[0-3]|[01]?\d)\.(\d{2})(\s*(?:[-–—]|til)\s*)(2[0-3]|[01]?\d)\.(\d{2})(?![\d./])/gi;
const KL_OR_FRA_TIME_RE = ubRegExp(
  String.raw`(?:${UB_START}kl\.?\s*|${UB_START}fra\s+)\d{1,2}[.:]\d{2}(?:\s*[-–]\s*\d{1,2}[.:]\d{2})?`,
  "gi",
);
const BARE_COLON_TIME_RANGE_RE = ubRegExp(
  String.raw`${UB_START}\d{1,2}:\d{2}(?:\s*[-–]\s*\d{1,2}:\d{2})?${UB_END}`,
  "g",
);
const KLASSEKASSE_OR_MP_RE = wordWrap("klassekasse|mobilepay");
const DAY_OR_SLASH_DATE_LEAD_RE = ubRegExp(
  String.raw`^(?:mandag|tirsdag|onsdag|torsdag|fredag|lørdag|søndag|\d{1,2}[/.]\d{1,2})${UB_END}`,
  "i",
);
const SENTENCE_ABBR_MASK_RE = ubRegExp(
  String.raw`${UB_START}(d|kl|su|s|nr|kr|ca|evt|pga|fx|tlf|bl\.a|f\.eks)\.(?=\s|$)`,
  "gi",
);
const ORDINAL_MONTH_MASK_RE = ubRegExp(
  String.raw`${UB_START}(\d{1,2})\.(?=\s+(?:jan|feb|mar|apr|maj|jun|jul|aug|sep|okt|nov|dec|klasse|årgang))`,
  "gi",
);
const CLAUSE_SPLIT_RE = ubRegExp(
  String.raw`\s+(?=men\s+(?:ingen\s+idræt|ingen\s+svømning|aflyst|lukket)${UB_END}|tider\s+for\s+afhentning\w*)`,
  "i",
);
const FOLLOW_UP_LEAD_RE = ubRegExp(
  String.raw`^(?:indbetales|betales|sidste\s+frist(?:\s+er)?|frist(?:\s+er)?|deadline(?:\s+er)?|afleveres|bookes)${UB_END}`,
  "i",
);
const FOLLOW_UP_PAY_RE = ubRegExp(
  String.raw`^(?:pengene\s+går\s+til${UB_END}|beløb\s*:|pris\s*:|mobilepay${UB_END}|overføres${UB_END})`,
  "i",
);
const FOLLOW_UP_NEG_BRING_RE = ubRegExp(
  String.raw`${UB_START}skal\s+(?:alligevel\s+|dog\s+|heller\s+)?ikke${UB_END}.*${UB_START}medbring`,
  "i",
);
const FOLLOW_UP_CANCEL_RE = wordWrap(
  "ingen\\s+(?:idræt|svømning|gymnastik)|aflyst|lukket",
);

function blankClockTimesForDateScan(line: string): string {
  const blank = (m: string) => " ".repeat(m.length);
  return line
    .replace(KL_OR_FRA_TIME_RE, blank)
    .replace(
      BARE_DOT_TIME_RANGE_SCAN_RE,
      (
        m,
        h1: string,
        m1: string,
        _d: string,
        h2: string,
        m2: string,
        off: number,
        s: string,
      ) =>
        isPlausibleDotTimeRange(
          h1,
          m1,
          h2,
          m2,
          s.slice(Math.max(0, off - 12), off),
          s.slice(off + m.length, off + m.length + 6),
        )
          ? blank(m)
          : m,
    )
    .replace(BARE_COLON_TIME_RANGE_RE, blank);
}

/** Collects distinct explicit non-deadline event ISO dates from a flyer/slip. */
export function extractNonDeadlineEventDates(
  text: string,
  todayIso: string,
): string[] {
  const seen: string[] = [];
  let prevLinePendingDeadline = false;

  for (const rawLine of text.split(/\r?\n/)) {
    const trimmed = rawLine.trim();
    if (!trimmed || /^(?:afsendt|publiceret)\s*:/i.test(trimmed)) {
      prevLinePendingDeadline = false;
      continue;
    }
    const masked = blankClockTimesForDateScan(trimmed)
      .replace(MASKED_DOT_ABBR_RE, "$1\uE000")
      .replace(/(?<=\d)\.(?=\s|$)/g, "\uE000");

    let lastBoundary = 0;
    let lineDates = 0;
    EXPLICIT_DATE_TOKEN_RE.lastIndex = 0;

    for (const m of masked.matchAll(EXPLICIT_DATE_TOKEN_RE)) {
      const fullMatch = m[0] ?? "";
      const token = (m[1] ?? fullMatch).replaceAll("\uE000", ".").trim();
      const idx = m.index ?? 0;
      const tokenStart = idx + (/^\D/.test(fullMatch) ? 1 : 0);
      const before = masked
        .slice(Math.max(0, tokenStart - 20), tokenStart)
        .replaceAll("\uE000", ".");
      const after = masked
        .slice(idx + fullMatch.length)
        .replaceAll("\uE000", ".");
      if (/^\d{1,2}\/\d{1,2}$/.test(token) && isNonDateSlashUnitAfter(after))
        continue;
      if (/^\d{1,2}\.\d{1,2}/.test(token) && isNonDateDotPrefixBefore(before))
        continue;
      const iso = parseDanishDate(token, todayIso);
      if (!iso) continue;

      const maskedSlice = masked.slice(lastBoundary, idx);
      const sepMatch = /.*[.!?;|]/.exec(maskedSlice);
      const sameClause = (
        sepMatch ? maskedSlice.slice(sepMatch[0].length) : maskedSlice
      ).replaceAll("\uE000", ".");
      const isDeadline =
        DEADLINE_LEAD_RE.test(sameClause) ||
        (lineDates === 0 && !sepMatch && prevLinePendingDeadline);

      lineDates += 1;
      lastBoundary = idx + fullMatch.length;
      if (!isDeadline && !seen.includes(iso)) seen.push(iso);
    }

    const tailMasked = masked.slice(lastBoundary);
    const tailSep = /.*[.!?;|]/.exec(tailMasked);
    const trailingClause = (
      tailSep ? tailMasked.slice(tailSep[0].length) : tailMasked
    ).replaceAll("\uE000", ".");
    prevLinePendingDeadline =
      lineDates === 0 &&
      DEADLINE_LEAD_RE.test(trailingClause) &&
      !/[.!?]$/.test(trimmed);
  }
  return seen;
}

/** Returns true when a photo slip is a single cohesive invitation/poster (<= 1 event date, no klassekasse split). */
export function isSingleCohesiveInvitationFlyer(
  text: string,
  todayIso = "2026-11-29",
): boolean {
  if (!INVITATION_FLYER_CUE_RE.test(text)) return false;
  if (KLASSEKASSE_OR_MP_RE.test(text)) return false;
  return extractNonDeadlineEventDates(text, todayIso).length <= 1;
}

/** Coalesces trailing sign-offs, slot lists, and excursion times onto parent paragraphs. */
export function coalesceParagraphs(
  rawParas: string[],
  isPhoto: boolean,
): string[] {
  const paras: string[] = [];
  for (let i = 0; i < rawParas.length; i += 1) {
    const cur = rawParas[i] ?? "";
    const curHasKl = ubRegExp(
      String.raw`\d{1,2}[/.]\d{1,2}|${UB_START}kl\.?\s*\d`,
      "i",
    ).test(cur);
    if (
      i === rawParas.length - 1 &&
      paras.length > 0 &&
      cur.length < 100 &&
      SIGN_OFF_PARA_RE.test(cur) &&
      !curHasKl
    ) {
      paras[paras.length - 1] = `${paras[paras.length - 1]}\n${cur}`;
      continue;
    }
    if (!isPhoto && /:\s*$/.test(cur)) {
      const slots: string[] = [];
      let j = i + 1;
      while (
        j < rawParas.length &&
        (rawParas[j] ?? "").length < 90 &&
        DAY_OR_SLASH_DATE_LEAD_RE.test(rawParas[j] ?? "")
      ) {
        slots.push(rawParas[j] ?? "");
        j += 1;
      }
      if (slots.length > 0) {
        paras.push(`${cur} ${slots.join(" · ")}`);
        i = j - 1;
        continue;
      }
    }
    const nxtRaw = rawParas[i + 1] ?? "";
    if (
      !isPhoto &&
      /^\d{1,2}[:.]\d{2}\s*[-–]\s*\d{1,2}[:.]\d{2}$/.test(nxtRaw) &&
      isBioExcursionText(`${cur} ${nxtRaw}`)
    ) {
      paras.push(`${cur} ${nxtRaw}`);
      i += 1;
    } else paras.push(cur);
  }
  return paras;
}

/** Splits prose into Danish sentences while preserving abbreviations like d., kl., su., kr. and ordinals. */
export function splitSentencesPreservingDanish(text: string): string[] {
  const placeholder = "\u0000";
  const masked = text
    .replace(SENTENCE_ABBR_MASK_RE, `$1${placeholder}`)
    .replace(ORDINAL_MONTH_MASK_RE, `$1${placeholder}`);
  return masked
    .split(/(?<=[.!?])\s+(?=[A-ZÆØÅ0-9\p{Extended_Pictographic}])|\n+/u)
    .flatMap((s) => s.split(CLAUSE_SPLIT_RE))
    .map((s) => s.replaceAll(placeholder, ".").trim())
    .filter(Boolean);
}

/** Returns true when a photo line is a direct follow-up (deadline, purpose, negated packing, payment detail, or short bring item). */
export function isPhotoBlockFollowUp(
  cleanLine: string,
  curJoined: string,
  curEventDates: string[],
  lineEventDates: string[],
): boolean {
  if (lineEventDates.length > 0) return false;
  if (
    FOLLOW_UP_LEAD_RE.test(cleanLine) ||
    (FOLLOW_UP_PAY_RE.test(cleanLine) &&
      /klassekasse|klassegave|betaling|lejrskole|mobilepay/i.test(curJoined)) ||
    (FOLLOW_UP_NEG_BRING_RE.test(cleanLine) &&
      FOLLOW_UP_CANCEL_RE.test(curJoined))
  ) {
    return true;
  }
  return (
    curEventDates.length > 0 &&
    cleanLine.length <= 55 &&
    /^(?:husk\s+(?!at\s+(?:betale|tilmelde|melde|svare))|medbring)/i.test(
      cleanLine,
    )
  );
}
