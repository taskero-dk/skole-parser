import { describe, expect, it } from "vitest";
import {
  classifyItemType,
  extractHeuristicActions,
  isLlmNoiseAction,
  isNoiseSegment,
  normalizeLlmOutput,
  triageMessageOrPost,
} from "../src/index.ts";

const TODAY = "2026-11-30";
const POST_OPTS = {
  today: TODAY,
  publishedDateIso: TODAY,
  source: "post" as const,
};

describe("Build 39 daycare/vuggestue iPhone beta feedback parser fixes", () => {
  it("suppresses inverted V2 named-subject past-perfect excursion recaps while preserving future trips", () => {
    const namedRecap =
      "I dag har Mette og Sofie K været på tur med Lukas, Alma og Noah til biblioteket, hvor børnene hørte historier.";
    expect(isNoiseSegment(namedRecap)).toBe(true);
    expect(extractHeuristicActions(namedRecap, POST_OPTS)).toEqual([]);
    expect(
      isLlmNoiseAction({
        type: "tur",
        title: "Tur til biblioteket",
        quote: namedRecap,
        deadline: null,
      }),
    ).toBe(true);

    const multiNamedRecap =
      "I dag har Freja, Emil, Noah samt Sofie været på tur i skoven og samlet blade.";
    expect(extractHeuristicActions(multiNamedRecap, POST_OPTS)).toEqual([]);

    const mixedActions = extractHeuristicActions(
      `${namedRecap} Husk regntøj på fredag.`,
      POST_OPTS,
    );
    expect(mixedActions).toHaveLength(1);
    expect(mixedActions[0]?.date).toBe("2026-12-04");
    expect(mixedActions[0]?.title.toLowerCase()).toContain("regntøj");
  });

  it("suppresses impersonal past-perfect recaps and 'tur til at' (turn to) while keeping real excursions", () => {
    const turnToPast =
      "Denne uge har det været rød stues tur til at stå for juleværksteder 🎄";
    expect(classifyItemType(turnToPast)).not.toBe("tur");
    expect(isNoiseSegment(turnToPast)).toBe(true);
    expect(extractHeuristicActions(turnToPast, POST_OPTS)).toEqual([]);

    const turnToFuture =
      "Næste uge er det blå stues tur til at bage boller til samling.";
    expect(classifyItemType(turnToFuture)).not.toBe("tur");
    expect(isNoiseSegment(turnToFuture)).toBe(true);
    expect(extractHeuristicActions(turnToFuture, POST_OPTS)).toEqual([]);

    const tripActions = extractHeuristicActions(
      "Fredag skal rød stue på tur til biblioteket – husk lille rygsæk",
      POST_OPTS,
    );
    expect(tripActions).toHaveLength(1);
    expect(tripActions[0]?.type).toBe("tur");
    expect(tripActions[0]?.date).toBe("2026-12-04");
    expect(tripActions[0]?.title.toLowerCase()).toContain("biblioteket");

    expect(classifyItemType("Tur til atlantisk museum torsdag")).toBe("tur");
    expect(classifyItemType("Tur i skoven fredag")).toBe("tur");
  });

  it("extracts daycare RSVP 'giver besked til stuen' as svarfrist with subjectHint title grounding and blocks sick/absence noise", () => {
    const rsvpBody =
      "For at vi kan forberede os bedst muligt, vil vi sætte stor pris på, at I giver besked til stuen, hvis og hvor mange bedsteforældre der kommer på besøg hos jeres barn";
    expect(classifyItemType(rsvpBody)).toBe("svarfrist");

    const heuristicActions = extractHeuristicActions(rsvpBody, {
      ...POST_OPTS,
      subjectHint: "Bedsteforældredag",
    });
    expect(heuristicActions).toHaveLength(1);
    expect(heuristicActions[0]?.type).toBe("svarfrist");
    expect(heuristicActions[0]?.title).toContain("Bedsteforældredag");

    const triaged = triageMessageOrPost({
      title: "Bedsteforældredag",
      bodyText: rsvpBody,
      ...POST_OPTS,
    });
    expect(triaged.actionable).toBe(true);
    expect(triaged.actions).toHaveLength(1);
    expect(triaged.actions[0]?.type).toBe("svarfrist");
    expect(triaged.actions[0]?.title).toContain("Bedsteforældredag");

    const combinedActions = extractHeuristicActions(
      `Bedsteforældredag\n${rsvpBody}`,
      { ...POST_OPTS, subjectHint: "Bedsteforældredag" },
    );
    expect(combinedActions).toHaveLength(1);
    expect(combinedActions[0]?.type).toBe("svarfrist");
    expect(combinedActions[0]?.title).toContain("Bedsteforældredag");

    const llmOut = normalizeLlmOutput(
      JSON.stringify({
        items: [
          {
            type: "svarfrist",
            title: "Bedsteforældredag – giv besked til stuen",
            date: null,
            deadline: null,
            quote: rsvpBody,
          },
        ],
      }),
      {
        ...POST_OPTS,
        sourceText: `Bedsteforældredag\n${rsvpBody}`,
        subjectHint: "Bedsteforældredag",
      },
    );
    expect(llmOut.actions).toHaveLength(1);
    expect(llmOut.actions[0]?.type).toBe("svarfrist");
    expect(llmOut.actions[0]?.title).toContain("Bedsteforældredag");

    const absenceNoise = [
      "I må gerne give besked til stuen ved sygdom.",
      "Giv besked til vuggestuen ved fravær eller ferie.",
    ];
    for (const msg of absenceNoise) {
      expect(isNoiseSegment(msg)).toBe(true);
      expect(extractHeuristicActions(msg, POST_OPTS)).toEqual([]);
    }
  });
});
