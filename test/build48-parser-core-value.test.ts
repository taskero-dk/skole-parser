import { describe, expect, it } from "vitest";
import { UGEPLAN_CORPUS } from "../bench/corpus-ugeplaner.ts";
import { evaluatePublicCorpus } from "../bench/run-bench.ts";
import {
  applyOnnxGateToActions,
  classifyItemType,
  dedupeActions,
  extractDeadlineFromText,
  extractHeuristicActions,
  extractMobilePayBox,
  extractOnnxRescueCandidates,
  mergeSameDocBirthdayAndRsvp,
  normalizeLlmOutput,
  normalizeOcrText,
  type OnnxGateScore,
} from "../src/index.ts";

const makeScore = (
  label: OnnxGateScore["label"],
  confidence = 0.92,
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

describe("Build 48 parser core-value & V5 E2E regression suite", () => {
  it("1. binds post-colon explicit event dates instead of leading row prefixes (uge-27 heuristic & ONNX gate)", () => {
    const uge27 = [
      "Tirsdag 1/12: Vi holder erstatningsfridag fredag d. 11/12.",
      "",
      "Indbetaling til klassekasse 120 kr. på MobilePay 9012EF senest torsdag 3/12.",
    ].join("\n");
    const opts = { today: "2026-11-30", weekStartIso: "2026-11-30" };
    const heur = extractHeuristicActions(uge27, opts);
    expect(heur).toHaveLength(2);
    expect(heur.find((a) => a.type === "aendring")?.date).toBe("2026-12-11");
    expect(heur.find((a) => a.type === "betaling")).toMatchObject({
      deadline: "2026-12-03",
      amountDkk: 120,
      mobilePayBox: "9012EF",
    });

    const rescueSeg =
      "Tirsdag 1/12: Juleafslutning aflyst og rykket til fredag d. 11/12.";
    const cands = extractOnnxRescueCandidates(rescueSeg, opts, []);
    const gated = applyOnnxGateToActions({
      heuristicActions: heur,
      heuristicGateScores: heur.map(() => makeScore("aendring", 0.94)),
      rescueCandidates: cands,
      rescueGateScores: cands.map(() => makeScore("aendring", 0.93)),
      options: opts,
    });
    expect(gated.actions.find((a) => a.type === "aendring")?.date).toBe(
      "2026-12-11",
    );
    expect(gated.actions.filter((a) => a.date === "2026-12-01")).toHaveLength(
      0,
    );

    const uge27Corpus = UGEPLAN_CORPUS.filter((c) => c.id === "uge-27");
    expect(uge27Corpus).toHaveLength(1);
    const bench = evaluatePublicCorpus(uge27Corpus);
    expect(bench.misses.some((m) => m.caseId === "uge-27")).toBe(false);
  }, 30_000);

  it("2. classifies excursions, concerts, museum visits & class parties as tur and merges/changes as aendring", () => {
    const opts = { today: "2026-11-30", weekStartIso: "2026-11-30" };
    const turCases = [
      "Fredag d. 11/12 kl. 10.00 holder skolen julekoncert i kirken.",
      "Tirsdag d. 8/12 kl. 08.15 går klassen luciaoptog på plejehjemmet.",
      "Onsdag d. 9/12 besøger vi Lokalmuseet kl. 9.00-13.00.",
      "Torsdag d. 10/12 tager vi toget til naturcenteret kl. 8.30.",
      "Torsdag d. 10/12 tager vi bussen til kunstmuseet kl. 9.00.",
      "Lørdag d. 12/12 kl. 17.00 er der klassefest for 4.b i fælleshuset.",
    ];
    for (const sample of turCases) {
      expect(classifyItemType(sample)).toBe("tur");
      expect(classifyItemType(sample, "husk")).toBe("tur");
      const actions = extractHeuristicActions(sample, opts);
      expect(actions).toHaveLength(1);
      expect(actions[0]?.type).toBe("tur");
    }

    // Holds Luciahygge in SFO as husk while ONNX rescues with label=aendring preserve tur
    const luciaHygge =
      "Fredag d. 11/12 er der luciahygge i SFO. Husk lommelygte til optoget.";
    expect(classifyItemType(luciaHygge)).toBe("husk");
    expect(extractHeuristicActions(luciaHygge, opts)[0]?.type).toBe("husk");

    const rescuedTur = applyOnnxGateToActions({
      heuristicActions: [],
      heuristicGateScores: [],
      rescueCandidates: [
        {
          segment: "Onsdag d. 9/12 tager vi toget til Naturcenteret.",
          inheritedDate: null,
        },
      ],
      rescueGateScores: [makeScore("aendring", 0.93)],
      options: opts,
    });
    expect(rescuedTur.actions[0]?.type).toBe("tur");

    const changeNotice =
      "Bemærk ændring: Mandag d. 7/12 er 2.a og 2.b slået sammen til idræt kl. 10.00.";
    expect(classifyItemType(changeNotice)).toBe("aendring");
    expect(classifyItemType(changeNotice, "husk")).toBe("aendring");
    expect(extractHeuristicActions(changeNotice, opts)[0]?.type).toBe(
      "aendring",
    );
  });

  it("3a. repairs backslash-o to b and truncated Danish OCR tokens without corrupting clean holdouts", () => {
    const repaired = normalizeOcrText(
      "Vi tager \\oussen til hallen. Giv venlist \\oesked på SMS. Medbrin drikkedunk. Du inviters til \\Oussen og \\Oesked.",
    );
    expect(repaired).toBe(
      "Vi tager bussen til hallen. Giv venligst besked på SMS. Medbring drikkedunk. Du inviteres til Bussen og Besked.",
    );

    const holdout = normalizeOcrText(
      "Vi laver f\\ødselsdag og øvelse, ser bogføring i timerne og åbner https://skole.dk/path\\o",
    );
    expect(holdout).not.toContain("fbødselsdag");
    expect(holdout).toContain("øvelse");
    expect(holdout).toContain("bogføring");
    expect(holdout).toContain("https://skole.dk/path\\o");
  });

  it("3b. fuses same-document birthday + SMS RSVP onto foedselsdag and fixes Dec-thread 2027-01-10 rollover", () => {
    const bdayLong = [
      "Invitation til fødselsdag!",
      "Lørdag d. 12/12 kl. 14.00-17.00 på Skovbrynet 8.",
      "Det bliver super hyggeligt med lagkage, skattejagt og leg i haven for alle i klassen.",
      "Giv venligst besked på SMS til 20304050 senest torsdag d. 10/12 hvis du kommer eller ej.",
      "Kærlig hilsen Alma",
    ].join("\n");

    const heurTodayThu = extractHeuristicActions(bdayLong, {
      today: "2026-12-03",
    });
    expect(heurTodayThu).toHaveLength(1);
    expect(heurTodayThu[0]).toMatchObject({
      type: "foedselsdag",
      date: "2026-12-12",
      deadline: "2026-12-10",
      rsvpPhone: "20304050",
    });

    // Direct deadline parser handles explicit date after truncated ellipsis cleanly
    expect(
      extractDeadlineFromText("…senest torsdag d. 10/12", "2026-12-03"),
    ).toBe("2026-12-10");
    expect(
      extractDeadlineFromText(
        "Giv besked på SMS senest torsdag…\nfrist 10/12",
        "2026-12-03",
      ),
    ).toBe("2026-12-10");

    // LLM output with hallucinated 2027-01-10 and duplicate svarfrist collapses into 1 foedselsdag card
    const llmNormalized = normalizeLlmOutput(
      JSON.stringify({
        items: [
          {
            type: "foedselsdag",
            title: "Fødselsdag hos Alma",
            quote:
              "Lørdag d. 12/12 kl. 14.00-17.00 på Skovbrynet 8. Giv venligst besked på SMS til 20304050 senest torsdag d. 10/12.",
            date: "2026-12-12",
          },
          {
            type: "svarfrist",
            title: "Svar på SMS til Alma",
            quote:
              "Giv venligst besked på SMS til 20304050 senest torsdag d. 10/12",
            deadline: "2027-01-10",
            rsvp_or_pay: "SMS til 20304050",
          },
        ],
      }),
      { today: "2026-12-03", sourceText: bdayLong },
    );
    expect(llmNormalized.actions).toHaveLength(1);
    expect(llmNormalized.actions[0]).toMatchObject({
      type: "foedselsdag",
      date: "2026-12-12",
      deadline: "2026-12-10",
      rsvpPhone: "20304050",
    });

    // Unrelated school deadline alongside a birthday invite must NOT be merged into the birthday
    const separate = mergeSameDocBirthdayAndRsvp([
      ...heurTodayThu,
      {
        id: "homework-formal",
        source: "prose",
        date: null,
        deadline: "2026-12-04",
        type: "svarfrist",
        title: "Aflever månedsopgave",
        timePlace: null,
        rsvpPhone: null,
        mobilePayBox: null,
        amountDkk: null,
        url: null,
        quote: "Månedsopgave afleveres senest fredag d. 4/12.",
        prepLeadDays: 1,
        smsRsvpHref: null,
      },
    ]);
    expect(separate).toHaveLength(2);
  });

  it("4a. suppresses routine homework and tentative save-the-date while preserving formal deadlines & confirmed events", () => {
    const opts = { today: "2026-11-30", weekStartIso: "2026-11-30" };
    const hwAndTentative = [
      "Lektier til ugen: Engelsk workbook s. 12-16 laves inden fredag d. 4/12.",
      "",
      "Sæt kryds i januar: Torsdag d. 14/1 er foreløbigt sat af til vinterfest, vi vender tilbage med endeligt program.",
    ].join("\n");
    expect(extractHeuristicActions(hwAndTentative, opts)).toHaveLength(0);

    const blockedOnnx = applyOnnxGateToActions({
      heuristicActions: [],
      heuristicGateScores: [],
      rescueCandidates: [
        {
          segment:
            "Lektier til ugen: Engelsk workbook s. 12-16 laves inden fredag d. 4/12.",
          inheritedDate: "2026-12-04",
        },
        {
          segment:
            "Sæt kryds i januar: Torsdag d. 14/1 er foreløbigt sat af til vinterfest, vi vender tilbage med endeligt program.",
          inheritedDate: "2027-01-14",
        },
      ],
      rescueGateScores: [
        makeScore("opgave", 0.95),
        makeScore("aendring", 0.92),
      ],
      options: opts,
    });
    expect(blockedOnnx.actions).toHaveLength(0);

    const formalAndConfirmed = [
      "Månedsopgave afleveres senest fredag d. 4/12.",
      "",
      "Fredag d. 11/12 kl. 17.00 er der klassefest for 3.b i hallen.",
    ].join("\n");
    const kept = extractHeuristicActions(formalAndConfirmed, opts);
    expect(kept.map((a) => a.type)).toEqual(["svarfrist", "tur"]);
  });

  it("4b. applies latest-comment MobilePay Box & deadline precedence without conflating unrelated payments", () => {
    const thread1 = [
      "Husk betaling for klassekassen 150 kr på MobilePay Box 4455CD senest fredag d. 4/12.",
      "",
      "Kommentar: Lærer Mette - 01/12 kl. 10:15: Beklager fejlen! Den rigtige MobilePay Box er 7788EF og fristen er forlænget til mandag d. 7/12.",
    ].join("\n");
    expect(extractMobilePayBox(thread1)).toBe("7788EF");
    const res1 = extractHeuristicActions(thread1, { today: "2026-11-30" });
    expect(res1).toHaveLength(1);
    expect(res1[0]).toMatchObject({
      type: "betaling",
      mobilePayBox: "7788EF",
      deadline: "2026-12-07",
      amountDkk: 150,
      date: null,
    });

    const thread2 = [
      "Betal 200 kr for julefrokost til MobilePay 1234AB senest 5/12.",
      "",
      "Opdatering: MobilePay Box er ændret til 5678CD, ny frist er 9/12.",
    ].join("\n");
    const res2 = extractHeuristicActions(thread2, { today: "2026-11-30" });
    expect(res2).toHaveLength(1);
    expect(res2[0]).toMatchObject({
      type: "betaling",
      mobilePayBox: "5678CD",
      deadline: "2026-12-09",
      amountDkk: 200,
    });

    const unrelated = extractHeuristicActions(
      [
        "Betal 100 kr til klassekassen på MobilePay Box 1122AA senest 4/12.",
        "",
        "Betal 350 kr til lejrskole på MobilePay Box 3344BB senest 11/12.",
      ].join("\n"),
      { today: "2026-11-30" },
    );
    expect(dedupeActions(unrelated)).toHaveLength(2);
  });

  it("4c. suppresses cold-weather recess standing advice, duplicate comment meta-headers, and today-leaking packing dates", () => {
    const sweaterOnly =
      "Generelt om ugen:\nHusk gerne en ekstra trøje til kolde dage i frikvartererne.";
    expect(
      extractHeuristicActions(sweaterOnly, {
        today: "2026-12-03",
        weekStartIso: "2026-11-30",
      }),
    ).toHaveLength(0);

    const threadWithMetaAndPacking = [
      "Torsdag d. 10/12 besøger 2.a Lokalmuseet kl. 08:30-13:00.",
      "",
      "Kommentar: Lærer Mette - 03/12 kl. 14:20: Opdatering vedr. torsdagens museumstur i 2.a!",
      "",
      "Kommentar: Lærer Anne - 03/12 kl. 14:25: Opdatering: Husk en god madpakke i rygsækken samt regntæt overtøj!",
    ].join("\n");

    const parsed = extractHeuristicActions(threadWithMetaAndPacking, {
      today: "2026-12-03",
    });
    expect(parsed.some((a) => /opdatering vedr/i.test(a.title))).toBe(false);
    const tur = parsed.find((a) => a.type === "tur");
    const pack = parsed.find((a) => a.type === "husk");
    expect(tur?.date).toBe("2026-12-10");
    expect(pack?.date).toBe("2026-12-10");
    expect(parsed.every((a) => a.date !== "2026-12-03")).toBe(true);

    // LLM path: comment meta-card dropped and packing today-date rebound to 2026-12-10
    const llmReconciled = normalizeLlmOutput(
      JSON.stringify({
        items: [
          {
            type: "tur",
            title: "Besøg på Lokalmuseet",
            quote: "Torsdag d. 10/12 besøger 2.a Lokalmuseet kl. 08:30-13:00.",
            date: "2026-12-10",
          },
          {
            type: "tur",
            title:
              "Kommentar: Lærer Mette - 03/12 kl. 14:20: Opdatering vedr. turen",
            quote:
              "Kommentar: Lærer Mette - 03/12 kl. 14:20: Opdatering vedr. torsdagens museumstur i 2.a!",
            date: "2026-12-03",
          },
          {
            type: "husk",
            title: "Madpakke og regntæt overtøj",
            quote: "Husk en god madpakke i rygsækken samt regntæt overtøj!",
            date: "2026-12-03",
          },
        ],
      }),
      { today: "2026-12-03", sourceText: threadWithMetaAndPacking },
    );
    expect(llmReconciled.actions).toHaveLength(2);
    expect(llmReconciled.actions.every((a) => a.date === "2026-12-10")).toBe(
      true,
    );
  });
});
