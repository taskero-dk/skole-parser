import { diffDaysIso, extractDeadlineFromText, extractExplicitDates, } from "./danish-date.js";
import { dedupeActions } from "./dedupe.js";
import { coalesceParagraphs, INVITATION_FLYER_CUE_RE, isSingleCohesiveInvitationFlyer, SIGN_OFF_PARA_RE, } from "./flyer-helpers.js";
import { advanceSegmentDateState, filterRecapTitleEchoes, isBringContinuation, isDeadlineContinuation, mondayOfDateIso, } from "./heuristic-segment-flow.js";
import { hasNonFundActionCue, isActionableCalendarEntry, isBarePhotoHeaderLine, isNoiseSegment, isProceedsToClassFundOnly, MENU_DOC_RE, MENU_SHOP_ONLY_RE, ROUTINE_HOMEWORK_RE, } from "./noise-filters.js";
import { normalizeOcrText } from "./ocr-clean.js";
import { calendarEntryToAction, classifyItemType, normalizeLlmOutput, } from "./post-layer.js";
import { prepareTextChunks } from "./pre-layer.js";
import { buildTitleFromSegment, extractRsvpPaySnippet, extractTimePlace, formatTitleWithSubjectHint, groupCohesiveBlocks, snapTruncatedPrefix, } from "./segment-helpers.js";
import { hasConcreteActionAnchor, isStandingPolicyRule, } from "./standing-rule-guard.js";
import { UB_END, UB_START, ubRegExp, wordWrap } from "./unicode-boundary.js";
const REL_TODAY_RE = wordWrap("dagens|i\\s+dag");
const STALE_CANCEL_RE = wordWrap("aflysning|aflyst|lukket");
const UGE_WEEK_RE = ubRegExp(String.raw `${UB_START}uge\s*\d+`, "i");
const BDAY_WORD_RE = ubRegExp(`${UB_START}f[øo]dselsdag|foedselsdag${UB_END}`, "i");
const SIGN_OFF_START_RE = ubRegExp(String.raw `${UB_START}(?:hilsner|hilsen|mvh|kh|dbh|fra)\s*[:.,-]?$`, "i");
const MEDBRING_WORD_RE = wordWrap("medbring\\w*");
const ADMIN_BOOKING_RE = wordWrap("book(?:e)?\\s+tid|skole-?hjem\\s+samtale|ferie-?registrering|afleveres\\s+(?:senest|inden)|tilmelding|indskrivning");
const ADMIN_DEADLINE_RE = wordWrap("book(?:e)?\\s+tid|skole-?hjem\\s+samtale|ferie-?registrering|afleveres\\s+(?:senest|inden)");
const DEADLINE_LEAD_RE = ubRegExp(String.raw `^(?:deadline|sidste\s+frist|frist)${UB_END}`, "i");
/**
 * Deterministic offline Danish extraction for weekly letters, Aula posts,
 * messages, and OCR text — mirrors Prompt v2.1 normalization with 0 network calls.
 */
