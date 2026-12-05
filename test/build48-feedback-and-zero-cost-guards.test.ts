import { describe, expect, it } from "vitest";
import {
  applyOnnxGateToActions,
  classifyItemType,
  extractHeuristicActions,
  extractOnnxRescueCandidates,
  isLlmNoiseAction,
  normalizeLlmOutput,
  type OnnxGateScore,
} from "../src/index.ts";

function mkScore(
  label: OnnxGateScore["label"],
  confidence: number,
  stoej?: number,
): OnnxGateScore {
  const s = stoej ?? (label === "stoej" ? confidence : 1 - confidence);
  return {
    label,
    confidence,
    probs: {
      stoej: s,
      pakke: label === "pakke" ? confidence : 0.01,
      opgave: label === "opgave" ? confidence : 0.01,
      aendring: label === "aendring" ? confidence : 0.01,
    },
  };
}

describe("Build 48 beta feedback & zero-cost parser guards", () => {
  it("suppresses se2e-uge-08 booklet homework from skole-parser while preserving quoted book titles against fake tur", () => {
    const input = [
      "2026-11-30 · Biologi",
      "08:00-08:45 BIO",
      "Forløb: Kroppens celler.",
      'Lektier: Læs kapitel 3 i hæftet "På tur i kroppen" inden onsdag.',
      "",
      "2026-12-04 · Kulturuge",
      "Bio 10:00-13:00 — hele årgangen går samlet i biografen og ser julefilm.",
    ].join("\n");
    const actions = extractHeuristicActions(input, {
      today: "2026-11-30",
      weekStartIso: "2026-11-30",
      child: "Emil",
      source: "prose",
    });
    expect(actions.map((a) => `${a.type}|${a.date}`)).toEqual([
      "tur|2026-12-04",
    ]);
    expect(
      classifyItemType('Vi arbejder med hæftet "På tur i kroppen" på klassen.'),
    ).toBe("husk");
  });

  it("filters single-question parent replies while preserving teacher '??' emoji artifacts and directives", () => {
    const thread = [
      "[2026-11-30 18:10 · Kim (far til Rosa)]",
      "Skal børnene have noget særligt med i morgen tirsdag?",
      "",
      "---",
      "[2026-12-01 07:30 · Mads (Vikar)]",
      "Nej, alt i dag kører som normalt! Men husk biblioteksbøger til onsdag d. 2/12.",
    ].join("\n");
    const actions = extractHeuristicActions(thread, {
      today: "2026-12-01",
      publishedDateIso: "2026-12-01",
      child: "Alma",
      source: "post",
    });
    expect(actions).toHaveLength(1);
    expect(actions[0]?.title.toLowerCase()).toContain("biblioteksbøger");

    const llmQuestion = normalizeLlmOutput(
      JSON.stringify({
        items: [
          {
            title: "Skal børnene have noget særligt med i morgen?",
            type: "husk",
            date: "2026-12-02",
            quote: "Skal børnene have noget særligt med i morgen tirsdag?",
          },
        ],
      }),
      { today: "2026-12-01", child: "Alma", source: "post" },
    ).actions.filter((a) => !isLlmNoiseAction(a));
    expect(llmQuestion).toEqual([]);

    const teacherDoubleQuestion = extractHeuristicActions(
      "2026-12-02 · Dansk\nOG husk et rengjort syltetøjsglas uden label??",
      {
        today: "2026-12-01",
        weekStartIso: "2026-11-30",
        child: "Barn B",
        source: "prose",
      },
    );
    expect(teacherDoubleQuestion).toHaveLength(1);
    expect(teacherDoubleQuestion[0]?.title.toLowerCase()).toContain(
      "syltetøjsglas",
    );
  });

  it("filters parent acknowledgement replies ('Top, vi pakker...') while keeping teacher directives", () => {
    const ackActions = extractHeuristicActions(
      "Fra: Anders (far til Clara) - 01/12 kl. 07:50\nTop, vi pakker en gammel skjorte i tasken!",
      {
        today: "2026-12-01",
        publishedDateIso: "2026-12-01",
        child: "Nora",
        source: "post",
      },
    );
    expect(ackActions).toEqual([]);

    const teacherDirective = extractHeuristicActions(
      "Top, vi har aftalt at alle børn skal pakke en gammel skjorte i tasken til torsdag d. 3/12.",
      {
        today: "2026-12-01",
        publishedDateIso: "2026-12-01",
        child: "Nora",
        source: "post",
      },
    );
    expect(teacherDirective).toHaveLength(1);

    const busTrip = extractHeuristicActions(
      "Onsdag d. 2/12\nVi tager bussen til Byens Museum kl. 08:45-12:30.",
      {
        today: "2026-11-30",
        weekStartIso: "2026-11-30",
        child: "Emil",
        source: "prose",
      },
    );
    expect(busTrip).toHaveLength(1);
    expect(busTrip[0]?.type).toBe("tur");
  });

  it("suppresses tentative January 'Sæt kryds ... planlægger vi / endeligt tidspunkt meldes ud' save-the-dates", () => {
    const saveDate = [
      "Til kalenderen",
      "Sæt kryds i januar: Onsdag d. 20/1 planlægger vi en fælles forældrekaffe i eftermiddagstimerne – endeligt tidspunkt meldes ud efter nytår.",
    ].join("\n");
    expect(
      extractHeuristicActions(saveDate, {
        today: "2026-12-07",
        publishedDateIso: "2026-12-06",
        child: "Freja",
        source: "prose",
      }),
    ).toEqual([]);
    const cands = extractOnnxRescueCandidates(
      saveDate,
      {
        today: "2026-12-07",
        publishedDateIso: "2026-12-06",
        child: "Freja",
        source: "prose",
      },
      [],
    );
    expect(cands).toEqual([]);
  });

  it("fuses same-doc birthday invitation with ONNX-rescued SMS RSVP deadline into one card", () => {
    const doc = [
      "Opslag fra Mette (mor til Storm, 1.A) - 06/12 kl. 16:00",
      "Emne: Storm fylder 7 år!",
      "Hej forældre i 1.A. Storm bliver 7 år og inviterer alle drengene i klassen til fødselsdag lørdag d. 12/12 kl. 10:30-13:30 på Kastanjevej 9.",
    ].join("\n");
    const heuristicActions = extractHeuristicActions(doc, {
      today: "2026-12-07",
      publishedDateIso: "2026-12-07",
      child: "Villads",
      source: "post",
    });
    const rsvpSeg =
      "Vi serverer pølsehorn og boller. Giv meget gerne besked på SMS til 20996304 senest torsdag d. 10/12, og skriv hvis nogen har allergier.";
    const res = applyOnnxGateToActions({
      heuristicActions,
      heuristicGateScores: heuristicActions.map(() => mkScore("opgave", 0.99)),
      rescueCandidates: [{ segment: rsvpSeg, inheritedDate: "2026-12-07" }],
      rescueGateScores: [mkScore("opgave", 0.995, 0.005)],
      options: {
        today: "2026-12-07",
        publishedDateIso: "2026-12-07",
        child: "Villads",
        source: "post",
      },
      thresholds: { noiseThreshold: 0.9, rescueThreshold: 0.99 },
    });
    expect(res.actions).toHaveLength(1);
    expect(res.actions[0]?.type).toBe("foedselsdag");
    expect(res.actions[0]?.date).toBe("2026-12-12");
    expect(res.actions[0]?.deadline).toBe("2026-12-10");
    expect(res.actions[0]?.rsvpPhone).toBe("20996304");
    expect(res.actions[0]?.smsRsvpHref).toContain("sms:20996304");
  });

  it("filters recurring monthly open library notices and strips 'med hjem i tasken' handover prefix (beta feedback)", () => {
    const libraryPost =
      "ÅBENT BIBLIOTEK\nGå på biblioteket med dit barn! Skolebiblioteket holder åbent den første onsdag i måneden fra 15.30-17.00. Få hjælp til at finde den rigtige læsebog.";
    expect(
      extractHeuristicActions(libraryPost, {
        today: "2026-12-01",
        publishedDateIso: "2026-12-01",
        child: "Barn B",
        source: "photo",
      }),
    ).toEqual([]);

    const llmLibrary = normalizeLlmOutput(
      JSON.stringify({
        items: [
          {
            title: "Gå på biblioteket med dit barn",
            type: "husk",
            date: "2026-12-01",
            quote:
              "Skolebiblioteket holder åbent den første onsdag i måneden fra 15.30-17.00.",
          },
        ],
      }),
      {
        today: "2026-12-01",
        child: "Barn B",
        source: "photo",
        sourceText: libraryPost,
      },
    ).actions.filter((a) => !isLlmNoiseAction(a));
    expect(llmLibrary).toEqual([]);

    const handover = extractHeuristicActions(
      "I dag får jeres børn en invitation med hjem i tasken til klassearrangement d. 9. december.",
      {
        today: "2026-12-01",
        publishedDateIso: "2026-11-27",
        child: "Barn A",
        source: "prose",
      },
    );
    expect(handover).toHaveLength(1);
    expect(handover[0]?.date).toBe("2026-12-09");
    expect(handover[0]?.title).toBe("Klassearrangement d. 9. december");
  });
});
