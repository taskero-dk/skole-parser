import { UB_END, UB_START, ubRegExp, wordWrap } from "./unicode-boundary.ts";

const PREPOSITIONAL_VENUE_RE = wordWrap(
  "(?:[Ii]|[Pp]å)\\s+(?:klassen|skolegården|aulaen|gymnastiksalen|svømmehallen|biblioteket|børnehaven|vuggestuen|SFO'?en|hallen|kantinen|bevægelsesrummet|musiklokalet|billedkunstlokalet|madkundskabslokalet|multihallen|multisalen|fællesrummet)",
);
const LABELED_PLACE_RE =
  /(?:^|\n)\s*(?:mødested|sted|adresse|lokation)\s*:\s*\r?\n?\s*([^\r\n]+)/i;
const STREET_ADDRESS_RE = ubRegExp(
  String.raw`${UB_START}([A-ZÆØÅ][a-zæøåA-ZÆØÅ.-]+(?:vej(?:en)?|gade(?:n)?|all[eé](?:en)?|vænge(?:t)?|toft(?:en)?|bakke(?:n)?|park(?:en)?|plads(?:en)?|torv(?:et)?|stræde(?:t)?|sti(?:en)?|boulevard(?:en)?)\s+\d{1,3}[a-zA-Z]?(?:\s*,?\s*(?:\d{4}\s+[A-ZÆØÅa-zæøå-]+|\d+\.?\s*(?:tv|th|mf|sal)\.?))?)${UB_END}`,
  "",
);
const VENUE_PREFIX_STOP_RE =
  /^(?:husk|vi|alle|kære|efter|inden|før|under|på|i|til|fra|med|ved|se|giv|kom|find|skriv|ring|afhent|afhentning|fastelavn|julehygge|juleklip|julefrokost|luciaoptog|skolefest|klassefest|sommerfest|forældrekaffe|forældrefest|bedsteforældredag|mandag|tirsdag|onsdag|torsdag|fredag|lørdag|søndag|uge)$/i;
const VENUE_ROOM_RE = ubRegExp(
  String.raw`${UB_START}((?:[A-ZÆØÅ][a-zæøå]+stuen)|(?:[A-ZÆØÅ][a-zæøåA-ZÆØÅ-]+[ \t]+)?(?:Skole|SFO(?:'?en)?|Klub|Fritidsordning|Børnehave|Vuggestue\w*|Gymnastiksal\w*|Svømmehal\w*|Bibliotek\w*|Fællesrum\w*|Bevægelsesrum\w*|Musiklokale\w*|Billedkunst(?:lokale\w*)?|Madkundskab(?:slokale\w*)?|Idrætshal\w*|Multisal\w*|Kantine\w*|Skolegård\w*|Aula(?:en)?|Hallen))(?![\wæøåÆØÅ-])`,
  "",
);
const BARE_DOT_TIME_RANGE_SCAN_RE =
  /(?<![\d.])(2[0-3]|[01]?\d)\.(\d{2})(\s*(?:[-–—]|til)\s*)(2[0-3]|[01]?\d)\.(\d{2})(?![\d./])/gi;
