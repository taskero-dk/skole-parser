import { describe, expect, it } from "vitest";
import { extractDanishPhone } from "../src/contact-extractors.ts";
import {
  buildCompactExtractionPrompt,
  buildImageExtractionPrompt,
  buildTextExtractionPrompt,
  classifyItemType,
  extractExplicitDates,
  extractHeuristicActions,
  getMondayOfIsoWeekUtc,
  normalizeLlmOutput,
  parseDanishDate,
  resolveScopedIsoWeek,
} from "../src/index.ts";
import { getIsoWeekForDate } from "../src/skema-rules.ts";

describe("ISO Week 53 & year-boundary time-travel", () => {
  it("handles 53-week ISO years (2026-W53) and rejects non-existent 2027-W53", () => {
    expect(getIsoWeekForDate("2026-12-28")).toBe("2026-W53");
    expect(getIsoWeekForDate("2026-12-29")).toBe("2026-W53");
    expect(getIsoWeekForDate("2027-01-03")).toBe("2026-W53");
    expect(getIsoWeekForDate("2027-01-04")).toBe("2027-W01");

    expect(getMondayOfIsoWeekUtc("2026-W53")).toBe("2026-12-28");
    expect(getMondayOfIsoWeekUtc("2027-W01")).toBe("2027-01-04");
    expect(getMondayOfIsoWeekUtc("2027-W53")).toBeNull();
  });

  it("resolves uge 2 forward across Dec -> Jan instead of backward to 2026-W02", () => {
    expect(
      resolveScopedIsoWeek("Ingen svømning i uge 2", "2026-W53", true),
    ).toBe("2027-W02");
    expect(resolveScopedIsoWeek("Ingen idræt i uge 2", "2026-W52", true)).toBe(
      "2027-W02",
    );
    expect(
      resolveScopedIsoWeek("Tilbageblik fra uge 53", "2027-W01", false),
    ).toBe("2026-W53");
  });

  it("computes dynamic prompt year rules across 2026-12-29 .. 2027-08-10 with zero hardcoded 2026", () => {
    const decPrompt = buildTextExtractionPrompt({
      today: "2026-12-29",
      weekLabel: "uge 53",
      sourceLabel: "Aula",
      chunkText: "Husk svømning 14/1",
    });
    expect(decPrompt).toContain("aug–dec = 2026");
    expect(decPrompt).toContain("tilhører 2027");
    expect(parseDanishDate("14/1", "2026-12-29")).toBe("2027-01-14");

    for (const [today, weekLabel] of [
      ["2027-01-04", "uge 1"],
      ["2027-03-15", "uge 11"],
      ["2027-06-25", "uge 25"],
    ] as const) {
      const full = buildTextExtractionPrompt({
        today,
        weekLabel,
        sourceLabel: "Aula",
        chunkText: "Husk 15/3",
      });
      const compact = buildCompactExtractionPrompt({
        today,
        weekLabel,
        sourceLabel: "Aula",
        chunkText: "Husk 15/3",
      });
      const image = buildImageExtractionPrompt({ today, weekLabel });
      expect(full).not.toContain("2026");
      expect(compact).not.toContain("2026");
      expect(image).not.toContain("2026");
      expect(full).toContain("jan–jul tilhører i år (2027)");
      expect(compact).toContain("jan-jul=2027");
    }

    const augPrompt = buildTextExtractionPrompt({
      today: "2027-08-10",
      weekLabel: "uge 32",
      sourceLabel: "Aula",
      chunkText: "Skolestart 14/1",
    });
    expect(augPrompt).not.toContain("2026");
    expect(augPrompt).toContain("aug–dec = 2027");
    expect(augPrompt).toContain("tilhører 2028");
    expect(parseDanishDate("15/3", "2027-01-04")).toBe("2027-03-15");
    expect(parseDanishDate("25/6", "2027-03-15")).toBe("2027-06-25");
    expect(parseDanishDate("1/9", "2027-06-25")).toBe("2027-09-01");
    expect(parseDanishDate("14/1", "2027-08-10")).toBe("2028-01-14");
  });
});

