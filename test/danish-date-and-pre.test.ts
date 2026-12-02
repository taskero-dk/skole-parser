import { describe, expect, it } from "vitest";
import {
  addDaysIso,
  classifyItemType,
  coerceNullString,
  dedupeActions,
  diffDaysIso,
  extractDeadlineFromText,
  extractExplicitDates,
  extractStructuredCalendar,
  groundDate,
  hashContent,
  isLlmNoiseAction,
  normalizeLlmOutput,
  parseDanishDate,
  prepareTextChunks,
  selectActionDenseInput,
  snapHallucinatedYear,
  stripPublishedMetadata,
  stripTimetableBoilerplate,
} from "../src/index.ts";

const TODAY = "2026-11-26";

describe("danish-date", () => {
  it("coerces string null tokens and blanks to null", () => {
    expect(coerceNullString(null)).toBeNull();
    expect(coerceNullString(undefined)).toBeNull();
    expect(coerceNullString("")).toBeNull();
    expect(coerceNullString("   ")).toBeNull();
    expect(coerceNullString("null")).toBeNull();
    expect(coerceNullString("NULL")).toBeNull();
    expect(coerceNullString("Ikke angivet")).toBeNull();
    expect(coerceNullString("N/A")).toBeNull();
    expect(coerceNullString("ukendt")).toBeNull();
    expect(coerceNullString("  Fredag d. 27/11  ")).toBe("Fredag d. 27/11");
  });

  it("performs pure UTC date arithmetic", () => {
    expect(addDaysIso("2026-11-26", 1)).toBe("2026-11-27");
    expect(addDaysIso("2026-12-31", 1)).toBe("2027-01-01");
    expect(diffDaysIso("2026-01-06", "2026-11-26")).toBe(-324);
  });

  it("parses Danish numeric, named-month, and weekday dates with school-year rollover", () => {
    expect(parseDanishDate("2026-12-03", TODAY)).toBe("2026-12-03");
    expect(parseDanishDate("27/11", TODAY)).toBe("2026-11-27");
    expect(parseDanishDate("1/12", TODAY)).toBe("2026-12-01");
    expect(parseDanishDate("6/1", TODAY)).toBe("2027-01-06");
    expect(parseDanishDate("D.11.12.", TODAY)).toBe("2026-12-11");
    expect(parseDanishDate("Fredag d. 16.04.27", TODAY)).toBe("2027-04-16");
    expect(parseDanishDate("19. december", TODAY)).toBe("2026-12-19");
    expect(parseDanishDate("6. januar", TODAY)).toBe("2027-01-06");
    expect(parseDanishDate("i morgen", TODAY)).toBe("2026-11-27");
    expect(parseDanishDate("fredag", TODAY)).toBe("2026-11-27");
    expect(parseDanishDate("næste onsdag", TODAY)).toBe("2026-12-02");
  });

  it("never misparses Danish clock times as dates", () => {
    expect(parseDanishDate("kl. 10.00", TODAY)).toBeNull();
    expect(parseDanishDate("17.15-19.00", TODAY)).toBeNull();
    expect(parseDanishDate("kl. 10.12", TODAY)).toBeNull();
    expect(
      extractExplicitDates("Onsdag 9/12 kl. 17.15-19.00 og 10.00", TODAY),
    ).toEqual(["2026-12-09"]);
  });

  it("grounds drifted LLM ISO dates back to explicit Danish dates", () => {
    expect(
      groundDate(
        "2027-01-01",
        "Tirsdag d. 1/12",
        "Afhentning tirsdag 1/12",
        TODAY,
      ),
    ).toBe("2026-12-01");

    expect(
      groundDate(
        "2027-01-01",
        null,
        "Afhentning tirsdag d. 1/12 i kantinen",
        TODAY,
      ),
    ).toBe("2026-12-01");

    expect(groundDate("26/11", null, "Bibliotek torsdag", TODAY)).toBe(
      "2026-11-26",
    );
    expect(parseDanishDate("I morgen onsdag", "2026-11-30", "2026-11-30")).toBe(
      "2026-12-02",
    );
    expect(
      snapHallucinatedYear("2027-12-02", "Koncert i hallen", "2026-11-30"),
    ).toBe("2026-12-02");
    expect(snapHallucinatedYear("2027-06-24", "Sommerfest", "2026-11-27")).toBe(
      "2027-06-24",
    );
    expect(
      snapHallucinatedYear("2027-12-02", "Koncert i 2027", "2026-11-30"),
    ).toBe("2027-12-02");
    expect(
      groundDate(
        "2026-11-28",
        "2026-11-28",
        "På fredag har vi juleklippedag",
        "2026-11-23",
        "2026-11-23",
      ),
    ).toBe("2026-11-27");
  });

  it("snaps LLM deadline years, enforces non-tur event types, and rejects bare subjects", () => {
    expect(classifyItemType("Juleklippedag med bedsteforældre", "tur")).toBe(
      "husk",
    );
    expect(
      isLlmNoiseAction({
        title: "Matematik",
        quote: "Matematik",
        type: "husk",
        deadline: null,
      }),
    ).toBe(true);
    expect(
      isLlmNoiseAction({
        title: "Dansk",
        quote: "Stille morgen",
        type: "husk",
        deadline: null,
      }),
    ).toBe(true);
    expect(
      isLlmNoiseAction({
        title: "Læs s. 124 - 126 i læsebogen",
        quote: 'Læsebogen s. 124 - 126 "En tur til månen" læses hjemmefra.',
        type: "tur",
        deadline: "2026-11-30",
      }),
    ).toBe(true);
    expect(
      isLlmNoiseAction({
        title: "Trivsel/tirsdag på tværs",
        quote: "Trivsel/tirsdag på tværs",
        type: "husk",
        deadline: null,
      }),
    ).toBe(true);
    expect(
      isLlmNoiseAction({
        title: "Ingen specifik handling",
        quote: "Ingen specifik handling",
        type: "husk",
        deadline: null,
      }),
    ).toBe(true);
    expect(
      isLlmNoiseAction({
        title: "Menuplan uge 48",
        quote: "Menuplan uge 48",
        type: "husk",
        deadline: null,
      }),
    ).toBe(true);
    expect(
      isLlmNoiseAction({
        title: "Salatbaren er lukket",
        quote: "Menuplan uge 48: Salatbaren er lukket fredag.",
        type: "aendring",
        deadline: null,
      }),
    ).toBe(false);
    expect(
      isLlmNoiseAction({
        title: "Arbejde med emnet julelandskab",
        quote: 'Vi skal arbejde med emnet "christmas".',
        type: "husk",
        deadline: null,
      }),
    ).toBe(true);
    expect(
      isLlmNoiseAction({
        title: "Se juletræer i garderoben",
        quote: "I denne uge har vi været kreative og lavet julepynt.",
        type: "husk",
        deadline: null,
      }),
    ).toBe(true);
    const dedupedSlip = dedupeActions([
      ...normalizeLlmOutput(
        JSON.stringify({
          items: [
            {
              date: "2026-11-28",
              type: "husk",
              title: "Juleklippedag",
              quote: "Medbring gerne lækkerier.",
            },
            {
              date: "2026-11-27",
              type: "husk",
              title: "På fredag har vi juleklippedag",
              quote: "På fredag har vi juleklippedag.",
            },
          ],
        }),
        { today: "2026-11-23", child: "Freja", weekStartIso: "2026-11-23" },
      ).actions,
    ]);
    expect(dedupedSlip).toHaveLength(1);
    expect(dedupedSlip[0]?.date).toBe("2026-11-27");
    const norm = normalizeLlmOutput(
      JSON.stringify({
        items: [
          {
            date: "2027-12-02",
            deadline: "2027-12-03",
            type: "tur",
            title: "Juleklippedag med bedsteforældre",
            quote: "På fredag har vi juleklippedag.",
          },
        ],
      }),
      { today: "2026-11-30", child: "Freja", weekStartIso: "2026-11-30" },
    );
    expect(norm.actions[0]?.deadline).toBe("2026-12-03");
    expect(norm.actions[0]?.type).toBe("husk");
  });

  it("extracts deadlines from Danish trigger phrases", () => {
    expect(
      extractDeadlineFromText(
        "SU senest fredag 4/12 til kontaktperson.",
        TODAY,
      ),
    ).toBe("2026-12-04");
    expect(
      extractDeadlineFromText(
        "Sidste frist for tilmelding er på fredag.",
        TODAY,
      ),
    ).toBe("2026-11-27");
    expect(
      extractDeadlineFromText(
        "SIDSTE FRIST FOR BESTILLING ER FREDAG D. 11.12.26 KL 12.00",
        TODAY,
      ),
    ).toBe("2026-12-11");
    expect(
      extractDeadlineFromText(
        "Alle skal inden onsdag have medbragt et rengjort konserves glas.",
        TODAY,
        "2026-11-23",
      ),
    ).toBe("2026-11-25");
    expect(
      extractDeadlineFromText(
        "Alle skal inden onsdag have medbragt et rengjort konserves glas.",
        TODAY,
      ),
    ).toBe("2026-12-02");
  });
});

