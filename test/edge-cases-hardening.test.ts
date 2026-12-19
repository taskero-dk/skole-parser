import { describe, expect, it } from "vitest";
import {
  deriveTimetableGearFallbacks,
  extractHeuristicActions,
  reconcileFamilyAulaPlan,
  stripTimetableBoilerplate,
} from "../src/index.ts";

describe("skole-parser remaining edge cases & regressions", () => {
  it("extracts lost-and-found emptying deadline notices grounded to 17/12", () => {
    const actions = extractHeuristicActions(
      "Der ligger meget glemt tøj i garderoben – vi tømmer det torsdag den 17/12, lige efter skoledagen er slut.",
      { today: "2026-12-09", source: "post", subjectHint: "Glemt tøj" },
    );
    expect(actions.length).toBeGreaterThanOrEqual(1);
    const hit = actions[0];
    expect(hit?.deadline ?? hit?.date).toBe("2026-12-17");
    expect(["svarfrist", "husk"]).toContain(hit?.type);

    const multiPara = extractHeuristicActions(
      "Hej.\n\nSå er det igen tid til at få tømt glemt tøj stativerne.\n\nvi tømmer det torsdag den 17/12, lige efter skoledagen er slut.",
      { today: "2026-12-09", source: "prose", subjectHint: "glemt tøj" },
    );
    expect(multiPara.some((a) => (a.deadline ?? a.date) === "2026-12-17")).toBe(
      true,
    );
  });

  it("extracts evening SFO opening notices from structured calendar lines and prose", () => {
    const cal = extractHeuristicActions("14/12: Aftenåbning i SFO", {
      today: "2026-12-09",
      source: "prose",
    });
    expect(cal).toHaveLength(1);
    expect(cal[0]?.date).toBe("2026-12-14");
    expect(cal[0]?.title.toLowerCase()).toContain("aftenåbning");

    const prose = extractHeuristicActions(
      "Mandag d. 14/12 er der aftenåbning i SFO indtil kl. 20:00.",
      { today: "2026-12-09", source: "post" },
    );
    expect(prose.some((a) => a.date === "2026-12-14")).toBe(true);
  });

  it("keeps standalone 'SFO madpakke' lines stripped as routine boilerplate while preserving explicit bring lines", () => {
    const raw = "Mandag 14/12\nSFO madpakke\nTirsdag 15/12\nSFO madpakke";
    expect(stripTimetableBoilerplate(raw)).not.toContain("SFO madpakke");
    expect(
      extractHeuristicActions(raw, { today: "2026-12-13", source: "prose" }),
    ).toEqual([]);

    const actionable = extractHeuristicActions(
      "Mandag 14/12: Husk ekstra madpakke til SFO.",
      { today: "2026-12-13", source: "prose" },
    );
    expect(actionable).toHaveLength(1);
    expect(actionable[0]?.date).toBe("2026-12-14");
    expect(actionable[0]?.title.toLowerCase()).toContain("madpakke");
  });

  it("keeps morning PE (08:00-09:30) for midday/afternoon half-day excursions while suppressing PE on full-day excursions", () => {
    const morningPe = {
      child: "Lukas",
      date: "2026-12-16",
      subject: "Idræt",
      note: "08:00-09:30",
    };

    const middayRange = deriveTimetableGearFallbacks(
      [
        morningPe,
        {
          child: "Lukas",
          date: "2026-12-16",
          subject: "Tur til museum",
          note: "11:00-14:00",
        },
      ],
      [],
    );
    expect(middayRange.some((a) => /idræt/i.test(a.title))).toBe(true);

    const proseHalfDay = reconcileFamilyAulaPlan({
      todayIso: "2026-12-14",
      calendarLessons: [morningPe],
      weekPlanDocs: [
        {
          id: "w51",
          weekKey: "denne_uge",
          isoWeek: "2026-W51",
          provider: "EasyIQ",
          childName: "Lukas",
          plainText: "Onsdag 16/12: Tur til planetariet afgang kl. 12:00.",
          sections: [],
        },
      ],
      extractedActions: extractHeuristicActions(
        "Onsdag 16/12: Tur til planetariet afgang kl. 12:00.",
        { today: "2026-12-14", child: "Lukas", source: "prose" },
      ),
    });
    expect(proseHalfDay.actions.some((a) => /idræt/i.test(a.title))).toBe(true);

    const fullDay = deriveTimetableGearFallbacks(
      [
        morningPe,
        {
          child: "Lukas",
          date: "2026-12-16",
          subject: "Heldagsudflugt til naturskolen",
        },
      ],
      [],
    );
    expect(fullDay.some((a) => /idræt/i.test(a.title))).toBe(false);

    const overlapping = deriveTimetableGearFallbacks(
      [
        morningPe,
        {
          child: "Lukas",
          date: "2026-12-16",
          subject: "Tur til museum",
          note: "08:30-12:00",
        },
      ],
      [],
    );
    expect(overlapping.some((a) => /idræt/i.test(a.title))).toBe(false);
  });
});
