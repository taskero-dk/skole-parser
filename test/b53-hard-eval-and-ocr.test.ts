import { describe, expect, it } from "vitest";
import { extractHeuristicActions } from "../src/heuristic-extractor.ts";
import { classifyItemType } from "../src/item-classifier.ts";
import { fixDanishOcrDiacritics } from "../src/ocr-danish-repair.ts";

describe("b53 hard eval Danish cues, classifier guards, and OCR repair", () => {
  it("classifies V2 and SVO excursions with varied groups and venues as tur", () => {
    const samples = [
      "Fredag d. 14/5 cykler hele klassen til Ågården kl. 09:00-14:00.",
      "Torsdag d. 6/5 kører stuen ud til Besøgsgården Lyngby kl. 09:15-13:00.",
      "Torsdag d. 10/6 kører vi til nordstranden kl. 13:15-16:00.",
      "Fredag d. 15/1 tager 4.A toget til Børnekulturhuset for at se teaterforestilling kl. 09:00-13:00.",
      "Fredag d. 15/1 besøger hele 5. årgang Planetariet kl. 09:00-13:15 med rutebil.",
      "Tirsdag d. 19/1 holder klassen vinterkoncert i Rødkær Kirke kl. 16:30-18:00.",
      "Torsdag d. 6/5 tager hele 3.B med bus til Zoologisk Have kl. 08:45-14:00.",
      "Onsdag d. 13/1 går hele 1.C i Kulturbiografen kl. 09:30-12:00.",
      "Fredag d. 7/5 tager 4.B til atletikstævne på Fjordstadion kl. 09:00-13:30.",
      "Fredag d. 15/1 skal Maja, Emil og Nora i bowlinghallen.",
      "Onsdag d. 13/1 tager vi bussen til Fjordcentret kl. 09:00-13:30.",
      "Klassen indbydes til lygtegåtur torsdag d. 14/10 kl. 17:00-19:00.",
      "Juleteatertur til Kulturhuset kl. 13:15-15:45.",
      "Torsdag d. 4/2 tager Sigurd, Lucca, Matteo og Hedvig afsted til Klatrefabrikken.",
    ];
    for (const s of samples) {
      expect(classifyItemType(s), s).toBe("tur");
    }
  });

  it("distinguishes church concerts from in-school social gatherings", () => {
    expect(
      classifyItemType(
        "Tirsdag d. 19/1 holder klassen vinterkoncert i Rødkær Kirke kl. 16:30-18:00.",
      ),
    ).toBe("tur");
    expect(
      classifyItemType(
        "Vi inviterer forældre i 0.D til vinterkoncert i Musiklokalet fredag d. 29/1 kl. 16:00.",
      ),
    ).toBe("husk");
    expect(
      classifyItemType(
        "Vi inviterer til fælles julegrød fredag d. 18/12 kl. 16:00-18:30 i kantinen.",
      ),
    ).toBe("husk");
    expect(
      classifyItemType(
        "Vi inviterer alle i 2.C til vinterhygge fredag d. 22/1 kl. 16:30-19:00.",
      ),
    ).toBe("husk");
    expect(
      classifyItemType(
        "Torsdag d. 17/12 holder vi julefrokost i Kantinen kl. 11:30-13:45.",
      ),
    ).toBe("husk");
    expect(
      classifyItemType(
        "Vi inviterer alle familier på 2. årgang til hyggeaften onsdag d. 15/12.",
      ),
    ).toBe("husk");
    expect(
      classifyItemType(
        "Børnene inviterer til fælles høstsuppe torsdag d. 23/9 kl. 17:00-19:00.",
      ),
    ).toBe("husk");
  });

  it("extracts hyggeaften and lygtegåtur from prose notices", () => {
    const hygge = extractHeuristicActions(
      "Vi inviterer alle familier på 2. årgang til hyggeaften onsdag d. 15/12.\nSTED: KANTINEN",
      { today: "2027-12-06", source: "prose" },
    );
    expect(
      hygge.some((a) => a.type === "husk" && a.date === "2027-12-15"),
    ).toBe(true);

    const lygte = extractHeuristicActions(
      "Klassen indbydes til efterårets lygtegåtur torsdag d. 14/10 kl. 17:00-19:00.",
      { today: "2027-10-04", source: "prose" },
    );
    expect(lygte.some((a) => a.type === "tur" && a.date === "2027-10-14")).toBe(
      true,
    );
  });

  it("distinguishes sealed-container lukket from facility closures and handles catering/lock changes", () => {
    expect(
      classifyItemType(
        "Onsdag d. 13/1 bager vi boller, og hvert barn skal have et forklæde og en lukket plastbøtte med i tasken.",
      ),
    ).toBe("husk");
    expect(
      classifyItemType(
        "Torsdag d. 25/2 repareres kedlen hele dagen, hvorfor kantinen lukker - børnene må pakke frokost.",
      ),
    ).toBe("aendring");
    expect(
      classifyItemType(
        "Skovgruppen er låst mellem 11.30-13.30 tirsdag d. 12/1 pga. fælles tur ud af huset.",
      ),
    ).toBe("aendring");
    expect(
      classifyItemType(
        "Mandag d. 1/2 starter vi med fuld forplejning, så I ikke længere skal give børnene madpakke med.",
      ),
    ).toBe("aendring");
    expect(
      classifyItemType(
        "Torsdag d. 6/5 som er vores faste turdag ud af huset, går vi en kort tur og spiser frokost hjemme i stedet, så ingen turmadpakke.",
      ),
    ).toBe("aendring");
  });

  it("prioritizes explicit form/slip submission with deadline as svarfrist", () => {
    expect(
      classifyItemType(
        "Alle forældre bedes udfylde helbreds- og allergiseddel til lejrskolen i Aula senest onsdag d. 5/5 kl. 16:00.",
      ),
    ).toBe("svarfrist");
  });

  it("filters bare Emne subject headers, echo pickup lines, and undated RSVP headings", () => {
    const post = [
      "Opslag fra Bente - 3/5 kl. 09:10",
      "Emne: Tur på torsdag samt månedlig legetøjsdag",
      "Torsdag d. 6/5 kører stuen ud til Besøgsgården Lyngby kl. 09:15-13:00.",
    ].join("\n");
    const postActions = extractHeuristicActions(post, {
      today: "2027-05-03",
      publishedDateIso: "2027-05-03",
      source: "post",
    });
    expect(postActions.every((a) => !/^Emne:/i.test(a.title))).toBe(true);
    expect(
      postActions.some((a) => a.type === "tur" && a.date === "2027-05-06"),
    ).toBe(true);

    const earlyClose = [
      "Bemærk at SFO lukker allerede kl. 15:00 fredag d. 15/1 pga. personalemøde.",
      "Alle børn bedes hentet senest kl. 15:00.",
    ].join("\n");
    const closeActions = extractHeuristicActions(earlyClose, {
      today: "2027-01-11",
      source: "prose",
    });
    expect(closeActions).toHaveLength(1);
    expect(closeActions[0]?.type).toBe("aendring");

    const holiday = [
      "TILMELDING TIL JULEFERIE 0.D",
      "Husk ferie-registrering i Aula for dagene 21.-23. december.",
    ].join("\n");
    const holidayActions = extractHeuristicActions(holiday, {
      today: "2026-11-30",
      source: "prose",
    });
    expect(
      holidayActions.every((a) => a.date !== null || a.deadline !== null),
    ).toBe(true);
  });

  it("repairs Äparken street OCR and birthday 11 AR -> 11 ÅR and classifies birthday slip", () => {
    const repaired = fixDanishOcrDiacritics(
      "INVITATION - 11 AR\nAdresse: Äparken 9\nGaveønske: maks 50 kr.",
    );
    expect(repaired).toContain("11 ÅR");
    expect(repaired).toContain("Åparken 9");
    expect(classifyItemType(repaired)).toBe("foedselsdag");
  });
});
