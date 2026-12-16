import { extractExplicitDates, parseDanishDate } from "./danish-date.ts";
import { isDanishSchoolHoliday } from "./danish-holidays.ts";
import {
  isRoutineHomeworkExcursionLine,
  stripQuotedTitles,
} from "./excursion-guards.ts";
import { splitSentencesPreservingDanish } from "./flyer-helpers.ts";
import {
  actionMatchesChild,
  getIsoWeekForDate,
  isCancellationText,
  isDayOffText,
  isExcursionText,
  isThemeWeekText,
  PE_UGEPLAN_PRESENCE_RE,
  type TimetableFallbackOptions,
} from "./skema-rules.ts";
import { hasCompoundTurExcursion } from "./standing-rule-guard.ts";
import type { ExtractedAction } from "./types.ts";
import {
  DAY_HEADER_LINE_RE,
  GENERELT_HEADING_RE,
  getMondayOfIsoWeekUtc,
  hasSubstantiveDailyContent,
  LEADING_HEADING_DATE_RE,
  partitionUgeplanSections,
  resolveDayOffDatesForSegment,
  resolveScopedIsoWeek,
  type UgeplanSectionInput,
} from "./ugeplan-week-utils.ts";
import { UB_END, UB_START, ubRegExp, wordWrap } from "./unicode-boundary.ts";

export {
  GENERELT_HEADING_RE,
  getMondayOfIsoWeekUtc,
  hasSubstantiveDailyContent,
  partitionUgeplanSections,
  resolveScopedIsoWeek,
  type UgeplanSectionInput,
};

export interface UgeplanDocLike {
  id: string;
  childName: string;
  weekKey: "denne_uge" | "naeste_uge";
  isoWeek: string;
  provider: string;
  plainText: string;
  sections: UgeplanSectionInput[];
}

export interface UgeplanSignalSink {
  themeWeeks: Array<{ child?: string; isoWeek: string }>;
  offDates: Array<{ child?: string; date: string }>;
  excursionDates: Array<{ child?: string; date: string }>;
  cancelledRules: NonNullable<TimetableFallbackOptions["cancelledRules"]>;
}

const GEAR_TOPIC_RES = [
  ubRegExp(
    String.raw`(?:idræt|${UB_START}idr${UB_END}|gymnastik\w*|idrætstøj|gymnastiktøj)`,
    "i",
  ),
  wordWrap("svøm\\w*|badetøj\\w*|svømmetøj\\w*"),
  wordWrap("udeskole\\w*|udetøj\\w*|regntøj\\w*|termotøj\\w*"),
  wordWrap("bibliotek\\w*|mini-?bib\\w*|lånebøger\\w*"),
];

/** Scans Danish ugeplan/intro/message prose for theme weeks, trips, days off, and cancellations. */
export function collectSkemaTextSignals(
  params: {
    text: string;
    child?: string;
    anchorToday: string;
    weekStartIso: string;
    baseIsoWeek: string;
    allowNextShift: boolean;
    isIntro?: boolean;
  },
  sink: UgeplanSignalSink,
): void {
  const childOpt = params.child ? { child: params.child } : {};
  let activeDay: string | null = null;
  for (const rawLine of params.text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || GENERELT_HEADING_RE.test(line)) {
      if (GENERELT_HEADING_RE.test(line)) activeDay = null;
      continue;
    }
    if (!params.isIntro && DAY_HEADER_LINE_RE.test(line)) {
      activeDay =
        extractExplicitDates(line, params.anchorToday)[0] ??
        parseDanishDate(line, params.anchorToday, params.weekStartIso);
    }
    const segs = splitSentencesPreservingDanish(line);
    for (const seg of segs) {
      const targetWeek = resolveScopedIsoWeek(
        seg,
        params.baseIsoWeek,
        params.allowNextShift,
      );
      if (isThemeWeekText(seg)) {
        sink.themeWeeks.push({ ...childOpt, isoWeek: targetWeek });
      }
      const segDate =
        extractExplicitDates(seg, params.anchorToday)[0] ??
        parseDanishDate(seg, params.anchorToday, params.weekStartIso) ??
        activeDay;
      const excursionText = stripQuotedTitles(seg);
      if (
        !isRoutineHomeworkExcursionLine(seg) &&
        (isExcursionText(excursionText) ||
          (hasCompoundTurExcursion(excursionText) &&
            !isCancellationText(seg))) &&
        segDate
      ) {
        sink.excursionDates.push({ ...childOpt, date: segDate });
      }
      if (isDayOffText(seg)) {
        const dates = resolveDayOffDatesForSegment({
          seg,
          anchorToday: params.anchorToday,
          weekStartIso: params.weekStartIso,
          baseIsoWeek: params.baseIsoWeek,
          targetWeek,
          allowNextShift: params.allowNextShift,
          activeDay,
        });
        for (const date of dates) sink.offDates.push({ ...childOpt, date });
      }
      if (isCancellationText(seg)) {
        sink.cancelledRules.push({
          ...childOpt,
          ...(segDate ? { date: segDate } : { isoWeek: targetWeek }),
          text: seg,
        });
      }
    }
  }
}

