import type { BenchmarkCase, ExpectedActionSpec } from "./types.ts";

const exp = (
  type: ExpectedActionSpec["type"],
  keywords: string[],
  opts: Omit<ExpectedActionSpec, "type" | "keywords"> = {},
): ExpectedActionSpec => ({ type, keywords, ...opts });

const msg = (
  id: string,
  description: string,
  input: string,
  expected: ExpectedActionSpec[],
  extra: Partial<BenchmarkCase> = {},
): BenchmarkCase => ({
  id,
  category: "aula_message",
  platform: "Aula",
  description,
  today: "2026-11-30",
  source: "post",
  input,
  expected,
  ...extra,
});

const ocr = (
  id: string,
  description: string,
  input: string,
  expected: ExpectedActionSpec[],
  extra: Partial<BenchmarkCase> = {},
): BenchmarkCase => ({
  id,
  category: "ocr_slip",
  platform: "OCR",
  description,
  today: "2026-11-30",
  source: "photo",
  input,
  expected,
  ...extra,
});

const adv = (
  id: string,
  source: BenchmarkCase["source"],
  description: string,
  input: string,
  expected: ExpectedActionSpec[],
  extra: Partial<BenchmarkCase> = {},
): BenchmarkCase => ({
  id,
  category: "adversarial_noise",
  platform: source === "photo" ? "OCR" : "Aula",
  description,
  today: "2026-11-30",
  source,
  input,
  expected,
  ...extra,
});

