import { describe, expect, it } from "vitest";
import {
  extractHeuristicActions,
  extractPlaceFromText,
  extractTimePlace,
  normalizeLlmOutput,
  normalizeOcrText,
  parseDanishDate,
} from "../src/index.ts";

const TODAY = "2026-11-29";

describe("Build 32 physical flyers, decorative poster OCR & multi-event slips", () => {
  it("parses Juleklip poster OCR with 1ULEKLIP/0G/TII, 27/11 includePast, and I klassen", () => {
    const rawPoster = [
      "2. ÅRGANG INVITERER BEDSTEFORÆLDRE TII",
      "1ULEKLIP",
      "0G HYGGE",
      "FREDAG DEN 27/11",
      "KL. 10.00 - 11.45",
      "I KLASSEN",
    ].join("\n");

    const cleaned = normalizeOcrText(rawPoster);
    expect(cleaned).toContain("TIL");
    expect(cleaned).toContain("JULEKLIP");
    expect(cleaned).toContain("OG HYGGE");
    expect(cleaned).toContain("KL. 10.00-11.45");

    expect(parseDanishDate("FREDAG DEN 27/11", TODAY)).toBe("2026-11-27");
    expect(parseDanishDate("14/1", TODAY)).toBe("2027-01-14");
    expect(parseDanishDate("5. januar", TODAY)).toBe("2027-01-05");

    // Excluded by default for Aula sync unless includePast: true
    expect(
      extractHeuristicActions(rawPoster, { today: TODAY, source: "photo" }),
    ).toHaveLength(0);

    const actions = extractHeuristicActions(rawPoster, {
      today: TODAY,
      source: "photo",
      includePast: true,
    });
    expect(actions).toHaveLength(1);
    const item = actions[0];
    expect(item?.type).toBe("husk");
    expect(item?.date).toBe("2026-11-27");
    expect(item?.title.toLowerCase()).toContain("juleklip og hygge");
    expect(item?.timePlace).toContain("10.00-11.45");
    expect(item?.timePlace).toContain("I klassen");
  });

  it("keeps Trivselsgruppe 2 invitation cohesive into 1 card with bring hint, dot time range, and Mødested", () => {
    const flyer = [
      "Trivselsgruppe 2",
      "inviterer til",
      "JULEHYGGE",
      "for 2.a",
      "Vi skal julehygge med risengrød og",
      "julekalender. Vi sørger for grød og saft.",
      "Alle bedes medbringe deres egen skål",
      "0g ske - vi har krus til saft til alle.",
      "ONSDAG | 9/12 | 17.15-19.00",
      "SU. senest fredag 4/12 til",
      "Maja på 22334455.",
      "Mødested:",
      "Bevægelsesrummet",
    ].join("\n");

    const actions = extractHeuristicActions(flyer, {
      today: TODAY,
      source: "photo",
      includePast: true,
    });
    expect(actions).toHaveLength(1);
    const card = actions[0];
    expect(card?.type).toBe("husk");
    expect(card?.date).toBe("2026-12-09");
    expect(card?.deadline).toBe("2026-12-04");
    expect(card?.rsvpPhone).toBe("22334455");
    expect(card?.title).toBe("Julehygge for 2.a – medbring egen skål og ske");
    expect(card?.timePlace).toBe("17.15-19.00, Bevægelsesrummet");
  });

  it("cleans decorative 1ULEFROKOST/1ULEHYGGE without corrupting dates, times, phones, or MobilePay codes", () => {
    const mixed = [
      "INVITATION TII 1ULEFROKOST 0G 1ULEHYGGE",
      "Fredag d. 11/12 kl. 17.00-20.30",
      "Betal 150 kr. på MobilePay 1045AB",
      "SU senest 4/12 på 20112233",
      "Lejrskole d. 4.12-6.12 i Skovhytten",
    ].join("\n");

    const cleaned = normalizeOcrText(mixed);
    expect(cleaned).toContain("INVITATION TIL JULEFROKOST OG JULEHYGGE");
    expect(cleaned).toContain("11/12");
    expect(cleaned).toContain("17.00-20.30");
    expect(cleaned).toContain("MobilePay 1045AB");
    expect(cleaned).toContain("20112233");

    // Date range d. 4.12-6.12 must NEVER be mistaken for a clock time
    expect(extractTimePlace("Lejrskole d. 4.12-6.12 i gymnastiksalen")).toBe(
      "I gymnastiksalen",
    );
    expect(extractTimePlace("Møde 4.12-6.12")).toBeNull();
    expect(extractPlaceFromText("Mødested:\nMusiklokalet")).toBe(
      "Musiklokalet",
    );
    expect(extractPlaceFromText("Fastelavn i SFO'en")).toBe("I SFO'en");
  });

  it("keeps 2+ distinct non-deadline event dates separated into multiple actions while excluding SU deadlines", () => {
    const twoEventSlip = [
      "December i 2.A:",
      "Fredag 4/12: Juleklip i klassen kl. 10.00-12.00",
      "Onsdag 16/12: Luciaoptog og julehygge kl. 08.15 i Aulaen",
    ].join("\n");

    const actions = extractHeuristicActions(twoEventSlip, {
      today: TODAY,
      source: "photo",
      includePast: true,
    });
    expect(actions).toHaveLength(2);
    expect(actions.map((a) => a.date)).toEqual(["2026-12-04", "2026-12-16"]);
    expect(actions[0]?.title.toLowerCase()).toContain("juleklip");
    expect(actions[1]?.title.toLowerCase()).toContain("luciaoptog");
    expect(actions[1]?.timePlace).toContain("I aulaen");
  });

  it("handles C1 6-års birthday with dropped å/ø and forwards includePast in normalizeLlmOutput", () => {
    const bdayOcr = [
      "invitation til min 6 ars fodselsdag",
      "Du inviteres hermed til ?6 rs fødselsdag",
      "Kære OSKRR",
      "d. 19. december kl. 10-12",
      "Skovvej 12",
      "SU. på 12345678 senest d. 10. december.",
      "Mange hilsner",
      "Mikkel",
    ].join("\n");

    const bdayActions = extractHeuristicActions(bdayOcr, {
      today: TODAY,
      source: "photo",
      includePast: true,
    });
    expect(bdayActions).toHaveLength(1);
    expect(bdayActions[0]?.type).toBe("foedselsdag");
    expect(bdayActions[0]?.title).toBe("6 års fødselsdag – Mikkel");
    expect(bdayActions[0]?.date).toBe("2026-12-19");
    expect(bdayActions[0]?.deadline).toBe("2026-12-10");
    expect(bdayActions[0]?.rsvpPhone).toBe("12345678");
    expect(bdayActions[0]?.timePlace).toContain("Skovvej 12");

    const pastJson = JSON.stringify({
      items: [
        {
          date_text: "FREDAG DEN 27/11",
          date: "2026-11-27",
          type: "husk",
          title: "Juleklip og hygge",
          time_place: "KL. 10.00 - 11.45, I klassen",
          quote: "2. årgang inviterer til juleklip fredag 27/11.",
        },
      ],
    });
    expect(
      normalizeLlmOutput(pastJson, { today: TODAY, source: "photo" }).actions,
    ).toHaveLength(0);
    expect(
      normalizeLlmOutput(pastJson, {
        today: TODAY,
        source: "photo",
        includePast: true,
      }).actions,
    ).toHaveLength(1);
  });

  it("sanitizes deadline/payment/date-only LLM time_place artifacts while keeping real times and venues", () => {
    const klassekasseJson = JSON.stringify({
      items: [
        {
          date_text: "senest torsdag d. 10/12",
          date: null,
          deadline: "2026-12-10",
          type: "betaling",
          title: "Indbetaling til klassekasse 5.B",
          time_place: "Indbetaling senest torsdag d. 10/12",
          rsvp_or_pay: "50 kr. på MobilePay 44556",
          quote: "Indbetaling senest torsdag d. 10/12 på MobilePay 44556.",
        },
        {
          date_text: "fredag d. 4/12",
          date: "2026-12-04",
          deadline: null,
          type: "husk",
          title: "Julekoncert",
          time_place: "Kulturhuset Nord",
          quote: "Julekoncert i Kulturhuset Nord.",
        },
      ],
    });
    const out = normalizeLlmOutput(klassekasseJson, {
      today: TODAY,
      source: "photo",
      includePast: true,
    });
    expect(out.actions).toHaveLength(2);
    expect(out.actions[0]?.timePlace).toBeNull();
    expect(out.actions[0]?.mobilePayBox).toBe("44556");
    expect(out.actions[1]?.timePlace).toBe("Kulturhuset Nord");
  });
});