/** Collects signals from ugeplan docs (intro + daily) into `sink` and returns grouped docs. */
export function collectDocSignalsIntoSink<T extends UgeplanDocLike>(
  docs: T[],
  fallbackAnchor: string,
  sink: UgeplanSignalSink,
): Map<string, T[]> {
  const byChildWeek = new Map<string, T[]>();
  for (const doc of docs) {
    const cwKey = `${doc.childName.trim().toLowerCase()}|${doc.isoWeek}`;
    const list = byChildWeek.get(cwKey) ?? [];
    list.push(doc);
    byChildWeek.set(cwKey, list);
    const monday = getMondayOfIsoWeekUtc(doc.isoWeek) ?? fallbackAnchor;
    const allowNextShift = doc.weekKey === "denne_uge";
    const { introBodies, dailySections } = partitionUgeplanSections(
      doc.sections,
      doc.plainText,
    );
    for (const intro of introBodies) {
      collectSkemaTextSignals(
        {
          text: intro,
          child: doc.childName,
          anchorToday: monday,
          weekStartIso: monday,
          baseIsoWeek: doc.isoWeek,
          allowNextShift,
          isIntro: true,
        },
        sink,
      );
    }
    for (const sec of dailySections) {
      const headDates = extractExplicitDates(sec.heading, monday);
      const headDate = headDates.length === 1 ? headDates[0] : undefined;
      const headRest = headDate
        ? sec.heading.trim().replace(LEADING_HEADING_DATE_RE, "").trim()
        : "";
      const text = headDate
        ? [headDate, headRest, sec.body].filter(Boolean).join("\n")
        : `${sec.heading}\n${sec.body}`;
      collectSkemaTextSignals(
        {
          text,
          child: doc.childName,
          anchorToday: monday,
          weekStartIso: monday,
          baseIsoWeek: doc.isoWeek,
          allowNextShift,
        },
        sink,
      );
    }
  }
  return byChildWeek;
}

/** Drops lower-priority ugeplan gear reminders contradicted by higher-priority cancellations, holidays, or days off. */
export function suppressLowerPriorityUgeGear(
  actions: ExtractedAction[],
  actionSourceMap: Record<string, string>,
  todayIso: string,
  offDates?: Array<{ child?: string; date: string }>,
): ExtractedAction[] {
  const todayWeek = getIsoWeekForDate(todayIso) ?? "";
  const highCancels = actions.filter((a) => {
    const src = actionSourceMap[a.id] ?? "";
    const higher =
      src.startsWith("th:") ||
      src.startsWith("post:") ||
      src === "calendar" ||
      src === "manual";
    return (
      higher &&
      a.type === "aendring" &&
      isCancellationText(`${a.title} ${a.quote}`)
    );
  });
  return actions.filter((a) => {
    const src = actionSourceMap[a.id] ?? "";
    if (!src.startsWith("uge:") || a.type !== "husk" || !a.date) return true;
    const gearRe = GEAR_TOPIC_RES.find((re) =>
      re.test(`${a.title} ${a.quote}`),
    );
    if (!gearRe) return true;
    if (isDanishSchoolHoliday(a.date)) return false;
    if (
      offDates?.some(
        (o) => o.date === a.date && actionMatchesChild(o.child, a.child),
      )
    ) {
      return false;
    }
    const aWeek = getIsoWeekForDate(a.date) ?? "";
    return !highCancels.some((c) => {
      if (!actionMatchesChild(c.child, a.child)) return false;
      if (c.date && c.date !== a.date) return false;
      const cText = `${c.title} ${c.quote}`;
      if (!c.date && resolveScopedIsoWeek(cText, todayWeek, true) !== aWeek)
        return false;
      return gearRe.test(cText);
    });
  });
}

/** Returns true when a fixed-schedule PE day should NOT emit a silent cancellation alert. */
export function shouldSkipSilentPeDate(params: {
  child: string | undefined;
  date: string;
  isoWeek: string;
  filteredExtracted: ExtractedAction[];
  sink: UgeplanSignalSink;
}): boolean {
  const { child, date, isoWeek, filteredExtracted, sink } = params;
  return (
    isDanishSchoolHoliday(date) ||
    sink.offDates.some(
      (o) => o.date === date && actionMatchesChild(o.child, child),
    ) ||
    sink.excursionDates.some(
      (e) => e.date === date && actionMatchesChild(e.child, child),
    ) ||
    filteredExtracted.some(
      (a) =>
        actionMatchesChild(a.child, child) &&
        ((a.date === date &&
          (a.type === "tur" ||
            isExcursionText(`${a.title} ${a.quote}`) ||
            isDayOffText(`${a.title} ${a.quote}`))) ||
          ((a.date === date || a.date === null) &&
            PE_UGEPLAN_PRESENCE_RE.test(`${a.title} ${a.quote}`))),
    ) ||
    sink.cancelledRules.some(
      (c) =>
        actionMatchesChild(c.child, child) &&
        (c.date === date || (!c.date && c.isoWeek === isoWeek)) &&
        PE_UGEPLAN_PRESENCE_RE.test(c.text),
    )
  );
}

function normalizeSharedTitleKey(title: string): string {
  return title
    .toLowerCase()
    .replace(/[\p{P}\p{S}]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function effectiveActionDateKey(action: ExtractedAction): string {
  return action.date ?? action.deadline ?? "";
}

/**
 * Folds away childless shared-post/message duplicates (`child: ""` / undefined)
 * when a child-specific item already exists with the same `(date, normalized title)`,
 * preserving childless items that have no matching child-specific item.
 */
export function foldChildlessSharedDuplicates(
  items: ExtractedAction[],
): ExtractedAction[] {
  const childSpecificKeys = new Set<string>();
  for (const item of items) {
    if (!item.child?.trim()) continue;
    const titleKey = normalizeSharedTitleKey(item.title);
    if (!titleKey) continue;
    childSpecificKeys.add(`${effectiveActionDateKey(item)}|${titleKey}`);
  }
  if (childSpecificKeys.size === 0) return items;
  return items.filter((item) => {
    if (item.child?.trim()) return true;
    const titleKey = normalizeSharedTitleKey(item.title);
    if (!titleKey) return true;
    return !childSpecificKeys.has(
      `${effectiveActionDateKey(item)}|${titleKey}`,
    );
  });
}
