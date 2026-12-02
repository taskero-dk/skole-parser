import { describe, expect, it } from "vitest";
import {
  calendarEntryToAction,
  classifyItemType,
  deriveTimetableGearFallbacks,
  extractHeuristicActions,
  extractUgeplanTimetableLessons,
  normalizeLlmOutput,
  resolveActionCompletionKind,
  truncateActionTitle,
  UGEPLAN_GEAR_RULES,
} from "../src/index.ts";
import {
  buildTitleFromSegment,
  extractTimePlace,
} from "../src/segment-helpers.ts";

const TODAY = "2026-11-29";

describe("Build 31 parser, provenance & OCR polish fixes", () => {
  it("preserves ugeplan vs skema provenance on extractUgeplanTimetableLessons and deriveTimetableGearFallbacks", () => {
    const ugeText = [
      "Mandag 30/11",
      "08:00-08:45 Idræt",
      "Tirsdag 01/12",
      "09:00-10:00 Svømning",
      "Onsdag 02/12",
      "10:00-12:00 Udeskole",
      "2026-12-03 · Dansk",
      "Bibliotek og mini-bib",
    ].join("\n");

    const plainLessons = extractUgeplanTimetableLessons(
      ugeText,
      "2026-11-30",
      "Noah",
    );
    expect(plainLessons.every((l) => !("sourceDocId" in l))).toBe(true);

    const docLessons = extractUgeplanTimetableLessons(
      ugeText,
      "2026-11-30",
      "Noah",
      "EasyIQ:noah:w49",
    );
    expect(docLessons).toHaveLength(4);
    expect(docLessons.every((l) => l.sourceDocId === "EasyIQ:noah:w49")).toBe(
      true,
    );

    const mixed = deriveTimetableGearFallbacks(
      [
        { child: "Noah", date: "2026-12-03", subject: "Bibliotek" },
        { child: "Freja", date: "2026-12-04", subject: "Idræt" },
        ...docLessons,
      ],
      [],
    );

    const noahLib = mixed.find(
      (a) => a.child === "Noah" && a.date === "2026-12-03",
    );
    expect(noahLib).toMatchObject({
      source: "prose",
      title: "Husk biblioteksbøger (fra ugeplan)",
      quote: "Ugeplanen nævner bibliotek — tilføjet automatisk som påmindelse.",
    });
    if (!noahLib) throw new Error("Missing Noah library action");
    expect(resolveActionCompletionKind(noahLib)).toBe("pakket");

    const noahPe = mixed.find(
      (a) => a.child === "Noah" && a.date === "2026-11-30",
    );
    expect(noahPe?.source).toBe("prose");
    expect(noahPe?.title).toBe("Husk idrætstøj (fra ugeplan)");
    expect(noahPe?.quote).toBe(
      "Ugeplanen nævner idræt — tilføjet automatisk som påmindelse.",
    );

    const noahSwim = mixed.find(
      (a) => a.child === "Noah" && a.date === "2026-12-01",
    );
    expect(noahSwim?.source).toBe("prose");
    expect(noahSwim?.title).toBe("Husk badetøj og håndklæde (fra ugeplan)");

    const noahOut = mixed.find(
      (a) => a.child === "Noah" && a.date === "2026-12-02",
    );
    expect(noahOut?.source).toBe("prose");
    expect(noahOut?.title).toBe("Husk udetøj til udeskole (fra ugeplan)");

    // No duplicate (fra skema) emitted for Noah on 2026-12-03
    expect(
      mixed.filter((a) => a.child === "Noah" && a.date === "2026-12-03"),
    ).toHaveLength(1);

    // Fixed-only lesson for Freja stays timetable / (fra skema)
    const frejaPe = mixed.find((a) => a.child === "Freja");
    expect(frejaPe).toMatchObject({
      source: "timetable",
      title: "Husk idrætstøj (fra skema)",
      quote:
        "Skoleskemaet viser idræt — tilføjet automatisk som sikkerhedsnet.",
    });

    // Explicit UGEPLAN_GEAR_RULES + source: "prose" works even with plain TimetableLesson[]
    const explicitUge = deriveTimetableGearFallbacks(plainLessons, [], {
      source: "prose",
      gearRules: UGEPLAN_GEAR_RULES,
    });
    expect(explicitUge.every((a) => a.source === "prose")).toBe(true);
    expect(explicitUge.map((a) => a.title)).toEqual([
      "Husk idrætstøj (fra ugeplan)",
      "Husk badetøj og håndklæde (fra ugeplan)",
      "Husk udetøj til udeskole (fra ugeplan)",
      "Husk biblioteksbøger (fra ugeplan)",
    ]);
  });

  it("classifies 'Erstatningsfri (for Fællesskabsdag)' as 'aendring' across heuristics, calendar, and LLM normalization", () => {
    expect(classifyItemType("Erstatningsfri (for Fællesskabsdag)")).toBe(
      "aendring",
    );
    expect(
      classifyItemType("Erstatningsfri (for Fællesskabsdag)", "husk"),
    ).toBe("aendring");
    expect(classifyItemType("Erstatningsfridag i morgen")).toBe("aendring");

    const cal = calendarEntryToAction({
      date: "2026-12-18",
      rawDate: "18/12",
      text: "Erstatningsfri (for Fællesskabsdag)",
      child: "Freja",
    });
    expect(cal.type).toBe("aendring");

    const norm = normalizeLlmOutput(
      JSON.stringify({
        items: [
          {
            date: "2026-12-18",
            type: "husk",
            title: "Erstatningsfri (for Fællesskabsdag)",
            quote: "Erstatningsfri (for Fællesskabsdag)",
          },
        ],
      }),
      { today: TODAY, child: "Freja", source: "calendar" },
    );
    expect(norm.actions[0]?.type).toBe("aendring");
  });

  it("builds complete photo OCR birthday titles without sender, merges dangling Line 1, trims dangling words, and matches definite street suffixes", () => {
    const noSenderPhoto = [
      "Invitation til min",
      "6 års fødselsdag",
      "Kære EMIL",
      "d. 19. december kl. 10-12",
      "Engtoften 14",
      "Vi skal lege og spise boller",
      "SU på 12345678",
      "Slus",
    ].join("\n");

    const actions = extractHeuristicActions(noSenderPhoto, {
      today: TODAY,
      child: "Emil",
      source: "photo",
    });
    expect(actions).toHaveLength(1);
    expect(actions[0]?.type).toBe("foedselsdag");
    expect(actions[0]?.title).toBe("6 års fødselsdag");
    expect(actions[0]?.date).toBe("2026-12-19");
    expect(actions[0]?.timePlace).toContain("Engtoften 14");

    // Fallback when neither sender nor age is present and Line 1 ends on dangling word
    expect(
      buildTitleFromSegment(
        "Invitation til min\nKære Emil\nd. 19. december kl. 10-12",
        "foedselsdag",
      ),
    ).toBe("Fødselsdagsinvitation");

    // Non-birthday Line 1 dangling word merges Line 1 + Line 2
    expect(
      buildTitleFromSegment(
        "Invitation til\njulehygge i fællesrummet\nFredag d. 11. december",
        "husk",
      ),
    ).toBe("Invitation til julehygge i fællesrummet");

    // DANGLING_END_WORD_RE prevents "... fra kl…" / "... min…"
    const cookieTitle = truncateActionTitle(
      "Tider for afhentningen af småkager: Mandag d. 30/11 fra kl. 6:30 - 14:00",
      60,
    );
    expect(cookieTitle).toBe(
      "Tider for afhentningen af småkager: Mandag d. 30/11…",
    );
    expect(cookieTitle).not.toMatch(/\b(?:kl|fra|d)…$/i);

    const possessiveTitle = truncateActionTitle(
      "Invitation til børnehaveklassens store festdag hos min",
      50,
    );
    expect(possessiveTitle).not.toMatch(/\b(?:min|mit|mine|jeres|vores)…$/i);

    // Definite Danish street suffixes in extractTimePlace (synthetic names only)
    for (const addr of [
      "Engtoften 14",
      "Skovvejen 8B",
      "Nygaden 3",
      "Kornvænget 4",
      "Solbakken 11",
      "Strandparken 5",
      "Lindealléen 7",
      "Rådhuspladsen 1",
      "Axeltorvet 2",
    ]) {
      expect(extractTimePlace(`kl. 14-16 på ${addr}`)).toContain(addr);
    }
  });

  it("snaps >220-char quotes cleanly at word/· boundaries without slicing mid-time-range", () => {
    const body =
      "Tider for afhentningen af småkager: Mandag d. 30/11 fra kl. 6:30 - 14:00 · Tirsdag d. 1/12 fra kl. 6:30 - 14:00 · Onsdag d. 2/12 fra kl. 6:30 - 14:00 · Torsdag d. 3/12 fra kl. 6:30 - 14:00 · Fredag d. 4/13 fra kl. 6:30 - 14:00.";
    const actions = extractHeuristicActions(body, {
      today: TODAY,
      child: "Emil & Freja",
      source: "post",
    });
    expect(actions).toHaveLength(1);
    const quote = actions[0]?.quote ?? "";
    expect(quote.length).toBeLessThanOrEqual(220);
    expect(quote.endsWith("…")).toBe(true);
    expect(quote).not.toMatch(/kl\.?\s*6:30\s*[-–]?\s*…$/i);
    expect(quote).toContain("Fredag d. 4/13…");
  });

  it("recovers ML Kit dropped å/ø birthday ages, cross-line sign-off senders, and trailing sign-off paragraphs", () => {
    const mlKitOcr = [
      "invitation til min 6 ars fodselsdag",
      "Du inviteres hermed til ?6 rs fødselsdag",
      "d. 19. december kl. 10-12",
      "9 Soltoften 6",
      "SU. på 12345678 senest d. 10. december.",
      "",
      "Mange hilsner",
      "Kasper",
    ].join("\n");

    const actions = extractHeuristicActions(mlKitOcr, {
      today: TODAY,
      child: "Emil",
      source: "photo",
    });
    expect(actions).toHaveLength(1);
    expect(actions[0]?.type).toBe("foedselsdag");
    expect(actions[0]?.title).toBe("6 års fødselsdag – Kasper");
    expect(actions[0]?.date).toBe("2026-12-19");
    expect(actions[0]?.deadline).toBe("2026-12-10");
    expect(actions[0]?.rsvpPhone).toBe("12345678");
    expect(actions[0]?.timePlace).toContain("Soltoften 6");

    expect(classifyItemType("invitation til min 6 ars fodselsdag")).toBe(
      "foedselsdag",
    );
    expect(
      buildTitleFromSegment(
        "7 rs fødselsdag\nFra kl. 10-12\nKærlig hilsen\nEmilie",
        "foedselsdag",
      ),
    ).toBe("7 års fødselsdag – Emilie");
    expect(
      buildTitleFromSegment("Fødselsdag lørdag\nFra\nKasper", "foedselsdag"),
    ).toBe("Fødselsdag – Kasper");

    // Trailing sign-off paragraph coalescing in non-photo post mode too
    const postActions = extractHeuristicActions(
      "Invitation til 8 års fødselsdag lørdag d. 19. december kl. 11-13.\n\nMange hilsner\nKasper",
      { today: TODAY, child: "Emil", source: "post" },
    );
    expect(postActions).toHaveLength(1);
    expect(postActions[0]?.title).toBe("8 års fødselsdag – Kasper");
  });
});
