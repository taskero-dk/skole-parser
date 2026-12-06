import { describe, expect, it } from "vitest";
import { extractHeuristicActions, normalizeOcrText } from "../src/index.ts";
import {
  decolumnizePdfLayout,
  isBarePackingSectionHeading,
  isPackingSubbulletNoise,
  joinSoftProseLineWraps,
} from "../src/pdf-layout-normalize.ts";
import { isBareSectionHeadingNoise } from "../src/pdf-table-guards.ts";

const TODAY = "2026-11-30";

describe("B53 PDF tables, masthead dates, headings, and follow-up merging", () => {
  it("de-interleaves 2-column weekly tables (wide and space-collapsed) while keeping KV row tables intact", () => {
    const rawWide = [
      "Mandag 7/12                                  Torsdag 10/12",
      "08:00 - 13:30 Dansk og geografi.             Klassekasse: Indbetal 120 kr. til MobilePay",
      "                                             Box 7492MK senest torsdag d. 10/12 til",
      "Vi gennemgår tekster om Norden.",
      "                                             juleafslutning.",
      "Tirsdag 8/12",
      "Ekskursion til Naturmuseum kl. 08:45 -",
      "                                             Fredag 11/12",
      "14:00.",
      "Mødested: Skolegården. Husk madpakke og",
      "rejsekort.                                   God weekend til jer alle.",
    ].join("\n");
    const decWide = decolumnizePdfLayout(rawWide);
    expect(decWide).toContain("Ekskursion til Naturmuseum kl. 08:45 -\n14:00.");
    expect(decWide.indexOf("Mandag 7/12")).toBeLessThan(
      decWide.indexOf("Torsdag 10/12"),
    );

    const normCollapsed = normalizeOcrText(
      [
        "Ugeplan uge 50 - 2.A",
        "Mandag 7/12                                  Torsdag 10/12",
        "08:00 - 12:30 Dansk og matematik.            08:00 - 12:30 Musik og billedkunst.",
        "Tirsdag 8/12                                 Fredag 11/12",
        "Til udeskole kl. 08:30-13:00 skal alle huske 08:00 - 12:00 Matematik og fælles",
        "varmt termotøj, hue og drikkedunk.           højtlæsning.",
        "Onsdag 9/12",
        "                                             Husk",
        "Skoledagen slutter tidligt fri kl. 12:00 pga. Husk altid frugt til formiddagspausen.",
        "fagdag.",
      ].join("\n"),
    );
    const acts = extractHeuristicActions(normCollapsed, {
      today: TODAY,
      source: "prose",
    });
    expect(
      acts.some((a) => a.date === "2026-12-08" && /udeskole/i.test(a.title)),
    ).toBe(true);
    expect(
      acts.some(
        (a) =>
          a.type === "aendring" &&
          a.date === "2026-12-09" &&
          /fagdag/i.test(`${a.title} ${a.quote}`),
      ),
    ).toBe(true);

    const kvTable = [
      "Programdel        Hovedaktivitet",
      "Dag 1             Ankomst, indkvartering og bål",
      "Dag 2             Naturværksted og natløb i skoven",
    ].join("\n");
    const decKv = decolumnizePdfLayout(kvTable);
    expect(decKv).toContain("Dag 1             Ankomst");
    expect(decKv).toContain("Dag 2             Naturværksted");
  });

  it("strips top masthead/publication dates while guarding real invitation and event dates", () => {
    const letter = normalizeOcrText(
      [
        "SFO NORDSTJERNEN · 2.A",
        "SFO Nordstjernen - Juleferie og nissedag",
        "Information til forældre i 2.A             Tirsdag d. 1. december 2026",
        "",
        "Deadline for ferie-registrering",
        "Ferie-registrering for mellemjulen skal senest udfyldes tirsdag d. 8/12 i Aula.",
      ].join("\n"),
    );
    const acts = extractHeuristicActions(letter, {
      today: TODAY,
      source: "prose",
    });
    expect(acts).toHaveLength(1);
    expect(acts[0]?.type).toBe("svarfrist");
    expect(acts[0]?.deadline).toBe("2026-12-08");
    expect(acts[0]?.date).toBeNull();

    const invite = [
      "Fødselsdagsinvitation Lørdag d. 14. februar 2026",
      "Tid: kl. 13:00-16:00",
      "Sted: Bakkevej 14",
      "Oskar fylder 7 år og inviterer drengene i 1.B.",
    ].join("\n");
    const kept = decolumnizePdfLayout(invite);
    expect(kept).toContain("14. februar 2026");
  });

  it("joins callout titles onto bodies, filters bare section headings, and preserves trip titles", () => {
    const joined = joinSoftProseLineWraps(
      "Deltagerbetaling\nDeltagerbetaling til hytteleje er 220 kr. til MobilePay Box 5810KL senest fredag d. 4/12.",
    );
    expect(joined).toContain(
      "Deltagerbetaling: Deltagerbetaling til hytteleje",
    );

    expect(isBareSectionHeadingNoise("Tidligt fri før juleferien")).toBe(true);
    expect(isBareSectionHeadingNoise("Deadline for ferie-registrering")).toBe(
      true,
    );
    expect(
      isBareSectionHeadingNoise("Lejrskole til Sølejr Hytten for 4. klasse"),
    ).toBe(false);
    expect(isBarePackingSectionHeading("Pakkeliste for 2.A")).toBe(true);
    expect(isPackingSubbulletNoise("Varm sovepose og stræklagen.")).toBe(true);
    expect(
      isPackingSubbulletNoise("Alle elever skal medbringe sovepose."),
    ).toBe(false);

    const brokenOcrHead = joinSoftProseLineWraps(
      "Tidligt fri før juleferien\nd o s o d overtager de tilmeldte børn direkte fra klassen.",
    );
    expect(brokenOcrHead).toBe(
      "Tidligt fri før juleferien\nd o s o d overtager de tilmeldte børn direkte fra klassen.",
    );
  });

  it("folds meeting-place wraps, excursion bring notes, and anaphoric follow-ups onto parents", () => {
    const prose = [
      "Torsdag d. 3/12",
      "Skovtur i Bøgeskoven kl. 09:00-13:30.",
      "",
      "Mødested:",
      "Skolegården. Husk regntøj, gummistøvler og madpakke.",
      "",
      "Tirsdag d. 15/12 tager 2.A på teatertur til Børneteatret kl. 09:15-12:45.",
      "Vi kører med bus tur-retur efter forestillingen.",
      "Børnene behøver ikke tage penalhus eller bøger med denne dag.",
      "",
      "Mandag d. 14/12 holder vi nissedag i SFO kl. 14:00-16:30. Alle børn i 2.A må meget gerne medbringe nissehue til eftermiddagens lege.",
    ].join("\n");
    const acts = extractHeuristicActions(prose, {
      today: TODAY,
      source: "prose",
    });
    expect(acts.filter((a) => a.date === "2026-12-03")).toHaveLength(1);
    expect(
      acts.some(
        (a) =>
          /regntøj/i.test(a.title) &&
          a.date === "2026-12-03" &&
          a.type === "husk",
      ),
    ).toBe(false);
    expect(acts.some((a) => /penalhus/i.test(a.title))).toBe(false);
    expect(acts.filter((a) => a.date === "2026-12-14")).toHaveLength(1);
  });
});
