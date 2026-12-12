import { describe, expect, it } from "vitest";
import { reconcileFamilyAulaPlan } from "../src/aula.ts";
import { extractHeuristicActions } from "../src/core.ts";

describe("reconcileFamilyAulaPlan (skole-parser/aula)", () => {
  it("suppresses timetable PE gear when an Aula post cancels PE for that date", () => {
    const postText =
      "Hej alle, idræt er aflyst på fredag d. 4/12 pga. juleklip.";
    const extracted = extractHeuristicActions(postText, {
      today: "2026-12-01",
      child: "Emil",
      source: "post",
      publishedDateIso: "2026-12-01",
    });
    const actionSourceMap: Record<string, string> = {};
    for (const a of extracted) actionSourceMap[a.id] = "post:901";

    const res = reconcileFamilyAulaPlan({
      todayIso: "2026-12-01",
      calendarLessons: [
        { child: "Emil", date: "2026-12-04", subject: "Idræt" },
        { child: "Emil", date: "2026-12-02", subject: "Svømning" },
      ],
      weekPlanDocs: [],
      extractedActions: extracted,
      posts: [
        {
          postId: "901",
          childName: "Emil",
          publishedAt: "2026-12-01T08:00:00+01:00",
          title: "Ingen idræt fredag",
          bodyText: postText,
        },
      ],
      actionSourceMap,
    });

    const peReminders = res.actions.filter(
      (a) => a.type === "husk" && /idræt/i.test(a.title),
    );
    expect(peReminders).toHaveLength(0);

    const swimReminders = res.actions.filter(
      (a) => a.type === "husk" && /badetøj|svøm/i.test(a.title),
    );
    expect(swimReminders).toHaveLength(1);
    expect(swimReminders[0]?.date).toBe("2026-12-02");
  });

  it("suppresses today's gear fallback when presence indicates sick/day-off", () => {
    const res = reconcileFamilyAulaPlan({
      todayIso: "2026-12-02",
      calendarLessons: [
        { child: "Freja", date: "2026-12-02", subject: "Idræt" },
        { child: "Freja", date: "2026-12-03", subject: "Bibliotek" },
      ],
      weekPlanDocs: [],
      extractedActions: [],
      presence: [{ childName: "Freja", statusCode: 1, statusLabel: "Syg" }],
    });

    expect(res.actions.some((a) => a.date === "2026-12-02")).toBe(false);
    expect(res.actions.some((a) => a.date === "2026-12-03")).toBe(true);
  });

  it("suppresses normal timetable gear during a theme week announced in ugeplan", () => {
    const ugeplanText =
      "Generelt om ugen\nI denne uge har hele indskolingen emneuge om rummet.\nMandag 30/11\nVi bygger raketter.\nOnsdag 2/12\nHusk madpakke og varmt tøj til tur til planetariet.";
    const extracted = extractHeuristicActions(ugeplanText, {
      today: "2026-11-30",
      child: "Noah",
      source: "prose",
      weekStartIso: "2026-11-30",
    });

    const res = reconcileFamilyAulaPlan({
      todayIso: "2026-11-30",
      calendarLessons: [
        { child: "Noah", date: "2026-12-01", subject: "Idræt" },
      ],
      weekPlanDocs: [
        {
          id: "u1",
          childName: "Noah",
          weekKey: "denne_uge",
          isoWeek: "2026-W49",
          provider: "EasyIQ",
          plainText: ugeplanText,
          sections: [],
        },
      ],
      extractedActions: extracted,
    });

    expect(
      res.actions.some(
        (a) => a.date === "2026-12-01" && /idræt/i.test(a.title),
      ),
    ).toBe(false);
    expect(res.actions.some((a) => a.date === "2026-12-02")).toBe(true);
  });

  it("emits a silent PE alert when schedule has PE but substantive ugeplan omits it", () => {
    const ugeplanText = [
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

    const res = reconcileFamilyAulaPlan({
      todayIso: "2026-11-30",
      calendarLessons: [
        { child: "Maja", date: "2026-12-04", subject: "Idræt" },
      ],
      weekPlanDocs: [
        {
          id: "u2",
          childName: "Maja",
          weekKey: "denne_uge",
          isoWeek: "2026-W49",
          provider: "EasyIQ",
          plainText: ugeplanText,
          sections: [],
        },
      ],
      extractedActions: [],
    });

    expect(res.silentPeAlerts).toHaveLength(1);
    expect(res.silentPeAlerts[0]?.type).toBe("aendring");
    expect(res.silentPeAlerts[0]?.date).toBe("2026-12-04");
    expect(
      res.actions.some((a) => a.type === "husk" && /idræt/i.test(a.title)),
    ).toBe(false);
  });
});
