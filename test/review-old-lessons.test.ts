import { expect, it } from "vitest";
import { reconcileFamilyAulaPlan } from "../src/index.ts";

it("does not produce new packing tasks for past fixed lessons", () => {
  const result = reconcileFamilyAulaPlan({
    todayIso: "2026-11-30",
    calendarLessons: ["2026-11-27", "2026-11-30", "2026-12-01"].map((date) => ({
      date,
      child: "Emil",
      subject: "Idræt",
    })),
    weekPlanDocs: [],
    extractedActions: [],
  });
  expect(result.fallbacks.map((a) => a.date)).toEqual([
    "2026-11-30",
    "2026-12-01",
  ]);
});
