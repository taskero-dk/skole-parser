import { expect, it } from "vitest";
import {
  consolidateTimetableLessons,
  reconcileFamilyAulaPlan,
} from "../src/index.ts";

it("keeps a live second period after a cancelled first period", () => {
  const subject = "Idræt";
  const first = { subject, start: "08:00", end: "08:45", note: "Aflyst" };
  const last = { subject, start: "08:45", end: "09:30", note: "Hal 1" };
  const slots = consolidateTimetableLessons([first, last]);
  const result = reconcileFamilyAulaPlan({
    todayIso: "2026-11-30",
    calendarLessons: slots.map((s) => ({
      subject: s.subject,
      note: s.note,
      child: "Emil",
      date: "2026-12-04",
    })),
    extractedActions: [],
    weekPlanDocs: [],
  });
  expect(result.fallbacks).toHaveLength(1);
  expect(slots).toEqual([first, last]);
  expect(
    consolidateTimetableLessons([{ ...first, note: last.note }, last]),
  ).toHaveLength(1);
});