describe("Slash fractions, dot sections, and real Danish dates", () => {
  it("rejects recipe fractions, school class fractions, speeds, and dot section numbers", () => {
    const nonDates = [
      "1/2 liter mælk",
      "1/4 dl fløde",
      "3/4 kg mel",
      "4/5 klasse",
      "4/5. kl",
      "vi kører 80 km/t på turen",
      "4/5 km/t",
      "kapitel 3.4",
      "kap. 3.4",
      "afsnit 2.1",
      "opgave 3.4",
      "opg. 3.4",
      "side 3.4",
      "kl. 3.4",
    ];
    for (const sample of nonDates) {
      expect(extractExplicitDates(sample, "2027-03-15"), sample).toEqual([]);
      expect(parseDanishDate(sample, "2027-03-15"), sample).toBeNull();
    }
  });

  it("preserves explicit school dates in non-unit contexts", () => {
    expect(extractExplicitDates("4/5 tur til skoven", "2027-03-15")).toEqual([
      "2027-05-04",
    ]);
    expect(extractExplicitDates("Møde 4/5 kl. 10.00", "2027-03-15")).toEqual([
      "2027-05-04",
    ]);
    expect(
      extractExplicitDates("Lørdag d. 12/12 kl. 13-16", "2026-11-30"),
    ).toEqual(["2026-12-12"]);
  });
});

describe("Cancellation precedence and strict RSVP phone extraction", () => {
  it("classifies cancelled or refunded paid events as aendring rather than betaling", () => {
    expect(classifyItemType("Turen til zoo (50 kr.) er aflyst")).toBe(
      "aendring",
    );
    expect(
      classifyItemType("Lejrskole (200 kr.) tilbagebetales pga. aflysning"),
    ).toBe("aendring");

    const llm = normalizeLlmOutput(
      JSON.stringify({
        items: [
          {
            date: "2027-03-18",
            deadline: null,
            type: "betaling",
            title: "Turen til zoo (50 kr.) er aflyst",
            rsvp_or_pay: "50 kr.",
            quote: "Turen til zoo (50 kr.) er aflyst torsdag 18/3.",
          },
        ],
      }),
      {
        today: "2027-03-15",
        sourceText: "Turen til zoo (50 kr.) er aflyst torsdag 18/3.",
      },
    );
    expect(llm.actions).toHaveLength(1);
    expect(llm.actions[0]?.type).toBe("aendring");
  });

  it("requires phone/SMS/RSVP cues and rejects bare 8-digit order or invoice numbers", () => {
    expect(extractDanishPhone("Ordrenr 12345678")).toBeNull();
    expect(extractDanishPhone("Faktura: 87654321")).toBeNull();
    expect(extractDanishPhone("Referencenummer 12345678")).toBeNull();
    expect(extractDanishPhone("Se 12345678 i vedhæftet fil")).toBeNull();

    expect(extractDanishPhone("SMS 12345678")).toBe("12345678");
    expect(extractDanishPhone("Skriv til +45 12 34 56 78")).toBe("12345678");
    expect(extractDanishPhone("SU på tlf. 87 65 43 21")).toBe("87654321");
    expect(extractDanishPhone("Svar til 20304050 senest fredag")).toBe(
      "20304050",
    );

    const heuristicNoCue = extractHeuristicActions(
      "Husk tur til biblioteket torsdag 18/3. Ordrenr 12345678.",
      { today: "2027-03-15", source: "prose" },
    );
    expect(heuristicNoCue[0]?.rsvpPhone).toBeNull();
    expect(heuristicNoCue[0]?.smsRsvpHref).toBeNull();

    const heuristicSms = extractHeuristicActions(
      "Tilmeld til klassefest fredag 19/3 via SMS 12345678.",
      { today: "2027-03-15", source: "prose" },
    );
    expect(heuristicSms[0]?.rsvpPhone).toBe("12345678");
    expect(heuristicSms[0]?.smsRsvpHref).toMatch(/^sms:12345678\?body=/);
  });
});

