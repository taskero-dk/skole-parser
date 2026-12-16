import { describe, expect, it } from "vitest";
import {
  computeGregorianEasterIso,
  deriveTimetableGearFallbacks,
  type ExtractedAction,
  expandCalendarSpanIsoDates,
  getDanishSchoolHolidayName,
  isDanishSchoolHoliday,
  isDayOffText,
  reconcileFamilyAulaPlan,
  type UgeplanDocLike,
} from "../src/index.ts";

const makeUgeDoc = (overrides: Partial<UgeplanDocLike>): UgeplanDocLike => ({
  id: overrides.id ?? "EasyIQ:albert:naeste_uge",
  childName: overrides.childName ?? "Albert",
  weekKey: overrides.weekKey ?? "naeste_uge",
  isoWeek: overrides.isoWeek ?? "2026-W52",
  provider: overrides.provider ?? "EasyIQ",
  plainText: overrides.plainText ?? "",
  sections: overrides.sections ?? [],
  ...overrides,
});

const makeAction = (overrides: Partial<ExtractedAction>): ExtractedAction => ({
  id: overrides.id ?? "a1",
  child: "Albert",
  source: "prose",
  date: "2026-12-24",
  deadline: null,
  type: "husk",
  title: "Husk biblioteksbøger",
  timePlace: null,
  rsvpPhone: null,
  mobilePayBox: null,
  amountDkk: null,
  url: null,
  quote: "Torsdag skal vi på biblioteket.",
  prepLeadDays: 1,
  smsRsvpHref: null,
  ...overrides,
});

