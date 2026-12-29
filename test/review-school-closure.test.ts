import { expect, it } from "vitest";
import { reconcileFamilyAulaPlan } from "../src/index.ts";

it("uses the child's calendar day off when checking for omitted PE", () => {
  const lesson = { child: "Maja", date: "2026-12-04", subject: "Idræt" };
  const plainText = [
    "Mandag 30/11",
    "Dansk: Vi læser i læsebogen og skriver historier om vinter.",
    "Tirsdag 1/12",
    "Matematik: Vi regner med plus og minus i hæftet hele formiddagen.",
    "Onsdag 2/12",
    "Natur/teknologi: Vi arbejder med årstider og dyr i skoven.",
    "Torsdag 3/12",
    "Engelsk og billedkunst: Vi klipper og tegner til juleudstillingen.",
    "Fredag 4/12",
    "Musik og hygge i klassen frem til klokken 13.",
  ].join("\n");
  const alerts = (child: string) =>
    reconcileFamilyAulaPlan({
      todayIso: "2026-11-30",
      calendarLessons: [lesson, { ...lesson, subject: "Skolefri", child }],
      weekPlanDocs: [
        {
          id: "doc",
          childName: "Maja",
          weekKey: "denne_uge",
          isoWeek: "2026-W49",
          provider: "Aula",
          plainText,
          sections: [],
        },
      ],
      extractedActions: [],
    }).silentPeAlerts;
  expect(alerts("Maja")).toHaveLength(0);
  expect(alerts("Emil")).toHaveLength(1);
});
