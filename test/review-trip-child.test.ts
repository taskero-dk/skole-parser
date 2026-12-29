import { expect, it } from "vitest";
import {
  calendarEntryToAction,
  reconcileFamilyAulaPlan,
} from "../src/index.ts";

it("only anchors a packing reminder to a compatible child's trip", () => {
  const trip = {
    ...calendarEntryToAction({
      date: "2026-12-03",
      rawDate: "3/12",
      text: "Skovtur",
      child: "Emil",
    }),
    type: "tur" as const,
  };
  for (const child of ["Maja", "Emil"]) {
    const pack = {
      ...trip,
      id: "p",
      type: "husk" as const,
      title: "Husk madpakke",
      quote: "Husk madpakke",
      child,
      date: null,
    };
    const plan = reconcileFamilyAulaPlan({
      todayIso: "2026-11-30",
      calendarLessons: [],
      weekPlanDocs: [],
      extractedActions: [trip, pack],
    });
    const reminder = plan.actions.find((a) => a.id === "p");
    expect(reminder?.date).toBe(child === "Emil" ? trip.date : null);
  }
});
