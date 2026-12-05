import { describe, expect, it } from "vitest";
import {
  extractExplicitDates,
  extractHeuristicActions,
  extractOnnxRescueCandidates,
  isCanteenMenuPriceNoise,
  isInstitutionalBudgetOrGovernanceNoise,
  isUndatedOptionalVolunteerNoise,
  isUsablePhotoOcrText,
  normalizeLlmOutput,
  normalizeOcrText,
  resolveSchoolYearDate,
} from "../src/index.ts";
import { isStandingPolicyRule } from "../src/standing-rule-guard.ts";

const TODAY = "2026-12-02";

describe("Build 47 feedback & OCR guards", () => {
  it("suppresses institutional budget & board/tilsyn minutes while keeping parent payments & party invites", () => {
    const budgetMinutes = [
      "Referat fra forældrebestyrelsesmøde",
      "Status på økonomi 2026 og 2027:",
      "Der er afsat 700.000-800.000 kr. til næste regnskabsår i vuggestuen.",
    ].join("\n");
    expect(isInstitutionalBudgetOrGovernanceNoise(budgetMinutes)).toBe(true);
    expect(
      extractHeuristicActions(budgetMinutes, {
        today: TODAY,
        source: "photo",
        includePast: true,
      }),
    ).toHaveLength(0);

    const tilsynMinutes = [
      "Referat af forældrerådsmøde",
      "Gennemgang af pædagogisk tilsyn.",
      "Rapporten skal indsendes senest næste måned.",
    ].join("\n");
    expect(isInstitutionalBudgetOrGovernanceNoise(tilsynMinutes)).toBe(true);
    expect(
      extractHeuristicActions(tilsynMinutes, {
        today: TODAY,
        source: "photo",
        includePast: true,
      }),
    ).toHaveLength(0);

    const llmBudgetHallucination = normalizeLlmOutput(
      JSON.stringify({
        items: [
          {
            type: "betaling",
            title: "700.000-800.000 kr. til næste regnskabsår",
            date: "2027-03-02",
            time_place: "I vuggestuen",
            quote: "700.000-800.000 kr. til næste regnskabsår i vuggestuen.",
          },
          {
            type: "svarfrist",
            title: "Rapport skal indsendes",
            date: "2026-12-10",
            quote: "Rapporten skal indsendes efter tilsyn.",
          },
        ],
      }),
      {
        today: TODAY,
        source: "photo",
        sourceText: `${budgetMinutes}\n${tilsynMinutes}`,
      },
    );
    expect(llmBudgetHallucination.actions).toHaveLength(0);

    const legitimatePayment = extractHeuristicActions(
      "Klassekasse: indbetal 150 kr. via MobilePay 4455AB senest fredag d. 4/12.",
      { today: TODAY, source: "post" },
    );
    expect(legitimatePayment).toHaveLength(1);
    expect(legitimatePayment[0]?.type).toBe("betaling");
    expect(legitimatePayment[0]?.amountDkk).toBe(150);
    expect(legitimatePayment[0]?.mobilePayBox).toBe("4455AB");

    const partyInvite = extractHeuristicActions(
      "Fredag d. 16/4: Forældrerådet inviterer til forældrefest i hallen kl. 18:00.",
      { today: TODAY, source: "post" },
    );
    expect(partyInvite.length).toBeGreaterThanOrEqual(1);
    expect(partyInvite.some((a) => a.date === "2027-04-16")).toBe(true);
  });

  it("suppresses canteen menu price lists without blocking timed school-lunch orders", () => {
    const canteenMenu =
      "Ugens menu i kantinen: Boller i karry (25 kr.). Pris pr. portion: 28 kr.";
    expect(isCanteenMenuPriceNoise(canteenMenu)).toBe(true);
    expect(
      extractHeuristicActions(canteenMenu, {
        today: TODAY,
        source: "photo",
      }),
    ).toHaveLength(0);

    const lunchOrder = extractHeuristicActions(
      "Bestil skolemad senest fredag d. 4/12 (30 kr. pr. dag).",
      { today: TODAY, source: "post" },
    );
    expect(lunchOrder.length).toBeGreaterThanOrEqual(1);
    expect(lunchOrder[0]?.deadline).toBe("2026-12-04");
  });

  it("keeps September dates from December documents in the current year (-105d rollover) while rolling spring dates", () => {
    expect(resolveSchoolYearDate(9, 17, "2026-12-02")).toBe("2026-09-17");
    expect(resolveSchoolYearDate(9, 18, "2026-12-02")).toBe("2026-09-18");
    expect(resolveSchoolYearDate(4, 25, "2026-12-02")).toBe("2027-04-25");
    expect(resolveSchoolYearDate(5, 20, "2026-09-15")).toBe("2027-05-20");

    expect(extractExplicitDates("Møde afholdt 17. september", TODAY)).toEqual([
      "2026-09-17",
    ]);
    expect(extractExplicitDates("Se vedhæftning fra 18/9", TODAY)).toEqual([
      "2026-09-18",
    ]);
    expect(
      extractHeuristicActions(
        "Se vedhæftning fra 18/9 om aflysning af idræt.",
        { today: TODAY, source: "prose" },
      ),
    ).toHaveLength(0);
    expect(extractExplicitDates("Arbejdsdag 25. april", TODAY)).toEqual([
      "2027-04-25",
    ]);
  });

  it("normalizes Danish OCR å-diacritic substitutions and backslash-o artifacts while preserving case", () => {
    expect(normalizeOcrText("ĂBENT BIBLIOTEK")).toBe("ÅBENT BIBLIOTEK");
    expect(normalizeOcrText("DER VIL OGSÄ VÆRE VARM KAKAO I BÄLHYTTEN")).toBe(
      "DER VIL OGSÅ VÆRE VARM KAKAO I BÅLHYTTEN",
    );
    expect(normalizeOcrText("Vi ses pã skolegärden · Komme/Gà")).toBe(
      "Vi ses på skolegården · Komme/Gå",
    );
    expect(
      normalizeOcrText("Invitation til 7 ärs f\\odselsdag pà l\\ordag"),
    ).toBe("Invitation til 7 års fødselsdag på lørdag");
  });

  it("rejects short garbled photo OCR fragments while keeping valid short flyers", () => {
    for (const noise of [
      "ARMY",
      "TOILE",
      "MUT TAN CENEN",
      "•MUf fIN -SCENEN",
      "1 ACHI CHAMPS",
      "BI Let VARNEL HORLO",
    ]) {
      expect(isUsablePhotoOcrText(noise), noise).toBe(false);
    }
    expect(isUsablePhotoOcrText("Husk svømmetøj 4/12")).toBe(true);
    const shortReal = extractHeuristicActions("Husk svømmetøj 4/12", {
      today: TODAY,
      source: "photo",
    });
    expect(shortReal).toHaveLength(1);
    expect(shortReal[0]?.date).toBe("2026-12-04");
  });

  it("suppresses undated optional volunteer help offers while keeping dated absence/RSVP deadlines", () => {
    const optionalOffer =
      "Hvis I har maling eller har lyst til at hjælpe, må I meget gerne give besked til os.";
    expect(isUndatedOptionalVolunteerNoise(optionalOffer)).toBe(true);
    expect(
      extractHeuristicActions(optionalOffer, {
        today: TODAY,
        source: "post",
      }),
    ).toHaveLength(0);

    const realRsvp = extractHeuristicActions(
      "Hvis jeres barn ikke kan deltage d. 10/12, giv besked senest fredag d. 4/12.",
      { today: TODAY, source: "post" },
    );
    expect(realRsvp).toHaveLength(1);
    expect(realRsvp[0]?.type).toBe("svarfrist");
    expect(realRsvp[0]?.deadline).toBe("2026-12-04");
  });

  it("capitalizes lowercase LLM titles and strips quoted book/unit titles before excursion cues", () => {
    const norm = normalizeLlmOutput(
      JSON.stringify({
        items: [
          {
            type: "husk",
            title: "ret med til julefrokost",
            date: "2026-12-07",
            quote: "Tag gerne en ret med til julefrokost mandag d. 7/12.",
          },
        ],
      }),
      {
        today: TODAY,
        source: "post",
        sourceText: "Tag gerne en ret med til julefrokost mandag d. 7/12.",
      },
    );
    expect(norm.actions).toHaveLength(1);
    expect(norm.actions[0]?.title).toBe("Ret med til julefrokost");

    const bookTitle = extractHeuristicActions(
      'I dansk arbejder vi med "På tur i kroppen".',
      { today: TODAY, source: "prose" },
    );
    expect(bookTitle).toHaveLength(0);

    const pastMonthRecap = extractHeuristicActions(
      "På sidste måneds tur til stranden samlede 2.A flotte skaller til naturfag.",
      { today: TODAY, source: "prose" },
    );
    expect(pastMonthRecap).toHaveLength(0);
  });

  it("blocks dotted class salutations and bare weekday+date headers in ONNX rescue candidates", () => {
    for (const blocked of [
      "Kære forældre i 2.A.",
      "Hej alle i 5.B!",
      "Mandag d. 30/11",
      "Fredag d. 4/12:",
    ]) {
      const cands = extractOnnxRescueCandidates(
        `${blocked}\n\nDet er en fordel med solide vandresko i skoven på torsdag.`,
        { today: "2026-11-30", source: "prose" },
        [],
      );
      const joined = cands.map((c) => c.segment).join(" | ");
      expect(joined, blocked).not.toContain(blocked.replace(/[.!:]+$/, ""));
      expect(joined, blocked).toContain("solide vandresko");
    }
  });

  it("applies v4 Danish OCR repairs without rewriting URLs or normal slash words", () => {
    expect(
      normalizeOcrText(
        "Husk \\ørnene skal have \\adetøj og svømme\\riller til MobilePay \\Ox 7391PL.",
      ),
    ).toBe(
      "Husk børnene skal have badetøj og svømmebriller til MobilePay Box 7391PL.",
    );
    expect(
      normalizeOcrText(
        "Börn i regntöj og skiftetöj til händværk og forældrem\\ode.",
      ),
    ).toBe("Børn i regntøj og skiftetøj til håndværk og forældremøde.");
    expect(
      normalizeOcrText(
        "Pã torsda skal vi i skoven, huk mad pakke og gummistvler - svømning er aflyt.",
      ),
    ).toBe(
      "På torsdag skal vi i skoven, husk madpakke og gummistøvler - svømning er aflyst.",
    );
    expect(
      normalizeOcrText(
        "Se komme/gå og ind/ud tider på https://aula.dk/o/mad-pakke/skol",
      ),
    ).toBe("Se komme/gå og ind/ud tider på https://aula.dk/o/mad-pakke/skol");
  });

  it("suppresses passive/negated standing bring rules while keeping dated schedule notices", () => {
    expect(
      isStandingPolicyRule("Vigtigt - dette må ikke medbringes på lejrskolen."),
    ).toBe(true);
    expect(
      isStandingPolicyRule("Eleverne behøver ikke at medbringe penalhus."),
    ).toBe(true);
    expect(
      isStandingPolicyRule("Tirsdag må eleverne ikke medbringe telefon."),
    ).toBe(false);
  });
});
