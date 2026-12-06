import { describe, expect, it } from "vitest";
import { extractNonDeadlineEventDates } from "../src/flyer-helpers.ts";
import {
  applyOnnxGateToActions,
  buildSmsRsvpHref,
  dedupeActions,
  type ExtractedAction,
  extractHeuristicActions,
  extractOnnxRescueCandidates,
  normalizeLlmOutput,
  type OnnxGateScore,
} from "../src/index.ts";
import { mergePaymentCorrectionPair } from "../src/payment-correction.ts";

const makeAction = (
  over: Partial<ExtractedAction> & { id: string; title: string },
): ExtractedAction => ({
  child: "Alma",
  source: "prose",
  date: "2026-12-10",
  deadline: null,
  type: "husk",
  timePlace: null,
  rsvpPhone: null,
  mobilePayBox: null,
  amountDkk: null,
  url: null,
  quote: over.title,
  prepLeadDays: 1,
  smsRsvpHref: null,
  ...over,
});

const score = (
  label: OnnxGateScore["label"],
  confidence = 0.995,
): OnnxGateScore => ({
  label,
  confidence,
  probs: {
    stoej: label === "stoej" ? confidence : 1 - confidence,
    pakke: label === "pakke" ? confidence : 0.002,
    opgave: label === "opgave" ? confidence : 0.002,
    aendring: label === "aendring" ? confidence : 0.002,
  },
});

