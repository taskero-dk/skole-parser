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

export const MESSAGES_OCR_CORPUS: BenchmarkCase[] = [
  msg(
    "msg-01",
    "Bus excursion to forest with packed lunch",
    "Hej alle forældre. Vi tager bussen til Bøgeskov onsdag d. 2/12 kl. 09:00-13:00. Husk madpakke og drikkedunk.",
    [
      exp("tur", ["bøgeskov"], { date: "2026-12-02" }),
      exp("husk", ["madpakke"], { date: "2026-12-02" }),
    ],
    { child: "Emil" },
  ),
  msg(
    "msg-02",
    "School-home conference booking deadline",
    "Kære forældre. Husk at booke tid til skole-hjem samtale senest tirsdag d. 1/12 kl. 18:00.",
    [exp("svarfrist", ["skole-hjem"], { deadline: "2026-12-01" })],
    { child: "Freja", subjectHint: "Skole-hjem samtaler i 2.C" },
  ),
  msg(
    "msg-03",
    "MobilePay class-box payment request",
    "Påmindelse om klassekasse: Indbetal venligst 150 kr. til MobilePay 1234AB senest fredag d. 4/12.",
    [
      exp("betaling", ["klassekasse"], {
        deadline: "2026-12-04",
        amountDkk: 150,
        mobilePayBox: "1234AB",
      }),
    ],
    { child: "Noah" },
  ),
  msg(
    "msg-04",
    "Mandatory conditional absence RSVP",
    "Hvis Alma ikke skal deltage i juleafslutningen onsdag 9/12, så giv besked senest torsdag d. 3/12.",
    [exp("svarfrist", ["besked"], { deadline: "2026-12-03" })],
    { child: "Alma" },
  ),
  msg(
    "msg-05",
    "Multi-topic post: canteen closure + cookie pickup window",
    "Kantinen er lukket fredag d. 4/12 pga. vedligeholdelse.\nAfhentning af bestilte honninghjerter foregår mandag d. 7/12 kl. 13:00-15:30.",
    [
      exp("aendring", ["kantine"], { date: "2026-12-04" }),
      exp("husk", ["honninghjerter"], { date: "2026-12-07" }),
    ],
    { child: "Emil & Freja" },
  ),
  msg(
    "msg-06",
    "Parent meeting registration with URL and deadline",
    "Tilmelding til forældremøde torsdag d. 10/12 sker på https://skoleeksempel.dk/moede senest mandag d. 7/12.",
    [
      exp("svarfrist", ["forældremøde"], {
        date: "2026-12-10",
        deadline: "2026-12-07",
      }),
    ],
    { child: "Sofia" },
  ),
  msg(
    "msg-07",
    "Stale published cancellation post (zero upcoming actions)",
    "Aflysning af dagens SFO-tur. På grund af regnvejr må vi aflyse dagens tur til skoven.",
    [],
    { child: "Lukas", publishedDateIso: "2026-11-20" },
  ),
  msg(
    "msg-08",
    "Pure weekly cafeteria lunch menu (zero actions)",
    "Ugemenu uge 49\nMandag: Kylling i karry.\nTirsdag: Fiskefrikadeller.\nOnsdag: Grøntsagssuppe.\nTorsdag: Rugbrød.\nFredag: Pastaret.",
    [],
  ),
  msg(
    "msg-09",
    "Challenging free-form parent thread with max gift price",
    "Hej 1.B. Derudover må børnene gerne tage en lille pakke til max 25 kr. med torsdag d. 3/12 til pakkeleg.",
    [exp("husk", ["pakkeleg"], { date: "2026-12-03" })],
    { child: "Maja", source: "prose" },
  ),
  msg(
    "msg-10",
    "Holiday care registration deadline enriched by subjectHint",
    "Sidste frist for tilmelding er tirsdag d. 8/12 kl. 12:00.",
    [exp("svarfrist", ["nytår"], { deadline: "2026-12-08" })],
    { child: "Oliver", subjectHint: "Pasning mellem jul og nytår" },
  ),
  ocr(
    "ocr-01",
    "Birthday slip with date, street address, phone, and SU deadline",
    "INVITATION TIL FØDSELSDAG\nKære Emil\nKom til min 7 års fødselsdag\nSøndag d. 13. december kl. 11:00-14:00\nSolsikkevej 14\nSU på 12345678 senest d. 6/12\nMange hilsner Noah",
    [
      exp("foedselsdag", ["noah"], {
        date: "2026-12-13",
        deadline: "2026-12-06",
        rsvpPhone: "12345678",
      }),
    ],
    { child: "Emil" },
  ),
  ocr(
    "ocr-02",
    "Birthday slip with space-free phone and deadline",
    "Fødselsdag hos Maja!\nLørdag d. 12/12 kl. 13-16 på Egevej 10.\nGiv besked til mor på 20304050 inden d. 5. december.\nHilsner Maja",
    [
      exp("foedselsdag", ["maja"], {
        date: "2026-12-12",
        deadline: "2026-12-05",
        rsvpPhone: "20304050",
      }),
    ],
    { child: "Freja" },
  ),
  ocr(
    "ocr-03",
    "Multi-topic flyer: parent party + MobilePay class-box",
    "Sæt kryds i kalenderen!\nFredag d. 11.12.26\nForældrerådet inviterer til forældrefest!\n\nPåmindelse om betaling til klassekassen:\n200,-\nvia MobilePay\n5678CD",
    [
      exp("tur", ["forældrefest"], { date: "2026-12-11", mobilePayBox: null }),
      exp("betaling", ["klassekasse"], {
        amountDkk: 200,
        mobilePayBox: "5678CD",
      }),
    ],
    { child: "Alma" },
  ),
  ocr(
    "ocr-04",
    "Menu OCR header with embedded salad bar closure",
    "UGEMENU UGE 49\nMandag: Tomatsuppe\nTirsdag: Kylling\nFredag d. 4/12: Salatbaren er lukket – husk ekstra madpakke.",
    [exp("aendring", ["salatbaren"], { date: "2026-12-04" })],
    { child: "Noah" },
  ),
  ocr(
    "ocr-05",
    "ALL-CAPS breakfast order slip with subjectHint",
    "SIDSTE FRIST FOR BESTILLING ER FREDAG D. 11.12.26 KL. 12.00.",
    [exp("svarfrist", ["rundstykker"], { deadline: "2026-12-11" })],
    {
      child: "Sofia",
      subjectHint: "Bestilling af rundstykker til juleafslutning",
    },
  ),
  ocr(
    "ocr-06",
    "Field trip permission slip merged with return deadline",
    "UDFLUGT TIL NATURSKOLEN\nTorsdag d. 10. december kl. 08:30-14:00\nMedbring regntøj og stor madpakke.\n\nTilladelses-seddel afleveres senest d. 4/12.",
    [
      exp("tur", ["naturskolen"], {
        date: "2026-12-10",
        deadline: "2026-12-04",
      }),
    ],
    { child: "Lukas" },
  ),
  ocr(
    "ocr-07",
    "MobilePay class-gift poster with amount and box",
    "FÆLLESGAVE TIL KLASSEN\n50 kr. overføres til MobilePay Box 4321XY\nSenest onsdag d. 9/12",
    [
      exp("betaling", ["50"], {
        deadline: "2026-12-09",
        amountDkk: 50,
        mobilePayBox: "4321XY",
      }),
    ],
    { child: "Maja" },
  ),
  ocr(
    "ocr-08",
    "Juleklip invitation slip with bring items",
    "JULEHYGGE OG JULEKLIP I 0.B\nTirsdag d. 8. december kl. 14:30-16:30\nMedbring saks, lim og guf til fællesbordet.",
    [exp("husk", ["saks"], { date: "2026-12-08" })],
    { child: "Ida" },
  ),
  ocr(
    "ocr-09",
    "Challenging bazaar slip where door fee triggers betaling",
    "Julebasar i Bøgeskolen\nLørdag d. 5. december kl. 10:00-13:00\nEntré 30 kr. betales i døren\nBørnene medbringer kage til boden",
    [exp("husk", ["kage"], { date: "2026-12-05" })],
    { child: "Oliver" },
  ),
  ocr(
    "ocr-10",
    "Blank application OCR form (zero actions)",
    "Ansøgning om Fritidspas\nNavn: ________\nAdresse: ________\nTelefon: ________\nE-mail: ________",
    [],
  ),
  adv(
    "adv-01",
    "prose",
    "Past-tense forest excursion recap",
    "Vi havde en dejlig tur i skoven i torsdags, hvor børnene samlede kogler og drak varm kakao.",
    [],
  ),
  adv(
    "adv-02",
    "post",
    "Save-the-date placeholder without concrete prep",
    "Sæt kryds i kalenderen: Forældrehygge i hallen d. 29/1 - mere info følger fra klasserådet.",
    [],
  ),
  adv(
    "adv-03",
    "photo",
    "Unit-price canteen flyer",
    "Skolebodens priser: Pølsehorn 15 kr. pr. stk. Banan 4 kr. pr. stk. Juice 8 kr. pr. stk. Sandwich 22 kr. pr. stk.",
    [],
  ),
  adv(
    "adv-04",
    "prose",
    "Conditional reassurance noise for glass jars",
    "Hvis det ikke har været muligt at finde et konservesglas derhjemme, så har vi ekstra på skolen – I skal ikke bekymre jer.",
    [],
  ),
  adv(
    "adv-05",
    "prose",
    "Optional have-at-home polite bring noise",
    "Har man en saks og limstift hjemmefra, må man meget gerne tage det med på fredag.",
    [],
  ),
  adv(
    "adv-06",
    "prose",
    "In-school visitor FYI + routine homework",
    "Onsdag får vi besøg af studerende fra musikkonservatoriet, som spiller koncert for os i skoletiden. Læsebogen s. 18-22 øves hele ugen.",
    [],
  ),
  adv(
    "adv-07",
    "post",
    "External charity application flyer",
    "Ønsker du at søge julehjælp gennem lokalforeningen, skal du udfylde det vedhæftede ansøgningsskema senest fredag d. 4/12.",
    [],
  ),
  adv(
    "adv-08",
    "prose",
    "Cozy parent chat mentioning birthday",
    "Det er jeg rigtig ked af at høre – sådan skal man bestemt ikke opleve en fødselsdag. Rigtig god weekend til jer alle!",
    [],
  ),
  adv(
    "adv-09",
    "post",
    "Adversarial contrast: past recap followed by real RSVP deadline",
    "Vi havde en skøn tur i skoven i torsdags, og tak for sidst til alle!\n\nHusk at tilmelde Emil til juleafslutning senest onsdag d. 2/12.",
    [exp("svarfrist", ["tilmelde"], { deadline: "2026-12-02" })],
    { child: "Emil" },
  ),
  adv(
    "adv-10",
    "prose",
    "Subtle past-month trip recap trap (FP edge case)",
    "På sidste måneds tur til stranden samlede 2.A flotte skaller til naturfag.",
    [],
  ),
];
