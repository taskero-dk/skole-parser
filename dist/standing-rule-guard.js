import { extractDanishPhone } from "./contact-extractors.js";
import { extractExplicitDates } from "./danish-date.js";
import { UB_END, UB_START, ubRegExp, ubWrap, wordWrap, } from "./unicode-boundary.js";
const COMPOUND_TUR_PREFIXES = [
    "cykel",
    "teater",
    "skov",
    "svømme",
    "bus",
    "tog",
    "gå",
    "løbe",
    "bio",
    "biograf",
    "zoo",
    "museums",
    "museum",
    "bondegårds",
    "strand",
    "skøjteløbs",
    "skøjte",
    "ski",
    "kælke",
    "kano",
    "lejr",
    "klasse",
    "udflugts",
    "hygge",
    "by",
    "heldags",
    "dags",
    "fakkel",
    "vinter",
    "sommer",
    "jule",
    "forårs",
    "efterårs",
    "bål",
    "vandre",
    "sejl",
    "fiske",
    "studie",
    "sfo-?",
].join("|");
export const COMPOUND_TUR_SOURCE = `${UB_START}(?:${COMPOUND_TUR_PREFIXES})-?tur(?:en|e|ne)?${UB_END}|${UB_START}[a-zæøå]{2,}-tur(?:en|e|ne)?${UB_END}`;
export const COMPOUND_TUR_RE = ubRegExp(COMPOUND_TUR_SOURCE, "i");
export const EARLY_DISMISSAL_SOURCE = [
    ubWrap("tidligt\\s+fri"),
    ubWrap("(?:får|har)\\s+(?:alle\\s+)?(?:eleverne|børnene|indskolingen|mellemtrinnet|udskolingen|klassen|\\d{1,2}\\.?(?:\\s*[-–]\\s*\\d{1,2}\\.?)?\\s*klasse|hele\\s+skolen)\\s+fri"),
    ubWrap("(?:får|har)\\s+fri\\s+(?:allerede\\s+)?(?:kl\\.?\\s*\\d{1,2}|resten\\s+af\\s+dagen|tidlig\\w*)"),
    ubWrap("(?:skoledagen|skolen|undervisningen|eleverne|børnene|vi)\\s+slutter\\s+(?:allerede\\s+)?kl\\.?\\s*\\d{1,2}"),
    ubWrap("slutter\\s+(?:skoledagen\\s+|dagen\\s+)?allerede\\s+kl\\.?\\s*\\d{1,2}"),
    ubWrap("lukker\\s+(?:tidligt|allerede\\s+kl\\.?\\s*\\d{1,2}|kl\\.?\\s*\\d{1,2}(?:[:.]\\d{2})?)"),
    ubWrap("kort\\s+skoledag"),
].join("|");
export const EARLY_DISMISSAL_RE = ubRegExp(EARLY_DISMISSAL_SOURCE, "i");
export const SCHOOL_CLOSURE_DAY_SOURCE = ubWrap("pædagogisk\\s+dag|skolefri(?:\\s+dag)?|lukkedag\\w*");
export const SCHOOL_CLOSURE_DAY_RE = ubRegExp(SCHOOL_CLOSURE_DAY_SOURCE, "i");
export const CAMP_RETURN_CUE_SOURCE = [
    ubWrap("hjemkomst\\w*|lejrtur\\w*"),
    `${UB_START}tilbage\\s+(?:på\\s+skolen|ved\\s+\\p{L}+|fra\\s+\\p{L}+)\\s+kl\\.?\\s*\\d`,
    `${UB_START}(?:bussen|toget|vi)\\s+er\\s+tilbage${UB_END}[^.!?\\n]{0,30}${UB_START}kl\\.?\\s*\\d`,
].join("|");
export const CAMP_RETURN_CUE_RE = ubRegExp(CAMP_RETURN_CUE_SOURCE, "i");
export const CLOSING_EVENT_SOURCE = ubWrap("juleafslutning\\w*|sommerafslutning\\w*|skoleafslutning\\w*|dimission\\w*");
export const CLOSING_EVENT_RE = ubRegExp(CLOSING_EVENT_SOURCE, "i");
export const PROSE_EVENT_CUE_SOURCE = [
    COMPOUND_TUR_SOURCE,
    EARLY_DISMISSAL_SOURCE,
    SCHOOL_CLOSURE_DAY_SOURCE,
    CAMP_RETURN_CUE_SOURCE,
    CLOSING_EVENT_SOURCE,
].join("|");
const PROSE_EVENT_CUE_RE = ubRegExp(PROSE_EVENT_CUE_SOURCE, "i");
const SINGLE_WEEKDAY_RE = wordWrap([
    "mandag",
    "tirsdag",
    "onsdag",
    "torsdag",
    "fredag",
    "lørdag",
    "lordag",
    "søndag",
    "sondag",
    "i\\s+morgen",
]);
const CONCRETE_PAY_RE = ubRegExp(String.raw `${UB_START}mobilepay${UB_END}|${UB_START}\d{1,5}(?:[,.]\d{2})?\s*(?:,-|kr\.?|dkk)(?=$|[^\p{L}\d_])`, "i");
const STANDING_POLICY_RES = [
    wordWrap([
        "altid",
        "dagligt",
        "til\\s+hverdag",
        "alle\\s+hverdage",
        "hver\\s+dag",
        "hver\\s+morgen",
    ]),
    wordWrap([
        "i\\s+(?:vinter|sommer)halvåret",
        "på\\s+skolefridage",
        "(?:før|inden|i)\\s+(?:skole)?ferier",
        "hver\\s+ferie",
    ]),
    wordWrap([
        "ligge[r]?\\s+(?:fast\\s+)?[^.!?\\n]{0,40}i\\s+garderoben",
        "hænge[r]?\\s+(?:fast\\s+)?på\\s+knagen",
        "(?:på|til)\\s+knagen(?:\\s+i\\s+garderoben)?",
        "opbevares\\s+i",
    ]),
    wordWrap([
        "(?:skrive?|sætte?)\\s+(?:tydeligt\\s+)?navn\\s+i",
        "navn\\s+i\\s+(?:alt|tøj|fodtøj|sko|madkasse|drikkedunk)",
    ]),
    wordWrap(["komme\\s*/\\s*gå(?:-?tider)?"]),
    wordWrap([
        "(?:er\\s+(?:naturligvis\\s+|desværre\\s+)?ikke|ikke)\\s+tilladt",
        "forbudt",
        "generelle\\s+retningslinjer",
        "retningslinjer\\s+for",
        "medmindre\\s+andet\\s+er\\s+aftalt",
    ]),
    ubRegExp(String.raw `${UB_START}slik${UB_END}[^.!?\n]{0,30}${UB_START}sodavand${UB_END}`, "i"),
    ubRegExp(String.raw `${UB_START}høretelefoner${UB_END}[^.!?\n]{0,35}${UB_START}(?:ikke\s+(?:medbring\w*|med)|hver\s+(?:dag|morgen))${UB_END}`, "i"),
    ubRegExp(String.raw `${UB_START}opladet\s+(?:computer|chromebook|ipad|tablet)${UB_END}[^.!?\n]{0,45}${UB_START}hver\s+(?:dag|morgen)${UB_END}`, "i"),
    wordWrap([
        "vil\\s+(?:I\\s+)?altid\\s+blive\\s+informeret",
        "ved\\s+ture\\s+ud\\s+af\\s+huset",
    ]),
    ubRegExp(String.raw `${UB_START}badning${UB_END}[^.!?\n]{0,35}${UB_START}efter\s+idræt${UB_END}`, "i"),
    ubRegExp([
        String.raw `${UB_START}(?:alle|vores|sfo(?:'?ens)?|skolens|børnehavens|klassens)\s+arrangementer${UB_END}[^.!?\n]{0,80}(?:${UB_START}(?:med\s+undtagelse\s+af|bortset\s+fra|uden\s+(?:søskende|forældre|børn)|(?:er\s+)?(?:kun\s+)?for\s+(?:børn\w*|elever\w*|forældre|familier?|voksne)|gælder)${UB_END})`,
        String.raw `${UB_START}ved\s+alle\s+arrangementer${UB_END}`,
        String.raw `${UB_START}(?:med\s+undtagelse\s+af|bortset\s+fra)\s+(?:forældrehygge\w*|julehygge\w*|sommerfest\w*|juleklip\w*|forældrekaffe\w*|bedsteforældredag\w*|trivselsarrangement\w*|fællesspisning\w*|forældremøde\w*)${UB_END}`,
    ].join("|"), "i"),
    ubRegExp([
        String.raw `${UB_START}tjek(?:ke)?\s+(?:(?:jeres|deres|dit)\s+)?(?:(?:barns|barnets|børns|børnenes)\s+)?(?:skiftetøjs)?(?:kurv\w*|kasse\w*|garderobe\w*|hylde\w*)${UB_END}`,
        String.raw `${UB_START}skiftetøj\s+i\s+(?:kurv\w*|kasse\w*|garderob\w*|hyld\w*)${UB_END}`,
    ].join("|"), "i"),
];
const UNANCHORED_UDGAR_RE = wordWrap(["udgår"]);
/** True when text anchors to an explicit date, single weekday, phone, MobilePay, or DKK amount. */
export function hasConcreteActionAnchor(text) {
    if (extractExplicitDates(text, "2026-11-30").length > 0)
        return true;
    if (SINGLE_WEEKDAY_RE.test(text))
        return true;
    if (CONCRETE_PAY_RE.test(text))
        return true;
    return extractDanishPhone(text) !== null;
}
/** Suppresses undated evergreen school/SFO standing rules without concrete date/weekday/payment anchors. */
export function isStandingPolicyRule(text) {
    const trimmed = text.trim();
    if (!trimmed)
        return false;
    if (hasConcreteActionAnchor(trimmed))
        return false;
    return STANDING_POLICY_RES.some((re) => re.test(trimmed));
}
/** True for Danish compound `-tur` excursion words (excluding false friends like kultur/natur/retur). */
export function hasCompoundTurExcursion(text) {
    return COMPOUND_TUR_RE.test(text);
}
/** True for early dismissal, altered school hours, pedagogical days, and closure days. */
export function isEarlyDismissalOrClosure(text) {
    return EARLY_DISMISSAL_RE.test(text) || SCHOOL_CLOSURE_DAY_RE.test(text);
}
/** True for undated cancellation phrases ("Klassetur udgår") lacking any concrete date, weekday, or payment anchor. */
export function isUnanchoredTripCancellation(text) {
    return UNANCHORED_UDGAR_RE.test(text) && !hasConcreteActionAnchor(text);
}
/** True for compound `-tur` words, early dismissals, pedagogical/closure days, camp returns, or closing events. */
export function hasProseEventOrClosureCue(text) {
    return PROSE_EVENT_CUE_RE.test(text);
}
