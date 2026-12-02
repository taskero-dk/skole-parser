import { describe, expect, it } from "vitest";
import {
  classifyItemType,
  extractExplicitDates,
  extractHeuristicActions,
  isLlmNoiseAction,
  isNoiseSegment,
  isProceedsToClassFundOnly,
  isStandingPolicyRule,
  normalizeLlmOutput,
  triageMessageOrPost,
} from "../src/index.ts";

const TODAY = "2026-11-30";

describe("Beta feedback parser regression fixes", () => {
  it("suppresses cake-sale proceeds-to-klassekassen false positives while keeping real Box payments", () => {
    const cakeSaleOcr =
      "Der kan købes sodavand, juice og kage, hvor overskuddet går direkte til klassekassen";
    expect(isProceedsToClassFundOnly(cakeSaleOcr)).toBe(true);
    expect(isNoiseSegment(cakeSaleOcr)).toBe(true);
    expect(
      extractHeuristicActions(cakeSaleOcr, { today: TODAY, source: "photo" }),
    ).toEqual([]);
    expect(
      extractHeuristicActions(cakeSaleOcr, { today: TODAY, source: "post" }),
    ).toEqual([]);

    const altProceeds =
      "Salget går til klassekassen, og indtægten fra kaffe går ubeskåret til indsamlingen.";
    expect(isProceedsToClassFundOnly(altProceeds)).toBe(true);
    expect(
      extractHeuristicActions(altProceeds, { today: TODAY, source: "photo" }),
    ).toEqual([]);

    const partyFlyerWithCakeSale = [
      "Skolefest lørdag d. 5/12 kl. 17.00-20.00",
      "Der kan købes sodavand, juice og kage, hvor overskuddet går direkte til klassekassen.",
    ].join("\n");
    expect(classifyItemType(partyFlyerWithCakeSale)).not.toBe("betaling");
    const partyActions = extractHeuristicActions(partyFlyerWithCakeSale, {
      today: TODAY,
      source: "photo",
    });
    expect(partyActions).toHaveLength(1);
    expect(partyActions[0]?.type).not.toBe("betaling");
    expect(partyActions[0]?.title).not.toBe("Indbetaling til klassekassen");
    expect(partyActions[0]?.date).toBe("2026-12-05");

    const llmFalseBetaling = {
      type: "betaling",
      title: "Indbetaling til klassekassen",
      quote: cakeSaleOcr,
      deadline: null,
    };
    expect(isLlmNoiseAction(llmFalseBetaling)).toBe(true);
    expect(
      normalizeLlmOutput(JSON.stringify({ items: [llmFalseBetaling] }), {
        today: TODAY,
        source: "photo",
        sourceText: cakeSaleOcr,
      }).actions,
    ).toEqual([]);

    const llmWrappedParty = {
      type: "betaling",
      title: "Indbetaling til klassekassen",
      date: "2026-12-05",
      quote: partyFlyerWithCakeSale,
      deadline: null,
    };
    expect(isLlmNoiseAction(llmWrappedParty)).toBe(true);
    expect(
      normalizeLlmOutput(JSON.stringify({ items: [llmWrappedParty] }), {
        today: TODAY,
        source: "photo",
        sourceText: partyFlyerWithCakeSale,
      }).actions,
    ).toEqual([]);

    const legitimatePayment = "Der indbetales 200 kr. på Box: 2104VQ";
    expect(isProceedsToClassFundOnly(legitimatePayment)).toBe(false);
    const payActions = extractHeuristicActions(legitimatePayment, {
      today: TODAY,
      source: "post",
      child: "Freja",
    });
    expect(payActions).toHaveLength(1);
    expect(payActions[0]?.type).toBe("betaling");
    expect(payActions[0]?.amountDkk).toBe(200);
    expect(payActions[0]?.mobilePayBox).toBe("2104VQ");
  });

  it("suppresses undated attendance-scope meta-prose and daycare cubby reminders while keeping dated cubby requests", () => {
    const metaProseCases = [
      "Alle arrangementer - med undtagelse af forældrehygge...",
      "Alle arrangementer - med undtagelse af forældrehygge - er kun for klassens børn.",
      "Ved alle arrangementer gælder at søskende ikke kan deltage.",
    ];
    for (const line of metaProseCases) {
      expect(isStandingPolicyRule(line)).toBe(true);
      expect(isNoiseSegment(line)).toBe(true);
      expect(
        extractHeuristicActions(line, { today: TODAY, source: "post" }),
      ).toEqual([]);
      expect(
        isLlmNoiseAction({
          type: "husk",
          title: "Forældrehygge",
          quote: line,
          deadline: null,
        }),
      ).toBe(true);
    }

    const datedInvite = extractHeuristicActions(
      "Forældrehygge fredag d. 4/12 kl. 15.00-17.00 (kun for forældre, ikke søskende).",
      { today: TODAY, source: "post" },
    );
    expect(datedInvite).toHaveLength(1);
    expect(datedInvite[0]?.date).toBe("2026-12-04");

    const undatedCubby = "Husk: at tjekke jeres barns kurv for skiftetøj";
    expect(isStandingPolicyRule(undatedCubby)).toBe(true);
    expect(
      extractHeuristicActions(undatedCubby, { today: TODAY, source: "post" }),
    ).toEqual([]);
    expect(
      extractHeuristicActions("Husk skiftetøj i kurven", {
        today: TODAY,
        source: "post",
      }),
    ).toEqual([]);
    expect(
      isLlmNoiseAction({
        type: "husk",
        title: "Tjek kurv for skiftetøj",
        quote: undatedCubby,
        deadline: null,
      }),
    ).toBe(true);

    const fridayCubby = extractHeuristicActions("Tjek kurven inden fredag", {
      today: TODAY,
      source: "post",
    });
    expect(fridayCubby).toHaveLength(1);
    expect(fridayCubby[0]?.deadline).toBe("2026-12-04");

    const tomorrowCubby = extractHeuristicActions(
      "Tjek kurven inden i morgen",
      {
        today: TODAY,
        source: "post",
      },
    );
    expect(tomorrowCubby).toHaveLength(1);
    expect(tomorrowCubby[0]?.deadline).toBe("2026-12-01");
  });

  it("parses DD/MM-YY dates, inherits single-date subjectHint onto undated items, and expires past events", () => {
    expect(extractExplicitDates("Skolefest d. 12/11-26", TODAY)).toEqual([
      "2026-11-12",
    ]);
    expect(extractExplicitDates("Opstart d. 12/1-26", TODAY)).toEqual([
      "2026-01-12",
    ]);
    expect(extractExplicitDates("Lejrskole 12/11-15/11", TODAY)).toEqual([
      "2026-11-12",
      "2026-11-15",
    ]);

    const undatedBody = "Husk at medbringe egen kop og drikkedunk.";
    const futureActions = extractHeuristicActions(undatedBody, {
      today: "2026-11-10",
      source: "photo",
      subjectHint: "Skolefest d. 12/11-26",
    });
    expect(futureActions).toHaveLength(1);
    expect(futureActions[0]?.date).toBe("2026-11-12");

    expect(
      extractHeuristicActions(undatedBody, {
        today: TODAY,
        source: "photo",
        subjectHint: "Skolefest d. 12/11-26",
      }),
    ).toEqual([]);

    expect(
      triageMessageOrPost({
        title: "Skolefest d. 12/11-26",
        bodyText: undatedBody,
        today: TODAY,
        publishedDateIso: "2026-11-05",
      }).actions,
    ).toEqual([]);

    const llmUndatedJson = JSON.stringify({
      items: [
        {
          date: null,
          deadline: null,
          type: "husk",
          title: "Medbring egen kop",
          quote: undatedBody,
        },
      ],
    });
    expect(
      normalizeLlmOutput(llmUndatedJson, {
        today: TODAY,
        source: "photo",
        subjectHint: "Skolefest d. 12/11-26",
      }).actions,
    ).toEqual([]);
    const llmFuture = normalizeLlmOutput(llmUndatedJson, {
      today: "2026-11-10",
      source: "photo",
      subjectHint: "Skolefest d. 12/11-26",
    });
    expect(llmFuture.actions).toHaveLength(1);
    expect(llmFuture.actions[0]?.date).toBe("2026-11-12");
  });

  it("never overwrites Årshjul multi-date threads or items with explicit dates/deadlines", () => {
    const aarshjulActions = extractHeuristicActions(
      [
        "Husk at medbringe drikkedunk.",
        "18/12-26: Juleafslutning for hele skolen.",
        "15/1-27: Skolefest i hallen.",
      ].join("\n\n"),
      {
        today: TODAY,
        source: "post",
        subjectHint: "Årshjul 2026/2027 (opdateret 12/11-26)",
      },
    );
    expect(aarshjulActions.map((a) => a.date)).toEqual([
      null,
      "2026-12-18",
      "2027-01-15",
    ]);

    const multiDateHintOut = normalizeLlmOutput(
      JSON.stringify({
        items: [
          {
            date: "2027-01-15",
            deadline: null,
            type: "husk",
            title: "Skolefest",
            quote: "15/1-27: Skolefest i hallen.",
          },
          {
            date: null,
            deadline: null,
            type: "husk",
            title: "Medbring drikkedunk",
            quote: "Husk at medbringe drikkedunk.",
          },
        ],
      }),
      {
        today: TODAY,
        source: "post",
        subjectHint: "Vigtige datoer: 12/11-26 og 18/12-26",
      },
    );
    expect(multiDateHintOut.actions).toHaveLength(2);
    expect(multiDateHintOut.actions[0]?.date).toBe("2027-01-15");
    expect(multiDateHintOut.actions[1]?.date).toBeNull();

    const deadlineItemOut = normalizeLlmOutput(
      JSON.stringify({
        items: [
          {
            date: null,
            deadline: "2026-12-04",
            type: "svarfrist",
            title: "Tilmelding",
            quote: "Tilmelding senest fredag d. 4/12.",
          },
        ],
      }),
      {
        today: TODAY,
        source: "post",
        subjectHint: "Skolefest d. 12/11-26",
      },
    );
    expect(deadlineItemOut.actions).toHaveLength(1);
    expect(deadlineItemOut.actions[0]?.date).toBeNull();
    expect(deadlineItemOut.actions[0]?.deadline).toBe("2026-12-04");
  });
});
