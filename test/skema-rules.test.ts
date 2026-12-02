import { describe, expect, it } from "vitest";
import {
  classifyItemType,
  deriveTimetableGearFallbacks,
  type ExtractedAction,
  extractHeuristicActions,
  extractUgeplanTimetableLessons,
  isActionableCalendarEntry,
  isDayOffText,
  isExcursionText,
  isLlmNoiseAction,
  isThemeWeekText,
  sortActionsByPriority,
} from "../src/index.ts";

const TODAY = "2026-11-26";

function makeAction(overrides: Partial<ExtractedAction>): ExtractedAction {
  return {
    id: overrides.id ?? "act-1",
    child: "Alma",
    source: "prose",
    date: "2026-11-30",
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

describe("Danish Aula Skema rules in skole-parser (Sections 1, 3, 4, 5)", () => {
  it("never treats EasyIQ Generelt om ugen title as an event/action while reading its body", () => {
    expect(isActionableCalendarEntry("Generelt om ugen")).toBe(false);
    expect(isActionableCalendarEntry("2026-11-30 · Generelt om ugen")).toBe(
      false,
    );
    expect(isActionableCalendarEntry("Generelt om ugen - Uge 49")).toBe(false);
    expect(
      isLlmNoiseAction({
        title: "Generelt om ugen",
        quote: "Vi øver læsning i hele uge 49.",
        type: "husk",
        deadline: null,
      }),
    ).toBe(true);
    expect(
      isLlmNoiseAction({
        title: "2026-11-30 · Generelt om ugen",
        quote: "Husk godt humør.",
        type: "husk",
        deadline: null,
      }),
    ).toBe(true);

    const extracted = extractHeuristicActions(
      "2026-11-30 · Generelt om ugen\nHusk drikkedunk torsdag 3/12.\n\nVi øver bogstaver hele ugen.",
      {
        today: TODAY,
        child: "Alma",
        source: "prose",
        weekStartIso: "2026-11-30",
      },
    );
    expect(extracted).toHaveLength(1);
    expect(extracted[0]?.title.toLowerCase()).toContain("drikkedunk");
    expect(extracted[0]?.date).toBe("2026-12-03");
  });

  it("detects theme weeks and suspends timetable gear fallbacks for that week", () => {
    for (const kw of [
      "Fordybelsesuge i 2.A",
      "Vi har temauge om natur",
      "Emneuge: Vikingetid",
      "Projektuge i uge 49",
    ]) {
      expect(isThemeWeekText(kw)).toBe(true);
      expect(isActionableCalendarEntry(kw)).toBe(false);
    }
    expect(isThemeWeekText("Ingen temauge i denne uge")).toBe(false);

    const lessons = [
      { child: "Alma", date: "2026-11-30", subject: "Idræt" },
      { child: "Alma", date: "2026-12-02", subject: "Svømning" },
      { child: "Emil", date: "2026-11-30", subject: "Idræt" },
    ];
    const fallbacks = deriveTimetableGearFallbacks(lessons, [], {
      themeWeeks: [{ child: "Alma", isoWeek: "2026-W49" }],
    });
    expect(fallbacks.map((f) => `${f.child}:${f.title}`)).toEqual([
      "Emil:Husk idrætstøj (fra skema)",
    ]);
  });

  it("enforces strict gear rules: Idræt/IdrætSFO/Gymnastik/Svømning/Udeskole/Bibliotek/minibib vs Bevægelse guard", () => {
    const lessons = [
      { child: "Alma", date: "2026-11-30", subject: "IdrætSFO" },
      { child: "Alma", date: "2026-12-01", subject: "Gymnastik" },
      { child: "Alma", date: "2026-12-02", subject: "Svømning" },
      { child: "Alma", date: "2026-12-03", subject: "Udeskole" },
      { child: "Alma", date: "2026-12-04", subject: "Minibib" },
      { child: "Emil", date: "2026-11-30", subject: "Bevægelse" },
      { child: "Emil", date: "2026-12-01", subject: "bevægelsesbånd" },
      { child: "Emil", date: "2026-12-02", subject: "Bevægelsesrummet" },
      { child: "Emil", date: "2026-12-03", subject: "Motion" },
      { child: "Emil", date: "2026-12-04", subject: "Sport" },
      {
        child: "Emil",
        date: "2026-12-04",
        subject: "Bevægelse i gymnastiksal",
      },
    ];
    const fallbacks = deriveTimetableGearFallbacks(lessons, []);
    expect(fallbacks.map((f) => `${f.child}:${f.date}:${f.title}`)).toEqual([
      "Alma:2026-11-30:Husk idrætstøj (fra skema)",
      "Alma:2026-12-01:Husk idrætstøj (fra skema)",
      "Alma:2026-12-02:Husk badetøj og håndklæde (fra skema)",
      "Alma:2026-12-03:Husk udetøj til udeskole (fra skema)",
      "Alma:2026-12-04:Husk biblioteksbøger (fra skema)",
    ]);

    const ugeLessons = extractUgeplanTimetableLessons(
      [
        "Mandag 30/11",
        "08:00-08:45 Bevægelse",
        "09:00-09:45 Bevægelsesbånd",
        "10:00-10:45 Bevægelsesrummet",
        "11:00-11:30 Motion og sport",
        "Tirsdag 1/12",
        "08:00-09:00 IdrætSFO",
        "10:00-10:30 Minibib",
      ].join("\n"),
      "2026-11-30",
      "Emil",
    );
    expect(ugeLessons).toEqual([
      { child: "Emil", date: "2026-12-01", subject: "IdrætSFO" },
      { child: "Emil", date: "2026-12-01", subject: "Minibib" },
    ]);

    for (const word of [
      "Bevægelse",
      "bevægelsesbånd",
      "Bevægelsesrummet",
      "motion",
      "sport",
    ]) {
      expect(
        isLlmNoiseAction({
          title: "Husk idrætstøj",
          quote: `Tirsdag har klassen ${word}.`,
          type: "husk",
          deadline: null,
        }),
      ).toBe(true);
      expect(
        extractHeuristicActions(`Tirsdag 1/12: Vi har ${word}.`, {
          today: TODAY,
          child: "Emil",
          source: "prose",
        }),
      ).toHaveLength(0);
    }
  });

  it("suppresses timetable gear fallbacks on covered, excursion, cancelled, and day-off dates", () => {
    const lessons = [
      { child: "Alma", date: "2026-11-30", subject: "Idræt" },
      { child: "Alma", date: "2026-12-01", subject: "Svømning" },
      { child: "Alma", date: "2026-12-02", subject: "Udeskole" },
      { child: "Alma", date: "2026-12-03", subject: "Idræt" },
      { child: "Alma", date: "2026-12-04", subject: "Bibliotek" },
      { child: "Emil", date: "2026-12-03", subject: "Idræt" },
    ];
    const existing: ExtractedAction[] = [
      makeAction({
        id: "covered-gym",
        child: "Alma",
        date: "2026-11-30",
        type: "husk",
        title: "Husk idrætstøj",
        quote: "Husk idrætstøj mandag.",
      }),
      makeAction({
        id: "trip-tue",
        child: "Alma",
        date: "2026-12-01",
        type: "tur",
        title: "Vi tager bussen til Roskilde",
        quote: "Vi tager bussen til Roskilde.",
      }),
      makeAction({
        id: "cancel-wed",
        child: "Alma",
        date: "2026-12-02",
        type: "aendring",
        title: "Udeskole skal ikke medbringes: udetøj",
        quote: "Udetøj skal ikke medbringes.",
      }),
      makeAction({
        id: "off-thu",
        child: "Alma",
        date: "2026-12-03",
        type: "aendring",
        title: "Alma holder fri",
        quote: "Alma holder fri torsdag.",
      }),
      makeAction({
        id: "trip-fri",
        child: "Alma",
        date: "2026-12-04",
        type: "husk",
        title: "Fagdag ud af huset",
        quote: "Vi skal cykle rundt i byen.",
      }),
      makeAction({
        id: "salatbar-emil",
        child: "Emil",
        date: "2026-12-03",
        type: "aendring",
        title: "Salatbaren lukket – ekstra madpakke",
        quote: "Salatbaren er lukket torsdag.",
      }),
    ];

    const fallbacks = deriveTimetableGearFallbacks(lessons, existing);
    expect(fallbacks.map((f) => `${f.child}:${f.date}:${f.title}`)).toEqual([
      "Emil:2026-12-03:Husk idrætstøj (fra skema)",
    ]);

    expect(classifyItemType("Fagdag ud af huset torsdag")).toBe("tur");
    expect(classifyItemType("Vi tager toget kl. 09:00")).toBe("tur");
    expect(classifyItemType("Vi skal cykle rundt i skoven")).toBe("tur");
    expect(isExcursionText("Vi tager bussen til museet")).toBe(true);
    expect(isExcursionText("Udflugt aflyst")).toBe(false);
    expect(isDayOffText("Salatbaren er lukket")).toBe(false);
    expect(isDayOffText("Ferie-registrering til juleferien")).toBe(false);
    expect(isDayOffText("Tidligt fri kl. 12")).toBe(false);
    expect(isDayOffText("Alma er syg")).toBe(true);
    expect(isDayOffText("Skolen er lukket")).toBe(true);
  });

  it("sorts packing, excursions, schedule changes, and Gå-selv ahead of lektier while suppressing ordinary teaching", () => {
    const sameDate = "2026-12-03";
    const items: ExtractedAction[] = [
      makeAction({
        id: "lektier",
        date: sameDate,
        deadline: sameDate,
        type: "svarfrist",
        title: "Lektier: Dansk opgave afleveres senest 3/12",
        quote: "Dansk opgave afleveres senest 3/12.",
      }),
      makeAction({
        id: "husk-pack",
        date: sameDate,
        type: "husk",
        title: "Husk idrætstøj (fra skema)",
        quote: "Skoleskemaet viser idræt.",
      }),
      makeAction({
        id: "go-self",
        date: sameDate,
        type: "husk",
        title: "Gå-selv kl. 14:45",
        quote: "Alma må gå selv kl. 14:45.",
      }),
      makeAction({
        id: "trip",
        date: sameDate,
        type: "tur",
        title: "Udflugt til museet",
        quote: "Vi tager toget til museet.",
      }),
      makeAction({
        id: "aendring",
        date: sameDate,
        type: "aendring",
        title: "Ingen idræt i ugeplanen (står i skemaet)",
        quote: "Tjek Generelt om ugen.",
      }),
    ];

    const sorted = sortActionsByPriority(items, TODAY);
    expect(sorted.map((a) => a.id)).toEqual([
      "aendring",
      "trip",
      "go-self",
      "husk-pack",
      "lektier",
    ]);

    expect(
      extractHeuristicActions(
        "08:00-09:30 Dansk\nVi arbejder med brøker.\nLæsebogen s. 14-18 hele ugen.",
        { today: TODAY, child: "Alma", source: "prose" },
      ),
    ).toHaveLength(0);
    expect(
      isLlmNoiseAction({
        title: "Dansk lektier",
        quote: "Lektier til torsdag i dansk.",
        type: "husk",
        deadline: null,
      }),
    ).toBe(true);
  });
});
