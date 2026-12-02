import {
  diffDaysIso,
  extractDeadlineFromText,
  extractExplicitDates,
} from "./danish-date.ts";
import { dedupeActions } from "./dedupe.ts";
import { coalesceParagraphs } from "./flyer-helpers.ts";
import {
  advanceSegmentDateState,
  isBringContinuation,
  isDeadlineContinuation,
  mondayOfDateIso,
} from "./heuristic-segment-flow.ts";
import {
  isBarePhotoHeaderLine,
  isLlmNoiseAction,
  isProceedsToClassFundOnly,
  MENU_DOC_RE,
  ROUTINE_HOMEWORK_RE,
} from "./noise-filters.ts";
import { isPastRecapNoise } from "./noise-recap-guards.ts";
import { classifyItemType, normalizeLlmOutput } from "./post-layer.ts";
import { prepareTextChunks } from "./pre-layer.ts";
import {
  buildTitleFromSegment,
  extractRsvpPaySnippet,
  extractTimePlace,
  formatTitleWithSubjectHint,
  groupCohesiveBlocks,
  snapTruncatedPrefix,
} from "./segment-helpers.ts";
import {
  hasConcreteActionAnchor,
  isStandingPolicyRule,
} from "./standing-rule-guard.ts";
import type {
  ExtractedAction,
  HeuristicOptions,
  ItemType,
  RawLlmItem,
} from "./types.ts";
import { UB_END, UB_START, ubRegExp, wordWrap } from "./unicode-boundary.ts";

export type OnnxGateLabel = "stoej" | "pakke" | "opgave" | "aendring";
export type OnnxGateProbs = Record<OnnxGateLabel, number>;

export interface OnnxGateScore {
  label: OnnxGateLabel;
  confidence: number;
  probs: OnnxGateProbs;
}

export interface OnnxRescueCandidate {
  segment: string;
  inheritedDate: string | null;
  subjectHint?: string;
}

export interface OnnxGateThresholds {
  noiseThreshold?: number;
  rescueThreshold?: number;
}

const MAX_RESCUE_CANDIDATES = 16;
const REL_TODAY_RE = wordWrap("dagens|i\\s+dag");
const STALE_CANCEL_RE = wordWrap("aflysning|aflyst|lukket");
const UGE_WEEK_RE = ubRegExp(String.raw`${UB_START}uge\s*\d+`, "i");
const BARE_SALUTATION_RE = ubRegExp(
  String.raw`^(?:kære|hej|hejsa|goddag|velkommen|venlig\s+hilsen|med\s+venlig\s+hilsen|mvh|kh|dbh|de\s+bedste\s+hilsner|god\s+weekend|god\s+ferie|hilsen)${UB_END}[^.!?]{0,60}[.!?]?$`,
  "i",
);

function normSnippet(raw: string): string {
  return raw.toLowerCase().replace(/\s+/g, " ").trim();
}

function isCoveredByExisting(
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
    return q.includes(segHead) || normSeg.includes(qHead);
  });
}

