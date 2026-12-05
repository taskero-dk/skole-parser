import { describe, expect, it } from "vitest";
import {
  applyOnnxGateToActions,
  classifyItemType,
  extractExplicitDates,
  extractHeuristicActions,
  extractOnnxRescueCandidates,
  findTimeExpression,
  normalizeLlmOutput,
  normalizeOcrText,
  type OnnxGateScore,
} from "../src/index.ts";

const makeScore = (
  label: OnnxGateScore["label"],
  confidence = 0.94,
): OnnxGateScore => ({
  label,
  confidence,
  probs: {
    stoej: label === "stoej" ? confidence : 1 - confidence,
    pakke: label === "pakke" ? confidence : 0.02,
    opgave: label === "opgave" ? confidence : 0.02,
    aendring: label === "aendring" ? confidence : 0.02,
  },
});

describe("V6 parser structural fixes", () => {
  it("extracts bare-dot prose departure/return times without date-collision and inherits onto sibling tur/husk items", () => {
    const post = [
      "Skøjtehallen fredag d. 11/12",
      "",
      "Vi skal til skøjtehallen fredag d. 11.12. Vi tager afsted 13.15, og er hjemme seneste 15.30.",
      "",
      "Husk varme vanter, madpakke og drikkedunk.",
    ].join("\n");

    expect(
      findTimeExpression(
        "Vi kører til hallen 09.12 og er retur på skolen 12.40.",
      ),
    ).toBe("kl. 09:12-12:40");
    expect(
      extractExplicitDates(
        "Vi tager afsted 09.12, og er hjemme seneste 15.30.",
        "2026-12-03",
      ),
    ).toEqual([]);
    expect(
      findTimeExpression("Bussen kører 08.30 og forventer hjemkomst 14.15."),
    ).toBe("kl. 08:30-14:15");
    expect(
      findTimeExpression("Vi mødes på stationen 08.15 og slutter 11.45."),
    ).toBe("kl. 08:15-11:45");

    const actions = extractHeuristicActions(post, {
      today: "2026-12-03",
      source: "post",
      child: "Lukas",
    });
    expect(actions).toHaveLength(2);
    expect(actions[0]).toMatchObject({
      type: "tur",
      date: "2026-12-11",
      timePlace: "kl. 13:15-15:30, Skøjtehallen",
    });
    expect(actions[1]).toMatchObject({
      type: "husk",
      date: "2026-12-11",
      timePlace: "kl. 13:15-15:30",
    });
  });

  it("never leaks prose trip times across distinct dates in a weekly plan and propagates time to ONNX rescue items", () => {
    const multiDay = [
      "Mandag d. 7/12: Klassen kører til svømmehallen 08.45 og er retur 11.15.",
      "",
      "Onsdag d. 9/12: Husk gummistøvler og regntøj.",
    ].join("\n");
    const actions = extractHeuristicActions(multiDay, {
      today: "2026-12-03",
      source: "prose",
    });
    expect(actions).toHaveLength(2);
    expect(actions[0]).toMatchObject({
      type: "tur",
      date: "2026-12-07",
      timePlace: "kl. 08:45-11:15",
    });
    expect(actions[1]).toMatchObject({
      type: "husk",
      date: "2026-12-09",
      timePlace: null,
    });

    const implicitMsg = [
      "Vintertur til skøjtehallen fredag d. 11/12.",
      "Vi tager afsted 13.15, og er hjemme seneste 15.30.",
      "",
      "Alle skal møde op i varmt tøj og solide støvler til isen.",
    ].join("\n");
    const cands = extractOnnxRescueCandidates(
      implicitMsg,
      { today: "2026-12-03", source: "post" },
      [],
    );
    const warmClothesCand = cands.find((c) =>
      /solide støvler/i.test(c.segment),
    );
    expect(warmClothesCand?.inheritedTimeRange).toBe("kl. 13:15-15:30");

    const gated = applyOnnxGateToActions({
      heuristicActions: [],
      heuristicGateScores: [],
      rescueCandidates: warmClothesCand ? [warmClothesCand] : [],
      rescueGateScores: warmClothesCand ? [makeScore("pakke")] : [],
      options: { today: "2026-12-03", source: "post" },
    });
    expect(gated.actions[0]?.timePlace).toBe("kl. 13:15-15:30");
  });

  it("classifies skating, class trips, and winter bonfires as tur", () => {
    expect(
      classifyItemType("På onsdag d. 14/1 tager hele klassen til skøjtehallen"),
    ).toBe("tur");
    expect(classifyItemType("Fredag går turen til Ishallen Vest")).toBe("tur");
    expect(classifyItemType("Vinterbål ved bålpladsen fredag d. 11/12")).toBe(
      "tur",
    );
  });

  it("separates flyer S.U./RSVP deadlines from event dates across heuristic and LLM paths", () => {
    const flyer = [
      "S.U. senest 4/12.",
      "Julefrokost fredag d. 12/12 kl. 17.00-20.00 i aulaen.",
      "Pris 40 kr. via MobilePay 123456.",
    ].join("\n");
    const actions = extractHeuristicActions(flyer, {
      today: "2026-12-03",
      source: "photo",
    });
    const eventItem = actions.find((a) => a.type !== "betaling");
    expect(eventItem).toMatchObject({
      date: "2026-12-12",
      deadline: "2026-12-04",
      timePlace: "kl. 17.00-20.00, I aulaen",
    });

    const llm = normalizeLlmOutput(
      JSON.stringify({
        ocr_text: "Vinterfest fredag d. 12/12 kl. 17.30-20.00. S.U. 4/12.",
        items: [
          {
            date_text: "12/12",
            date: "2026-12-04",
            deadline: "2026-12-04",
            type: "begivenhed",
            title: "Vinterfest",
            time_place: "kl. 17.30-20.00",
            rsvp_or_pay: "S.U. 4/12",
            quote: "Vinterfest fredag d. 12/12 kl. 17.30-20.00. S.U. 4/12.",
          },
        ],
      }),
      { today: "2026-12-03", source: "photo" },
    );
    expect(llm.actions[0]).toMatchObject({
      date: "2026-12-12",
      deadline: "2026-12-04",
    });

    const terseRsvp = extractHeuristicActions("11/12 til tlf. 50002233", {
      today: "2026-12-03",
      source: "photo",
    });
    expect(terseRsvp).toHaveLength(1);
    expect(terseRsvp[0]).toMatchObject({
      type: "svarfrist",
      date: null,
      deadline: "2026-12-11",
      rsvpPhone: "50002233",
    });
  });

  it("preserves conditional pakkeleg and utensil bring details alongside betaling flyers", () => {
    const flyer = [
      "VINTERFEST FREDAG D. 12/12 KL. 17.00-20.00",
      "S.U. senest 4/12.",
      "Pris 40 kr. betales på MobilePay 554433.",
      "Ønsker man at være med i pakkeleg, skal man medbringe en gave til ca. 25 kr.",
      "Medbring egen skål og ske.",
    ].join("\n");
    const actions = extractHeuristicActions(flyer, {
      today: "2026-12-03",
      source: "photo",
    });
    expect(
      actions.some(
        (a) =>
          a.type === "betaling" &&
          a.amountDkk === 40 &&
          a.mobilePayBox === "554433",
      ),
    ).toBe(true);
    const pakkeleg = actions.find((a) => /pakkeleg/i.test(a.quote));
    expect(pakkeleg).toMatchObject({
      type: "husk",
      date: "2026-12-12",
      timePlace: "KL. 17.00-20.00",
    });
    const utensils = actions.find((a) => /skål og ske/i.test(a.quote));
    expect(utensils).toMatchObject({
      type: "husk",
      date: "2026-12-12",
      timePlace: "KL. 17.00-20.00",
    });

    const variantFlyer = [
      "Juleafslutning 18/12 kl. 16.00-18.00.",
      "Betal 30 kr. på MobilePay 98765.",
      "Hvis man har lyst til pakkeleg, må man gerne medbringe en lille pakke til 20 kr.",
    ].join("\n");
    const variantActions = extractHeuristicActions(variantFlyer, {
      today: "2026-12-03",
      source: "photo",
    });
    expect(
      variantActions.some(
        (a) =>
          a.type === "betaling" &&
          a.amountDkk === 30 &&
          a.mobilePayBox === "98765",
      ),
    ).toBe(true);
    expect(variantActions.find((a) => /pakkeleg/i.test(a.quote))).toMatchObject(
      {
        type: "husk",
        date: "2026-12-18",
        amountDkk: null,
        timePlace: "kl. 16.00-18.00",
      },
    );
  });

  it("repairs ML Kit OCR Danish tokens and filters kerning salutations, undated pickup/curriculum, and zero-cost parent noise", () => {
    expect(
      normalizeOcrText("Kcerlig hilsen, fodselsdag for bornene i skojtehallen"),
    ).toBe("Kærlig hilsen, fødselsdag for børnene i skøjtehallen");

    const noiseInputs = [
      "K ære forældre",
      "Kommende fagdag skal vi have dansk",
      "Afhente julesmåkage dej",
      "Direkte tlf. 743 45345",
      'Lektier: I denne uge læser vi "På tur til byen…"',
      "Pia: Er der hårtørrere i svømmehallen?",
      "Pia: Er det meningen de spiser inden?",
      "Skal børnene have noget særligt med i morgen?",
      "Top, vi pakker en gammel skjorte i tasken!",
      "Top, Clara er klar - vi pakker tasken i morgen tidlig!",
      "Fint, vi pakker begge dele",
      "Nej, vi dropper lommepenge helt - madpakke er nok",
      "Sæt kryds i januar - vi planlægger foreløbig en vinterdag",
      "Referater af bestyrelsesmøder afholdt i november ligger på Aula",
    ];
    for (const text of noiseInputs) {
      expect(
        extractHeuristicActions(text, { today: "2026-12-03", source: "post" }),
      ).toEqual([]);
      const cands = extractOnnxRescueCandidates(
        text,
        { today: "2026-12-03", source: "post" },
        [],
      );
      expect(cands).toEqual([]);
      const postFilter = applyOnnxGateToActions({
        heuristicActions: [],
        heuristicGateScores: [],
        rescueCandidates: [{ segment: text, inheritedDate: null }],
        rescueGateScores: [makeScore("pakke")],
        options: { today: "2026-12-03", source: "post" },
      });
      expect(postFilter.actions).toEqual([]);
    }
  });
});
