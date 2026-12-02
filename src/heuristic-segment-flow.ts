import {
  addDaysIso,
  extractExplicitDates,
  parseIsoParts,
  parseLatestUpcomingWeekday,
} from "./danish-date.ts";
import { isNoiseSegment } from "./noise-filters.ts";
import {
  isConversationalNoNewsIntro,
  isPastRecapNoise,
  isUndatedCozyAnticipationNoise,
} from "./noise-recap-guards.ts";
import type { ExtractedAction } from "./types.ts";
import { UB_END, ubRegExp, wordWrap } from "./unicode-boundary.ts";

const DEADLINE_CONT_START_RE = ubRegExp(
  String.raw`^(?:indbetales|betales|deadline|sidste\s+frist|frist|afleveres|bookes)${UB_END}`,
  "i",
);
const DEADLINE_CONT_TOPIC_RE = wordWrap(
  "månedsopgave|opgave|tilmelding|seddel|skema|samtaleark|skole-?hjem|samtale|klassekasse|klassegave|betaling|lejrskole|mobilepay|kr\\.?",
);

export function isBringContinuation(
  segment: string,
  prevSegment: string,
): boolean {
  const startsGroupBring =
    /^(?:alle|eleverne|børnene|hvert\s+barn)\s+(?:skal|bedes)\s+(?:medbring|have|tage(?:\s+\S+)?\s+med)/i.test(
      segment,
    );
  const startsDirectBring =
    /^(?:medbring|tag\s+\S+\s+med|husk\s+(?:at\s+)?medbring|husk\s+(?!at\s+(?:betale|tilmelde|melde|svare)))/i.test(
      segment,
    );
  if (!startsDirectBring && !startsGroupBring) {
    return false;
  }
  if (startsGroupBring) {
    if (
      extractExplicitDates(segment, "2026-11-29").length > 0 ||
      extractExplicitDates(prevSegment, "2026-11-29").length === 0
    ) {
      return false;
    }
  } else if (/^husk\s+/i.test(segment) && !/medbring/i.test(segment)) {
    if (
      segment.length > 55 ||
      extractExplicitDates(segment, "2026-11-29").length > 0 ||
      extractExplicitDates(prevSegment, "2026-11-29").length === 0
    ) {
      return false;
    }
  }
  if (/aflyst|ingen\s+idræt|lukket|mobilepay|klassekasse/i.test(segment)) {
    return false;
  }
  return (
    !isNoiseSegment(prevSegment) && !/klassekasse|betaling/i.test(prevSegment)
  );
}

export function isDeadlineContinuation(
  segment: string,
  prevSegment: string,
): boolean {
  return (
    segment.length < 75 &&
    DEADLINE_CONT_START_RE.test(segment) &&
    DEADLINE_CONT_TOPIC_RE.test(prevSegment)
  );
}

export function mondayOfDateIso(iso: string): string | undefined {
  const parts = parseIsoParts(iso);
  if (!parts) return undefined;
  const dow = new Date(
    Date.UTC(parts.year, parts.month - 1, parts.day),
  ).getUTCDay();
  return addDaysIso(iso, -((dow + 6) % 7));
}

const LEADING_DAY_HEADER_RE =
  /^(?:mandag|tirsdag|onsdag|torsdag|fredag|lørdag|søndag)(?:\s+(?:d\.?\s*)?\d{1,2}[/.]\d{1,2}(?:[/.]\d{2,4})?)?(?=\s*[:-])/i;
const REL_TODAY_ANCHOR_RE = wordWrap("i\\s+dag|dagens");
const STALE_HANDOVER_PREFIX_RE = ubRegExp(
  String.raw`^(?:(?:hej(?:\s+(?:med\s+jer|alle(?:\s+forældre)?|forældre))?|kære(?:\s+(?:alle\s+)?forældre)?)[.,!:\s]+)?i\s+dag\s+(?:får|har)\s+(?:jeres\s+|alle\s+)?børn(?:ene)?\s+(?:fået\s+)?en\s+(?:invitation|seddel|indbydelse)\s+med\s+hjem(?:\s*(?:[-–:,]+\s*(?:og\s+)?|\.\s+|\s+(?:til|om)${UB_END})\s*|\s*)`,
  "i",
);