const SFO_WORD_RE = ubRegExp(`${UB_START}sfo('?en)?${UB_END}`, "gi");
const CAPS_WORD_RE = ubRegExp(`${UB_START}([A-ZÆØÅ]{4,})${UB_END}`, "g");
const LABELED_PLACE_NOISE_RE = ubRegExp(
  String.raw`^(?:su|svar\s+udbedes|dato|tid|pris|mobilepay)${UB_END}`,
  "i",
);
const PREP_REASON_BEFORE_RE = wordWrap("grundet|pga\\.?|aflyst\\s+pga\\.?");
const LUKKET_AFTER_RE = ubRegExp(
  String.raw`^\s+(?:er\s+)?lukket${UB_END}`,
  "i",
);
const TIME_EXPR_RES = [
  ubRegExp(
    String.raw`${UB_START}kl\.?\s*\d{1,2}[:.]\d{2}(?:\s*(?:[-–—]|til)\s*(?:kl\.?\s*)?\d{1,2}[:.]\d{2})?|${UB_START}kl\.?\s*\d{1,2}\s*[-–—]\s*\d{1,2}${UB_END}`,
    "i",
  ),
  ubRegExp(
    String.raw`(?<![T\d])${UB_START}(?:2[0-3]|[01]?\d):\d{2}(?:\s*(?:[-–—]|til)\s*(?:kl\.?\s*)?(?:2[0-3]|[01]?\d):\d{2})?(?!:\d{2})${UB_END}`,
    "i",
  ),
];
const NON_TIME_PLACE_ARTIFACT_RE = ubRegExp(
  String.raw`${wordWrap("indbetal\\w*|betal\\w*|mobilepay|klassekasse|s\\.?u\\.?|svar\\s+udbedes|tilmelding|sidste\\s+frist|frist|deadline|senest|kr\\.?|dkk").source}|^(?:på\s+)?(?:mandag|tirsdag|onsdag|torsdag|fredag|lørdag|lordag|søndag|sondag|i\s+dag|i\s+morgen)\.?$`,
  "i",
);
const PROMPT_SCHEMA_ECHO_RE = ubRegExp(
  [
    String.raw`${UB_START}klokkeslæt\s+og\s+sted(?:\s*\/\s*adresse)?(?:\s+ordret(?:\s+eller\s+null)?)?${UB_END}`,
    String.raw`${UB_START}dato\s*\/\s*ugedag\s+ordret`,
    String.raw`${UB_START}ordret\s+(?:eller\s+null|fra\s+(?:ocr-)?teksten)${UB_END}`,
    String.raw`${UB_START}kort\s+dansk\s+(?:handling|titel)${UB_END}`,
    String.raw`${UB_START}maks\.?\s*60\s+tegn${UB_END}`,
    String.raw`${UB_START}su-?nummer\s*,\s*beløb`,
    String.raw`${UB_START}beløb\s*,\s*mobilepay\s*\/\s*telefon`,
    String.raw`${UB_START}su-?frist\s+eller\s+link`,
    String.raw`${UB_START}omskriv\s+ikke${UB_END}`,
    String.raw`${UB_START}1-2\s+korte\s+sætninger\s+ordret`,
    String.raw`${UB_START}ordret\s+citat${UB_END}`,
    `${UB_START}yyyy-mm-dd${UB_END}`,
    String.raw`${UB_START}husk\s*\|\s*tur\s*\|\s*foedselsdag`,
    String.raw`${UB_START}skriv\s+al\s+synlig\s+dansk\s+tekst`,
  ].join("|"),
  "i",
);

/** Returns true when an LLM-emitted field echoes prompt schema placeholder instructions. */
export function isPromptSchemaEcho(text: string): boolean {
  return PROMPT_SCHEMA_ECHO_RE.test(text.trim());
}

/** Normalizes shout-case lines and standalone ALL-CAPS poster words (preserving SFO/SU). */
export function normalizePosterCase(text: string): string {
  const letters = text.match(/[A-Za-zÆØÅæøå]/g) ?? [];
  if (letters.length >= 10) {
    const upperCount = letters.filter((ch) => /[A-ZÆØÅ]/.test(ch)).length;
    if (upperCount / letters.length >= 0.75) {
      const lowered = text
        .toLowerCase()
        .replace(SFO_WORD_RE, (_, suffix) => `SFO${suffix ?? ""}`);
      return lowered.charAt(0).toUpperCase() + lowered.slice(1);
    }
  }
  const normalizedWords = text.replace(CAPS_WORD_RE, (word) =>
    /^SFO$/i.test(word) ? "SFO" : word.toLowerCase(),
  );
  return normalizedWords.charAt(0).toUpperCase() + normalizedWords.slice(1);
}

