import { describe, expect, it } from "vitest";
import { reconcileFamilyAulaPlan } from "../src/aula.ts";
import {
  applyOnnxGateToActions,
  classifyAudienceStream,
  classifyItemType,
  extractHeuristicActions,
  extractOnnxRescueCandidates,
  isHardAnchoredOnnxAction,
  isVacationOrAutoReplyNoise,
  type OnnxGateScore,
  parseDanishDate,
  resolveActionCompletionKind,
  triageMessageOrPost,
} from "../src/index.ts";

const makeScore = (
  label: OnnxGateScore["label"],
  probs: OnnxGateScore["probs"],
): OnnxGateScore => ({
  label,
  confidence: probs[label],
  probs,
});

describe("skole-parser v0.3.4 shadow-mode rules, shared-post dedup & ONNX guards", () => {
  it("7.1 classifies church and holiday service trips as type 'tur' without matching curriculum prose", () => {
    const calActions = extractHeuristicActions(
      "14/12: Julegudstjeneste med venskabsklassen",
      { today: "2026-12-13", source: "prose" },
    );
    expect(calActions).toHaveLength(1);
    expect(calActions[0]?.type).toBe("tur");
    expect(calActions[0]?.date).toBe("2026-12-14");

    const proseActions = extractHeuristicActions(
      "Mandag d. 14/12: Vi skal i kirke sammen med venskabsklassen.",
      { today: "2026-12-13", source: "prose" },
    );
    expect(proseActions).toHaveLength(1);
    expect(proseActions[0]?.type).toBe("tur");
    expect(proseActions[0]?.date).toBe("2026-12-14");

    expect(classifyItemType("Påskegudstjeneste for hele indskolingen")).toBe(
      "tur",
    );
    expect(
      extractHeuristicActions(
        "Kristendom: Vi læser historier om kirken i læsebogen.",
        { today: "2026-12-13", source: "prose" },
      ),
    ).toHaveLength(0);
  });

  it("7.2 extracts assignment hand-in lines under weekday headings while rejecting drop-off noise", () => {
    const actions = extractHeuristicActions(
      "Torsdag\nAflevere månedsopgave i matematik.",
      {
        today: "2026-12-14",
        weekStartIso: "2026-12-14",
        source: "prose",
      },
    );
    expect(actions).toHaveLength(1);
    expect(actions[0]?.date).toBe("2026-12-17");
    expect(actions[0]?.title.toLowerCase()).toContain("månedsopgave");
    expect(actions[0] && resolveActionCompletionKind(actions[0])).toBe(
      "udfoert",
    );

    const dropOffNoise = extractHeuristicActions(
      "Torsdag\nAflevering i SFO foregår ved hovedindgangen.",
      {
        today: "2026-12-14",
        weekStartIso: "2026-12-14",
        source: "prose",
      },
    );
    expect(dropOffNoise).toHaveLength(0);
  });

  it("7.3 captures soft parent sign-up wording without HUSK in the parent_task stream", () => {
    const body =
      "Der mangler kun at blive udfyldt én opgave til morgenmaden! Forældrerådet har sørget for en seddel, hvor man kan tilmelde sig at lave noget til den fælles morgenmad.";
    const actions = extractHeuristicActions(body, {
      today: "2026-12-13",
      source: "post",
    });
    expect(actions).toHaveLength(1);
    expect(actions[0]?.type).toBe("svarfrist");
    expect(actions[0] && classifyAudienceStream(actions[0])).toBe(
      "parent_task",
    );
    expect(actions[0] && resolveActionCompletionKind(actions[0])).toBe(
      "udfoert",
    );
  });

  it("7.4 carries preceding-sentence topic nouns onto short contextless imperatives", () => {
    const samePara =
      "Fredag d. 18/12 holder klassen fælles morgenmad kl. 8.00. HUSK at skrive jer på.";
    const actionsA = extractHeuristicActions(samePara, {
      today: "2026-12-13",
      source: "post",
    });
    expect(actionsA).toHaveLength(1);
    expect(actionsA[0]?.date).toBe("2026-12-18");
    expect(actionsA[0]?.type).toBe("svarfrist");
    expect(actionsA[0]?.title.toLowerCase()).toContain("fælles morgenmad");
    expect(actionsA[0]?.title.toLowerCase()).toContain("skrive jer på");

    const splitPara =
      "Forældrerådet har hængt en seddel op til den fælles morgenmad.\n\nHUSK at skrive jer på.";
    const actionsB = extractHeuristicActions(splitPara, {
      today: "2026-12-13",
      source: "post",
    });
    expect(actionsB).toHaveLength(1);
    expect(actionsB[0]?.title.toLowerCase()).toContain("fælles morgenmad");
  });

  it("7.5 honors Sunday rollover on 'i morgen mandag' instead of resolving to past Monday", () => {
    expect(parseDanishDate("I morgen mandag", "2026-12-13")).toBe("2026-12-14");
    expect(parseDanishDate("I morgen mandag", "2026-12-13", "2026-12-07")).toBe(
      "2026-12-14",
    );

    const postText =
      "I morgen mandag skal vi i kirke sammen med venskabsklassen.";
    const actionsNoWeek = extractHeuristicActions(postText, {
      today: "2026-12-13",
      source: "post",
    });
    expect(actionsNoWeek).toHaveLength(1);
    expect(actionsNoWeek[0]?.date).toBe("2026-12-14");
    expect(actionsNoWeek[0]?.type).toBe("tur");

    const actionsWithWeek = extractHeuristicActions(postText, {
      today: "2026-12-13",
      weekStartIso: "2026-12-07",
      source: "post",
    });
    expect(actionsWithWeek).toHaveLength(1);
    expect(actionsWithWeek[0]?.date).toBe("2026-12-14");

    const triaged = triageMessageOrPost({
      title: "Kirke",
      bodyText: postText,
      today: "2026-12-13",
      source: "post",
    });
    expect(triaged.actionable).toBe(true);
    expect(triaged.actions[0]?.date).toBe("2026-12-14");
  });

  it("7.7 folds childless shared-post duplicates in reconcileFamilyAulaPlan while preserving unique shared items", () => {
    const childA = extractHeuristicActions("14/12: Besøg i kirke", {
      today: "2026-12-13",
      child: "Barn A",
      source: "prose",
    });
    const sharedDup = extractHeuristicActions("14/12: Besøg i kirke.", {
      today: "2026-12-13",
      source: "post",
    }).map((a) => ({ ...a, child: "" }));
    const sharedUnique = extractHeuristicActions(
      "16/12: Forældremøde kl. 18:00",
      {
        today: "2026-12-13",
        source: "post",
      },
    );

    const res = reconcileFamilyAulaPlan({
      todayIso: "2026-12-13",
      calendarLessons: [],
      weekPlanDocs: [],
      extractedActions: [...childA, ...sharedDup, ...sharedUnique],
    });

    const churchItems = res.actions.filter((a) => /kirke/i.test(a.title));
    expect(churchItems).toHaveLength(1);
    expect(churchItems[0]?.child).toBe("Barn A");

    const meetingItems = res.actions.filter((a) =>
      /forældremøde/i.test(a.title),
    );
    expect(meetingItems).toHaveLength(1);
    expect(meetingItems[0]?.child).toBeUndefined();
  });

  it("8(a) hard-anchors dated school events and sign-ups against ONNX stoej>=0.80 while rejecting social/recap noise", () => {
    const opts = { today: "2026-12-10", source: "post" as const };
    const protectedInputs = [
      "Fredag d. 11/12: Luciaoptog i hallen.",
      "Mandag d. 14/12: Julegudstjeneste med venskabsklassen.",
      "Tirsdag d. 15/12: Husk biblioteksbøger til biblioteket.",
      "Fredag d. 18/12 holder klassen fælles morgenmad kl. 8.00. HUSK at skrive jer på.",
    ];
    const protectedActions = protectedInputs.flatMap((txt) =>
      extractHeuristicActions(txt, opts),
    );
    expect(protectedActions).toHaveLength(4);
    for (const action of protectedActions) {
      expect(isHardAnchoredOnnxAction(action), action.title).toBe(true);
    }

    const [luciaAction, churchAction, , breakfastAction] = protectedActions;
    if (!luciaAction || !churchAction || !breakfastAction) {
      throw new Error("Expected 4 protected actions");
    }

    const socialNoise = {
      ...luciaAction,
      id: "social-noise-1",
      title: "Hyggelig snak i gruppen",
      quote: "Vi ønsker alle en rigtig god weekend i gruppen.",
    };
    const recapNoise = {
      ...churchAction,
      id: "recap-noise-1",
      title: "Tak for en dejlig dag i kirken",
      quote: "I går var vi i kirke og havde en skøn formiddag.",
    };
    const undatedSignup = {
      ...breakfastAction,
      id: "undated-signup-1",
      date: null,
      deadline: null,
    };

    expect(isHardAnchoredOnnxAction(socialNoise)).toBe(false);
    expect(isHardAnchoredOnnxAction(recapNoise)).toBe(false);
    expect(isHardAnchoredOnnxAction(undatedSignup)).toBe(false);

    const highStoej = makeScore("stoej", {
      stoej: 0.91,
      pakke: 0.04,
      opgave: 0.03,
      aendring: 0.02,
    });
    const gated = applyOnnxGateToActions({
      heuristicActions: [...protectedActions, socialNoise, recapNoise],
      heuristicGateScores: Array(protectedActions.length + 2).fill(highStoej),
      options: opts,
      thresholds: { noiseThreshold: 0.8 },
    });
    expect(gated.suppressedCount).toBe(2);
    expect(gated.actions).toHaveLength(4);
  });

  it("8(b) blocks vacation and auto-reply messages from ONNX rescue even with high uncalibrated opgave scores", () => {
    const autoReplies = [
      "Autosvar: Jeg holder ferie i uge 51 og er tilbage mandag d. 21/12.",
      "Hej, jeg er på ferie og besvarer mails igen mandag.",
      "Jeg er fraværende fra kontoret frem til torsdag d. 17/12.",
      "Er tilbage mandag d. 21/12. Ved akutte henvendelser kontakt kontoret.",
    ];
    for (const text of autoReplies) {
      expect(isVacationOrAutoReplyNoise(text), text).toBe(true);
      const cands = extractOnnxRescueCandidates(
        text,
        { today: "2026-12-13", source: "prose" },
        [],
      );
      expect(cands, text).toHaveLength(0);

      const fused = applyOnnxGateToActions({
        heuristicActions: [],
        heuristicGateScores: [],
        rescueCandidates: [{ segment: text, inheritedDate: "2026-12-14" }],
        rescueGateScores: [
          makeScore("opgave", {
            stoej: 0.002,
            pakke: 0.004,
            opgave: 0.99,
            aendring: 0.004,
          }),
        ],
        options: { today: "2026-12-13", source: "prose" },
      });
      expect(fused.actions, text).toHaveLength(0);
      expect(fused.rescuedCount, text).toBe(0);
    }

    // Real school messages mentioning holiday registration or camp return must NOT be blocked
    expect(
      isVacationOrAutoReplyNoise(
        "Husk ferie-registrering i Aula hvis jeres barn holder ferie i uge 52.",
      ),
    ).toBe(false);
    expect(
      isVacationOrAutoReplyNoise(
        "Bussen er tilbage mandag kl. 14:30 ved hovedindgangen.",
      ),
    ).toBe(false);
  });
});
