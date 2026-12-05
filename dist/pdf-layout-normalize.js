import { ACTION_CUE_RE, HARD_DEADLINE_RE } from "./action-cues.js";
import { AULA_POST_META_LINE_RE } from "./danish-date.js";
import { isAllCapsHeading } from "./ocr-clean.js";
import { isBioExcursionText } from "./skema-rules.js";
import { UB_END, ubRegExp } from "./unicode-boundary.js";
const MON = "jan(?:uar)?|feb(?:ruar)?|marts?|apr(?:il)?|maj|juni|jun|juli|jul|aug(?:ust)?|sep(?:tember)?|sept|okt(?:ober)?|nov(?:ember)?|dec(?:ember)?";
const WDAY = "mandag|tirsdag|onsdag|torsdag|fredag|lørdag|lordag|søndag|sondag";
const SLOT_P = String.raw `(?:kl\.?\s*)?\d{1,2}[:.]\d{2}\s*[-–]\s*\d{1,2}[:.]\d{2}`;
const SLOT_RE = new RegExp(`^${SLOT_P}`, "i");
const SLOT_TAIL_RE = new RegExp(`${SLOT_P}$`, "i");
const DAY_LEAD_RE = ubRegExp(`^(?:(?:${WDAY})${UB_END}|(?:d\\.?\\s*)?\\d{1,2}[/.]\\d{1,2}${UB_END})`, "i");
const COL_LEAD_RE = ubRegExp(`^(?:${SLOT_P}|${DAY_LEAD_RE.source.slice(1)})`, "i");
const SHORT_KEY_RE = /^[\p{L}\d\s./-]{1,28}:$/u;
const BARE_DATE_COL_RE = ubRegExp(String.raw `^(?:(?:${WDAY})(?:\s+(?:d\.?|den))?(?:\s+\d{1,2}[/.]\d{1,2}(?:[/.]\d{2,4})?)?|(?:d\.?\s*)?\d{1,2}[/.]\d{1,2}(?:[/.]\d{2,4})?|\d{1,2}\.?\s+(?:${MON})\.?)(?:\s+kl\.?\s*\d{1,2}(?:[:.]\d{2})?(?:\s*[-–]\s*\d{1,2}(?:[:.]\d{2})?)?)?\.?$`, "i");
const TABLE_HDR_RE = /^(?:dag|dato|tid(?:spunkt)?|uge|hvornår)\.?$/i;
function findSplits(line) {
    const ws0 = line.search(/\S/);
    if (ws0 < 0)
        return [];
    const out = [];
    for (const m of line.matchAll(/ {4,}/g)) {
        const g0 = m.index ?? -1;
        const g1 = g0 + m[0].length;
        if (g0 <= ws0 || g1 >= line.length)
            continue;
        const [l, r] = [line.slice(0, g0).trim(), line.slice(g1).trim()];
        if (!l || !r || SLOT_TAIL_RE.test(l))
            continue;
        if (SHORT_KEY_RE.test(l) && !/:\s*$/.test(r))
            continue;
        out.push([g0, g1, l, r, SLOT_RE.test(l) && !COL_LEAD_RE.test(r)]);
    }
    return out;
}
function scanBlock(lines, start, s0) {
    let [gL, gH, , , slotOnly] = s0;
    let [minR, maxR, twoCol, endIdx] = [gH, gH, slotOnly ? 0 : 1, start];
    const [left, right] = [[s0[2]], [s0[3]]];
    const fit = ([a, b]) => Math.max(gL, a) < Math.min(gH, b) &&
        Math.max(maxR, b) - Math.min(minR, b) <= 8;
    for (let j = start + 1; j < lines.length; j += 1) {
        const cur = lines[j] ?? "";
        if (!cur.trim()) {
            const nxt = lines.slice(j + 1).find((x) => x.trim());
            const leftDay = nxt &&
                findSplits(nxt).length === 0 &&
                DAY_LEAD_RE.test(nxt.trim()) &&
                nxt.trimEnd().length <= gH - 2 &&
                left.some((x) => DAY_LEAD_RE.test(x));
            if (!nxt || (!findSplits(nxt).some(fit) && !leftDay))
                break;
            if (left.at(-1) !== "")
                left.push("");
            if (right.at(-1) !== "")
                right.push("");
        }
        else {
            const s = findSplits(cur).find(fit);
            if (s) {
                gL = Math.max(gL, s[0]);
                gH = Math.min(gH, s[1]);
                minR = Math.min(minR, s[1]);
                maxR = Math.max(maxR, s[1]);
                if (!s[4])
                    twoCol += 1;
                left.push(s[2]);
                right.push(s[3]);
            }
            else {
                const ws = cur.search(/\S/);
                if (ws >= minR - 2 && minR >= 12)
                    right.push(cur.trim());
                else if (cur.trimEnd().length <= gH - 2 && ws < Math.max(4, minR - 8))
                    left.push(cur.trim());
                else
                    break;
            }
        }
        endIdx = j;
    }
    const l0 = left.filter(Boolean);
    const oneCol = !right.some((r) => DAY_LEAD_RE.test(r)) &&
        l0.slice(1).every((x) => BARE_DATE_COL_RE.test(x)) &&
        (BARE_DATE_COL_RE.test(l0[0] ?? "") || TABLE_HDR_RE.test(l0[0] ?? ""));
    return twoCol >= 2 && !oneCol ? { endIdx, left, right } : null;
}
/** De-interleaves contiguous >=2-line `pdftotext -layout` 2-column blocks. */
export function decolumnizePdfLayout(rawText, depth = 0) {
    if (!rawText || depth > 2)
        return rawText;
    const lines = rawText.replace(/\r\n?/g, "\n").split("\n");
    if (lines.length < 2)
        return rawText;
    const out = [];
    for (let i = 0; i < lines.length; i += 1) {
        const line = lines[i] ?? "";
        const blk = findSplits(line)
            .sort((a, b) => Number(a[4]) - Number(b[4]))
            .map((s) => scanBlock(lines, i, s))
            .find(Boolean);
        if (!blk) {
            out.push(line);
            continue;
        }
        const l = blk.left.join("\n").trim();
        const r = decolumnizePdfLayout(blk.right.join("\n").trim(), depth + 1);
        if (l)
            out.push(l);
        if (r)
            out.push(...(l ? ["", r] : [r]));
        i = blk.endIdx;
    }
    return out.join("\n");
}
const ABBR_END_RE = /(?:^|[^\p{L}])(?:s\.\s*u|d|kl|tlf|nr|ca|evt|pga|kr|stk|inkl|ekskl|jf|fx|bl\.a|f\.eks)\.$/iu;
export const BULLET_RE = /^[-–•*]\s+(.+)$/;
const PROSE_BREAK_RE = ubRegExp(String.raw `^(?:(?:sted|mødested|adresse|lokation|tid|tidspunkt|dato|frist|deadline|sidste\s+frist|emne|bemærk|obs|nb|vigtigt|fra|til|kommentar|svar|pris|beløb|pakkeliste|lektier|forløb|opgave|info(?:rmation)?|generelt\s+om\s+ugen|til\s+kalenderen|klassens\s+kalender)\s*:|(?:generelt\s+om\s+ugen|til\s+kalenderen|klassens\s+kalender|vigtig\s+information|ugeplan|ugebrev|menuplan|madplan|ugemenu)(?:\s+[^\n:]{0,30})?\s*:?$|${SLOT_P}(?:\s|$)|\[?\d{4}-\d{2}-\d{2}${UB_END}|-{3,}$)`, "iu");
export const CAP_WDAY_RE = /^(?:Mandag|Tirsdag|Onsdag|Torsdag|Fredag|Lørdag|Søndag)(?![\p{L}\d_])/u;
const WDAY_HDR_RE = ubRegExp(String.raw `^(?:(?:${WDAY})(?:\s+(?:d\.?|den)\s*(?:\d{1,2}[/.]\d{1,2}(?:[/.]\d{2,4})?|\d{1,2}\.?\s*(?:${MON})\.?))?|(?:d\.?\s*)?\d{1,2}[/.]\d{1,2}(?:[/.]\d{2,4})?(?:\s*:.*)?|\d{1,2}\.\s*(?:${MON})\.?|\d{4}-\d{2}-\d{2}(?:\s*[·:-].*)?)\s*:?$`, "i");
const DATE_LEAD_RE = ubRegExp(`(?:^|\\s)(?:d\\.?|den|på|til|fra|om|senest|inden|${WDAY})$`, "iu");
const OPEN_END_RE = ubRegExp(String.raw `(?:^|\s)(?:til|for|af|med|og|eller|i|på|hos|om|fra|ved|en|et|den|det|de|min|mit|mine|din|dit|jeres|vores|deres|at|som|der|hvis|når|senest|inden|efter|før|mellem|under|over|gennem|omkring|mod|skal|kan|vil|må|har|er|bliver|får|tag|tage|have|give|giv|meld|melde|skriv|skrive|ring|ringe|medbring|medbringe|pak|pakke|overfør|overføre|betal|betale|indbetal|indbetale|besøger|besøge|tager|kører|går|holder|samler|box|boks|mobilepay|sms|tlf|telefon|mobil|via|d\.?|kl\.?|nr\.?|ca\.?|evt\.?|pga\.?)$`, "i");
const SIGN_RE = /^(?:mange\s+hilsner|de\s+bedste\s+hilsner|(?:kærlig|venlig)\s+hilsen|hilsner|hilsen|mvh|kh|dbh)(?![\p{L}\d_])/iu;
const WDAY_COLON_RE = ubRegExp(`^(?:${WDAY})\\s*:`, "i");
const HARD_LINE_RES = [PROSE_BREAK_RE, AULA_POST_META_LINE_RE];
const NEXT_BREAK_RES = [...HARD_LINE_RES, BULLET_RE, /^[-–•*]+$/];
export const PACKING_COLON_HEADER_RE = ubRegExp(String.raw `^(?:(?:husk(?:\s+at)?|alle(?:\s+elever|\s+børn)?\s+(?:skal|bedes)(?:\s+at)?)\s+(?:at\s+)?(?:pakke|medbringe|have\s+med|tage\s+med)|pak(?:\s+(?:gerne\s+)?(?:i\s+(?:rygsækken|tasken|skoletasken|turrygsækken|turtasken)|med))?|pakkeliste|medbring(?:\s+gerne)?|skal\s+medbringes)\s*:\s*$`, "i");
export const isProseBreakOrHeader = (line) => HARD_LINE_RES.some((r) => r.test(line)) || WDAY_HDR_RE.test(line);
function keepBreak(prev, line) {
    if (HARD_LINE_RES.some((r) => r.test(prev)) ||
        NEXT_BREAK_RES.some((r) => r.test(line)) ||
        (/[.!?:]$/.test(prev) && !ABBR_END_RE.test(prev)) ||
        WDAY_HDR_RE.test(prev) ||
        isAllCapsHeading(line) ||
        (isAllCapsHeading(prev) && !isAllCapsHeading(line))) {
        return true;
    }
    if (OPEN_END_RE.test(prev))
        return false;
    if (CAP_WDAY_RE.test(line) ||
        (!DATE_LEAD_RE.test(prev) &&
            WDAY_HDR_RE.test(line) &&
            (!/^d\./.test(line) || /:$/.test(line)))) {
        return true;
    }
    return (/^[A-ZÆØÅ]/.test(line) &&
        ([ACTION_CUE_RE, SIGN_RE, HARD_DEADLINE_RE].some((r) => r.test(line)) ||
            isBioExcursionText(line) ||
            WDAY_COLON_RE.test(prev)));
}
/** Joins soft single-`\n` line wraps in non-photo prose while keeping headings, bullets, and banners split. */
export function joinSoftProseLineWraps(text) {
    const norm = text.replace(/\r\n?/g, "\n");
    if (!norm.includes("\n"))
        return norm;
    const out = [];
    let inPara = false;
    for (const raw of norm.split("\n")) {
        const line = raw.trim();
        if (!line) {
            out.push("");
            inPara = false;
        }
        else if (!inPara || keepBreak(out[out.length - 1] ?? "", line)) {
            out.push(line);
            inPara = true;
        }
        else
            out[out.length - 1] = `${out[out.length - 1]} ${line}`;
    }
    return out.join("\n");
}