/** Strips stale "I dag får jeres børn en invitation/seddel med hjem…" handover openers. */
export function stripStaleHandoverPrefix(raw: string): string {
  return raw.replace(STALE_HANDOVER_PREFIX_RE, "").trim();
}

/** Resolves a clean subject-derived title when stripping a handover prefix leaves only a bare date or empty line. */
export function resolveStaleHandoverSubjectFallback(
  subjectHint: string | undefined,
  skipHintRe: RegExp,
): string | null {
  const cleanHint = subjectHint?.replace(/\s+/g, " ").trim();
  if (!cleanHint || skipHintRe.test(cleanHint)) return null;
  return cleanHint.replace(/^(?:invitation|indbydelse)\s+til\s+/i, "");
}

/**
 * Anchors a stale-published segment with relative "i dag" and no explicit
 * future date to `publishedDateIso` instead of inheriting a future date nearby.
 */
export function resolveStaleRelativeTodayAnchor(
  seg: string,
  explicitDates: string[],
  options: {
    isStalePublishedDoc: boolean;
    publishedDateIso?: string;
    today: string;
  },
): string | null {
  if (!options.isStalePublishedDoc || !options.publishedDateIso) return null;
  if (!REL_TODAY_ANCHOR_RE.test(seg)) return null;
  if (explicitDates.some((d) => d >= options.today)) return null;
  return options.publishedDateIso;
}

/** Advances segment date inheritance while keeping stale relative-"i dag" segments anchored to `publishedDateIso`. */
export function advanceSegmentDateState(params: {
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
} {
  const staleTodayAnchor = resolveStaleRelativeTodayAnchor(
    params.seg,
    params.explicitDates,
    {
      isStalePublishedDoc: params.isStalePublishedDoc,
      publishedDateIso: params.publishedDateIso,
      today: params.today,
    },
  );
  const next =
    staleTodayAnchor ??
    resolveSegmentInheritedDate(
      params.seg,
      params.explicitDates,
      params.anchorToday,
      params.anchorWeekStart,
      params.rollForwardToday,
    );
  if (!next) {
    return {
      staleTodayAnchor: null,
      inheritedDate: params.inheritedDate,
      sawDate: false,
    };
  }
  const keepFutureInherited =
    Boolean(staleTodayAnchor) &&
    params.inheritedDate !== null &&
    params.inheritedDate >= params.today;
  return {
    staleTodayAnchor,
    inheritedDate: keepFutureInherited ? params.inheritedDate : next,
    sawDate: true,
  };
}

/** Resolves the inherited section date for a segment, prioritizing leading day headers over embedded deadline dates. */
export function resolveSegmentInheritedDate(
  seg: string,
  explicitDates: string[],
  anchorToday: string,
  anchorWeekStart: string | undefined,
  rollForwardToday: string | undefined,
): string | null {
  const leadingMatch = LEADING_DAY_HEADER_RE.exec(seg);
  if (leadingMatch?.[0]) {
    const leadingDate =
      extractExplicitDates(leadingMatch[0], anchorToday)[0] ??
      parseLatestUpcomingWeekday(
        leadingMatch[0],
        anchorToday,
        anchorWeekStart,
        rollForwardToday,
      );
    if (leadingDate) return leadingDate;
  }
  if (explicitDates[0]) return explicitDates[0];
  return parseLatestUpcomingWeekday(
    seg,
    anchorToday,
    anchorWeekStart,
    rollForwardToday,
  );
}

/** Filters bare undated title echoes when `bodyText` is solely a recap, no-news intro, or undated anticipation. */
export function filterRecapTitleEchoes(
  actions: ExtractedAction[],
  bodyText: string,
  title: string,
): ExtractedAction[] {
  if (
    !isPastRecapNoise(bodyText) &&
    !isConversationalNoNewsIntro(bodyText) &&
    !isUndatedCozyAnticipationNoise(bodyText)
  ) {
    return actions;
  }
  const titleKey = title.trim().toLowerCase();
  return actions.filter(
    (a) =>
      a.date !== null ||
      a.deadline !== null ||
      a.timePlace !== null ||
      a.rsvpPhone !== null ||
      a.mobilePayBox !== null ||
      a.amountDkk !== null ||
      a.quote.trim().toLowerCase() !== titleKey,
  );
}