describe("Danish school holidays & multi-day off-day suppression", () => {
  it("computes Gregorian Easter and nationwide Danish school holidays accurately", () => {
    expect(computeGregorianEasterIso(2025)).toBe("2025-04-20");
    expect(computeGregorianEasterIso(2026)).toBe("2026-04-05");
    expect(computeGregorianEasterIso(2027)).toBe("2027-03-28");

    expect(getDanishSchoolHolidayName("2026-01-01")).toBe("Nytårsdag");
    expect(getDanishSchoolHolidayName("2026-04-02")).toBe("Skærtorsdag");
    expect(getDanishSchoolHolidayName("2026-04-03")).toBe("Langfredag");
    expect(getDanishSchoolHolidayName("2026-04-05")).toBe("Påskedag");
    expect(getDanishSchoolHolidayName("2026-04-06")).toBe("2. påskedag");
    expect(getDanishSchoolHolidayName("2026-05-14")).toBe(
      "Kristi Himmelfartsdag",
    );
    expect(getDanishSchoolHolidayName("2026-05-24")).toBe("Pinsedag");
    expect(getDanishSchoolHolidayName("2026-05-25")).toBe("2. pinsedag");
    expect(getDanishSchoolHolidayName("2026-06-05")).toBe("Grundlovsdag");
    expect(getDanishSchoolHolidayName("2026-12-24")).toBe("Juleaftensdag");
    expect(getDanishSchoolHolidayName("2026-12-25")).toBe("1. juledag");
    expect(getDanishSchoolHolidayName("2026-12-26")).toBe("2. juledag");
    expect(getDanishSchoolHolidayName("2026-12-31")).toBe("Nytårsaftensdag");

    // Store Bededag (abolished from 2024) and regular school days are not holidays
    expect(isDanishSchoolHoliday("2026-05-01")).toBe(false);
    expect(isDanishSchoolHoliday("2026-12-17")).toBe(false);
    expect(isDanishSchoolHoliday("2026-12-21")).toBe(false);
  });

  it("expands UTC Z and Copenhagen all-day/multi-day calendar spans without CET spillover", () => {
    expect(
      expandCalendarSpanIsoDates(
        "2026-12-01T00:00:00Z",
        "2026-12-01T23:59:59Z",
        "2026-12-01",
        "2026-12-02",
        "00:59",
      ),
    ).toEqual(["2026-12-01"]);

    expect(
      expandCalendarSpanIsoDates(
        "2026-12-21T00:00:00+01:00",
        "2026-12-26T00:00:00+01:00",
        "2026-12-21",
        "2026-12-26",
        "00:00",
      ),
    ).toEqual([
      "2026-12-21",
      "2026-12-22",
      "2026-12-23",
      "2026-12-24",
      "2026-12-25",
    ]);

    expect(
      expandCalendarSpanIsoDates(
        "2026-12-21T00:00:00",
        "2026-12-25T23:59:59",
        "2026-12-21",
        "2026-12-25",
        "23:59",
      ),
    ).toEqual([
      "2026-12-21",
      "2026-12-22",
      "2026-12-23",
      "2026-12-24",
      "2026-12-25",
    ]);
  });

  it("suppresses (fra ugeplan) and (fra skema) gear reminders on 24/12, 25/12, and other Danish holidays", () => {
    const w52Doc = makeUgeDoc({
      plainText: [
        "2026-12-24 · Børnehaveklassen",
        "Bibliotek",
        "2026-12-25 · Idræt",
        "08:00-09:30 Idræt",
      ].join("\n"),
      sections: [
        { heading: "2026-12-24 · Børnehaveklassen", body: "Bibliotek" },
        { heading: "2026-12-25 · Idræt", body: "08:00-09:30 Idræt" },
      ],
    });
    const w51Doc = makeUgeDoc({
      id: "EasyIQ:albert:denne_uge",
      weekKey: "denne_uge",
      isoWeek: "2026-W51",
      plainText: [
        "2026-12-17 · Børnehaveklassen",
        "Bibliotek",
        "2026-12-18 · Idræt",
        "08:00-09:30 Idræt",
      ].join("\n"),
      sections: [
        { heading: "2026-12-17 · Børnehaveklassen", body: "Bibliotek" },
        { heading: "2026-12-18 · Idræt", body: "08:00-09:30 Idræt" },
      ],
    });

    const proseUgeOnChristmas = makeAction({
      id: "uge-xmas-bib",
      date: "2026-12-24",
      title: "Husk biblioteksbøger",
    });
    const bdayOnJan3 = makeAction({
      id: "bday-jan3",
      child: "Arthur",
      source: "calendar",
      date: "2027-01-03",
      type: "foedselsdag",
      title: "Klassekammerat Anton (9 år) har fødselsdag",
      quote: "Anton har fødselsdag d. 3/1.",
    });

    const res = reconcileFamilyAulaPlan({
      todayIso: "2026-12-16",
      calendarLessons: [
        { child: "Albert", date: "2026-12-24", subject: "Bibliotek" },
        { child: "Albert", date: "2026-12-25", subject: "Idræt" },
        { child: "Albert", date: "2026-04-02", subject: "Idræt" },
      ],
      weekPlanDocs: [w51Doc, w52Doc],
      extractedActions: [proseUgeOnChristmas, bdayOnJan3],
      actionSourceMap: {
        [proseUgeOnChristmas.id]: `uge:${w52Doc.id}`,
        [bdayOnJan3.id]: "calendar",
      },
    });

    expect(
      res.actions.filter(
        (a) => a.date === "2026-12-24" || a.date === "2026-12-25",
      ),
    ).toEqual([]);
    expect(res.silentPeAlerts).toEqual([]);
    expect(res.actions.map((a) => `${a.date}:${a.title}`)).toEqual([
      "2026-12-17:Husk biblioteksbøger (fra ugeplan)",
      "2026-12-18:Husk idrætstøj (fra ugeplan)",
      "2027-01-03:Klassekammerat Anton (9 år) har fødselsdag",
    ]);
  });

  it("recognizes holiday titles and multi-day ranges without falsely blocking farewell wishes", () => {
    expect(isDayOffText("Juleaftensdag")).toBe(true);
    expect(isDayOffText("1. juledag")).toBe(true);
    expect(isDayOffText("Helligdag")).toBe(true);
    expect(isDayOffText("Lukkedag")).toBe(true);
    expect(isDayOffText("Kr. Himmelfartsdag")).toBe(true);
    expect(isDayOffText("2. pinsedag")).toBe(true);
    expect(isDayOffText("Grundlovsdag")).toBe(true);
    expect(isDayOffText("Rigtig god juleferie til jer alle!")).toBe(false);
    expect(isDayOffText("Tilmelding til juleferie 0.D")).toBe(false);
    expect(isDayOffText("Tøm garderoben inden juleferien")).toBe(false);

    // Lesson-level Fridag/Ferie suppresses sibling gear lessons on the same day
    const directFallbacks = deriveTimetableGearFallbacks(
      [
        { child: "Albert", date: "2026-12-21", subject: "Fridag" },
        { child: "Albert", date: "2026-12-21", subject: "Idræt" },
        { child: "Albert", date: "2026-12-22", subject: "Ferie" },
        { child: "Albert", date: "2026-12-22", subject: "Bibliotek" },
        { child: "Albert", date: "2026-12-18", subject: "Idræt" },
      ],
      [],
    );
    expect(directFallbacks.map((a) => `${a.date}:${a.title}`)).toEqual([
      "2026-12-18:Husk idrætstøj (fra skema)",
    ]);

    // Contrast clause keeps 18/12 (sidste skoledag) active while expanding 21/12 - 3/1
    const w51Intro = makeUgeDoc({
      id: "EasyIQ:albert:w51",
      weekKey: "denne_uge",
      isoWeek: "2026-W51",
      sections: [
        {
          heading: "2026-12-14 · Generelt om ugen",
          body: "Fredag 18/12 er sidste skoledag, derefter juleferie fra 21/12 til 3/1. Rigtig god juleferie!",
        },
        { heading: "2026-12-18 · Idræt", body: "08:00-09:00 Idræt" },
      ],
      plainText:
        "2026-12-14 · Generelt om ugen\nFredag 18/12 er sidste skoledag, derefter juleferie fra 21/12 til 3/1. Rigtig god juleferie!\n2026-12-18 · Idræt\n08:00-09:00 Idræt",
    });
    const w52HeadingOnly = makeUgeDoc({
      id: "EasyIQ:albert:w52",
      weekKey: "naeste_uge",
      isoWeek: "2026-W52",
      sections: [
        { heading: "2026-12-21 · Idræt", body: "08:00-09:00 Idræt" },
        { heading: "2026-12-22 · Bibliotek", body: "" },
      ],
      plainText:
        "2026-12-21 · Idræt\n08:00-09:00 Idræt\n2026-12-22 · Bibliotek",
    });

    const reconciled = reconcileFamilyAulaPlan({
      todayIso: "2026-12-16",
      calendarLessons: [],
      weekPlanDocs: [w51Intro, w52HeadingOnly],
      extractedActions: [],
    });
    expect(reconciled.actions.map((a) => `${a.date}:${a.title}`)).toEqual([
      "2026-12-18:Husk idrætstøj (fra ugeplan)",
    ]);

    // Section heading with date + off-day title and empty body suppresses same-day gear
    const headingDayOffDoc = makeUgeDoc({
      id: "EasyIQ:albert:w52-head",
      sections: [
        { heading: "2026-12-22 · Fridag", body: "" },
        { heading: "2026-12-22 · Bibliotek", body: "" },
      ],
      plainText: "2026-12-22 · Fridag\n2026-12-22 · Bibliotek",
    });
    const headRes = reconcileFamilyAulaPlan({
      todayIso: "2026-12-16",
      calendarLessons: [],
      weekPlanDocs: [headingDayOffDoc],
      extractedActions: [],
    });
    expect(headRes.actions).toEqual([]);
  });
});
