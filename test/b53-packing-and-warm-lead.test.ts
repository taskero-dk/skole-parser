import { describe, expect, it } from "vitest";
import { isBringContinuation } from "../src/heuristic-segment-flow.ts";
import { extractHeuristicActions } from "../src/index.ts";
import { isNoiseSegment, isOnnxCandidateNoise } from "../src/noise-filters.ts";
import {
  isBarePackingSectionHeading,
  isPackingSubbulletNoise,
} from "../src/pdf-layout-normalize.ts";

describe("B53 packing-list sub-bullet & section heading filters", () => {
  it("filters verbless undated packing sub-bullets while preserving real action items", () => {
    const noiseSamples = [
      "Madpakke og fyldt drikkedunk til frokosten første dag.",
      "Toilettaske, tandbørste og et stort håndklæde.",
      "•Lommelygte med friske batterier og egen drikkedunk.",
      "Tøj og sko Vinterjakke, varme støvler, regntøj og ekstra sokker",
      "Varmt udetøj, regntøj, gummistøvler og skiftetøj.",
      "Praktisk Håndklæde, toilettaske, drikkedunk og madpakke",
    ];
    for (const s of noiseSamples) {
      expect(isPackingSubbulletNoise(s)).toBe(true);
      expect(isNoiseSegment(s)).toBe(true);
      expect(isOnnxCandidateNoise(s)).toBe(true);
    }

    const keepSamples = [
      "Husk madpakke og drikkedunk.",
      "Tirsdag: Regntøj og gummistøvler.",
      "Svømmetøj og håndklæde",
      "Husk i tasken: Varmt tøj",
    ];
    for (const s of keepSamples) {
      expect(isPackingSubbulletNoise(s)).toBe(false);
    }
  });

  it("filters bare packing headings and prevents Medbring IKKE dette from gluing onto preceding bullets", () => {
    for (const h of [
      "Pak en god rygsæk",
      "Pakkeliste til turen",
      "Medbring IKKE dette",
      "Dette skal med i tasken:",
    ]) {
      expect(isBarePackingSectionHeading(h)).toBe(true);
      expect(isNoiseSegment(h)).toBe(true);
      expect(isOnnxCandidateNoise(h)).toBe(true);
    }

    expect(
      isBringContinuation(
        "Medbring IKKE dette",
        "Stor madpakke og drikkedunk til hele dagen.",
      ),
    ).toBe(false);
    expect(
      isBringContinuation(
        "Tag IKKE mobiltelefon med",
        "Husk drikkedunk til turen.",
      ),
    ).toBe(false);

    const pdf = [
      "Afgang og mødested",
      "Torsdag d. 17/12 tager 5.B på ekskursion til Vikingeskibshallen kl. 08:30-14:30.",
      "",
      "Pakkeliste til rygsækken",
      "•Varm vind- og vandtæt jakke samt hue og handsker.",
      "Stor madpakke og drikkedunk til hele dagen.",
      "",
      "Medbring IKKE dette",
      "Medbring IKKE mobiltelefon, slik eller lommepenge på turen.",
    ].join("\n");
    const acts = extractHeuristicActions(pdf, {
      today: "2026-11-30",
      source: "prose",
      includePast: false,
    });
    expect(
      acts.some((a) =>
        /medbring ikke dette|stor madpakke/i.test(`${a.title} ${a.quote}`),
      ),
    ).toBe(false);
    expect(acts).toHaveLength(1);
    expect(acts[0]?.type).toBe("tur");
    expect(acts[0]?.date).toBe("2026-12-17");
  });
});

describe("B53 photo warm-lead split & cohesive flyer preservation", () => {
  it("splits warm greeting/recap lead before a wrapped dated trip in photo flyers", () => {
    const raw = [
      "Ugebrev uge 50 · 5.B · Skovbakkeskolen",
      "Kære forældre i 5.B.",
      "Tak for en dejlig start på december sidste uge,",
      "hvor børnene lavede flot julepynt.",
      "På fredag d. 11/12 tager hele 5.B toget til",
      "Byens Historiske Museum kl. 09:00-13:15. Alle",
      "elever bedes medbringe madpakke og",
      "drikkedunk.",
      "Husk som altid navn i flyverdragt og vanter.",
      "God weekend!",
    ].join("\n");

    const acts = extractHeuristicActions(raw, {
      today: "2026-12-01",
      source: "photo",
      includePast: true,
    });
    const museum = acts.find((a) => a.date === "2026-12-11");
    expect(museum).toBeDefined();
    expect(museum?.type).toBe("tur");
    expect(museum?.title).not.toMatch(/tak for en dejlig start|sidste uge/i);
    expect(museum?.quote).not.toMatch(/tak for en dejlig start|sidste uge/i);
    expect(museum?.quote).toMatch(/Byens Historiske Museum/i);
  });

  it("keeps non-recap flyer headings attached to their following date/table lines", () => {
    const flyer = [
      "LUCIAHYGGE I SFO'EN",
      "Vi synger luciasange for 0.D og bager pebernødder.",
      "FREDAG | 11/12 | 15.00-16.30",
      "I SFO'en",
      "Husk lommelygte til optoget.",
    ].join("\n");

    const acts = extractHeuristicActions(flyer, {
      today: "2026-11-29",
      source: "photo",
      child: "Oskar",
    });
    expect(acts.length).toBeGreaterThanOrEqual(1);
    const lucia = acts[0];
    expect(lucia?.date).toBe("2026-12-11");
    expect(lucia?.title).toMatch(/lucia/i);
  });
});