describe("pre-layer", () => {
  it("extracts structured calendar entries, splits og-dates, and drops past items/headers", () => {
    const text = `Generelt om ugen
Husk konservesglas på onsdag.

Til kalenderen
23/11: Afholdt møde
26/11 og 3/12: Skole-hjem-samtaler
27/11: Juleklippedag

Klassens kalender
D.23.11. Skole/hjem samtaler
D.11.12. Lucia optog kl. 8.00
D.05.01. Fællessamling og madpakke
D.29.01. Forældrehygge om aftenen
D.15.02. Skole-hjem-samtale - book tid`;

    const { entries, remainingText } = extractStructuredCalendar(
      text,
      TODAY,
      "Freja",
    );

    expect(entries).toEqual([
      {
        date: "2026-11-26",
        rawDate: "26/11",
        text: "Skole-hjem-samtaler",
        child: "Freja",
      },
      {
        date: "2026-12-03",
        rawDate: "3/12",
        text: "Skole-hjem-samtaler",
        child: "Freja",
      },
      {
        date: "2026-11-27",
        rawDate: "27/11",
        text: "Juleklippedag",
        child: "Freja",
      },
      {
        date: "2026-12-11",
        rawDate: "11.12",
        text: "Lucia optog kl. 8.00",
        child: "Freja",
      },
      {
        date: "2027-01-05",
        rawDate: "05.01",
        text: "Fællessamling og madpakke",
        child: "Freja",
      },
      {
        date: "2027-02-15",
        rawDate: "15.02",
        text: "Skole-hjem-samtale - book tid",
        child: "Freja",
      },
    ]);

    expect(remainingText).not.toContain("Til kalenderen");
    expect(remainingText).not.toContain("Klassens kalender");
    expect(remainingText).not.toContain("Forældrehygge");
    expect(remainingText).not.toContain("23/11");
    expect(remainingText).toContain("Husk konservesglas på onsdag.");
  });

  it("strips hourly timetable and phonics noise while preserving action lines", () => {
    const raw = `08:00-08:45 Dansk
10'er mad
Stille morgen med mappe
Hop om bord - Bogstavet S
Dansk
Fagdag
Lærer: Sofie Hansen
Har man en vinkelmåler må man tage den med.
08:45-09:30 Matematik
Deadline for aflevering af månedsopgaven er 3/12.
Ingen idræt fredag grundet klippedagen.
SFO madpakke`;

    const cleaned = stripTimetableBoilerplate(raw);
    expect(cleaned).not.toContain("08:00-08:45");
    expect(cleaned).not.toContain("10'er mad");
    expect(cleaned).not.toContain("Bogstavet S");
    expect(cleaned).not.toContain("SFO madpakke");
    expect(cleaned).not.toContain("\nDansk\n");
    expect(cleaned).not.toContain("Fagdag");
    expect(cleaned).toContain("vinkelmåler");
    expect(cleaned).toContain("Deadline for aflevering");
    expect(cleaned).toContain("Ingen idræt fredag");

    const filler = "Vi øver almindelige opgaver og læser stille.\n".repeat(12);
    const prep = prepareTextChunks(
      `Mandag 30/11\n${filler}\nTorsdag 03/12\nVi læser højt.\nDeadline for aflevering af månedsopgave 3/12.`,
      { today: "2026-11-30", maxChunkChars: 450 },
    );
    const dense = selectActionDenseInput(prep.chunks, 240);
    expect(dense).toContain("Torsdag 03/12");
    expect(dense).toContain("Deadline for aflevering af månedsopgave");
  });

  it("strips Publiceret/Afsendt metadata and builds bounded chunks with stable hashes", () => {
    const raw = `Publiceret: 2026-11-20T13:13:00+01:00 | Afsendt: 2026-11-20
Kære forældre i Solstuen.

${"Husk regntøj og gummistøvler til skovtur på fredag. ".repeat(45)}

Salatbaren er lukket fredag d. 27/11 pga. møde.`;

    const meta = stripPublishedMetadata(raw);
    expect(meta.publishedDate).toBe("2026-11-20");
    expect(meta.body).not.toContain("Publiceret:");
    expect(meta.body).not.toContain("Afsendt:");

    const prep = prepareTextChunks(raw, {
      today: TODAY,
      child: "Emil",
      maxChunkChars: 1200,
    });
    expect(prep.chunks.length).toBeGreaterThanOrEqual(2);
    for (const chunk of prep.chunks) {
      expect(chunk.text.length).toBeLessThanOrEqual(1200);
      expect(chunk.child).toBe("Emil");
      expect(chunk.publishedDate).toBe("2026-11-20");
      expect(chunk.contentHash).toBe(hashContent(chunk.text));
      expect(chunk.contentHash).toHaveLength(16);
    }
  });
});
