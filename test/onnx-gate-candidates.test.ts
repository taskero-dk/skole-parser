import { describe, expect, it } from "vitest";
import {
  applyOnnxGateToActions,
  extractHeuristicActions,
  extractOnnxRescueCandidates,
  type OnnxGateScore,
} from "../src/core.ts";

const score = (
  label: OnnxGateScore["label"],
  probs: OnnxGateScore["probs"],
): OnnxGateScore => ({
  label,
  confidence: probs[label],
  probs,
});

describe("skole-parser ONNX gate candidate extraction & fusion", () => {
  const OPTS = {
    today: "2026-11-30",
    weekStartIso: "2026-11-30",
    child: "Emil",
    source: "prose" as const,
  };

  it("suppresses unanchored prose noise when ONNX predicts stoej above noiseThreshold", () => {
    const actions = extractHeuristicActions(
      "Fredag: Varm suppe til frokost som vanlig.\nOnsdag: Indbetal 150 kr. på MobilePay 1234AB senest torsdag.",
      OPTS,
    );
    expect(actions.length).toBeGreaterThanOrEqual(1);
    const mobilePayIdx = actions.findIndex((a) => a.mobilePayBox === "1234AB");
    expect(mobilePayIdx).toBeGreaterThanOrEqual(0);

    const mobilePayAction = actions[mobilePayIdx];
    if (!mobilePayAction) throw new Error("Expected mobilePay action");

    const syntheticNoAnchor = {
      ...mobilePayAction,
      id: "unanchored-1",
      mobilePayBox: null,
      amountDkk: null,
      deadline: null,
      rsvpPhone: null,
      url: null,
      title: "Hyggesnak om skoven",
      quote: "Vi talte om skoven i gruppen.",
    };

    const gateScores = [
      score("stoej", {
        stoej: 0.91,
        pakke: 0.05,
        opgave: 0.02,
        aendring: 0.02,
      }),
      score("stoej", {
        stoej: 0.95,
        pakke: 0.02,
        opgave: 0.02,
        aendring: 0.01,
      }),
    ];

    const res = applyOnnxGateToActions({
      heuristicActions: [syntheticNoAnchor, mobilePayAction],
      heuristicGateScores: gateScores,
      options: OPTS,
    });

    expect(res.suppressedCount).toBe(1);
    expect(res.actions).toHaveLength(1);
    expect(res.actions[0]?.mobilePayBox).toBe("1234AB");
  });

  it("requires stricter 0.92 stoej confidence when amountDkk is present and never drops calendar/timetable", () => {
    const base = extractHeuristicActions(
      "Entré 30 kr. betales ved døren lørdag d. 5/12.",
      OPTS,
    );
    expect(base).toHaveLength(1);
    expect(base[0]?.amountDkk).toBe(30);

    const keptAt088 = applyOnnxGateToActions({
      heuristicActions: base,
      heuristicGateScores: [
        score("stoej", {
          stoej: 0.88,
          pakke: 0.04,
          opgave: 0.06,
          aendring: 0.02,
        }),
      ],
      options: OPTS,
    });
    expect(keptAt088.actions).toHaveLength(1);

    const suppressedAt094 = applyOnnxGateToActions({
      heuristicActions: base,
      heuristicGateScores: [
        score("stoej", {
          stoej: 0.94,
          pakke: 0.02,
          opgave: 0.03,
          aendring: 0.01,
        }),
      ],
      options: OPTS,
    });
    expect(suppressedAt094.actions).toHaveLength(0);
    expect(suppressedAt094.suppressedCount).toBe(1);

    const baseAction = base[0];
    if (!baseAction) throw new Error("Expected base action");
    const calendarAction = {
      ...baseAction,
      source: "calendar" as const,
      amountDkk: null,
    };
    const calRes = applyOnnxGateToActions({
      heuristicActions: [calendarAction],
      heuristicGateScores: [
        score("stoej", {
          stoej: 0.99,
          pakke: 0.0,
          opgave: 0.01,
          aendring: 0.0,
        }),
      ],
      options: OPTS,
    });
    expect(calRes.actions).toHaveLength(1);
  });

  it("extracts missed implicit Danish prose candidates and promotes high-confidence rescues while blocking past recaps", () => {
    const prose = [
      "Torsdag 3/12 går 4.A ud i skoven i tre timer.",
      "Det er en fordel med varmt lag-på-lag og solide vandresko.",
      "I tirsdags var vi i skoven og samlede kogler.",
    ].join("\n");

    const heur = extractHeuristicActions(prose, OPTS);
    const cands = extractOnnxRescueCandidates(prose, OPTS, heur);
    expect(cands.some((c) => c.segment.includes("vandresko"))).toBe(true);
    expect(cands.some((c) => c.segment.includes("samlede kogler"))).toBe(false);

    const rescueScores = cands.map((c) =>
      c.segment.includes("vandresko")
        ? score("pakke", {
            stoej: 0.03,
            pakke: 0.91,
            opgave: 0.04,
            aendring: 0.02,
          })
        : score("stoej", {
            stoej: 0.92,
            pakke: 0.04,
            opgave: 0.02,
            aendring: 0.02,
          }),
    );

    const fused = applyOnnxGateToActions({
      heuristicActions: heur,
      heuristicGateScores: heur.map(() =>
        score("pakke", {
          stoej: 0.05,
          pakke: 0.9,
          opgave: 0.03,
          aendring: 0.02,
        }),
      ),
      rescueCandidates: cands,
      rescueGateScores: rescueScores,
      options: OPTS,
    });

    expect(fused.rescuedCount).toBe(1);
    expect(
      fused.actions.some(
        (a) => /vandresko/i.test(a.title) && a.date === "2026-12-03",
      ),
    ).toBe(true);

    // Past recap safety veto even if ONNX wrongly predicts pakke
    const pastVeto = applyOnnxGateToActions({
      heuristicActions: [],
      heuristicGateScores: [],
      rescueCandidates: [
        {
          segment: "I går havde vi regntøj på i skoven.",
          inheritedDate: "2026-12-03",
        },
      ],
      rescueGateScores: [
        score("pakke", {
          stoej: 0.02,
          pakke: 0.96,
          opgave: 0.01,
          aendring: 0.01,
        }),
      ],
      options: OPTS,
    });
    expect(pastVeto.actions).toHaveLength(0);
    expect(pastVeto.rescuedCount).toBe(0);
  });

  it("blocks bare salutations/routine homework and rescues split-class actionable segments when 1 - stoej >= rescueThreshold", () => {
    const noiseText = [
      "Kære forældre i 1B",
      "Onsdag 2/12: Arbejdsbog s. 42-44 færdiggøres hjemme.",
      "Med venlig hilsen Lars",
    ].join("\n");
    const filteredCands = extractOnnxRescueCandidates(noiseText, OPTS, []);
    expect(filteredCands).toHaveLength(0);

    const guardVeto = applyOnnxGateToActions({
      heuristicActions: [],
      heuristicGateScores: [],
      rescueCandidates: [
        { segment: "Kære forældre i 1B", inheritedDate: "2026-12-03" },
        {
          segment: "Onsdag 2/12: Arbejdsbog s. 42-44 færdiggøres hjemme.",
          inheritedDate: "2026-12-02",
        },
      ],
      rescueGateScores: [
        score("opgave", {
          stoej: 0.02,
          pakke: 0.02,
          opgave: 0.94,
          aendring: 0.02,
        }),
        score("aendring", {
          stoej: 0.03,
          pakke: 0.02,
          opgave: 0.04,
          aendring: 0.91,
        }),
      ],
      options: OPTS,
    });
    expect(guardVeto.actions).toHaveLength(0);
    expect(guardVeto.rescuedCount).toBe(0);

    const splitRes = applyOnnxGateToActions({
      heuristicActions: [],
      heuristicGateScores: [],
      rescueCandidates: [
        {
          segment: "Alle bedes bage tolv boller til klassens julebord torsdag.",
          inheritedDate: "2026-12-03",
        },
        {
          segment: "Mandag: Kylling i karry.",
          inheritedDate: "2026-11-30",
        },
      ],
      rescueGateScores: [
        score("pakke", {
          stoej: 0.05,
          pakke: 0.48,
          opgave: 0.44,
          aendring: 0.03,
        }),
        score("pakke", {
          stoej: 0.19,
          pakke: 0.55,
          opgave: 0.2,
          aendring: 0.06,
        }),
      ],
      options: OPTS,
    });
    expect(splitRes.rescuedCount).toBe(1);
    expect(splitRes.actions).toHaveLength(1);
    expect(splitRes.actions[0]?.title).toMatch(/boller/i);
  });
});
