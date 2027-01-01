import { describe, expect, it } from "vitest";
import {
  extractDeadlineFromText,
  extractHeuristicActions,
} from "../src/index.ts";
import { fixDanishOcrDiacritics } from "../src/ocr-danish-repair.ts";

describe("v0.3.10 3-layer hardening fixes", () => {
  it("resolves ISO-week deadlines like 'senest i uge 50' to Friday of that week", () => {
    expect(
      extractDeadlineFromText(
        "Tilmelding til vinterfest lukker senest i uge 50.",
        "2026-11-30",
      ),
    ).toBe("2026-12-11");

    // School-year wrap: Aug-Dec referring to week 3 -> next year's Friday
    expect(extractDeadlineFromText("Svar senest uge 3.", "2026-11-30")).toBe(
      "2027-01-22",
    );

    const actions = extractHeuristicActions(
      "Tirsdag 1/12: Husk skiftetøj i garderoben.\n\nTilmelding til vinterfest lukker senest i uge 50.",
      { today: "2026-11-30", source: "prose" },
    );
    expect(
      actions.some(
        (a) => a.type === "svarfrist" && a.deadline === "2026-12-11",
      ),
    ).toBe(true);
  });

  it("suppresses reported class-fund proceeds totals without blocking real payment demands", () => {
    const noise = extractHeuristicActions(
      "Det store kagesalg i december gav 1.450 kr., og hele overskuddet går ubeskåret til klassekassen og sommerens lejrtur.",
      { today: "2027-01-04", source: "post" },
    );
    expect(noise).toHaveLength(0);

    const real = extractHeuristicActions(
      "Indbetal 150 kr. til klassekassen via MobilePay Box 1234AB senest fredag d. 15/1.",
      { today: "2027-01-04", source: "post" },
    );
    expect(
      real.some(
        (a) =>
          a.type === "betaling" &&
          a.amountDkk === 150 &&
          a.mobilePayBox === "1234AB",
      ),
    ).toBe(true);
  });

  it("suppresses past-payment thank-you recaps while keeping active reminders", () => {
    const noise = extractHeuristicActions(
      "Tak for alle de hurtige indbetalinger på MobilePay sidste måned – vi har nu købt nye brætspil til hele klassen.",
      { today: "2027-01-04", source: "post" },
    );
    expect(noise).toHaveLength(0);

    const real = extractHeuristicActions(
      "Tak for hjælpen sidst. Husk indbetaling på 75 kr. til MobilePay Box 5678CD senest 15/1.",
      { today: "2027-01-04", source: "post" },
    );
    expect(real.some((a) => a.type === "betaling" && a.amountDkk === 75)).toBe(
      true,
    );
  });

  it("filters external sports-club free-trial flyers while keeping school payment notices", () => {
    const noise = extractHeuristicActions(
      "Åby IF inviterer til gratis prøvetræning i badminton for 1.-4. klasse hver tirsdag i hallen. Entré 0 kr. Tilmelding sker direkte på klubbens hjemmeside.",
      { today: "2027-01-04", source: "post" },
    );
    expect(noise).toHaveLength(0);

    const real = extractHeuristicActions(
      "Husk at betale 90 kr. til MobilePay Box 9012EF for klassens tur til hallen senest torsdag d. 14/1.",
      { today: "2027-01-04", source: "post" },
    );
    expect(real.some((a) => a.type === "betaling" && a.amountDkk === 90)).toBe(
      true,
    );
  });

  it("repairs OCR slash dates (6/l -> 6/1) and ASCII-folded Danish school terms", () => {
    expect(fixDanishOcrDiacritics("Onsdag d. 6/l kl. 09:00")).toBe(
      "Onsdag d. 6/1 kl. 09:00",
    );
    expect(
      fixDanishOcrDiacritics(
        "Ingen svoemning fredag d. 8/l; husk idraet og varmt toej, gummistoevler, boernene moedes. Alle foraeldre bedes af1evere seddel.",
      ),
    ).toContain("svømning");

    const repaired = fixDanishOcrDiacritics(
      "Ingen svoemning fredag d. 8/l. Alle foraeldre bedes af1evere seddel. Husk toej og gummistoevler. Boernene moedes.",
    );
    expect(repaired).toContain("8/1");
    expect(repaired).toContain("forældre");
    expect(repaired).toContain("aflevere");
    expect(repaired).toContain("tøj");
    expect(repaired).toContain("gummistøvler");
    expect(repaired).toContain("Børnene mødes");

    const ocrTrip = extractHeuristicActions(
      "UDFLUGT TIL AARHUS HAVN\nOnsdag d. 6/l kl. 09:00-13:30\nHusk varmt toej gummistoevler og madpakke\nBoernene moedes ved flagstangen",
      { today: "2027-01-04", source: "prose", normalizeOcr: true },
    );
    expect(
      ocrTrip.some((a) => a.type === "husk" && a.date === "2027-01-06"),
    ).toBe(true);

    const ocrCancel = extractHeuristicActions(
      "VIGTIG AENDRING\nIngen svoemning fredag d. 8/l pga. teknikfejl i bassinet\nDer er almindelig idraet i hallen i stedet",
      { today: "2027-01-04", source: "prose", normalizeOcr: true },
    );
    expect(
      ocrCancel.some((a) => a.type === "aendring" && a.date === "2027-01-08"),
    ).toBe(true);
  });
});