describe("Build 53 dedupe, prose RSVP folding, payment reply, cancel rescue & header date fixes", () => {
  it("1. lets detailed body sentences beat bare headings in dedupe while preferring full titles on equal richness", () => {
    const bareHeading = makeAction({
      id: "head-1",
      type: "aendring",
      title: "Aflysning torsdag d. 10/12",
      quote: "Aflysning torsdag d. 10/12",
    });
    const detailedBody = makeAction({
      id: "body-1",
      type: "aendring",
      title: "Svømning torsdag d. 10/12 er aflyst pga. reparation…",
      quote:
        "Svømning torsdag d. 10/12 er aflyst pga. reparation i badet og omklædningen.",
    });

    for (const pair of [
      [bareHeading, detailedBody],
      [detailedBody, bareHeading],
    ]) {
      const merged = dedupeActions(pair);
      expect(merged).toHaveLength(1);
      expect(merged[0]?.quote).toContain("aflyst pga. reparation");
    }

    const rsvpHeading = makeAction({
      id: "nod-head",
      type: "svarfrist",
      date: null,
      deadline: "2026-12-04",
      title: "Tilmelding til nødpasning",
      quote: "Tilmelding til nødpasning",
    });
    const rsvpBody = makeAction({
      id: "nod-body",
      type: "svarfrist",
      date: null,
      deadline: "2026-12-04",
      title: "Har I brug for akut nødpasning på lukkedagen, skal der…",
      quote:
        "Har I brug for akut nødpasning på lukkedagen, skal der meldes tilmelding i Aula senest fredag d. 4/12.",
    });
    expect(dedupeActions([rsvpHeading, rsvpBody])[0]?.quote).toContain(
      "akut nødpasning",
    );

    const equalQuote =
      "Svømning torsdag d. 10/12 er aflyst pga. reparation i badet og omklædningen.";
    const cleanFull = makeAction({
      id: "full-1",
      type: "aendring",
      title: "Svømning torsdag er aflyst",
      quote: equalQuote,
    });
    const clippedSameQuote = makeAction({
      id: "clip-1",
      type: "aendring",
      title: "Svømning torsdag d. 10/12 er aflyst pga. reparation…",
      quote: equalQuote,
    });
    expect(dedupeActions([clippedSameQuote, cleanFull])[0]?.title).toBe(
      "Svømning torsdag er aflyst",
    );
  });

  it("2. folds compatible prose SMS RSVPs onto adjacent social events without merging distinct topics or children", () => {
    const newsletter = [
      "Skovbakkeskolen · 2.A",
      "Tirsdag d. 1. december 2026",
      "",
      "Tirsdag d. 15/12 tager 2.A på teatertur til Børneteatret kl. 09:15-12:45. Mødested: Skolegården.",
      "",
      "Forældrerådet inviterer til julehygge for hele 2.A torsdag d. 17/12 kl. 16:00-18:00 i Multisalen. Tilmelding med antal børn og voksne skal ske senest fredag d. 11/12 på SMS til 28447719.",
    ].join("\n");

    const actions = extractHeuristicActions(newsletter, {
      today: "2026-12-01",
      child: "Alma",
      source: "prose",
    });
    const teater = actions.find((a) => /teatertur/i.test(a.title));
    const julehygge = actions.find((a) => /julehygge/i.test(a.title));
    expect(teater?.deadline).toBeNull();
    expect(teater?.rsvpPhone).toBeNull();
    expect(julehygge).toMatchObject({
      date: "2026-12-17",
      deadline: "2026-12-11",
      rsvpPhone: "28447719",
    });
    expect(actions.some((a) => a.type === "svarfrist")).toBe(false);

    // Keeps separate consent/camp/multi-child/Aula-only actions intact
    const llmSeparate = normalizeLlmOutput(
      JSON.stringify({
        items: [
          {
            date: "2026-12-18",
            type: "husk",
            title: "Julehygge i stuen",
            quote: "Fredag d. 18/12 holder børnehaven julehygge kl. 14:30.",
          },
          {
            date: null,
            deadline: "2026-12-14",
            type: "svarfrist",
            title: "Giv besked om samtykke på SMS",
            rsvp_or_pay: "SMS til 30558112 senest 14/12",
            quote:
              "Samtykke fra forældrene bekræftes senest 14/12 på SMS til 30558112.",
          },
        ],
      }),
      { today: "2026-12-01", child: "Alma", source: "prose" },
    );
    expect(llmSeparate.actions).toHaveLength(2);

    const multiChild = dedupeActions([
      makeAction({
        id: "emil-ev",
        child: "Emil",
        date: "2026-12-17",
        title: "Julehygge i 2.A",
      }),
      makeAction({
        id: "freja-rsvp",
        child: "Freja",
        type: "svarfrist",
        date: null,
        deadline: "2026-12-11",
        rsvpPhone: "28447719",
        title: "Tilmelding på SMS til 28447719",
      }),
    ]);
    expect(multiChild).toHaveLength(2);
  });

  it("3. prevents parent '?' question replies from overwriting initial payment posts, boxes, or amounts", () => {
    const thread = [
      "Hej forældre i 4.C. Til teaterbesøget næste tirsdag bedes alle sende 75 kr. til MobilePay 6104LK inden torsdag d. 6/5.",
      "",
      "Kommentar: Jannik: Gælder MobilePay 6104LK for alle i klassen?",
    ].join("\n");

    const actions = extractHeuristicActions(thread, {
      today: "2027-05-03",
      publishedDateIso: "2027-05-03",
      child: "Viola",
      source: "post",
    });
    expect(actions).toHaveLength(1);
    expect(actions[0]).toMatchObject({
      type: "betaling",
      amountDkk: 75,
      mobilePayBox: "6104LK",
      deadline: "2027-05-06",
    });
    expect(actions[0]?.title.toLowerCase()).toContain("teaterbesøget");
    expect(actions[0]?.quote).not.toContain("?");

    const initial = makeAction({
      id: "pay-init",
      type: "betaling",
      date: null,
      deadline: "2027-05-06",
      mobilePayBox: "6104LK",
      amountDkk: 75,
      title: "Betaling til teaterbesøget",
      quote: "Send 75 kr. til MobilePay 6104LK inden torsdag d. 6/5.",
    });
    const parentQuestion = makeAction({
      id: "pay-q",
      type: "betaling",
      date: null,
      deadline: "2027-05-04",
      mobilePayBox: "9999ZZ",
      amountDkk: 200,
      title: "Skal man betale 200 kr. til 9999ZZ inden 4/5?",
      quote: "Skal man betale 200 kr. til MobilePay 9999ZZ inden 4/5? Tak.",
    });

    for (const [first, second] of [
      [initial, parentQuestion],
      [parentQuestion, initial],
    ] as const) {
      const merged = mergePaymentCorrectionPair(
        first,
        second,
        buildSmsRsvpHref,
      );
      expect(merged.title).toBe("Betaling til teaterbesøget");
      expect(merged.mobilePayBox).toBe("6104LK");
      expect(merged.amountDkk).toBe(75);
      expect(merged.deadline).toBe("2027-05-06");
    }
  });

  it("4. blocks ONNX trip/pack rescue candidates on dates with an existing cancellation while keeping canteen/reschedules safe", () => {
    const cancelledThread = [
      "Opslag fra lærer Ragna - mandag 12/4 kl. 08:25",
      "På onsdag d. 14/4 skal vi på skovtur hele formiddagen. Husk regntøj og gummistøvler.",
      "",
      "Kommentar: Ragna - 12/4 kl. 12:30: Ændring til onsdag d. 14/4: Skovturen er aflyst pga. kraftig blæst.",
    ].join("\n");

    const heur = extractHeuristicActions(cancelledThread, {
      today: "2027-04-12",
      publishedDateIso: "2027-04-12",
      child: "Fie",
      source: "post",
    });
    expect(heur.some((a) => a.type === "aendring")).toBe(true);
    expect(heur.some((a) => a.type === "tur")).toBe(false);

    const cands = extractOnnxRescueCandidates(
      cancelledThread,
      {
        today: "2027-04-12",
        publishedDateIso: "2027-04-12",
        child: "Fie",
        source: "post",
      },
      heur,
    );
    expect(cands.some((c) => /skovtur|regntøj/i.test(c.segment))).toBe(false);

    const gated = applyOnnxGateToActions({
      heuristicActions: heur,
      heuristicGateScores: heur.map(() => score("aendring")),
      rescueCandidates: [
        {
          segment: "Husk badetøj og håndklæde onsdag d. 14/4.",
          inheritedDate: "2027-04-14",
        },
      ],
      rescueGateScores: [score("pakke")],
      options: { today: "2027-04-12", child: "Fie", source: "post" },
    });
    expect(gated.actions.every((a) => a.type === "aendring")).toBe(true);

    // Food-only canteen closure does NOT block madpakke rescue on that date
    const canteenHeur = [
      makeAction({
        id: "canteen-closed",
        type: "aendring",
        date: "2026-12-11",
        title: "Kantinen er lukket fredag d. 11/12",
        quote: "Kantinen er lukket fredag d. 11/12.",
      }),
    ];
    const canteenCands = extractOnnxRescueCandidates(
      "Fredag d. 11/12 skal alle medbringe en stor madpakke i tasken.",
      { today: "2026-12-07", child: "Alma", source: "prose" },
      canteenHeur,
    );
    expect(canteenCands.some((c) => /madpakke/i.test(c.segment))).toBe(true);
  });

  it("5. ignores standalone top letter-header dates equal to todayIso without breaking same-day 'I dag' or weekday headers", () => {
    const bdayScan = [
      "Privat invitation · 2.A",
      "8 ÅRS FØDSELSDAG FOR PIGERNE I 2.A",
      "Invitation til Alma",
      "30/11 2026",
      "Kære Alma - kom til fødselsdag!",
      "Tid, sted og svarfrist",
      "Dato: Lørdag d. 12/12 kl. 13:00-16:00.",
      "Adresse: Bøgevej 14.",
      "Giv besked på SMS til 21984455 senest søndag d. 6/12.",
      "Kærlig hilsen Ida fra 2.A.",
    ].join("\n");

    expect(extractNonDeadlineEventDates(bdayScan, "2026-11-30")).toEqual([
      "2026-12-12",
    ]);
    expect(
      extractNonDeadlineEventDates(
        "Skovbakkeskolen\nDato: 30/11 2026\nSkovtur torsdag d. 10/12.",
        "2026-11-30",
      ),
    ).toEqual(["2026-12-10"]);

    const actions = extractHeuristicActions(bdayScan, {
      today: "2026-11-30",
      source: "prose",
    });
    expect(actions).toHaveLength(1);
    expect(actions[0]).toMatchObject({
      type: "foedselsdag",
      date: "2026-12-12",
      deadline: "2026-12-06",
      rsvpPhone: "21984455",
    });

    // Preserves genuine same-day "I dag" items and bare weekday headers
    const sameDay = extractHeuristicActions(
      "I dag d. 30/11 skal børnene huske regntøj i børnehaven.",
      { today: "2026-11-30", source: "post" },
    );
    expect(sameDay).toHaveLength(1);
    expect(sameDay[0]?.date).toBe("2026-11-30");

    expect(
      extractNonDeadlineEventDates(
        "Mandag 30/11\nHusk idrætstøj",
        "2026-11-30",
      ),
    ).toEqual(["2026-11-30"]);
    expect(
      extractNonDeadlineEventDates(
        "Dato: 30/11 2026\nTid: 14:00-16:00\nSted: Hallen",
        "2026-11-30",
      ),
    ).toEqual(["2026-11-30"]);
  });
});