/** Extracts uncaptured Danish prose/post segments as candidates for CPU ONNX recall rescue. */
export function extractOnnxRescueCandidates(
  rawText: string,
  options: HeuristicOptions,
  existingActions: ExtractedAction[],
): OnnxRescueCandidate[] {
  const source = options.source ?? "prose";
  if (source === "calendar" || source === "timetable") return [];
  const anchorToday = options.publishedDateIso ?? options.today;
  const isStaleDoc = Boolean(
    source !== "photo" &&
      options.publishedDateIso &&
      options.publishedDateIso < options.today,
  );
  const isPastWeek = Boolean(
    source !== "photo" &&
      options.weekStartIso &&
      options.weekStartIso < options.today,
  );
  const anchorWeekStart =
    options.weekStartIso ??
    (isStaleDoc && options.publishedDateIso
      ? mondayOfDateIso(options.publishedDateIso)
      : undefined);
  const prep = prepareTextChunks(rawText, {
    today: options.today,
    child: options.child,
    kind: source === "post" ? "post" : "prose",
  });
  const bodyToScan = prep.chunks.map((c) => c.text).join("\n\n");
  if (!bodyToScan.trim()) return [];
  const rollForwardToday = isStaleDoc || isPastWeek ? undefined : options.today;
  const bodyDates = extractExplicitDates(bodyToScan, anchorToday);
  const hasRelToday = REL_TODAY_RE.test(bodyToScan);
  const staleCancelBody =
    isStaleDoc &&
    options.publishedDateIso &&
    bodyDates.length === 0 &&
    diffDaysIso(options.today, options.publishedDateIso) >= 3 &&
    STALE_CANCEL_RE.test(bodyToScan);
  const pastOnlyDocDate =
    prep.calendarEntries.length === 0
      ? bodyDates.length > 0 && bodyDates.every((d) => d < options.today)
        ? (bodyDates[bodyDates.length - 1] ?? null)
        : isStaleDoc && (hasRelToday || staleCancelBody)
          ? (options.publishedDateIso ?? null)
          : null
      : null;

  let inheritedDate: string | null =
    prep.calendarEntries.length === 1
      ? (prep.calendarEntries[0]?.date ?? null)
      : pastOnlyDocDate;
  const rawParas = bodyToScan
    .split(/\n\s*\n+/)
    .map((p) => p.trim())
    .filter(Boolean);
  const paras = coalesceParagraphs(rawParas, false);
  const candidates: OnnxRescueCandidate[] = [];

  for (const para of paras) {
    if (UGE_WEEK_RE.test(para) || /:\s/.test(para))
      inheritedDate = pastOnlyDocDate;
    const blocks = groupCohesiveBlocks(para, false, anchorToday);
    const merged: string[] = [];
    for (const seg of blocks) {
      const prev = merged[merged.length - 1];
      if (
        prev &&
        (isBringContinuation(seg, prev) || isDeadlineContinuation(seg, prev))
      ) {
        merged[merged.length - 1] = `${prev} ${seg}`;
      } else {
        merged.push(seg);
      }
    }
    let paraSawRule = false;
    for (const seg of merged) {
      const explicitDates = extractExplicitDates(seg, anchorToday);
      const state = advanceSegmentDateState({
        seg,
        explicitDates,
        anchorToday,
        anchorWeekStart,
        rollForwardToday,
        isStalePublishedDoc: isStaleDoc,
        publishedDateIso: options.publishedDateIso,
        today: options.today,
        inheritedDate,
      });
      if (state.sawDate) {
        inheritedDate = state.inheritedDate;
        paraSawRule = false;
      }
      if (isStandingPolicyRule(seg)) {
        if (!ROUTINE_HOMEWORK_RE.test(seg)) paraSawRule = true;
        continue;
      }
      if (paraSawRule && !hasConcreteActionAnchor(seg)) continue;
      const clean = seg.replace(/\s+/g, " ").trim();
      if (clean.length < 14 || isBarePhotoHeaderLine(clean)) continue;
      if (MENU_DOC_RE.test(clean) || isPastRecapNoise(clean)) continue;
      if (BARE_SALUTATION_RE.test(clean) || ROUTINE_HOMEWORK_RE.test(clean))
        continue;
      if (isCoveredByExisting(clean, existingActions)) continue;
      candidates.push({
        segment: clean,
        inheritedDate: state.staleTodayAnchor ?? inheritedDate,
        ...(options.subjectHint ? { subjectHint: options.subjectHint } : {}),
      });
      if (candidates.length >= MAX_RESCUE_CANDIDATES) return candidates;
    }
  }
  return candidates;
}

function mapOnnxLabelToItemType(label: OnnxGateLabel, seg: string): ItemType {
  if (label === "aendring") return "aendring";
  const heuristicType = classifyItemType(seg);
  if (label === "pakke") return heuristicType === "tur" ? "tur" : "husk";
  if (heuristicType === "betaling" || heuristicType === "foedselsdag") {
    return heuristicType;
  }
  return "svarfrist";
}

