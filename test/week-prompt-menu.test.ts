import { describe, expect, it } from "vitest";
import {
  buildCompactExtractionPrompt,
  extractDeadlineFromText,
  extractHeuristicActions,
  isNoiseSegment,
  normalizeLlmOutput,
  parseDanishDate,
} from "../src/index.ts";

describe("Week-scoped deadline & compact GGUF regressions", () => {
  it("keeps week-scoped W48 weekdays in W48 on 2026-11-27 and drops past items", () => {
    const todayFri = "2026-11-27";
    const w48Monday = "2026-11-23";

    for (const phrase of [
      "onsdag",
      "på onsdag",
      "inden onsdag",
      "senest onsdag",
      "til onsdag",
    ]) {
      expect(
        parseDanishDate(phrase, todayFri, w48Monday, {
          allowRollForward: true,
        }),
      ).toBe("2026-11-25");
      expect(
        parseDanishDate(phrase, todayFri, w48Monday, {
          rollForwardToday: todayFri,
        }),
      ).toBe("2026-11-25");
    }

    expect(
      parseDanishDate("næste onsdag", todayFri, w48Monday, {
        allowRollForward: true,
      }),
    ).toBe("2026-12-02");

    const jarClause = "Inden onsdag har medbragt et rengjort konserves glas";
    expect(extractDeadlineFromText(jarClause, todayFri, w48Monday)).toBe(
      "2026-11-25",
    );
    expect(
      extractHeuristicActions(jarClause, {
        today: todayFri,
        child: "Emil",
        source: "prose",
        weekStartIso: w48Monday,
      }),
    ).toHaveLength(0);

    const llmDropped = normalizeLlmOutput(
      JSON.stringify({
        items: [
          {
            date_text: "inden onsdag",
            date: null,
            deadline: "2026-12-02",
            type: "svarfrist",
            title: jarClause,
            quote: `Det er derfor vigtigt at alle ${jarClause.toLowerCase()}.`,
          },
        ],
      }),
      {
        today: todayFri,
        child: "Emil",
        source: "prose",
        weekStartIso: w48Monday,
      },
    );
    expect(llmDropped.actions).toHaveLength(0);
  });

  it("preserves +7d roll-forward when weekStartIso is omitted, future-scoped, or uses næste", () => {
    const todayFri = "2026-11-27";
    const w48Monday = "2026-11-23";
    const w49Monday = "2026-11-30";
    const jarClause = "Inden onsdag har medbragt et rengjort konserves glas";

    expect(extractDeadlineFromText(jarClause, todayFri)).toBe("2026-12-02");
    expect(
      parseDanishDate("på onsdag", todayFri, undefined, {
        allowRollForward: true,
      }),
    ).toBe("2026-12-02");

    const undatedSnippet = extractHeuristicActions(jarClause, {
      today: todayFri,
      child: "Emil",
      source: "post",
    });
    expect(undatedSnippet).toHaveLength(1);
    expect(undatedSnippet[0]?.deadline).toBe("2026-12-02");

    const freshTodayPost = extractHeuristicActions(jarClause, {
      today: todayFri,
      child: "Emil",
      source: "post",
      publishedDateIso: todayFri,
    });
    expect(freshTodayPost).toHaveLength(1);
    expect(freshTodayPost[0]?.deadline).toBe("2026-12-02");

    const nextWeekScoped = extractHeuristicActions(jarClause, {
      today: todayFri,
      child: "Emil",
      source: "prose",
      weekStartIso: w49Monday,
    });
    expect(nextWeekScoped).toHaveLength(1);
    expect(nextWeekScoped[0]?.deadline).toBe("2026-12-02");

    const explicitNext = extractHeuristicActions(
      "Inden næste onsdag har medbragt et rengjort konserves glas",
      {
        today: todayFri,
        child: "Emil",
        source: "prose",
        weekStartIso: w48Monday,
      },
    );
    expect(explicitNext).toHaveLength(1);
    expect(explicitNext[0]?.deadline).toBe("2026-12-02");
  });

  it("instructs single-line minified JSON output in compact GGUF prompt", () => {
    const chunkText = "Husk gummistøvler til skovtur fredag 27/11.";
    const prompt = buildCompactExtractionPrompt({
      today: "2026-11-27",
      weekLabel: "2026-W48",
      sourceLabel: "EasyIQ ugeplan",
      chunkText,
    });
    expect(prompt).toContain(
      "Returnér KUN kompakt JSON på ÉN enkelt linje uden linjeskift eller mellemrum:",
    );
    expect(prompt.length - chunkText.length).toBeLessThan(650);
  });

  it("suppresses pure menu headers in isNoiseSegment while keeping real food/canteen actions", () => {
    expect(isNoiseSegment("Menuplan uge 49")).toBe(true);
    expect(isNoiseSegment("Ugemenu")).toBe(true);
    expect(isNoiseSegment("Madplan uge 48")).toBe(true);
    expect(isNoiseSegment("Nordskolens Kantine menu uge 49")).toBe(true);
    expect(isNoiseSegment("Sønderby Diner uge 49")).toBe(true);

    expect(isNoiseSegment("Medbring madpakke")).toBe(false);
    expect(isNoiseSegment("Husk madpakke og drikkedunk på fredag")).toBe(false);
    expect(isNoiseSegment("Salatbaren er lukket fredag")).toBe(false);
    expect(isNoiseSegment("lukket salatbar")).toBe(false);
    expect(
      isNoiseSegment("Menuplan uge 48: Salatbaren er lukket fredag d. 27/11."),
    ).toBe(false);
  });
});
