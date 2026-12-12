import { describe, expect, it } from "vitest";
import * as aula from "../src/aula.ts";
import * as core from "../src/core.ts";
import * as compat from "../src/index.ts";

describe("skole-parser/aula schedule, rollover & presence helpers", () => {
  it("recognizes live Aula 'Gået' and 'Gået selv' checked-out states by default", () => {
    expect(aula.shouldFlipToTomorrow({ presenceState: "Gået" })).toEqual({
      showTomorrow: true,
      reason: "picked_up",
    });
    expect(aula.shouldFlipToTomorrow({ presenceState: "gået selv" })).toEqual({
      showTomorrow: true,
      reason: "picked_up",
    });
    expect(aula.shouldFlipToTomorrow({ presenceState: "Gaaet" })).toEqual({
      showTomorrow: true,
      reason: "picked_up",
    });
    expect(aula.shouldFlipToTomorrow({ presenceState: "SFO" })).toEqual({
      showTomorrow: false,
      reason: "today",
    });
  });

  it("keeps aula-schedule-utils out of core while exposing via aula and index", () => {
    expect("resolveNextSchoolDayIso" in core).toBe(false);
    expect("consolidateTimetableLessons" in core).toBe(false);
    expect("formatPickedUpShort" in core).toBe(false);
    expect(compat.resolveNextSchoolDayIso).toBe(aula.resolveNextSchoolDayIso);
    expect(compat.consolidateTimetableLessons).toBe(
      aula.consolidateTimetableLessons,
    );
    expect(compat.formatPickedUpShort).toBe(aula.formatPickedUpShort);
  });

  it("rolls Friday evening flip, Saturday, and Sunday forward to Monday with Danish labels", () => {
    // 2026-12-11 is Friday; 2026-12-12 is Saturday; 2026-12-13 is Sunday; 2026-12-14 is Monday
    expect(aula.resolveNextSchoolDayIso("2026-12-11", false)).toBe(
      "2026-12-11",
    );
    expect(aula.resolveNextSchoolDayIso("2026-12-11", true)).toBe("2026-12-14");
    expect(aula.resolveNextSchoolDayIso("2026-12-12", false)).toBe(
      "2026-12-14",
    );
    expect(aula.resolveNextSchoolDayIso("2026-12-13", false)).toBe(
      "2026-12-14",
    );
    expect(aula.resolveNextSchoolDayIso("2026-12-14", true)).toBe("2026-12-15");

    expect(aula.isWeekendRollover("2026-12-11", false)).toBe(false);
    expect(aula.isWeekendRollover("2026-12-11", true)).toBe(true);
    expect(aula.isWeekendRollover("2026-12-12", false)).toBe(true);
    expect(aula.isWeekendRollover("2026-12-14", true)).toBe(false);

    expect(aula.formatDanishActiveDayLabel("2026-12-11", "2026-12-11")).toBe(
      "I dag",
    );
    expect(aula.formatDanishActiveDayLabel("2026-12-14", "2026-12-15")).toBe(
      "I morgen",
    );
    expect(aula.formatDanishActiveDayLabel("2026-12-11", "2026-12-14")).toBe(
      "Mandag 14/12",
    );
    expect(aula.formatDanishActiveDayLabel("2026-12-12", "2026-12-14")).toBe(
      "Mandag 14/12",
    );
  });

  it("cleans teacher names, VIKAR prefixes, and Danish subject abbreviations", () => {
    expect(aula.cleanDanishLessonSubject("DAN, Søren Hansen")).toBe("Dansk");
    expect(aula.cleanDanishLessonSubject("IDR, VIKAR: Mette Madsen")).toBe(
      "Idræt",
    );
    expect(aula.cleanDanishLessonSubject("VIKAR: MAT")).toBe("Matematik");
    expect(aula.cleanDanishLessonSubject("Mini SFO, Kasper Lind")).toBe("SFO");
    expect(aula.cleanDanishLessonSubject("N/T., Lene Berg")).toBe("Natur/Tek");
    expect(aula.cleanDanishLessonSubject("Billedkunst")).toBe("Billedkunst");
  });

  it("suppresses co-teacher overlays and merges adjacent double lessons", () => {
    const raw = [
      {
        subject: "IDR, VIKAR: Anders Holm",
        start: "08:00",
        end: "08:45",
        note: "Hal 1",
      },
      { subject: "PÆD, Mette Berg", start: "08:00", end: "08:45", note: "12" },
      {
        subject: "IDR, VIKAR: Anders Holm",
        start: "08:45",
        end: "09:30",
        note: "Hal 1",
      },
      {
        subject: "DAN, Søren Hansen",
        start: "10:00",
        end: "10:45",
        note: "04",
      },
      {
        subject: "Støt, Kasper Lind",
        start: "10:00",
        end: "10:45",
        note: "04",
      },
      {
        subject: "DAN, Søren Hansen",
        start: "10:45",
        end: "11:30",
        note: "04",
      },
      { subject: "TIMA, Lene Holm", start: "12:15", end: "13:00", note: "12" },
      {
        subject: "Mini SFO, Søren Hansen",
        start: "12:15",
        end: "13:00",
        note: "04",
      },
    ];

    const consolidated = aula.consolidateTimetableLessons(raw);
    expect(consolidated).toEqual([
      { subject: "Idræt", start: "08:00", end: "09:30", note: "Hal 1" },
      { subject: "Dansk", start: "10:00", end: "11:30", note: "04" },
      { subject: "SFO", start: "12:15", end: "13:00", note: "04" },
    ]);

    // Standalone overlay with no competing main lesson is kept cleanly
    const solo = aula.consolidateTimetableLessons([
      {
        subject: "Støtte, Mette Berg",
        start: "13:00",
        end: "13:45",
        note: null,
      },
    ]);
    expect(solo).toEqual([
      { subject: "Støtte", start: "13:00", end: "13:45", note: null },
    ]);
  });

  it("shortens Aula exitWith parent names cleanly", () => {
    expect(aula.formatPickedUpShort("Anders Jensen (Far)")).toBe("Far");
    expect(aula.formatPickedUpShort("Sofie Hansen (Mor)")).toBe("Mor");
    expect(aula.formatPickedUpShort("Mormor Kirsten")).toBe("Mormor");
    expect(aula.formatPickedUpShort("N/A")).toBeNull();
    expect(aula.formatPickedUpShort("")).toBeNull();
    expect(aula.formatPickedUpShort(null)).toBeNull();
  });
});
