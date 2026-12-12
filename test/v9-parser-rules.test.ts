import { describe, expect, it } from "vitest";
import {
  classifyItemType,
  extractDeadlineFromText,
  extractHeuristicActions,
  normalizeOcrText,
  parseDanishDate,
} from "../src/index.ts";

describe("V9 generalizable parser rules", () => {
  it("resolves genitive monthly ordinal dates and monthly bring cues", () => {
    expect(parseDanishDate("Månedens sidste fredag", "2026-10-05")).toBe(
      "2026-10-30",
    );
    expect(parseDanishDate("Hver måneds fjerde fredag", "2026-10-05")).toBe(
      "2026-10-23",
    );

    const items = extractHeuristicActions(
      "Hver måneds fjerde fredag må børnene tage én bog med i børnehaven.",
      { today: "2026-10-05" },
    );
    expect(items.length).toBeGreaterThanOrEqual(1);
    expect(items[0]?.type).toBe("husk");
    expect(items[0]?.date).toBe("2026-10-23");
  });

  it("handles ml. clock-range abbreviations without accepting ml volume units as dates", () => {
    expect(parseDanishDate("d. 21/10 ml. 17:00-19:00", "2026-10-01")).toBe(
      "2026-10-21",
    );
    expect(parseDanishDate("1/2 ml vanilje", "2026-10-01")).toBeNull();

    const items = extractHeuristicActions(
      "Forældremøde torsdag d. 21/10 ml. 17:00-19:00 i festsalen.",
      { today: "2026-10-01" },
    );
    expect(items.some((i) => i.date === "2026-10-21")).toBe(true);
  });

  it("detects RSVP and form deadlines using før <date/weekday> without false positives", () => {
    expect(
      extractDeadlineFromText("Upload samtykke før d. 12/5.", "2026-05-01"),
    ).toBe("2026-05-12");
    expect(
      extractDeadlineFromText("Bekræft deltagelse før d. 12/5.", "2026-05-01"),
    ).toBe("2026-05-12");

    const uploadItems = extractHeuristicActions(
      "Upload samtykke før d. 12/5 til fotografen.",
      { today: "2026-05-01" },
    );
    expect(
      uploadItems.some(
        (i) => i.type === "svarfrist" && i.deadline === "2026-05-12",
      ),
    ).toBe(true);

    const klItems = extractHeuristicActions("Upload samtykke før kl. 14:00.", {
      today: "2026-05-01",
    });
    expect(klItems.some((i) => i.type === "svarfrist")).toBe(true);

    const confirmItems = extractHeuristicActions(
      "Bekræft deltagelse før fredag kl. 12:00 af hensyn til indkøb.",
      { today: "2026-10-05" },
    );
    expect(
      confirmItems.some(
        (i) => i.type === "svarfrist" && i.deadline === "2026-10-09",
      ),
    ).toBe(true);

    expect(
      extractDeadlineFromText(
        "Vi mødes først kl. 09:00 i gymnastiksalen på fredag.",
        "2026-10-05",
      ),
    ).toBeNull();
    expect(
      extractDeadlineFromText(
        "Vi tager hul på temaet før sommerferien.",
        "2026-05-01",
      ),
    ).toBeNull();
  });

  it("detects outage and early-dismissal changes while suppressing standing storage/labeling policies", () => {
    const early = extractHeuristicActions(
      "Torsdag d. 8/10 slår dørene i kl. 14:30 i SFO grundet personalemøde.",
      { today: "2026-10-05" },
    );
    expect(
      early.some((i) => i.type === "aendring" && i.date === "2026-10-08"),
    ).toBe(true);

    const booth = extractHeuristicActions(
      "Skoleboden lukker tirsdag d. 6/10.",
      {
        today: "2026-10-05",
      },
    );
    expect(
      booth.some((i) => i.type === "aendring" && i.date === "2026-10-06"),
    ).toBe(true);

    const pool = extractHeuristicActions(
      "Tirsdag d. 6/10 holder bassinafdelingen helt stængt.",
      { today: "2026-10-05" },
    );
    expect(
      pool.some((i) => i.type === "aendring" && i.date === "2026-10-06"),
    ).toBe(true);

    expect(
      extractHeuristicActions("Husk altid at mærke tøjet med navn.", {
        today: "2026-10-05",
      }),
    ).toEqual([]);
    expect(
      extractHeuristicActions(
        "Ved laktoseintolerans stilles medbragt specialmælk fortsat i stuens køleskab.",
        { today: "2026-10-05" },
      ),
    ).toEqual([]);
  });

  it("extracts excursion verbs with transit/bring context and guards routine homework vs deadlines", () => {
    const visit = extractHeuristicActions(
      "Besøger 3.B museet onsdag d. 7/10, busafgang kl. 08:30, retur kl. 13:30.",
      { today: "2026-10-05" },
    );
    expect(visit.some((i) => i.type === "tur" && i.date === "2026-10-07")).toBe(
      true,
    );

    const walk = extractHeuristicActions(
      "Fredag d. 9/10 går vi til kulturhuset kl. 10:00-13:00, husk madpakke.",
      { today: "2026-10-05" },
    );
    expect(walk.some((i) => i.type === "tur" && i.date === "2026-10-09")).toBe(
      true,
    );

    const bus = extractHeuristicActions(
      "Torsdag d. 8/10 tager 0.B bussen til skoven kl. 09:00.",
      { today: "2026-10-05" },
    );
    expect(bus.some((i) => i.type === "tur" && i.date === "2026-10-08")).toBe(
      true,
    );

    const hobby = extractHeuristicActions("Hun går til musik om torsdagen.", {
      today: "2026-10-05",
    });
    expect(hobby.some((i) => i.type === "tur")).toBe(false);

    expect(
      extractHeuristicActions(
        "Ugens matematiklektie er side 14 i arbejdsbogen til fredag d. 9/10.",
        { today: "2026-10-05" },
      ),
    ).toEqual([]);

    const deadlineTask = extractHeuristicActions(
      "Månedsopgave i dansk afleveres senest fredag d. 9/10.",
      { today: "2026-10-05" },
    );
    expect(deadlineTask.some((i) => i.deadline === "2026-10-09")).toBe(true);
  });

  it("keeps birthday havefest invitations cohesive and strips gift budget caps from payments", () => {
    const invite = [
      "Indbydelse til Claras 8-års havefest",
      "",
      "Lørdag d. 10/10 kl. 13:00-16:00 hjemme i haven. Maks. gavebeløb 30 kr.",
      "",
      "Svar på SMS 22334455 senest onsdag d. 7/10.",
    ].join("\n");

    const items = extractHeuristicActions(invite, { today: "2026-10-01" });
    expect(items).toHaveLength(1);
    expect(items[0]?.type).toBe("foedselsdag");
    expect(items[0]?.date).toBe("2026-10-10");
    expect(items[0]?.deadline).toBe("2026-10-07");
    expect(items[0]?.smsRsvpHref).toContain("22334455");
    expect(items[0]?.title).toContain("8 års fødselsdag");
    expect(items.some((i) => i.type === "betaling")).toBe(false);

    const pakkeleg = extractHeuristicActions(
      "Vi holder juleafslutning med pakkeleg torsdag d. 17/12. Maks. gavebeløb 30 kr.",
      { today: "2026-12-01" },
    );
    expect(classifyItemType("Pakkeleg maks. gavebeløb 30 kr.")).not.toBe(
      "foedselsdag",
    );
    expect(pakkeleg.some((i) => i.type === "foedselsdag")).toBe(false);
    expect(pakkeleg.some((i) => i.type === "betaling")).toBe(false);
  });

  it("repairs mid-line Danish æ/ø/å OCR kerning without merging 'I øvrigt' or '3.B ønsker'", () => {
    const repaired = normalizeOcrText(
      "B ørnene i 1.A besøger K økkenets bageri. I øvrigt har 3.B ønsker til turen.",
    );
    expect(repaired).toContain("Børnene");
    expect(repaired).toContain("Køkkenets");
    expect(repaired).toContain("I øvrigt");
    expect(repaired).toContain("3.B ønsker");

    const items = extractHeuristicActions(
      "Fredag d. 9/10 skal B ørnene i 1.A på tur til K økkenets bageri kl. 09:00, husk madpakke. I øvrigt godt nytår.",
      { today: "2026-10-05" },
    );
    expect(items.length).toBeGreaterThanOrEqual(1);
    expect(JSON.stringify(items)).toContain("Børnene");
    expect(JSON.stringify(items)).toContain("Køkkenets");
  });
});