/** True when a line has >=4 letters and >=85% uppercase Danish characters. */
export function isAllCapsHeading(line: string): boolean {
  const letters = line.match(/[A-Za-zÆØÅæøå]/g) ?? [];
  if (letters.length < 4) return false;
  return (
    letters.filter((c) => /[A-ZÆØÅ]/.test(c)).length / letters.length >= 0.85
  );
}

function cleanPlaceText(raw: string): string {
  const trimmed = raw.replace(/\s+/g, " ").replace(/[.]+$/, "").trim();
  if (!trimmed) return "";
  if (PREPOSITIONAL_VENUE_RE.test(trimmed)) {
    const lower = trimmed
      .toLowerCase()
      .replace(SFO_WORD_RE, (_, suffix) => `SFO${suffix ?? ""}`);
    return lower.charAt(0).toUpperCase() + lower.slice(1);
  }
  return isAllCapsHeading(trimmed) ? normalizePosterCase(trimmed) : trimmed;
}

/** Extracts a labeled, street, prepositional, or named venue/room place from text. */
export function extractPlaceFromText(text: string): string | null {
  const labeled = LABELED_PLACE_RE.exec(text);
  if (labeled?.[1]) {
    const clean = cleanPlaceText(labeled[1]);
    if (clean && !LABELED_PLACE_NOISE_RE.test(clean)) return clean;
  }
  const street = STREET_ADDRESS_RE.exec(text);
  if (street?.[1]) return street[1].trim();
  const prep = PREPOSITIONAL_VENUE_RE.exec(text);
  if (prep?.[0]) {
    const idx = prep.index;
    const before = text.slice(Math.max(0, idx - 32), idx);
    if (!PREP_REASON_BEFORE_RE.test(before)) return cleanPlaceText(prep[0]);
  }
  for (const m of text.matchAll(ubRegExp(VENUE_ROOM_RE.source, "g"))) {
    const raw = (m[1] ?? "").trim();
    if (!raw) continue;
    const after = text.slice(
      (m.index ?? 0) + m[0].length,
      (m.index ?? 0) + m[0].length + 20,
    );
    if (/^kantine/i.test(raw) && LUKKET_AFTER_RE.test(after)) continue;
    const words = raw.split(/[ \t]+/);
    if (words.length === 2 && words[0] && VENUE_PREFIX_STOP_RE.test(words[0])) {
      return cleanPlaceText(words[1] ?? raw);
    }
    return cleanPlaceText(raw);
  }
  return null;
}

/** Finds a valid clock time or dot-separated time range using `isPlausibleDotTimeRange`. */
export function findTimeExpressionWithGuard(
  text: string,
  dotGuard: (
    h1: string,
    m1: string,
    h2: string,
    m2: string,
    before: string,
    after: string,
  ) => boolean,
): string | null {
  for (const re of TIME_EXPR_RES) {
    const m = re.exec(text);
    if (m?.[0]) return m[0].replace(/\s+/g, " ").trim();
  }
  BARE_DOT_TIME_RANGE_SCAN_RE.lastIndex = 0;
  for (const m of text.matchAll(BARE_DOT_TIME_RANGE_SCAN_RE)) {
    const idx = m.index ?? 0;
    const before = text.slice(Math.max(0, idx - 12), idx);
    const after = text.slice(idx + m[0].length, idx + m[0].length + 6);
    if (
      dotGuard(m[1] ?? "", m[2] ?? "", m[4] ?? "", m[5] ?? "", before, after)
    ) {
      return m[0].replace(/\s+/g, " ").trim();
    }
  }
  return null;
}

/** Drops LLM time_place values that are purely payment, deadline, RSVP, date, or prompt-echo phrases. */
export function sanitizeLlmTimePlaceWithGuard(
  raw: string | null,
  hasExplicitDate: boolean,
  timeFinder: (t: string) => string | null,
): string | null {
  if (!raw || isPromptSchemaEcho(raw)) return null;
  if (timeFinder(raw) || extractPlaceFromText(raw)) return raw;
  return hasExplicitDate || NON_TIME_PLACE_ARTIFACT_RE.test(raw.trim())
    ? null
    : raw;
}
