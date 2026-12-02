import { describe, expect, it } from "vitest";
import {
  classifyAudienceStream,
  extractHeuristicActions,
  isExternalFlyerGroups,
  triageMessageOrPost,
} from "../src/index.ts";

describe("Cross-school Danish generalization", () => {
  it("treats arbitrary school canteen/diner weekly menus as informational menus", () => {
    const kantine = triageMessageOrPost({
      title: "Nordskolens Kantine menu uge 49",
      bodyText: "Mandag: Kylling. Tirsdag: Rugbrød. Onsdag: Pasta.",
      today: "2026-11-27",
      child: "Freja",
      source: "post",
    });
    expect(kantine.isMenu).toBe(true);
    expect(kantine.actionable).toBe(false);

    const diner = triageMessageOrPost({
      title: "Sønderby Diner uge 49",
      bodyText: "Mandag: Fiskefrikadeller. Torsdag: Suppe.",
      today: "2026-11-27",
      child: "Emil",
      source: "post",
    });
    expect(diner.isMenu).toBe(true);
    expect(diner.actionable).toBe(false);
  });

  it("extracts generic Danish institution rooms and canteen closures", () => {
    const out = extractHeuristicActions(
      "Julehygge i Månestuen torsdag 3/12 kl. 16.30-18.00.\nSkoleboden er lukket torsdag 3/12 — husk ekstra madpakke.",
      { today: "2026-11-27", child: "Emil", source: "post" },
    );

    const hygge = out.find((a) => /julehygge/i.test(a.title));
    expect(hygge?.timePlace).toContain("Månestuen");

    const closure = out.find((a) => a.type === "aendring");
    expect(closure?.title).toBe("Kantinen lukket – ekstra madpakke");
    expect(closure?.date).toBe("2026-12-03");
  });

  it("extracts diverse math gear, craft recyclables, chargers, and museum trips across schools", () => {
    const out = extractHeuristicActions(
      [
        "Matematik: Husk passer, lineal og opladet Chromebook + oplader fredag d. 4/12.",
        "Billedkunst: Medbring to tomme mælkekartoner senest onsdag d. 2/12.",
        "Besøg på museum torsdag d. 3/12 — husk madpakke.",
      ].join("\n"),
      { today: "2026-11-27", child: "Freja", source: "prose" },
    );

    const gear = out.find((a) => /passer/i.test(a.quote));
    expect(gear).toBeTruthy();

    const cartons = out.find((a) => /mælkekartoner/i.test(a.quote));
    expect(cartons).toBeTruthy();
    if (cartons) {
      expect(classifyAudienceStream(cartons)).toBe("kid_packing");
    }

    const trip = out.find((a) => /museum/i.test(a.quote));
    expect(trip?.type).toBe("tur");
  });

  it("suppresses external flyer group labels beyond one municipality naming convention", () => {
    expect(isExternalFlyerGroups(["Information udefra"])).toBe(true);
    expect(isExternalFlyerGroups(["Nyheder udefra"])).toBe(true);
    expect(isExternalFlyerGroups(["Eksterne tilbud"])).toBe(true);
    expect(isExternalFlyerGroups(["0.A", "Nyheder udefra"])).toBe(false);
  });
});
