import { describe, expect, it } from "vitest";
import {
  applyOnnxGateToActions,
  extractHeuristicActions,
  isActionableCalendarEntry,
  isHardAnchoredOnnxAction,
  type OnnxGateScore,
  prepareTextChunks,
  resolveActionCompletionKind,
} from "../src/index.ts";

const TODAY = "2026-12-15";

const makeStoejScore = (stoej: number): OnnxGateScore => ({
  label: "stoej",
  confidence: stoej,
  probs: {
    stoej,
    pakke: (1 - stoej) / 3,
    opgave: (1 - stoej) / 3,
    aendring: (1 - stoej) / 3,
  },
});

describe("Timed Danish school theme days & anchored practical outdoor clothing prep", () => {
  it("extracts the synthetic airlock malerdag + outdoor prep prose with date 2026-12-20 and time 08:30", () => {
    const text =
      "Klasse 4.B starter tirsdag d. 20. december kl. 8.30 med malerdag i Skovbakkeskolen, hvor eleverne skal male store billeder i naturen. Der er tænkt på praktisk tøj til udendørs arbejde, så tjek vejret inden I tager afsted.";

    const actions = extractHeuristicActions(text, {
      today: TODAY,
      source: "prose",
      child: "Emil",
    });

    expect(actions).toHaveLength(1);
    const action = actions[0];
    expect(action).toBeDefined();
    expect(action?.date).toBe("2026-12-20");
    expect(action?.timePlace).toBe("kl. 8.30");
    expect(action?.type).toBe("husk");
    expect(action?.child).toBe("Emil");
    expect(action?.title.toLowerCase()).toContain("malerdag");
    expect(action?.title.toLowerCase()).toContain("praktisk tøj");
    expect(action?.quote).toContain("malerdag");
    expect(action?.quote).toContain("praktisk tøj til udendørs arbejde");
    if (action) {
      expect(resolveActionCompletionKind(action)).toBe("pakket");
      expect(isHardAnchoredOnnxAction(action)).toBe(true);
    }
  });

  it("extracts both sentences independently when standalone or split across paragraphs", () => {
    const sent1Only = extractHeuristicActions(
      "Klasse 4.B starter tirsdag d. 20. december kl. 8.30 med malerdag i Skovbakkeskolen, hvor eleverne skal male store billeder i naturen.",
      { today: TODAY, source: "prose", child: "Emil" },
    );
    expect(sent1Only).toHaveLength(1);
    expect(sent1Only[0]?.date).toBe("2026-12-20");
    expect(sent1Only[0]?.timePlace).toBe("kl. 8.30");
    expect(sent1Only[0]?.title.toLowerCase()).toContain("malerdag");

    const splitParas = extractHeuristicActions(
      "Tirsdag d. 20. december:\n\nDer er tænkt på praktisk tøj til udendørs arbejde, så tjek vejret inden I tager afsted.",
      { today: TODAY, source: "prose", child: "Emil" },
    );
    expect(splitParas).toHaveLength(1);
    expect(splitParas[0]?.date).toBe("2026-12-20");
    expect(splitParas[0]?.type).toBe("husk");
    if (splitParas[0]) {
      expect(resolveActionCompletionKind(splitParas[0])).toBe("pakket");
      expect(isHardAnchoredOnnxAction(splitParas[0])).toBe(true);
    }
  });

  it("extracts general Danish dated/timed theme days and anchored soft clothing prep variants", () => {
    const positives: Array<{
      text: string;
      expectedDate: string;
      expectedTime?: string;
      expectPakket?: boolean;
    }> = [
      {
        text: "Onsdag d. 16. december kl. 8.15 begynder 3.A med temadag om klima.",
        expectedDate: "2026-12-16",
        expectedTime: "8.15",
      },
      {
        text: "Torsdag d. 17/12 har hele indskolingen projektdag fra kl. 9.00.",
        expectedDate: "2026-12-17",
        expectedTime: "9.00",
      },
      {
        text: "Fredag d. 18. december holder skolen idrætsdag på boldbanen.",
        expectedDate: "2026-12-18",
      },
      {
        text: "Mandag d. 21/12 starter 5.B kl. 8.45 med trivselsdag i klassen.",
        expectedDate: "2026-12-21",
        expectedTime: "8.45",
      },
      {
        text: "Torsdag kl. 9.30 har 2.B skovdag med naturværksted.",
        expectedDate: "2026-12-17",
        expectedTime: "9.30",
      },
      {
        text: "Fredag d. 18/12 holder 1.A bagedag i skolekøkkenet.",
        expectedDate: "2026-12-18",
      },
      {
        text: "Onsdag d. 16/12 er der værkstedsdag i 4.A. Eleverne bør have gammelt tøj på, der må blive beskidt.",
        expectedDate: "2026-12-16",
        expectPakket: true,
      },
      {
        text: "Fredag d. 18. december er der lege-dag i børnehaveklassen kl. 10.00.",
        expectedDate: "2026-12-18",
        expectedTime: "10.00",
      },
      {
        text: "Torsdag d. 17. december anbefaler vi udendørstøj og tøj efter vejret til formiddagens aktiviteter.",
        expectedDate: "2026-12-17",
        expectPakket: true,
      },
      {
        text: "Mandag d. 21. december har vi affaldsdag kl. 8.30, så kom i tøj til udendørs aktiviteter.",
        expectedDate: "2026-12-21",
        expectedTime: "8.30",
        expectPakket: true,
      },
      {
        text: "Onsdag d. 16. december skal 4.B have tøj der må blive snavset til ler-værkstedet.",
        expectedDate: "2026-12-16",
        expectPakket: true,
      },
    ];

    for (const tc of positives) {
      const actions = extractHeuristicActions(tc.text, {
        today: TODAY,
        source: "prose",
        child: "Emil",
      });
      expect(actions, `Expected action for: ${tc.text}`).toHaveLength(1);
      expect(actions[0]?.date).toBe(tc.expectedDate);
      if (tc.expectedTime) {
        expect(actions[0]?.timePlace).toContain(tc.expectedTime);
      }
      if (tc.expectPakket && actions[0]) {
        expect(resolveActionCompletionKind(actions[0])).toBe("pakket");
      }
    }

    expect(
      isActionableCalendarEntry("Malerdag kl. 8.30", {
        dateIso: "2026-12-20",
        todayIso: TODAY,
      }),
    ).toBe(true);

    const prep = prepareTextChunks("08:30-12:00 Malerdag i naturen", {
      today: TODAY,
      child: "Emil",
    });
    expect(prep.chunks[0]?.text).toContain("Malerdag");
  });

  it("hard-anchors dated theme days and practical clothing prep against ONNX stoej suppression", () => {
    const options = {
      today: TODAY,
      source: "prose" as const,
      child: "Emil",
    };
    const text =
      "Klasse 4.B starter tirsdag d. 20. december kl. 8.30 med malerdag i Skovbakkeskolen, hvor eleverne skal male store billeder i naturen. Der er tænkt på praktisk tøj til udendørs arbejde, så tjek vejret inden I tager afsted.";
    const heuristicActions = extractHeuristicActions(text, options);
    expect(heuristicActions).toHaveLength(1);

    const clothingOnly = extractHeuristicActions(
      "Fredag d. 18. december skal børnene have tøj efter vejret og udendørstøj på.",
      options,
    );
    expect(clothingOnly).toHaveLength(1);

    const combined = [...heuristicActions, ...clothingOnly];
    for (const action of combined) {
      expect(isHardAnchoredOnnxAction(action)).toBe(true);
    }

    const gated = applyOnnxGateToActions({
      heuristicActions: combined,
      heuristicGateScores: combined.map(() => makeStoejScore(0.96)),
      options,
    });
    expect(gated.suppressedCount).toBe(0);
    expect(gated.actions).toHaveLength(2);
  });

  it("returns 0 actions on routine subjects, standing/habitual rules, past recaps, and weather chatter", () => {
    const negatives = [
      "Klasse 4.B starter tirsdag kl. 8.00 med dansk",
      "Vi begynder onsdag kl. 9.00 med matematik",
      "Torsdag kl. 10.15 har vi billedkunst",
      "Fredag kl. 11.30 har klassen engelsk og historie",
      "Husk generelt altid praktisk tøj i SFO",
      "Vi plejer at have udedag hver onsdag",
      "Børnene skal altid have skiftetøj i garderoben",
      "Om onsdagen har vi udedag. Der er tænkt på praktisk tøj til udendørs leg.",
      "Der er tænkt på praktisk tøj til udendørs arbejde, så tjek vejret inden I tager afsted.",
      "Eleverne havde en dejlig malerdag i går og malede store billeder",
      "Vi havde en super temadag i sidste uge",
      "4.B havde en fantastisk projektdag i tirsdags",
      "Dejligt vejr i frikvarteret i dag",
      "Sæt kryds i kalenderen: Vi planlægger temadag d. 22/1, mere info følger",
    ];

    for (const text of negatives) {
      const actions = extractHeuristicActions(text, {
        today: TODAY,
        source: "prose",
        child: "Emil",
      });
      expect(actions, `Expected 0 actions for: ${text}`).toHaveLength(0);
    }
  });
});
