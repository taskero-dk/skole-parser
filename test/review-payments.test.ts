import { expect, it } from "vitest";
import {
  extractHeuristicActions,
  reconcileFamilyAulaPlan,
} from "../src/index.ts";

it("keeps distinct deadlines for two class fees collected in one box", () => {
  const todayIso = "2026-11-30";
  const fees = [
    "Betal 100 kr til klassekassen på MobilePay Box 1122AA senest 4/12.",
    "Betal 350 kr til lejrskole på MobilePay Box 1122AA senest 11/12.",
  ].flatMap((text) =>
    extractHeuristicActions(text, {
      today: todayIso,
      child: "Emil",
      source: "post",
    }),
  );
  expect(fees).toHaveLength(2);
  for (const extractedActions of [fees, [...fees].reverse()]) {
    const plan = reconcileFamilyAulaPlan({
      todayIso,
      calendarLessons: [],
      weekPlanDocs: [],
      extractedActions,
    });
    expect(plan.actions.map((a) => [a.amountDkk, a.deadline])).toEqual([
      [100, "2026-12-04"],
      [350, "2026-12-11"],
    ]);
  }
});
