import { describe, expect, it } from "vitest";
import {
  classifyItemType,
  collectSkemaTextSignals,
  deriveTimetableGearFallbacks,
  type ExtractedAction,
  extractHeuristicActions,
  isExcursionText,
  isLlmNoiseAction,
  isNoiseSegment,
  normalizeLlmOutput,
  parseLessonSlotMinutes,
  resolveActionCompletionKind,
  type UgeplanSignalSink,
} from "../src/index.ts";
import { groupCohesiveBlocks } from "../src/segment-helpers.ts";

const TODAY = "2026-11-30";
const WEEK = "2026-11-30";

function makeAction(overrides: Partial<ExtractedAction>): ExtractedAction {
  return {
    id: overrides.id ?? "act-1",
    child: "Freja",
    source: "prose",
    date: "2026-12-03",
    deadline: null,
    type: "husk",
    title: "Eksempel",
    timePlace: null,
    rsvpPhone: null,
    mobilePayBox: null,
    amountDkk: null,
    url: null,
    quote: "Eksempeltekst",
    prepLeadDays: 1,
    smsRsvpHref: null,
    ...overrides,
  };
}

describe("Build 35 Week 49 parser & reconciliation parity", () => {
  it("1a. ignores quoted book titles & routine homework in excursion detection", () => {
    const quotedTitles = [
      'Læsebogen s. 124 - 126 "En tur til månen" læses hjemmefra',
      "Læsebogen s. 124 - 126 “En tur til månen” læses hjemmefra",
      "Læsebogen s. 124 - 126 ”En tur til månen” læses hjemmefra",
      "Læsebogen s. 124 - 126 „En tur til månen“ læses hjemmefra",
      "Læsebogen s. 124 - 126 »En tur til månen« læses hjemmefra",
      'Arbejdsbog s. 12-14 "En cykeltur i skoven" laves hjemme',
      "Vi læser ”En tur til skoven” på klassen",
    ];
    for (const line of quotedTitles) {
      expect(isExcursionText(line), line).toBe(false);
    }

    expect(isExcursionText('Vi skal på udflugt til "Den Blå Planet"')).toBe(
      true,
    );
    expect(isExcursionText('Tur til "Experimentarium" torsdag')).toBe(true);

    const sink: UgeplanSignalSink = {
      themeWeeks: [],
      offDates: [],
      excursionDates: [],
      cancelledRules: [],
    };
    collectSkemaTextSignals(
      {
        text: [
          "Mandag 30/11",
          'Læsebogen s. 124 - 126 "En tur til månen" læses hjemmefra.',
          "Tirsdag 01/12",
          'Arbejdsbog s. 8-10 "En cykeltur" laves på klassen.',
        ].join("\n"),
        child: "Freja",
        anchorToday: TODAY,
        weekStartIso: WEEK,
        baseIsoWeek: "2026-W49",
        allowNextShift: true,
      },
      sink,
    );
    expect(sink.excursionDates).toHaveLength(0);
    expect(
      extractHeuristicActions(
        'Mandag 30/11\nLæsebogen s. 124 - 126 "En tur til månen" læses hjemmefra.',
        { today: TODAY, weekStartIso: WEEK, child: "Freja", source: "prose" },
      ),
    ).toHaveLength(0);

    const mondayGear = deriveTimetableGearFallbacks(
      [{ child: "Freja", date: "2026-11-30", subject: "Idræt" }],
      [],
      sink,
    );
    expect(mondayGear.map((a) => a.title)).toEqual([
      "Husk idrætstøj (fra skema)",
    ]);
  });

  it("1b. keeps non-overlapping morning gear and ugeplan blocks while suppressing overlapping/whole-day excursions & days off", () => {
    expect(parseLessonSlotMinutes("08:00-09:30")).toEqual({
      start: 480,
      end: 570,
    });
    expect(parseLessonSlotMinutes("Vikar: Mads · 10.00-13.00 · Bio")).toEqual({
      start: 600,
      end: 780,
    });
    expect(parseLessonSlotMinutes("Heldags")).toBeNull();

    const nonOverlapping = deriveTimetableGearFallbacks(
      [
        {
          child: "Emil",
          date: "2026-12-01",
          subject: "Idræt",
          note: "08:00-09:30",
        },
        {
          child: "Emil",
          date: "2026-12-01",
          subject: "Bio Krølle Bølle",
          note: "10:00-13:00",
        },
      ],
      [],
      { excursionDates: [{ child: "Emil", date: "2026-12-01" }] },
    );
    expect(nonOverlapping.map((a) => a.title)).toEqual([
      "Husk idrætstøj (fra skema)",
    ]);

    const overlapping = deriveTimetableGearFallbacks(
      [
        {
          child: "Emil",
          date: "2026-12-01",
          subject: "Idræt",
          note: "10:30-12:00",
        },
        {
          child: "Emil",
          date: "2026-12-01",
          subject: "Bio 10:00-13:00",
          note: "10:00-13:00",
        },
      ],
      [],
    );
    expect(overlapping).toHaveLength(0);

    const wholeDay = deriveTimetableGearFallbacks(
      [
        {
          child: "Emil",
          date: "2026-12-01",
          subject: "Idræt",
          note: "08:00-09:30",
        },
        {
          child: "Emil",
          date: "2026-12-01",
          subject: "Heldagsudflugt",
          note: "Heldags",
        },
      ],
      [],
    );
    expect(wholeDay).toHaveLength(0);

    const ugeplanLesson = deriveTimetableGearFallbacks(
      [
        {
          child: "Emil",
          date: "2026-12-01",
          subject: "Idræt",
          sourceDocId: "EasyIQ:emil:w49",
        },
      ],
      [],
      { excursionDates: [{ child: "Emil", date: "2026-12-01" }] },
    );
    expect(ugeplanLesson.map((a) => a.title)).toEqual([
      "Husk idrætstøj (fra ugeplan)",
    ]);

    const ugeplanWithDayOff = deriveTimetableGearFallbacks(
      [
        {
          child: "Emil",
          date: "2026-12-01",
          subject: "Idræt",
          sourceDocId: "EasyIQ:emil:w49",
        },
      ],
      [],
      { offDates: [{ child: "Emil", date: "2026-12-01" }] },
    );
    expect(ugeplanWithDayOff).toHaveLength(0);
  });

  it("2. suppresses pure vikar staffing FYIs and post-event thank-you recaps while keeping real vikar disruptions", () => {
    const staffingFyi = [
      "Der vil være vikar for mig i disse timer.",
      "Der vil være vikar for Mads.",
      "Onsdag er der vikar i dansk og matematik.",
    ];
    for (const line of staffingFyi) {
      expect(isNoiseSegment(line), line).toBe(true);
      expect(
        extractHeuristicActions(line, {
          today: TODAY,
          weekStartIso: WEEK,
          child: "Emil",
          source: "prose",
        }),
      ).toHaveLength(0);
      expect(
        isLlmNoiseAction({
          title: "Vikar i klassen",
          quote: line,
          type: "husk",
          deadline: null,
        }),
      ).toBe(true);
    }

    const realDisruptions = extractHeuristicActions(
      "Pga. vikar er idræt aflyst på onsdag.\n\nVikar torsdag — husk madpakke.",
      { today: TODAY, weekStartIso: WEEK, child: "Emil", source: "post" },
    );
    expect(realDisruptions).toHaveLength(2);
    expect(realDisruptions.map((a) => a.type)).toEqual(["aendring", "husk"]);
    expect(
      isLlmNoiseAction({
        title: "Idræt aflyst",
        quote: "Pga. vikar er idræt aflyst onsdag.",
        type: "aendring",
        deadline: null,
      }),
    ).toBe(false);

    const thankYous = [
      "Tusind tak for en rigtig skøn bedsteforældre-klippedag!",
      "Tusind mange tak for en dejlig juleklippedag!",
      "Mange tak for en hyggelig forældrekaffe!",
      "Af hjertet tak for hjælpen til bedsteforældredag!",
    ];
    for (const line of thankYous) {
      expect(isNoiseSegment(line), line).toBe(true);
      expect(
        extractHeuristicActions(line, {
          today: TODAY,
          weekStartIso: WEEK,
          child: "Freja",
          source: "post",
        }),
      ).toHaveLength(0);
      expect(
        isLlmNoiseAction({
          title: "Bedsteforældre-klippedag",
          quote: line,
          type: "husk",
          deadline: null,
        }),
      ).toBe(true);
    }

    const mixedThankYou = extractHeuristicActions(
      "Tusind tak for en rigtig skøn bedsteforældre-klippedag! Husk svømmetøj på fredag.",
      { today: TODAY, weekStartIso: WEEK, child: "Freja", source: "post" },
    );
    expect(mixedThankYou).toHaveLength(1);
    expect(mixedThankYou[0]?.date).toBe("2026-12-04");
    expect(mixedThankYou[0]?.title.toLowerCase()).toContain("svømmetøj");
  });

  it("3. splits unpunctuated Thursday deadline + Matematikbog lines and keeps Biblioteksbøger on subject swaps", () => {
    const thursdayOpen =
      "Torsdag: polygoner og vinkler ( husk månedsopgaven )\nMan skal have sin matematikbog med.";
    expect(groupCohesiveBlocks(thursdayOpen, false, TODAY)).toEqual([
      "Torsdag: polygoner og vinkler ( husk månedsopgaven )",
      "Man skal have sin matematikbog med.",
    ]);

    const thursdayPlain = extractHeuristicActions(thursdayOpen, {
      today: TODAY,
      weekStartIso: WEEK,
      child: "Freja",
      source: "prose",
    });
    expect(thursdayPlain).toHaveLength(2);
    expect(thursdayPlain.every((a) => a.date === "2026-12-03")).toBe(true);
    const mathBook = thursdayPlain.find((a) => /matematikbog/i.test(a.title));
    expect(mathBook).toBeDefined();
    expect(mathBook?.type).toBe("husk");
    if (!mathBook) throw new Error("Missing matematikbog action");
    expect(resolveActionCompletionKind(mathBook)).toBe("pakket");

    const thursdayWithDeadline = extractHeuristicActions(
      "Torsdag: polygoner og vinkler (husk månedsopgaven – afleveres senest fredag)\nMan skal have sin matematikbog med.",
      { today: TODAY, weekStartIso: WEEK, child: "Freja", source: "prose" },
    );
    expect(thursdayWithDeadline).toHaveLength(2);
    expect(
      thursdayWithDeadline.some(
        (a) => a.type === "svarfrist" && a.deadline === "2026-12-04",
      ),
    ).toBe(true);
    expect(
      thursdayWithDeadline.some(
        (a) =>
          a.type === "husk" &&
          a.date === "2026-12-03" &&
          /matematikbog/i.test(a.title),
      ),
    ).toBe(true);

    const swapSentence =
      "Husk at billedkunst og dansk fortsat er byttet rundt tirsdag og torsdag, og at eleverne derfor skal have deres biblioteksbøger torsdag!";
    expect(classifyItemType(swapSentence)).toBe("husk");
    const swapOut = extractHeuristicActions(swapSentence, {
      today: TODAY,
      weekStartIso: WEEK,
      child: "Freja",
      source: "prose",
    });
    expect(swapOut).toHaveLength(1);
    expect(swapOut[0]?.type).toBe("husk");
    expect(swapOut[0]?.date).toBe("2026-12-03");
    expect(swapOut[0]?.title).toBe("Husk biblioteksbøger (fag byttet rundt)");
    if (!swapOut[0]) throw new Error("Missing swap library action");
    expect(resolveActionCompletionKind(swapOut[0])).toBe("pakket");

    const llmSwap = normalizeLlmOutput(
      JSON.stringify({
        items: [
          {
            date: "2026-12-03",
            deadline: null,
            type: "aendring",
            title: "Husk biblioteksbøger (fag byttet rundt)",
            quote: swapSentence,
          },
        ],
      }),
      { today: TODAY, child: "Freja", source: "prose" },
    );
    expect(llmSwap.actions[0]?.type).toBe("husk");

    const coveredByTitle = deriveTimetableGearFallbacks(
      [{ child: "Freja", date: "2026-12-03", subject: "Bibliotek" }],
      swapOut,
    );
    expect(coveredByTitle).toHaveLength(0);

    const truncatedTitleWithoutKeyword = deriveTimetableGearFallbacks(
      [{ child: "Freja", date: "2026-12-03", subject: "Bibliotek" }],
      [
        makeAction({
          child: "Freja",
          date: "2026-12-03",
          type: "aendring",
          title: "Billedkunst og dansk fortsat er byttet rundt tirsdag og…",
          quote: swapSentence,
        }),
      ],
    );
    expect(truncatedTitleWithoutKeyword.map((a) => a.title)).toEqual([
      "Husk biblioteksbøger (fra skema)",
    ]);
  });
});
