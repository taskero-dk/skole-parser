import { describe, expect, it } from "vitest";
import {
  classifyAudienceStream,
  deriveTimetableGearFallbacks,
  type ExtractedAction,
  extractUgeplanTimetableLessons,
  resolveDefaultPlanWeek,
  shouldFlipToTomorrow,
  stripTimetableBoilerplate,
} from "../src/index.ts";

function makeAction(overrides: Partial<ExtractedAction>): ExtractedAction {
  return {
    id: "act-1",
    source: "prose",
    date: "2026-11-27",
    deadline: null,
    type: "husk",
    title: "Eksempel",
    timePlace: null,
    rsvpPhone: null,
    mobilePayBox: null,
    amountDkk: null,
    url: null,
    quote: "Eksempeltekst",
    prepLeadDays: 1,
    smsRsvpHref: null,
    ...overrides,
  };
}

describe("daily-driver & EasyIQ timetable helpers", () => {
  it("strips EasyIQ Generelt om ugen banner while keeping actionable lines", () => {
    const cleaned = stripTimetableBoilerplate(
      [
        "Generelt om ugen",
        "08:00 - 11:30 Dansk og matematik",
        "Husk svømmetøj torsdag.",
      ].join("\n"),
    );

    expect(cleaned).not.toContain("Generelt om ugen");
    expect(cleaned).not.toContain("08:00 - 11:30");
    expect(cleaned).toContain("Husk svømmetøj torsdag.");
  });

  it("derives timetable gear fallbacks and suppresses covered or cancelled days", () => {
    const lessons = [
      { child: "Freja", date: "2026-11-27", subject: "Idræt" },
      { child: "Freja", date: "2026-11-27", subject: "Idræt" },
      { child: "Emil", date: "2026-11-27", subject: "Idræt" },
      { child: "Freja", date: "2026-11-30", subject: "Svømning" },
      { child: "Emil", date: "2026-12-01", subject: "Udeskole" },
    ];
    const existing = [
      makeAction({
        id: "cancel-emil",
        child: "Emil",
        date: "2026-11-27",
        type: "aendring",
        title: "Ingen idræt fredag (skemaændring)",
        quote: "Ingen idræt fredag grundet juleklippedagen.",
      }),
      makeAction({
        id: "swim-freja",
        child: "Freja",
        date: "2026-11-30",
        type: "husk",
        title: "Husk svømmetøj mandag",
        quote: "Vi skal i svømmehallen mandag.",
      }),
    ];

    const fallbacks = deriveTimetableGearFallbacks(lessons, existing);
    expect(fallbacks).toHaveLength(2);
    expect(fallbacks.map((f) => `${f.child}:${f.title}`)).toEqual([
      "Freja:Husk idrætstøj (fra skema)",
      "Emil:Husk udetøj til udeskole (fra skema)",
    ]);
    expect(fallbacks[0]?.source).toBe("timetable");
  });

  it("classifies kid_packing vs parent_task streams cleanly", () => {
    expect(classifyAudienceStream(makeAction({ type: "husk" }))).toBe(
      "kid_packing",
    );
    expect(classifyAudienceStream(makeAction({ type: "tur" }))).toBe(
      "kid_packing",
    );
    expect(classifyAudienceStream(makeAction({ type: "svarfrist" }))).toBe(
      "parent_task",
    );
    expect(classifyAudienceStream(makeAction({ type: "betaling" }))).toBe(
      "parent_task",
    );
    expect(
      classifyAudienceStream(
        makeAction({ type: "husk", mobilePayBox: "1234AB" }),
      ),
    ).toBe("parent_task");
    expect(
      classifyAudienceStream(
        makeAction({
          type: "svarfrist",
          title: "Deadline for aflevering af månedsopgaven i matematik",
          quote: "Deadline for aflevering af månedsopgaven i matematik.",
        }),
      ),
    ).toBe("kid_packing");
    expect(
      classifyAudienceStream(
        makeAction({
          type: "svarfrist",
          title: "Inden onsdag har medbragt et rengjort konserves glas",
          quote:
            "Det er derfor vigtigt at alle inden onsdag har medbragt et rengjort konserves glas.",
        }),
      ),
    ).toBe("kid_packing");
    expect(
      classifyAudienceStream(
        makeAction({
          type: "svarfrist",
          title: "Bestille morgenmad til sidste skoledag – frist 11/12",
          quote: "SIDSTE FRIST FOR BESTILLING ER FREDAG D. 11.12.26 KL 12.00",
        }),
      ),
    ).toBe("parent_task");
    expect(
      classifyAudienceStream(
        makeAction({
          type: "svarfrist",
          title: "Sidste frist for tilmelding til julefesten",
          quote:
            "Husk der er sidste frist for tilmelding til julefesten på fredag.",
        }),
      ),
    ).toBe("parent_task");
  });

  it("flips to tomorrow on checkout/evening and ignores noisy Aula states", () => {
    expect(shouldFlipToTomorrow({ presenceState: "Hentet" })).toEqual({
      showTomorrow: true,
      reason: "picked_up",
    });
    expect(shouldFlipToTomorrow({ presenceState: "Gået_selv" })).toEqual({
      showTomorrow: true,
      reason: "picked_up",
    });
    expect(
      shouldFlipToTomorrow({
        presenceState: "Ikke kommet",
        isEveningWindow: false,
      }),
    ).toEqual({
      showTomorrow: false,
      reason: "today",
    });
    expect(
      shouldFlipToTomorrow({
        presenceState: "unknown",
        isEveningWindow: true,
      }),
    ).toEqual({
      showTomorrow: true,
      reason: "evening",
    });
  });

  it("selects naeste_uge on weekends and denne_uge on weekdays", () => {
    expect(resolveDefaultPlanWeek(6)).toBe("naeste_uge");
    expect(resolveDefaultPlanWeek(0)).toBe("naeste_uge");
    expect(resolveDefaultPlanWeek(1)).toBe("denne_uge");
    expect(resolveDefaultPlanWeek(5)).toBe("denne_uge");
  });

  it("extracts ugeplan timetable lessons for idræt/bibliotek and suppresses cancelled idræt", () => {
    const ugeplan = [
      "Generelt om ugen",
      "Vi har bibliotek torsdag og ingen idræt fredag.",
      "Mandag 30/11",
      "08:00-08:45 Idræt",
      "Torsdag 03/12",
      "10:45-11:30 Dansk",
      "Vælg selv, trivsel og bibliotek",
      "Fredag 04/12",
      "12:15-13:45 Børnehaveklassen",
      "Idræt",
    ].join("\n");

    const lessons = extractUgeplanTimetableLessons(
      ugeplan,
      "2026-11-30",
      "Emil",
    );
    expect(lessons).toEqual([
      { child: "Emil", date: "2026-11-30", subject: "Idræt" },
      {
        child: "Emil",
        date: "2026-12-03",
        subject: "Vælg selv, trivsel og bibliotek",
      },
      { child: "Emil", date: "2026-12-04", subject: "Idræt" },
    ]);

    const existing = [
      makeAction({
        id: "cancel-fri",
        child: "Emil",
        date: "2026-12-04",
        type: "aendring",
        title: "Ingen idræt (skemaændring)",
        quote: "Ingen idræt fredag pga. fællesdag.",
      }),
    ];
    const fallbacks = deriveTimetableGearFallbacks(lessons, existing);
    expect(fallbacks.map((f) => `${f.date}:${f.title}`)).toEqual([
      "2026-11-30:Husk idrætstøj (fra skema)",
      "2026-12-03:Husk biblioteksbøger (fra skema)",
    ]);
  });
});
