import { describe, expect, it } from "vitest";
import {
  applyOnnxGateToActions,
  extractHeuristicActions,
  extractOnnxRescueCandidates,
  normalizeLlmOutput,
  triageMessageOrPost,
} from "../src/index.ts";

describe("Build 57 stale relative 'i morgen' anchoring", () => {
  it("drops stale 'i morgen' deadlines and reminders across heuristic, triage, LLM normalization, and ONNX rescue", () => {
    const body = "Husk at svare senest i morgen.";

    expect(
      extractHeuristicActions(body, {
        today: "2026-12-10",
        publishedDateIso: "2026-11-07",
        source: "prose",
      }),
    ).toEqual([]);

    expect(
      triageMessageOrPost({
        title: "Skole-hjem samtale",
        bodyText: body,
        today: "2026-12-10",
        publishedDateIso: "2026-11-07",
        source: "prose",
      }).actionable,
    ).toBe(false);

    expect(
      normalizeLlmOutput(
        JSON.stringify({
          items: [
            {
              title: "Svar på besked",
              type: "svarfrist",
              deadline: "2026-11-08",
              quote: body,
            },
          ],
        }),
        {
          today: "2026-12-10",
          publishedDateIso: "2026-11-07",
          source: "prose",
          sourceText: body,
        },
      ).actions,
    ).toEqual([]);

    expect(
      normalizeLlmOutput(
        JSON.stringify({
          items: [
            {
              title: "Svar på besked",
              type: "svarfrist",
              deadline: null,
              quote: body,
            },
          ],
        }),
        {
          today: "2026-12-10",
          publishedDateIso: "2026-11-07",
          source: "prose",
          sourceText: body,
        },
      ).actions,
    ).toEqual([]);

    const opts = {
      today: "2026-12-10",
      publishedDateIso: "2026-11-07",
      source: "prose" as const,
    };
    const rescueCandidates = extractOnnxRescueCandidates(body, opts, []);
    const fused = applyOnnxGateToActions({
      heuristicActions: [],
      heuristicGateScores: [],
      rescueCandidates,
      rescueGateScores: rescueCandidates.map(() => ({
        label: "opgave" as const,
        confidence: 0.96,
        probs: { stoej: 0.01, pakke: 0.02, opgave: 0.96, aendring: 0.01 },
      })),
      options: opts,
    });
    expect(fused.actions).toEqual([]);
  });

  it("anchors yesterday's 'i morgen' to today (2026-12-10) and today's 'i morgen' to tomorrow (2026-12-11)", () => {
    const body = "Husk at svare senest i morgen.";

    const yesterdayRes = extractHeuristicActions(body, {
      today: "2026-12-10",
      publishedDateIso: "2026-12-09",
      source: "post",
    });
    expect(yesterdayRes).toHaveLength(1);
    expect(yesterdayRes[0]?.deadline).toBe("2026-12-10");

    const freshRes = extractHeuristicActions(body, {
      today: "2026-12-10",
      publishedDateIso: "2026-12-10",
      source: "post",
    });
    expect(freshRes).toHaveLength(1);
    expect(freshRes[0]?.deadline).toBe("2026-12-11");
  });

  it("prunes stale 'i morgen' paragraphs inside multi-paragraph messages while preserving future explicit events", () => {
    const body = ["Julehygge 18/12 kl. 17.", "Husk badetøj i morgen."].join(
      "\n\n",
    );
    const actions = extractHeuristicActions(body, {
      today: "2026-12-10",
      publishedDateIso: "2026-11-07",
      source: "prose",
    });
    expect(actions).toHaveLength(1);
    expect(actions[0]?.date).toBe("2026-12-18");
    expect(actions.some((a) => /badetøj/i.test(a.title))).toBe(false);
  });

  it("prunes stale undated follow-up reminders inheriting from an 'i morgen' opener", () => {
    const body = [
      "I morgen skal vi i skoven.",
      "Husk: varmt tøj og madpakke.",
    ].join("\n\n");
    expect(
      extractHeuristicActions(body, {
        today: "2026-12-10",
        publishedDateIso: "2026-11-07",
        source: "prose",
      }),
    ).toEqual([]);
  });

  it("keeps future explicit event date from stale message while anchoring its relative 'senest i morgen' deadline to publish date", () => {
    const body = "Julehygge 18/12 kl. 17, meld tilbage senest i morgen.";
    const actions = extractHeuristicActions(body, {
      today: "2026-12-10",
      publishedDateIso: "2026-11-07",
      source: "prose",
    });
    expect(actions).toHaveLength(1);
    expect(actions[0]?.date).toBe("2026-12-18");
    expect(actions[0]?.deadline).toBe("2026-11-08");
  });

  it("preserves recurring monthly ordinal rollover relative to real today on stale posts", () => {
    const actions = extractHeuristicActions(
      "Legetøjsdag sidste fredag i hver måned.",
      {
        today: "2026-12-10",
        publishedDateIso: "2026-10-12",
        source: "post",
      },
    );
    expect(actions).toHaveLength(1);
    expect(actions[0]?.date).toBe("2026-12-25");
  });
});