export function extractHeuristicActions(rawText, options) {
    const source = options.source ?? "prose";
    const isPhoto = source === "photo";
    const effectiveRawText = isPhoto || options.normalizeOcr === true
        ? normalizeOcrText(rawText)
        : rawText;
    const anchorToday = options.publishedDateIso ?? options.today;
    const isStalePublishedDoc = Boolean(!isPhoto &&
        options.publishedDateIso &&
        options.publishedDateIso < options.today);
    const isPastWeekScoped = Boolean(!isPhoto && options.weekStartIso && options.weekStartIso < options.today);
    const anchorWeekStart = options.weekStartIso ??
        (isStalePublishedDoc && options.publishedDateIso
            ? mondayOfDateIso(options.publishedDateIso)
            : undefined);
    const prep = prepareTextChunks(effectiveRawText, {
        today: options.today,
        child: options.child,
        kind: source === "post" ? "post" : "prose",
    });
    const calendarActions = prep.calendarEntries
        .filter((e) => isActionableCalendarEntry(e.text, {
        dateIso: e.date,
        todayIso: options.today,
    }))
        .map(calendarEntryToAction);
    const bodyToScan = isPhoto
        ? effectiveRawText
        : prep.chunks.map((c) => c.text).join("\n\n");
    const rollForwardToday = isStalePublishedDoc || isPastWeekScoped ? undefined : options.today;
    const rawItems = [];
    const bodyExplicitDates = extractExplicitDates(bodyToScan, anchorToday);
    const hasRelativeTodayInBody = REL_TODAY_RE.test(bodyToScan);
    const hasStaleCancelOnlyBody = isStalePublishedDoc &&
        options.publishedDateIso &&
        bodyExplicitDates.length === 0 &&
        diffDaysIso(options.today, options.publishedDateIso) >= 3 &&
        STALE_CANCEL_RE.test(bodyToScan);
    const pastOnlyDocDate = !isPhoto && prep.calendarEntries.length === 0
        ? bodyExplicitDates.length > 0 &&
            bodyExplicitDates.every((d) => d < options.today)
            ? (bodyExplicitDates[bodyExplicitDates.length - 1] ?? null)
            : isStalePublishedDoc &&
                (hasRelativeTodayInBody || hasStaleCancelOnlyBody)
                ? (options.publishedDateIso ?? null)
                : null
        : null;
    let inheritedDate = prep.calendarEntries.length === 1
        ? (prep.calendarEntries[0]?.date ?? null)
        : pastOnlyDocDate;
    const isSingleInvitationPhoto = isPhoto && isSingleCohesiveInvitationFlyer(bodyToScan, anchorToday);
    const rawParas = isSingleInvitationPhoto
        ? bodyToScan.trim()
            ? [bodyToScan.trim()]
            : []
        : bodyToScan
            .split(/\n\s*\n+/)
            .map((p) => p.trim())
            .filter(Boolean);
    const paras = coalesceParagraphs(rawParas, isPhoto);
    for (const para of paras) {
        if (isPhoto || UGE_WEEK_RE.test(para) || /:\s/.test(para)) {
            inheritedDate = pastOnlyDocDate;
        }
        const effectivePara = isPhoto
            ? para
                .split(/\r?\n/)
                .filter((line, idx, arr) => {
                const prev = (arr[idx - 1] ?? "").trim();
                if (/^(?:mødested|sted|adresse|lokation)\s*:\s*$/i.test(prev)) {
                    return true;
                }
                return !isBarePhotoHeaderLine(line);
            })
                .join("\n")
                .trim()
            : para;
        if (!effectivePara)
            continue;
        const blocks = groupCohesiveBlocks(effectivePara, isPhoto, anchorToday);
        const mergedSegments = [];
        for (const seg of blocks) {
            const prev = mergedSegments[mergedSegments.length - 1];
            const isBdaySignOff = prev &&
                BDAY_WORD_RE.test(prev) &&
                ((seg.length < 80 && SIGN_OFF_PARA_RE.test(seg)) ||
                    (SIGN_OFF_START_RE.test(prev) &&
                        /^[A-ZÆØÅ][a-zæøå]{1,24}[.!]?$/.test(seg)));
            if (prev &&
                (isBringContinuation(seg, prev) ||
                    isDeadlineContinuation(seg, prev) ||
                    isBdaySignOff)) {
                mergedSegments[mergedSegments.length - 1] = isBdaySignOff
                    ? `${prev}\n${seg}`
                    : `${prev} ${seg}`;
            }
            else {
                mergedSegments.push(seg);
            }
        }
        let paraSawStandingRule = false;
        for (const seg of mergedSegments) {
            const explicitDates = extractExplicitDates(seg, anchorToday);
            const dateState = advanceSegmentDateState({
                seg,
                explicitDates,
                anchorToday,
                anchorWeekStart,
                rollForwardToday,
                isStalePublishedDoc,
                publishedDateIso: options.publishedDateIso,
                today: options.today,
                inheritedDate,
            });
            if (dateState.sawDate) {
                inheritedDate = dateState.inheritedDate;
                paraSawStandingRule = false;
            }
            if (isStandingPolicyRule(seg)) {
                if (!ROUTINE_HOMEWORK_RE.test(seg))
                    paraSawStandingRule = true;
                continue;
            }
            if (paraSawStandingRule && !isPhoto && !hasConcreteActionAnchor(seg)) {
                continue;
            }
            if (isNoiseSegment(seg))
                continue;
            const deadline = extractDeadlineFromText(seg, anchorToday, anchorWeekStart, { rollForwardToday, allowRollForward: Boolean(rollForwardToday) });
            const baseType = classifyItemType(seg);
            if (isProceedsToClassFundOnly(seg) &&
                (baseType === "betaling" || !hasNonFundActionCue(seg))) {
                continue;
            }
            const hasDistinctEventDate = explicitDates.some((d) => d !== deadline);
            const isInvitationEventWithRsvp = hasDistinctEventDate &&
                (INVITATION_FLYER_CUE_RE.test(seg) || MEDBRING_WORD_RE.test(seg)) &&
                !ADMIN_BOOKING_RE.test(seg);
            const itemType = baseType === "husk" &&
                !isInvitationEventWithRsvp &&
                (deadline !== null || ADMIN_DEADLINE_RE.test(seg))
                ? "svarfrist"
                : baseType;
            const effectiveDeadline = itemType === "svarfrist" &&
                deadline === null &&
                inheritedDate !== null &&
                DEADLINE_LEAD_RE.test(seg)
                ? inheritedDate
                : deadline;
            const nonDeadlineDate = dateState.staleTodayAnchor
                ? dateState.staleTodayAnchor
                : effectiveDeadline !== deadline
                    ? null
                    : (explicitDates.find((d) => d !== effectiveDeadline) ??
                        (effectiveDeadline ? null : inheritedDate));
            const hintedSegment = formatTitleWithSubjectHint(options.subjectHint, seg, effectiveDeadline) ?? seg;
            rawItems.push({
                date_text: nonDeadlineDate ?? null,
                date: nonDeadlineDate,
                deadline: effectiveDeadline,
                type: itemType,
                title: buildTitleFromSegment(hintedSegment, itemType, options.subjectHint),
                time_place: extractTimePlace(seg),
                rsvp_or_pay: extractRsvpPaySnippet(seg),
                quote: snapTruncatedPrefix(seg.replace(/\s+/g, " ").trim(), 220, 80),
            });
        }
    }
    const hintKey = options.subjectHint?.trim().toLowerCase();
    const nonEchoItems = hintKey && rawItems.length > 1
        ? rawItems.filter((item) => !(item.date === null &&
            item.deadline === null &&
            item.time_place === null &&
            item.rsvp_or_pay === null &&
            item.quote?.trim().toLowerCase() === hintKey))
        : rawItems;
    const itemsToNormalize = nonEchoItems.length > 0 ? nonEchoItems : rawItems;
    const normalized = normalizeLlmOutput(JSON.stringify({
        ocr_text: isPhoto ? effectiveRawText : null,
        items: itemsToNormalize,
    }), {
        today: options.today,
        child: options.child,
        source,
        includePast: options.includePast,
        weekStartIso: anchorWeekStart,
        subjectHint: options.subjectHint,
        publishedDateIso: options.publishedDateIso,
    }).actions;
    return dedupeActions([...calendarActions, ...normalized]);
}
/**
 * Classifies an Aula inbox thread or post into actionable vs "Ingen handling",
 * also detecting informational weekly lunch menus.
 */
export function triageMessageOrPost(params) {
    const combined = `${params.title}\n${params.bodyText}`.trim();
    const isMenu = MENU_DOC_RE.test(combined) && !MENU_SHOP_ONLY_RE.test(combined);
    const bodyActions = extractHeuristicActions(params.bodyText, {
        today: params.today,
        child: params.child,
        source: params.source ?? "post",
        weekStartIso: params.weekStartIso,
        subjectHint: params.title,
        publishedDateIso: params.publishedDateIso,
    });
    const actions = bodyActions.length > 0
        ? bodyActions
        : filterRecapTitleEchoes(extractHeuristicActions(combined, {
            today: params.today,
            child: params.child,
            source: params.source ?? "post",
            weekStartIso: params.weekStartIso,
            subjectHint: params.title,
            publishedDateIso: params.publishedDateIso,
        }), params.bodyText, params.title);
    if (actions.length > 0) {
        const takeaway = actions
            .slice(0, 2)
            .map((a) => a.title)
            .join(" · ");
        return { actionable: true, takeaway, isMenu, actions };
    }
    return {
        actionable: false,
        takeaway: isMenu ? "Madplan til orientering" : "Ingen handling",
        isMenu,
        actions: [],
    };
}
