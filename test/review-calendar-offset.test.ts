import { expect, it } from "vitest";
import { calendarEntryToAction, generateIcs } from "../src/index.ts";

it("converts offset timestamps to UTC before writing DTSTAMP", () => {
  const item = calendarEntryToAction({
    date: "2026-12-03",
    rawDate: "3/12",
    text: "Skovtur",
  });
  const calendar = (dtstampIso: string) => generateIcs([item], { dtstampIso });
  expect(calendar("2026-12-02T00:30:00+01:00")).toBe(
    calendar("2026-12-01T23:30:00Z"),
  );
  expect(calendar("2026-12-02T23:30:00-03:00")).toContain(
    "DTSTAMP:20261203T023000Z",
  );
  expect(calendar("2026-12-02")).toContain("DTSTAMP:20261202T000000Z");
});