export const EXTENDED_MESSAGES_OCR_CORPUS: BenchmarkCase[] = [
  msg(
    "msg-11",
    "Explicit parent samtykke thread yields 1 svarfrist while ignoring policy prose",
    [
      "Samtykke",
      "",
      "Kære forældre",
      "Sundhedsplejen i Nordborg Kommune har ændret praksis i forhold til at indhente samtykke til de generelle tilbud.",
      "",
      "Fremadrettet indhenter vi samtykke via forældreportalen.",
      "Vi vil bede dig om at registrere dit samtykke hurtigst mulig.",
      "",
      "Det generelle samtykke skal gives af én forælder pr. barn.",
    ].join("\n"),
    [exp("svarfrist", ["samtykke"])],
    { child: "Emil", publishedDateIso: "2026-11-29", subjectHint: "Samtykke" },
  ),
  msg(
    "msg-12",
    "Explicit photo consent + signed consent form deadline",
    "Husk at godkende fotosamtykke på Aula senest torsdag d. 3/12.\n\nI bedes udfylde og underskrive samtykkeerklæringen til svømmehallen senest mandag d. 7/12.",
    [
      exp("svarfrist", ["fotosamtykke"], { deadline: "2026-12-03" }),
      exp("svarfrist", ["samtykkeerklæringen"], { deadline: "2026-12-07" }),
    ],
    { child: "Freja" },
  ),
  msg(
    "msg-13",
    "Grouped cabin-fee payment callout with MobilePay Box and deadline",
    "Deltagerbetaling\nDeltagerbetaling til hytteleje er 220 kr. til MobilePay Box 5810KL senest fredag d. 4/12.",
    [
      exp("betaling", ["hytteleje"], {
        deadline: "2026-12-04",
        amountDkk: 220,
        mobilePayBox: "5810KL",
      }),
    ],
    { child: "Noah", normalizeOcr: true },
  ),
  msg(
    "msg-14",
    "Daycare Bedsteforældredag RSVP ('giver besked til stuen') with subjectHint",
    "For at vi kan forberede os bedst muligt, vil vi sætte stor pris på, at I giver besked til stuen, hvis og hvor mange bedsteforældre der kommer på besøg hos jeres barn.",
    [exp("svarfrist", ["bedsteforældredag"])],
    {
      child: "Alma",
      publishedDateIso: "2026-11-30",
      subjectHint: "Bedsteforældredag",
    },
  ),
  msg(
    "msg-15",
    "Daycare early SFO closing dedupes echo pickup reminder into 1 aendring",
    "Bemærk at SFO lukker allerede kl. 15:00 fredag d. 4/12 pga. personalemøde.\nAlle børn bedes hentet senest kl. 15:00.",
    [exp("aendring", ["15:00"], { date: "2026-12-04" })],
    { child: "Sofia", publishedDateIso: "2026-11-30" },
  ),
  msg(
    "msg-16",
    "Church concert is tur while in-school christmas porridge in canteen is husk",
    "Tirsdag d. 8/12 holder klassen vinterkoncert i Rødkær Kirke kl. 16:30-18:00.\n\nVi inviterer til fælles julegrød fredag d. 11/12 kl. 16:00-18:30 i kantinen - medbring skål og ske.",
    [
      exp("tur", ["kirke"], { date: "2026-12-08" }),
      exp("husk", ["julegrød"], { date: "2026-12-11" }),
    ],
    { child: "Lukas" },
  ),
  msg(
    "msg-17",
    "Udskoling EasyIQ 0128 message: dated written assignment vs routine reading",
    "7.B Dansk: Månedsopgave om kortfilm afleveres senest onsdag d. 9/12 kl. 14:00.\nHusk løbende læsning i læsebogen s. 40-46 hele ugen.",
    [exp("svarfrist", ["månedsopgave"], { deadline: "2026-12-09" })],
    { child: "Maja" },
  ),
  msg(
    "msg-18",
    "Post with bare Emne header stripped + daycare farm excursion kept",
    "Opslag fra Bente - 30/11 kl. 09:10\nEmne: Tur på torsdag samt månedlig legetøjsdag\nTorsdag d. 3/12 kører stuen ud til Besøgsgården Lyngby kl. 09:15-13:00.",
    [exp("tur", ["besøgsgården"], { date: "2026-12-03" })],
    { child: "Oliver", publishedDateIso: "2026-11-30" },
  ),
  ocr(
    "ocr-11",
    "Crumpled OCR flyer with mid-line Danish æ/ø/å kerning repair",
    "Fredag d. 4/12 skal B ørnene i 1.A på tur til K økkenets bageri kl. 09:00, husk madpakke. I øvrigt god weekend.",
    [exp("tur", ["børnene", "køkkenets"], { date: "2026-12-04" })],
    { child: "Emil" },
  ),
  ocr(
    "ocr-12",
    "Crumpled birthday OCR: 11 AR -> 11 ÅR, Äparken -> Åparken, O/l clock/date repair, gift cap ignored",
    "INVITATION - 11 AR\nKære Freja\nLørdag d. l2/l2 kl. l3:OO-l6:OO\nAdresse: Äparken 9\nGaveønske: maks 50 kr.\nSU på 30405060 senest d. 7/12\nHilsen Oskar",
    [
      exp("foedselsdag", ["åparken"], {
        date: "2026-12-12",
        deadline: "2026-12-07",
        rsvpPhone: "30405060",
      }),
    ],
    { child: "Freja" },
  ),
  ocr(
    "ocr-13",
    "Cohesive garden birthday ('havefest') flyer strips max gift budget from betaling",
    [
      "Indbydelse til Claras 8-års havefest",
      "",
      "Lørdag d. 5/12 kl. 13:00-16:00 hjemme i haven. Maks. gavebeløb 30 kr.",
      "",
      "Svar på SMS 40506070 senest onsdag d. 2/12.",
    ].join("\n"),
    [
      exp("foedselsdag", ["8 års fødselsdag"], {
        date: "2026-12-05",
        deadline: "2026-12-02",
        rsvpPhone: "40506070",
      }),
    ],
    { child: "Ida" },
  ),
  ocr(
    "ocr-14",
    "Line-wrap hyphenation + pipe artifacts + O/l digit OCR birthday slip",
    "| Invitation til fødsels-\ndag |\nKære Noah\nSøndag d. l3/l2 kl. l4:OO-l7:OO\nSolsikkevej 14\nSU på 87654321 senest d. 8/12\nHilsen Villads",
    [
      exp("foedselsdag", ["villads"], {
        date: "2026-12-13",
        deadline: "2026-12-08",
        rsvpPhone: "87654321",
      }),
    ],
    { child: "Noah" },
  ),
  ocr(
    "ocr-15",
    "Crumpled school camp flyer merges permission deadline onto tur while grouping MobilePay payment",
    "LEJRSKOLE TIL SØLEJR HYTTEN\nOnsdag d. 9/12 kl. 08:30\n\nBetaling til lejrskole: 180 kr. på MobilePay 6543GH senest fredag d. 4/12.\n\nTilladelses-\nseddel afleveres senest torsdag d. 3/12.",
    [
      exp("tur", ["sølejr"], { date: "2026-12-09", deadline: "2026-12-03" }),
      exp("betaling", ["180"], {
        deadline: "2026-12-04",
        amountDkk: 180,
        mobilePayBox: "6543GH",
      }),
    ],
    { child: "Alma" },
  ),
  ocr(
    "ocr-16",
    "Crumpled parent event invitation OCR with hyphenation and O/l time repair",
    "Velkommen til jule-\nhygge i 0.A\nFredag d. ll/l2 kl. l4:3O-l6:3O i aulaen\nMedbring saks og lim.",
    [exp("husk", ["julehygge"], { date: "2026-12-11" })],
    { child: "Clara" },
  ),
  adv(
    "adv-11",
    "post",
    "Daycare inverted V2 named-subject past-perfect excursion recap (zero actions)",
    "I dag har Mette og Sofie K været på tur med Lukas, Alma og Noah til biblioteket, hvor børnene hørte historier.",
    [],
    { publishedDateIso: "2026-11-30" },
  ),
  adv(
    "adv-12",
    "post",
    "Daycare impersonal 'tur til at' turn-taking recaps and plans (zero actions)",
    "Denne uge har det været rød stues tur til at stå for juleværksteder.\n\nNæste uge er det blå stues tur til at bage boller til samling.",
    [],
    { publishedDateIso: "2026-11-30" },
  ),
  adv(
    "adv-13",
    "prose",
    "Passive / informational samtykke policy and guide prose (zero actions)",
    "Tak for jeres samtykke.\nSundhedsplejen har ændret praksis i forhold til at indhente samtykke.\nDet generelle samtykke skal gives af én forælder pr. barn.\nGuide til forældre der skal give generelt samtykke på portalen.",
    [],
    { publishedDateIso: "2026-11-29" },
  ),
  adv(
    "adv-14",
    "photo",
    "Crumpled OCR support-contact boilerplate portal guide (zero actions)",
    [
      "Samtykke",
      "Guide til forældre der skal give generelt samtykke på",
      "ForaeldrePortalen",
      "Information til foreeldre",
      "Sporgeskemaundersegelse om dit bans trivsel og sundhed",
      "Support",
      "Har du sporgsmäl, er du velkommen til at kontakte os",
      "enten skriftiot p mad eller pr. telefon",
      "Skolegade 1, 6200 Nordby",
      "Tlf. 11223344",
    ].join("\n"),
    [],
  ),
  adv(
    "adv-15",
    "prose",
    "Standing daycare/SFO wardrobe, naming, lactose milk, and illness rules (zero actions)",
    "Husk altid at mærke tøjet med navn.\nDer skal altid ligge skiftetøj og indesko i garderoben.\nVed laktoseintolerans stilles medbragt specialmælk fortsat i stuens køleskab.\nGiv besked til vuggestuen ved fravær eller ferie.",
    [],
  ),
  adv(
    "adv-16",
    "post",
    "Adversarial contrast: daycare past recap + 1/2 ml volume trap + real samtykke deadline",
    "I dag har Freja, Emil og Noah været på tur i skoven. Til julebagning brugte vi 1/2 ml vanilje.\n\nHusk at godkende fotosamtykke på Aula senest torsdag d. 3/12.",
    [exp("svarfrist", ["fotosamtykke"], { deadline: "2026-12-03" })],
    { child: "Freja", publishedDateIso: "2026-11-30" },
  ),
];