describe("LLM source-grounding gate in normalizeLlmOutput", () => {
  it("clears hallucinated amountDkk and mobilePayBox while keeping grounded values", () => {
    const sourceText = "Husk tur til skoven torsdag 18/3. Medbring madpakke.";
    const out = normalizeLlmOutput(
      JSON.stringify({
        items: [
          {
            date: "2027-03-18",
            deadline: null,
            type: "tur",
            title: "Tur til skoven med madpakke",
            rsvp_or_pay: "150 kr. MobilePay 998877 SMS 12345678",
            quote: "Husk tur til skoven torsdag 18/3.",
          },
        ],
      }),
      { today: "2027-03-15", sourceText },
    );
    expect(out.actions).toHaveLength(1);
    expect(out.actions[0]?.amountDkk).toBeNull();
    expect(out.actions[0]?.mobilePayBox).toBeNull();
    expect(out.actions[0]?.rsvpPhone).toBeNull();
    expect(out.actions[0]?.smsRsvpHref).toBeNull();

    const groundedOut = normalizeLlmOutput(
      JSON.stringify({
        items: [
          {
            date: "2027-03-26",
            deadline: "2027-03-22",
            type: "betaling",
            title: "Betal lejrskole",
            rsvp_or_pay: "1250 kr. MobilePay 1234AB SMS 20304050",
            quote: "Betal 1.250 kr. via MobilePay 1234AB og send SMS 20304050.",
          },
        ],
      }),
      {
        today: "2027-03-15",
        sourceText:
          "Lejrskole fredag 26/3. Betal 1.250 kr. senest 22/3 på MobilePay 1234AB og send SMS 20304050.",
      },
    );
    expect(groundedOut.actions).toHaveLength(1);
    expect(groundedOut.actions[0]?.amountDkk).toBe(1250);
    expect(groundedOut.actions[0]?.mobilePayBox).toBe("1234AB");
    expect(groundedOut.actions[0]?.rsvpPhone).toBe("20304050");
    expect(groundedOut.actions[0]?.smsRsvpHref).toMatch(/^sms:20304050\?body=/);
  });

  it("drops ungrounded betaling items and totally hallucinated items", () => {
    const out = normalizeLlmOutput(
      JSON.stringify({
        items: [
          {
            date: "2027-03-18",
            deadline: null,
            type: "betaling",
            title: "Betal klassekasse på torsdag",
            rsvp_or_pay: "100 kr.",
            quote: "Betal 100 kr. til klassekassen på torsdag.",
          },
          {
            date: "2027-04-02",
            deadline: null,
            type: "husk",
            title: "Medbring malerforklæde",
            quote: "Husk malerforklæde 2/4.",
          },
        ],
      }),
      {
        today: "2027-03-15",
        sourceText: "Vi skal læse i biblioteket torsdag 18/3.",
      },
    );
    expect(out.actions).toEqual([]);
  });

  it("clears rsvpPhone when sourceText has bare 8 digits without RSVP cue and replaces ungrounded quotes", () => {
    const sourceText =
      "Skolefest på skolen torsdag 18/3. Billetordre 12345678 udleveres ved indgangen.";
    const out = normalizeLlmOutput(
      JSON.stringify({
        items: [
          {
            date: "2027-03-18",
            deadline: null,
            type: "husk",
            title: "Skolefest på skolen",
            rsvp_or_pay: "12345678",
            quote:
              "Forældre bedes medbringe kagefad og drikkevarer til hele aulaen.",
          },
        ],
      }),
      { today: "2027-03-15", sourceText },
    );
    expect(out.actions).toHaveLength(1);
    expect(out.actions[0]?.rsvpPhone).toBeNull();
    expect(out.actions[0]?.smsRsvpHref).toBeNull();
    expect(out.actions[0]?.quote).toBe("Skolefest på skolen torsdag 18/3.");
  });
});
