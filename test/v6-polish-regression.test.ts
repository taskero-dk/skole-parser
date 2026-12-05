import { describe, expect, it } from "vitest";
import {
  applyOnnxGateToActions,
  extractHeuristicActions,
  isBioExcursionText,
  isHardAnchoredOnnxAction,
  type OnnxGateScore,
} from "../src/index.ts";

const makeScore = (
  label: OnnxGateScore["label"],
  confidence = 0.94,
): OnnxGateScore => ({
  label,
  confidence,
  probs: {
    stoej: label === "stoej" ? confidence : 1 - confidence,
    pakke: label === "pakke" ? confidence : 0.02,
    opgave: label === "opgave" ? confidence : 0.02,
    aendring: label === "aendring" ? confidence : 0.02,
  },
});

describe("V6 polish regression guards", () => {
  it("shields Bio cinema excursions against ONNX stoej suppression without matching timetable BIO", () => {
    expect(isBioExcursionText("Bio 10:00-13:00")).toBe(true);
    expect(
      isBioExcursionText(
        "Bio 10:00-13:00 — hele årgangen går samlet i biografen og ser julefilm.",
      ),
    ).toBe(true);
    expect(isBioExcursionText("BIO 10:00-12:00 i bio parken")).toBe(true);
    expect(isBioExcursionText("BIO 09:30-11:30 byens bio")).toBe(true);
    expect(isBioExcursionText("08:00-08:45 BIO")).toBe(false);

    const bioUge = [
      "Mandag 30/11",
      "08:00-08:45 BIO",
      "Fredag 04/12",
      "Bio 10:00-13:00 — hele årgangen går samlet i biografen og ser julefilm.",
    ].join("\n");
    const heur = extractHeuristicActions(bioUge, {
      today: "2026-11-30",
      weekStartIso: "2026-11-30",
      source: "prose",
    });
    expect(heur).toHaveLength(1);
    if (heur[0]) {
      expect(isHardAnchoredOnnxAction(heur[0])).toBe(true);
    }

    const gated = applyOnnxGateToActions({
      heuristicActions: heur,
      heuristicGateScores: [makeScore("stoej", 0.99)],
      options: { today: "2026-11-30", source: "prose" },
      thresholds: { noiseThreshold: 0.8, rescueThreshold: 0.99 },
    });
    expect(gated.suppressedCount).toBe(0);
    expect(gated.actions).toHaveLength(1);
    expect(gated.actions[0]?.type).toBe("tur");
  });

  it("suppresses undated ONNX-rescued husk narratives lacking bring imperative and gear", () => {
    const gated = applyOnnxGateToActions({
      heuristicActions: [],
      heuristicGateScores: [],
      rescueCandidates: [
        {
          segment:
            "Der er lagt ind på MU omkring næste uge, så I kan se hvad der skal ske.",
          inheritedDate: null,
        },
        {
          segment:
            "Da Astrid skal på højskole efter ferien, stopper hun i SFO.",
          inheritedDate: null,
        },
        {
          segment: "Husk drikkedunk og skiftetøj i rygsækken.",
          inheritedDate: null,
        },
      ],
      rescueGateScores: [
        makeScore("pakke", 0.995),
        makeScore("pakke", 0.995),
        makeScore("pakke", 0.995),
      ],
      options: { today: "2026-12-03", source: "prose" },
      thresholds: { noiseThreshold: 0.8, rescueThreshold: 0.99 },
    });
    expect(gated.actions).toHaveLength(1);
    expect(gated.actions[0]?.quote).toContain("drikkedunk");
  });

  it("avoids julemarked thread FPs, preserves header-word excursion follow-ups, and strips Aula post chrome", () => {
    const thread = [
      "Fredag d. 4/12 holder vi julemarked i SFO fra kl. 15:00-17:00 med boder.",
      "",
      "Hvert barn bedes medbringe en kage eller boller til fællesboden fredag d. 4/12.",
    ].join("\n");
    const threadActions = extractHeuristicActions(thread, {
      today: "2026-12-01",
      source: "post",
    });
    expect(threadActions).toHaveLength(1);
    expect(threadActions[0]?.quote).toContain("kage");

    const colBlock = [
      "Onsdag 2/12",
      "Vi holder julemarked i Multisalen kl. 15:30 - 17:30.",
      "Alle familier bedes medbringe en kage.",
    ].join("\n");
    const colActions = extractHeuristicActions(colBlock, {
      today: "2026-11-30",
      source: "photo",
    });
    expect(colActions).toHaveLength(1);
    expect(colActions[0]).toMatchObject({
      type: "husk",
      date: "2026-12-02",
    });
    expect(colActions[0]?.quote).toContain("julemarked");
    expect(colActions[0]?.quote).toContain("kage");

    const teaterPost = [
      "Teatertur til Musikhuset og betaling",
      "Mødested: Skolegården",
      "Onsdag d. 16/12 tager 2.A på teatertur til Musikhuset kl. 09:15-12:30.",
      "Husk madpakke og drikkedunk.",
      "Pris for billet er 80 kr., som indbetales på MobilePay Box 5193TR senest torsdag d. 10/12.",
    ].join("\n");
    const teaterActions = extractHeuristicActions(teaterPost, {
      today: "2026-11-30",
      source: "photo",
    });
    expect(teaterActions).toHaveLength(2);
    expect(teaterActions.find((a) => a.type === "tur")?.quote).toContain(
      "madpakke",
    );

    const aulaChipOcr = [
      "Mandag 30/11 - Til 0.D",
      "Ferie-registrering skal udfyldes i Aula senest fredag d. 4/12.",
      "Ferieregistrering_senest_04_12.pdf (312 KB)",
    ].join("\n");
    const chipActions = extractHeuristicActions(aulaChipOcr, {
      today: "2026-11-30",
      source: "photo",
    });
    expect(chipActions).toHaveLength(1);
    expect(chipActions[0]).toMatchObject({
      type: "svarfrist",
      date: null,
      deadline: "2026-12-04",
    });
  });
});
