import { HARD_DEADLINE_RE } from "./action-cues.js";
import { extractMobilePayBox } from "./contact-extractors.js";
import { AULA_POST_META_LINE_RE, extractExplicitDates, isNonDateDotPrefixBefore, isNonDateSlashUnitAfter, parseDanishDate, parseIsoParts, } from "./danish-date.js";
import { INVITATION_FLYER_CUE_RE } from "./flyer-poster-title.js";
import { isProceedsToClassFundOnly } from "./noise-recap-guards.js";
import { isPlausibleDotTimeRange } from "./ocr-clean.js";
import { maskProseClockTimes } from "./ocr-place-time.js";
import { BULLET_RE, CAP_WDAY_RE, isProseBreakOrHeader, joinSoftProseLineWraps, PACKING_COLON_HEADER_RE, } from "./pdf-layout-normalize.js";
import { isBioExcursionText } from "./skema-rules.js";
import { UB_END, UB_START, ubRegExp } from "./unicode-boundary.js";
export { buildInvitationPosterTitle, extractAllCapsPosterMedbringTitle, extractBirthdaySender, INVITATION_FLYER_CUE_RE, joinSoftPosterLineWraps, LEADING_DECORATIVE_EMOJI_RE, stripLeadingEmojiAndInviteBoilerplate, } from "./flyer-poster-title.js";
export const SIGN_OFF_PARA_RE = /^(?:mange\s+hilsner|kærlig\s+hilsen|venlig\s+hilsen|de\s+bedste\s+hilsner|hilsner|hilsen|mvh(?![\p{L}\d_])|kh(?![\p{L}\d_])|dbh(?![\p{L}\d_])|fra(?=\s*[:,-]?\s*(?:\n\s*)?[A-ZÆØÅ][a-zæøå]{1,24}\s*[!.]?\s*$))/iu;
const DEADLINE_LEAD_RE = /(?:s\.?\s*u\.?|senest|svar\s+udbedes|sidste\s+frist|frist|deadline|tilmelding(?:\s+senest)?|inden)(?![\p{L}\d_])/iu;
const MONTH_NAME_ALT = "januar|jan|februar|feb|marts|mar|april|apr|maj|juni|jun|juli|jul|august|aug|september|sept|sep|oktober|okt|november|nov|december|dec";
const EXPLICIT_DATE_TOKEN_RE = ubRegExp(String.raw `${UB_START}\d{4}-\d{2}-\d{2}${UB_END}|(?:^|[^\d])(\d{1,2}\/\d{1,2}(?:\/\d{2,4}|-(?:[2-9]\d|\d{4})(?![/.]\d))?)(?=$|[^\d])|(?:d\.\s*)?\d{1,2}\.?\s+(?:${MONTH_NAME_ALT})\.?(?:\s+\d{4})?(?=$|[^\p{L}\d_])|(?:^|[^\d])(?:[Dd]\.\s*)?\d{1,2}\.\d{1,2}(?:\.\d{2,4})?\.?(?=$|[^\d:])`, "gi");
const SU_DOTS_MASK_RE = /(?<![\p{L}\d_])s\.\s*u(?:\.|(?![\p{L}\d_]))/giu;
const MASKED_DOT_ABBR_RE = /(?<![\p{L}\d_])(su|d|kl|nr|ca|evt|pga|bl\.a|f\.eks)\./giu;
const BARE_DOT_TIME_RANGE_SCAN_RE = /(?<![\d.])(2[0-3]|[01]?\d)\.(\d{2})(\s*(?:[-–—]|til)\s*)(2[0-3]|[01]?\d)\.(\d{2})(?![\d./])/gi;
const KL_OR_FRA_TIME_RE = /(?<![\p{L}\d_])(?:kl\.?\s*|fra\s+)\d{1,2}[.:]\d{2}(?:\s*[-–]\s*\d{1,2}[.:]\d{2})?/giu;
const BARE_COLON_TIME_RANGE_RE = /(?<![\p{L}\d_])\d{1,2}:\d{2}(?:\s*[-–]\s*\d{1,2}:\d{2})?(?![\p{L}\d_])/gu;
const KLASSEKASSE_OR_MP_RE = /(?<![\p{L}\d_])(?:klassekasse|mobilepay)(?![\p{L}\d_])/iu;
const PAYMENT_FLYER_CUE_RE = /(?<![\p{L}\d_])(?:(?:klassekasse\w*|mobilepay|indbetal\w*|betal(?:ing|es)?)(?![\p{L}\d_])|(?:pris|beløb)\s*:\s*\d)/iu;
const SECONDARY_PACK_CUE_RE = /(?<![\p{L}\d_])(?:medbring\w*|pakkeleg)(?![\p{L}\d_])/iu;
const DAY_OR_SLASH_DATE_LEAD_RE = /^(?:mandag|tirsdag|onsdag|torsdag|fredag|lørdag|søndag|\d{1,2}[/.]\d{1,2})(?![\p{L}\d_])/iu;
const SENTENCE_ABBR_MASK_RE = /(?<![\p{L}\d_])(d|kl|su|s|nr|kr|ca|evt|pga|fx|tlf|bl\.a|f\.eks)\.(?=\s|$)/giu;
const ORDINAL_MONTH_MASK_RE = /(?<![\p{L}\d_])(\d{1,2})\.(?=\s+(?:jan|feb|mar|apr|maj|jun|jul|aug|sep|okt|nov|dec|klasse|årgang))/giu;
const CLAUSE_SPLIT_RE = /\s+(?=men\s+(?:ingen\s+idræt|ingen\s+svømning|aflyst|lukket)(?![\p{L}\d_])|tider\s+for\s+afhentning\w*)/iu;
const FOLLOW_UP_LEAD_RE = /^(?:indbetales|betales|sidste\s+frist(?:\s+er)?|frist(?:\s+er)?|deadline(?:\s+er)?|afleveres|bookes)(?![\p{L}\d_])/iu;
const FOLLOW_UP_PAY_RE = /^(?:pengene\s+går\s+til(?![\p{L}\d_])|(?:beløb(?:et)?|pris|betaling)\s*:|(?:mobilepay|overfør\w*|indbetal\w*|betales)(?![\p{L}\d_])|(?:du|i|man)\s+kan\s+overfør\w*(?![\p{L}\d_])|(?:beløb(?:et)?|pengene|bidrag(?:et)?)\s+(?:kan\s+)?(?:overfør|indbetal|betal)\w*(?![\p{L}\d_])|betaling\w*\s+(?:kan\s+)?(?:ske|foregår)(?![\p{L}\d_])|\d+\s*(?:kr\.?|dkk|,-)\s+(?:overfør|indbetal|betal)\w*(?![\p{L}\d_])|(?:overfør|indbetal|betal|send)\w*\s+(?:(?:gerne|venligst)\s+)?(?:\d|senest|inden|via|på|til)(?![\p{L}\d_])|(?:beløb(?:et)?\s+er\s+\d|via\s+mobilepay|(?:mobilepay|box|boks)(?:\s*(?:er|[:#-]))?\s*\d{4})(?![\p{L}\d_]))/iu;
export const PAY_TOPIC_CONTEXT_RE = /(?<![\p{L}\d_])(?:klassekasse\w*|klassegave\w*|betaling\w*|lejrskole\w*|mobilepay|samler\s+ind|indsamling\w*|julekurv\w*|fælles\s*(?:jule|afskeds)?gave\w*|julegave\w*|afskedsgave\w*)(?![\p{L}\d_])/iu;
const PACK_STOP_RE = /(?<![\p{L}\d_])(?:mobilepay|betal\w*|indbetal\w*|overfør\w*|klassekasse\w*|tilmelding|aflyst|lukket)(?![\p{L}\d_])|\d+\s*(?:,-|kr\.?|dkk)(?![\p{L}\d_])/iu;
const FOLLOW_UP_NEG_BRING_RE = /(?<![\p{L}\d_])skal\s+(?:alligevel\s+|dog\s+|heller\s+)?ikke(?![\p{L}\d_]).*(?<![\p{L}\d_])medbring/iu;
const FOLLOW_UP_CANCEL_RE = /(?<![\p{L}\d_])(?:ingen\s+(?:idræt|svømning|gymnastik)|aflyst|lukket)(?![\p{L}\d_])/iu;
function blankClockTimesForDateScan(line) {
    const blank = (m) => " ".repeat(m.length);
    return maskProseClockTimes(line)
        .replace(KL_OR_FRA_TIME_RE, blank)
        .replace(BARE_DOT_TIME_RANGE_SCAN_RE, (m, ...a) => {
        const at = (k) => String(a[k] ?? "");
        const [off, s] = [Number(a[5] ?? 0), at(6)];
        const ok = isPlausibleDotTimeRange(at(0), at(1), at(3), at(4), s.slice(Math.max(0, off - 12), off), s.slice(off + m.length, off + m.length + 6));
        return ok ? blank(m) : m;
    })
        .replace(BARE_COLON_TIME_RANGE_RE, blank);
}
const lastClause = (s) => s.replace(/.*[.!?;|]/, "").replaceAll("\uE000", ".");
const unmask = (s) => s.replaceAll("\uE000", ".");
const PHONE_TGT_RE = /^\s*(?:til|på)\s+(?:tlf\.?|telefon|sms|mobil)(?![\p{L}\d_])/iu;
const SKIP_DATE_LINE_RE = /^(?:afsendt|publiceret)\s*:/i;
/** Collects distinct explicit non-deadline event ISO dates from a flyer/slip. */
export function extractNonDeadlineEventDates(text, todayIso) {
    const seen = [];
    let prevPending = false;
    for (const rawLine of text.split(/\r?\n/)) {
        const trimmed = rawLine.trim();
        if (!trimmed ||
            SKIP_DATE_LINE_RE.test(trimmed) ||
            AULA_POST_META_LINE_RE.test(trimmed)) {
            prevPending = false;
            continue;
        }
        const masked = blankClockTimesForDateScan(trimmed)
            .replace(SU_DOTS_MASK_RE, (m) => m.replace(/\./g, "\uE000").replace(/\s+/g, ""))
            .replace(MASKED_DOT_ABBR_RE, "$1\uE000")
            .replace(/(?<=\d)\.(?=\s|$)/g, "\uE000");
        let [lastBoundary, lineDates] = [0, 0];
        EXPLICIT_DATE_TOKEN_RE.lastIndex = 0;
        for (const m of masked.matchAll(EXPLICIT_DATE_TOKEN_RE)) {
            const full = m[0] ?? "";
            const token = unmask(m[1] ?? full).trim();
            const idx = m.index ?? 0;
            const t0 = idx + (/^\D/.test(full) ? 1 : 0);
            const before = unmask(masked.slice(Math.max(0, t0 - 20), t0));
            const after = unmask(masked.slice(idx + full.length));
            if (/^\d{1,2}\/\d{1,2}$/.test(token) && isNonDateSlashUnitAfter(after))
                continue;
            if (/^\d{1,2}\.\d{1,2}/.test(token) && isNonDateDotPrefixBefore(before))
                continue;
            const iso = parseDanishDate(token, todayIso);
            if (!iso)
                continue;
            const slice = masked.slice(lastBoundary, idx);
            const dl = DEADLINE_LEAD_RE.test(lastClause(slice)) ||
                (lineDates === 0 && !/[.!?;|]/.test(slice) && prevPending) ||
                PHONE_TGT_RE.test(after);
            lineDates += 1;
            lastBoundary = idx + full.length;
            if (!dl && !seen.includes(iso))
                seen.push(iso);
        }
        prevPending =
            lineDates === 0 &&
                DEADLINE_LEAD_RE.test(lastClause(masked.slice(lastBoundary))) &&
                !/[.!?]$/.test(trimmed);
    }
    return seen;
}
/** Returns true when a photo slip is a single cohesive invitation/poster (<= 1 event date, no klassekasse or payment+pack split). */
export function isSingleCohesiveInvitationFlyer(text, todayIso = "2026-11-29") {
    if (!INVITATION_FLYER_CUE_RE.test(text) || KLASSEKASSE_OR_MP_RE.test(text))
        return false;
    if (PAYMENT_FLYER_CUE_RE.test(text) && SECONDARY_PACK_CUE_RE.test(text))
        return false;
    return extractNonDeadlineEventDates(text, todayIso).length <= 1;
}
function hasCompatiblePayTopic(topic, next) {
    if (!PAY_TOPIC_CONTEXT_RE.test(topic) || isProceedsToClassFundOnly(topic))
        return false;
    const [b1, b2] = [extractMobilePayBox(topic), extractMobilePayBox(next)];
    return !b1 || !b2 || b1 === b2;
}
/** True when a payment follow-up belongs with the preceding collection/payment topic without conflicting targets. */
export function isPaymentTopicFollowUp(topicText, followUpText) {
    const [topic, next] = [topicText.trim(), followUpText.trim()];
    if (!topic || !next || !hasCompatiblePayTopic(topic, next))
        return false;
    if (extractMobilePayBox(topic) && /\d+\s*(?:kr\.?|dkk|,-)/i.test(topic))
        return false;
    if (FOLLOW_UP_PAY_RE.test(next))
        return true;
    return (!/[.!?]$/.test(topic) &&
        topic.length <= 60 &&
        PAY_TOPIC_CONTEXT_RE.test(next) &&
        PACK_STOP_RE.test(next));
}
/** Merges adjacent prose sentences when a collection/payment topic is immediately followed by its payment details. */
export function mergeProsePaymentSentences(sentences) {
    const out = [];
    for (const s of sentences) {
        const prev = out[out.length - 1];
        if (prev && isPaymentTopicFollowUp(prev, s))
            out[out.length - 1] = `${prev} ${s}`;
        else
            out.push(s);
    }
    return out;
}
/** Folds bare packing-list colon headers into their following bullet items to prevent bare colon-header FPs. */
export function foldPackingColonHeaderLines(lines, todayIso = "2026-11-29") {
    const out = [];
    const isStop = (s) => [CAP_WDAY_RE, HARD_DEADLINE_RE, PACK_STOP_RE].some((r) => r.test(s)) ||
        extractExplicitDates(s, todayIso).length > 0;
    const skipNxt = (n) => isProseBreakOrHeader(n) || isStop(n) || isBioExcursionText(n);
    const bullet = (idx) => BULLET_RE.exec((lines[idx] ?? "").trim())?.[1]?.trim();
    for (let i = 0; i < lines.length; i += 1) {
        const line = (lines[i] ?? "").trim();
        if (!line || !PACKING_COLON_HEADER_RE.test(line)) {
            if (line)
                out.push(line);
            continue;
        }
        let b = bullet(i + 1);
        if (b) {
            const dated = isStop(b);
            const items = [];
            while (b && isStop(b) === dated) {
                items.push(b);
                i += 1;
                b = bullet(i + 1);
            }
            if (dated)
                for (const it of items)
                    out.push(`${line} ${it}`);
            else
                out.push(`${line} ${items.map((s, k) => (k + 1 < items.length ? s.replace(/[.,;]+$/, "") : s)).join(", ")}`);
            continue;
        }
        const nxt = (lines[i + 1] ?? "").trim();
        if (!nxt || nxt.length > 70 || skipNxt(nxt))
            continue;
        out.push(`${line} ${nxt}`);
        i += 1;
    }
    return out;
}
const DATE_OR_KL_RE = /(?:\d{1,2}[/.]\d{1,2}|(?<![\p{L}\d_])kl\.?\s*\d)/iu;
const LEAD_BULLET_RE = /^\s*[-–•*]\s+/;
const TIME_LINE_RE = /^\d{1,2}[:.]\d{2}\s*[-–]\s*\d{1,2}[:.]\d{2}$/;
/** Coalesces trailing sign-offs, slot lists, packing bullets, payment topics, and excursion times onto parents. */
export function coalesceParagraphs(rawParas, isPhoto) {
    const paras = [];
    const at = (k) => rawParas[k] ?? "";
    const takeWhile = (start, pred) => {
        const res = [];
        while (start + res.length < rawParas.length && pred(at(start + res.length)))
            res.push(at(start + res.length));
        return res;
    };
    const slotOk = (s) => s.length < 90 && DAY_OR_SLASH_DATE_LEAD_RE.test(s);
    for (let i = 0; i < rawParas.length; i += 1) {
        const cur = at(i);
        const prev = paras[paras.length - 1];
        const lastSign = i + 1 === rawParas.length && prev && cur.length < 100;
        if (lastSign && SIGN_OFF_PARA_RE.test(cur) && !DATE_OR_KL_RE.test(cur)) {
            paras[paras.length - 1] = `${prev}\n${cur}`;
            continue;
        }
        if (PACKING_COLON_HEADER_RE.test(cur.trim()) &&
            LEAD_BULLET_RE.test(at(i + 1))) {
            const bs = takeWhile(i + 1, (s) => LEAD_BULLET_RE.test(s));
            paras.push(`${cur.trim()}\n${bs.join("\n")}`);
            i += bs.length;
            continue;
        }
        const slots = !isPhoto && /:\s*$/.test(cur) ? takeWhile(i + 1, slotOk) : [];
        if (slots.length > 0) {
            paras.push(`${cur} ${slots.join(" · ")}`);
            i += slots.length;
            continue;
        }
        const nxt = at(i + 1);
        if (!isPhoto &&
            TIME_LINE_RE.test(nxt) &&
            isBioExcursionText(`${cur} ${nxt}`)) {
            paras.push(`${cur} ${nxt}`);
            i += 1;
            continue;
        }
        const tail = prev?.split(/(?<=[.!?])\s+|\r?\n/).at(-1) ?? "";
        const lead = cur.split(/\r?\n/)[0]?.trim() ?? "";
        if (prev && isPaymentTopicFollowUp(tail, lead))
            paras[paras.length - 1] = `${prev}\n${cur}`;
        else
            paras.push(cur);
    }
    return paras;
}
/** Splits prose into Danish sentences while joining soft line wraps and preserving abbreviations like d., kl., s.u., kr. */
export function splitSentencesPreservingDanish(text) {
    const p = "\uE000";
    const masked = joinSoftProseLineWraps(text)
        .replace(SU_DOTS_MASK_RE, (m) => m.replace(/\./g, p).replace(/\s+/g, ""))
        .replace(SENTENCE_ABBR_MASK_RE, `$1${p}`)
        .replace(ORDINAL_MONTH_MASK_RE, `$1${p}`);
    return masked
        .split(/(?<=[.!?])\s+(?=[A-ZÆØÅ0-9\p{Extended_Pictographic}])|\n+/u)
        .flatMap((s) => s.split(CLAUSE_SPLIT_RE))
        .map((s) => unmask(s).trim())
        .filter(Boolean);
}
const SHORT_BRING_RE = /^(?:husk\s+(?!at\s+(?:betale|tilmelde|melde|svare))|medbring)/i;
/** Returns true when a photo line is a direct follow-up (deadline, purpose, negated packing, payment detail, or short bring item). */
export function isPhotoBlockFollowUp(cleanLine, curJoined, curEventDates, lineEventDates) {
    if (lineEventDates.length > 0)
        return false;
    if (FOLLOW_UP_LEAD_RE.test(cleanLine) ||
        (FOLLOW_UP_PAY_RE.test(cleanLine) &&
            hasCompatiblePayTopic(curJoined, cleanLine)) ||
        (FOLLOW_UP_NEG_BRING_RE.test(cleanLine) &&
            FOLLOW_UP_CANCEL_RE.test(curJoined))) {
        return true;
    }
    const tail = curJoined.split(/\r?\n/).at(-1) ?? curJoined;
    if (COHESIVE_PAY_CUR_RE.test(tail) || /ønsker\s+man|pakkeleg/i.test(tail))
        return false;
    return (curEventDates.length > 0 &&
        cleanLine.length <= 55 &&
        SHORT_BRING_RE.test(cleanLine));
}
const COHESIVE_BRING_SPLIT_RE = /^(?:ønsker\s+man|hvis\s+man|medbring|alle\s+(?:bedes|skal)\s+medbring|husk\s+(?:at\s+)?medbring)/i;
const COHESIVE_PAY_CUR_RE = /(?<![\p{L}\d_])(?:mobilepay|indbetal\w*|betal(?:es)?)(?![\p{L}\d_])|\d+\s*(?:kr\.?|,-|dkk)/iu;
/** Returns true when a payment block should split before a secondary bring/pack or event line. */
export function isPaymentPackSplitLine(cleanLine, current, hasPhotoEventCue) {
    return (current.length > 0 &&
        current.some((c) => COHESIVE_PAY_CUR_RE.test(c)) &&
        (hasPhotoEventCue || COHESIVE_BRING_SPLIT_RE.test(cleanLine)));
}
/** Preserves an explicit `D/M` deadline hint in `rsvp_or_pay` when `quote` truncation cuts past an explicit deadline date. */
export function withTruncatedDeadlineHint(rsvpOrPay, quote, deadlineIso, anchorToday) {
    if (!deadlineIso || !quote.endsWith("…"))
        return rsvpOrPay;
    if (extractExplicitDates(quote, anchorToday).includes(deadlineIso))
        return rsvpOrPay;
    const p = parseIsoParts(deadlineIso);
    if (!p)
        return rsvpOrPay;
    const hint = `frist ${p.day}/${p.month}`;
    return rsvpOrPay ? `${rsvpOrPay} · ${hint}` : hint;
}