/** Applies ONNX CPU gate scores for precision shielding and recall rescue over heuristic actions. */
export function applyOnnxGateToActions(params: {
  heuristicActions: ExtractedAction[];
  heuristicGateScores: Array<OnnxGateScore | null | undefined>;
  rescueCandidates?: OnnxRescueCandidate[];
  rescueGateScores?: Array<OnnxGateScore | null | undefined>;
  options: HeuristicOptions;
  thresholds?: OnnxGateThresholds;
}): {
  actions: ExtractedAction[];
  suppressedCount: number;
  rescuedCount: number;
} {
  const noiseThreshold = params.thresholds?.noiseThreshold ?? 0.65;
  const rescueThreshold = params.thresholds?.rescueThreshold ?? 0.85;
  const kept: ExtractedAction[] = [];
  let suppressedCount = 0;

  for (let i = 0; i < params.heuristicActions.length; i += 1) {
    const action = params.heuristicActions[i];
    if (!action) continue;
    if (action.source !== "prose" && action.source !== "post") {
      kept.push(action);
      continue;
    }
    const score = params.heuristicGateScores[i];
    if (!score) {
      kept.push(action);
      continue;
    }
    const hasHardAnchor = Boolean(
      action.mobilePayBox || action.rsvpPhone || action.url || action.deadline,
    );
    if (hasHardAnchor) {
      kept.push(action);
      continue;
    }
    const effectiveNoiseThreshold =
      action.amountDkk !== null
        ? Math.max(noiseThreshold, 0.92)
        : noiseThreshold;
    if (
      score.label === "stoej" &&
      score.probs.stoej >= effectiveNoiseThreshold
    ) {
      suppressedCount += 1;
      continue;
    }
    kept.push(action);
  }

  const anchorToday = params.options.publishedDateIso ?? params.options.today;
  const rescueItems: RawLlmItem[] = [];
  const rescueCands = params.rescueCandidates ?? [];
  const rescueScores = params.rescueGateScores ?? [];

  for (let i = 0; i < rescueCands.length; i += 1) {
    const cand = rescueCands[i];
    const score = rescueScores[i];
    if (!cand || !score || score.label === "stoej") continue;
    const actionableProb = Math.max(score.confidence, 1 - score.probs.stoej);
    if (actionableProb < rescueThreshold) continue;
    if (
      BARE_SALUTATION_RE.test(cand.segment) ||
      ROUTINE_HOMEWORK_RE.test(cand.segment) ||
      isPastRecapNoise(cand.segment) ||
      isStandingPolicyRule(cand.segment)
    )
      continue;
    if (score.label === "opgave" && isProceedsToClassFundOnly(cand.segment))
      continue;

    const explicitDates = extractExplicitDates(cand.segment, anchorToday);
    const deadline = extractDeadlineFromText(
      cand.segment,
      anchorToday,
      params.options.weekStartIso,
    );
    const itemType = mapOnnxLabelToItemType(score.label, cand.segment);
    const nonDeadlineDate =
      explicitDates.find((d) => d !== deadline) ??
      (deadline ? null : cand.inheritedDate);
    const hinted =
      formatTitleWithSubjectHint(cand.subjectHint, cand.segment, deadline) ??
      cand.segment;

    rescueItems.push({
      date_text: nonDeadlineDate ?? null,
      date: nonDeadlineDate,
      deadline,
      type: itemType,
      title: buildTitleFromSegment(hinted, itemType, cand.subjectHint),
      time_place: extractTimePlace(cand.segment),
      rsvp_or_pay: extractRsvpPaySnippet(cand.segment),
      quote: snapTruncatedPrefix(cand.segment, 220, 80),
    });
  }

  const rescuedActions =
    rescueItems.length > 0
      ? normalizeLlmOutput(JSON.stringify({ items: rescueItems }), {
          today: params.options.today,
          child: params.options.child,
          source: params.options.source ?? "prose",
          includePast: params.options.includePast,
          weekStartIso: params.options.weekStartIso,
          subjectHint: params.options.subjectHint,
          publishedDateIso: params.options.publishedDateIso,
        }).actions.filter((a) => !isLlmNoiseAction(a))
      : [];

  const merged = dedupeActions([...kept, ...rescuedActions]);
  return {
    actions: merged,
    suppressedCount,
    rescuedCount: Math.max(0, merged.length - kept.length),
  };
}
