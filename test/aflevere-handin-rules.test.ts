import { describe, expect, it } from "vitest";
import {
  type ActionSource,
  applyOnnxGateToActions,
  classifyAudienceStream,
  extractHeuristicActions,
  isHardAnchoredOnnxAction,
  isLlmNoiseAction,
  type OnnxGateScore,
  resolveActionCompletionKind,
  stripTimetableBoilerplate,
  triageMessageOrPost,
} from "../src/index.ts";

const TODAY = "2026-11-16"; // Monday
const SOURCES: readonly ActionSource[] = ["prose", "timetable", "post"];

const HIGH_STOEJ: OnnxGateScore = {
  label: "stoej",
  confidence: 0.94,
  probs: { stoej: 0.94, pakke: 0.02, opgave: 0.03, aendring: 0.01 },
};

describe("Danish standalone 'aflevere' hand-in extraction and noise guards", () => {
  it("extracts standalone 'aflevere månedsopgave' and typo 'aflevere månedesopgave' across sources", () => {
    for (const text of [
      "aflevere månedsopgave",
      "aflevere månedesopgave",
      "Aflevere månedsopgave",
      "Aflevere månedesopgave",
      "Skal aflevere månedsopgave",
      "Skal aflevere månedesopgave",
      "Aflevering af månedsopgave",
      "Aflevering af månedesopgave",
      "Månedesopgave skal afleveres",
    ]) {
      for (const source of SOURCES) {
        const actions = extractHeuristicActions(text, { today: TODAY, source });
        expect(actions, `${source}: ${text}`).toHaveLength(1);
        expect(actions[0]?.type, `${source}: ${text}`).toBe("husk");
        expect(actions[0] && resolveActionCompletionKind(actions[0])).toBe(
          "udfoert",
        );
        expect(actions[0] && isLlmNoiseAction(actions[0])).toBe(false);
      }
    }

    const triaged = triageMessageOrPost({
      title: "Uge 47",
      bodyText: "aflevere månedesopgave",
      today: TODAY,
      source: "post",
    });
    expect(triaged.actionable).toBe(true);
    expect(triaged.actions).toHaveLength(1);
  });

  it("extracts weekday-headed, timetable-slotted, and calendar-prefixed hand-ins with dates", () => {
    const datedInputs = [
      "Torsdag:\nAflevere månedsopgave",
      "Torsdag:\nAflevere månedesopgave",
      "Torsdag\naflevere månedesopgave",
      "Torsdag 19/11:\n08:00-08:45 Aflevere månedsopgave",
      "Torsdag 19/11:\n08:00-08:45 Aflevere månedesopgave",
      "Torsdag 19/11:\n08:00-08:45 Aflevere opgave",
      "19/11: Aflevere månedesopgave",
      "19/11: Aflevere danskstil",
      "19/11: Aflevere opgave",
    ];

    expect(
      stripTimetableBoilerplate(
        "Torsdag 19/11:\n08:00-08:45 Aflevere månedesopgave",
      ),
    ).toContain("Aflevere månedesopgave");

    for (const text of datedInputs) {
      for (const source of SOURCES) {
        const actions = extractHeuristicActions(text, { today: TODAY, source });
        expect(actions, `${source}: ${text}`).toHaveLength(1);
        expect(actions[0]?.date, `${source}: ${text}`).toBe("2026-11-19");
        expect(actions[0]?.type, `${source}: ${text}`).toBe("husk");
      }
    }
  });

  it("extracts general standalone Danish school hand-in deliverables and deadlines", () => {
    const standaloneHusk = [
      "Aflevere opgave",
      "Aflevere danskstil",
      "Aflevere rapport",
      "Aflevere projekt",
      "Aflevere lektier",
      "Aflevere bog",
      "Aflevere biblioteksbog",
      "Aflevere lånebog",
      "Aflevere seddel",
      "Aflevere arbejdsbog",
      "Aflevere hæfte",
      "Aflevere mappe",
      "Aflevere iPad",
      "Aflevere chromebook",
      "Aflevere computer",
      "Aflevere den udfyldte seddel",
      "Aflevere deres lånte bøger",
      "Aflevering af rapport",
      "Aflevering af biblioteksbog",
    ];

    for (const text of standaloneHusk) {
      const actions = extractHeuristicActions(text, {
        today: TODAY,
        source: "prose",
      });
      expect(actions, text).toHaveLength(1);
      expect(actions[0]?.type, text).toBe("husk");
      expect(actions[0] && isLlmNoiseAction(actions[0]), text).toBe(false);
    }

    const deadlineOnly = extractHeuristicActions("Afleveres senest fredag", {
      today: TODAY,
      source: "prose",
    });
    expect(deadlineOnly).toHaveLength(1);
    expect(deadlineOnly[0]?.type).toBe("svarfrist");
    expect(deadlineOnly[0]?.deadline).toBe("2026-11-20");

    const typoDeadline = extractHeuristicActions(
      "Månedesopgave afleveres senest fredag",
      { today: TODAY, source: "prose" },
    );
    expect(typoDeadline).toHaveLength(1);
    expect(typoDeadline[0]?.type).toBe("svarfrist");
    expect(typoDeadline[0]?.deadline).toBe("2026-11-20");
    expect(typoDeadline[0] && classifyAudienceStream(typoDeadline[0])).toBe(
      "kid_packing",
    );
    expect(
      typoDeadline[0] && resolveActionCompletionKind(typoDeadline[0]),
    ).toBe("udfoert");
  });

  it("hard-anchors dated school hand-ins against false SkoleGateV7 ONNX noise suppression", () => {
    const opts = { today: TODAY, source: "prose" as const };
    const protectedInputs = [
      "Torsdag:\nAflevere månedsopgave",
      "Torsdag:\nAflevere månedesopgave",
      "Torsdag:\nAflevere danskstil",
      "Torsdag:\nAflevere biblioteksbog",
    ];
    const actions = protectedInputs.flatMap((text) =>
      extractHeuristicActions(text, opts),
    );
    expect(actions).toHaveLength(4);
    for (const action of actions) {
      expect(isHardAnchoredOnnxAction(action), action.title).toBe(true);
    }

    const firstAction = actions[0];
    if (!firstAction) throw new Error("Expected dated hand-in action");
    const dropOffFake = {
      ...firstAction,
      id: "dropoff-fake",
      title: "Aflevering i SFO",
      quote: "Aflevering i SFO kl. 8 ved hovedindgangen.",
    };
    const pastRecapFake = {
      ...firstAction,
      id: "past-recap-fake",
      title: "Eleverne afleverede flotte opgaver",
      quote: "Eleverne afleverede flotte opgaver i går.",
    };
    expect(isHardAnchoredOnnxAction(dropOffFake)).toBe(false);
    expect(isHardAnchoredOnnxAction(pastRecapFake)).toBe(false);

    const gated = applyOnnxGateToActions({
      heuristicActions: [...actions, dropOffFake, pastRecapFake],
      heuristicGateScores: Array(actions.length + 2).fill(HIGH_STOEJ),
      options: opts,
      thresholds: { noiseThreshold: 0.65 },
    });
    expect(gated.suppressedCount).toBe(2);
    expect(gated.actions).toHaveLength(4);
  });

  it("rejects child drop-off, sports, past-tense recaps, and standing rules with zero false positives", () => {
    const negatives = [
      "aflevere børn",
      "aflevering i SFO",
      "aflevering kl. 8",
      "når I afleverer om morgenen",
      "aflevere sit barn",
      "Aflevering af børn i SFO mellem kl. 7:30 og 8:00",
      "Torsdag:\nAflevering i SFO",
      "19/11: Aflevering i SFO",
      "19/11: Aflevere børn",
      "eleverne afleverede flotte opgaver i går",
      "eleverne afleverede flotte opgaver",
      "gode afleveringer til fodbold",
      "alle har afleveret",
      "alle har afleveret deres chromebook",
      "alle har afleveret biblioteksbøgerne",
      "tak for at I afleverede sedlen",
      "tak for at I afleverede biblioteksbøgerne",
      "eleverne har afleveret deres opgave",
      "Alle opgaver afleveres altid i Aula",
    ];

    for (const text of negatives) {
      for (const source of SOURCES) {
        const actions = extractHeuristicActions(text, { today: TODAY, source });
        expect(actions, `${source}: ${text}`).toHaveLength(0);
      }
    }
  });
});
