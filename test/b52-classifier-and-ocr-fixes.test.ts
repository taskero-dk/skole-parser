import { describe, expect, it } from "vitest";
import { isNegatedPackingText } from "../src/excursion-guards.ts";
import {
  classifyItemType,
  extractDeadlineFromText,
  extractHeuristicActions,
  isLlmNoiseAction,
  isNoiseSegment,
  normalizeLlmOutput,
  normalizeOcrText,
} from "../src/index.ts";
import { fixDanishOcrDiacritics } from "../src/ocr-danish-repair.ts";
import {
  isEarlyDismissalOrClosure,
  isStandingPolicyRule,
} from "../src/standing-rule-guard.ts";

const TODAY = "2026-12-07";

describe("Build 52 deterministic classifier, standing-rule, deadline & OCR fixes", () => {
  it("repairs â/Â diacritics (bâltur -> båltur) and word-bounded case-preserving ASCII poster tokens", () => {
    expect(fixDanishOcrDiacritics("bâltur til skoven og bâlturen")).toBe(
      "båltur til skoven og bålturen",
    );
    expect(fixDanishOcrDiacritics("BÂLTUR MED VARM KAKAO")).toBe(
      "BÅLTUR MED VARM KAKAO",
    );
    expect(
      fixDanishOcrDiacritics("Morgen-SFO holder âbent som sædvanligt"),
    ).toBe("Morgen-SFO holder åbent som sædvanligt");

    expect(
      fixDanishOcrDiacritics(
        "VIGTIG AENDRING: Aendring af aendringer og ANDERLEDES MODETID (Modetid kl. 09:00, modetid)",
      ),
    ).toBe(
      "VIGTIG ÆNDRING: Ændring af ændringer og ANDERLEDES MØDETID (Mødetid kl. 09:00, mødetid)",
    );

    expect(
      fixDanishOcrDiacritics(
        "SKOJTEHALLEN, skojtetur, skojter, Skojtedag, skejtehallen og Skejtehallen",
      ),
    ).toBe(
      "SKØJTEHALLEN, skøjtetur, skøjter, Skøjtedag, skøjtehallen og Skøjtehallen",
    );

    // Preserves URLs and avoids mid-word or bogus-suffix corruption
    expect(
      fixDanishOcrDiacritics(
        "Se https://skole.dk/aendring/skojt/modetid og fooAENDRINGbar modetidX",
      ),
    ).toBe(
      "Se https://skole.dk/aendring/skojt/modetid og fooAENDRINGbar modetidX",
    );

    const ocrTrip = extractHeuristicActions(
      "BÂLTUR FREDAG D. 11/12\nVi tager til skejtehallen og på bâltur.",
      { today: TODAY, source: "photo" },
    );
    expect(ocrTrip).toHaveLength(1);
    expect(ocrTrip[0]).toMatchObject({ type: "tur", date: "2026-12-11" });
    expect(normalizeOcrText("VIGTIG AENDRING\nMODETID kl. 09:30")).toBe(
      "VIGTIG ÆNDRING\nMØDETID kl. 09:30",
    );
  });

  it("handles V2 Danish word order for early dismissal and delayed arrival", () => {
    const v2Cases = [
      {
        text: "Fredag d. 11/12 lukker SFO tidligt kl. 15:00 pga. personalemøde.",
        date: "2026-12-11",
      },
      {
        text: "Fredag d. 18/12 lukker vuggestuen tidligt kl. 14:30 pga. rengøring.",
        date: "2026-12-18",
      },
      {
        text: "Torsdag d. 10/12 slutter 3.b tidligere kl. 12:00.",
        date: "2026-12-10",
      },
      {
        text: "Skolen slutter tidligere kl. 11:30 fredag d. 11/12.",
        date: "2026-12-11",
      },
      {
        text: "Torsdag d. 10/12 møder hele 4.A først kl. 09:30 grundet morgenmøde.",
        date: "2026-12-10",
      },
      {
        text: "Skolebørnene i 4.A møder først kl. 09:30 torsdag d. 10/12.",
        date: "2026-12-10",
      },
    ];

    for (const item of v2Cases) {
      expect(isEarlyDismissalOrClosure(item.text), item.text).toBe(true);
      expect(classifyItemType(item.text), item.text).toBe("aendring");
      const out = extractHeuristicActions(item.text, {
        today: TODAY,
        source: "prose",
      });
      expect(out, item.text).toHaveLength(1);
      expect(out[0]).toMatchObject({ type: "aendring", date: item.date });
    }

    expect(isEarlyDismissalOrClosure("SFO lukker normalt kl. 17:00.")).toBe(
      false,
    );
  });

  it("suppresses standing negated contraband packing rules while keeping genuine cancellations intact", () => {
    const standingContraband = [
      "Medbring IKKE slik, mobil, elektronik eller legetøj på lejrskolen.",
      "Medbring IKKE mobiltelefon, slik eller lommepenge i rygsækken.",
      "Tag IKKE tablet, slik eller sodavand med på turen.",
      "Medbring ikke dyre høretelefoner, mobiltelefon eller lommepenge.",
    ];

    for (const rule of standingContraband) {
      expect(isStandingPolicyRule(rule), rule).toBe(true);
      expect(
        extractHeuristicActions(rule, { today: TODAY, source: "prose" }),
      ).toHaveLength(0);
      expect(
        isLlmNoiseAction({
          type: "aendring",
          title: "Medbring ikke slik eller mobil",
          quote: rule,
          deadline: null,
        }),
      ).toBe(true);
    }

    // Preserves existing negated-packing classifier and dated telephone rule behavior
    expect(isNegatedPackingText("Idrætstøj skal ikke medbringes")).toBe(true);
    expect(classifyItemType("Man må ikke medbringe slik eller sodavand.")).toBe(
      "aendring",
    );
    expect(
      isStandingPolicyRule("Tirsdag må eleverne ikke medbringe telefon."),
    ).toBe(false);

    // Keeps genuine schedule and canteen cancellations intact
    const genuineCancellations = [
      "Fredag d. 11/12: Ingen madpakke, da kantinen serverer frokost.",
      "Onsdag d. 9/12: Svømning er aflyst – medbring ikke badetøj.",
      "Torsdag d. 10/12: Ingen idræt i hallen – idrætstøj skal ikke medbringes.",
      "Skolen lukker tidligere kl. 12:00 – medbring ikke legetøj.",
    ];
    for (const line of genuineCancellations) {
      expect(isStandingPolicyRule(line), line).toBe(false);
      expect(classifyItemType(line), line).toBe("aendring");
    }
    expect(isStandingPolicyRule("Køkkenet er lukket – ingen madpakke.")).toBe(
      false,
    );
    expect(
      extractHeuristicActions("Fredag d. 11/12: Ingen madpakke i morgen.", {
        today: TODAY,
        source: "post",
      })[0]?.type,
    ).toBe("aendring");
  });

  it("classifies kitchen/canteen outages as aendring and prioritizes explicit svarfrist over lukket/excursion", () => {
    const outages = [
      {
        text: "Onsdag d. 9/12: Køkkenet er ude af drift, så alle medbringer madpakke.",
        date: "2026-12-09",
      },
      {
        text: "Torsdag d. 10/12: Kantinen er spærret hele dagen pga. ombygning – pak egen madpakke.",
        date: "2026-12-10",
      },
      {
        text: "Tirsdag d. 8/12 udføres el-eftersyn i køkkenet på stuen, så der spises medbragt madpakke.",
        date: "2026-12-08",
      },
    ];
    for (const item of outages) {
      expect(classifyItemType(item.text), item.text).toBe("aendring");
      const out = extractHeuristicActions(item.text, {
        today: TODAY,
        source: "prose",
      });
      expect(out).toHaveLength(1);
      expect(out[0]).toMatchObject({ type: "aendring", date: item.date });
    }

    const rsvpOverClosure =
      "Har I brug for akut nødpasning på lukkedagen, skal der meldes tilmelding til nødpasning i Aula senest fredag d. 11/12 kl. 12:00.";
    expect(classifyItemType(rsvpOverClosure)).toBe("svarfrist");
    expect(
      extractHeuristicActions(rsvpOverClosure, {
        today: TODAY,
        source: "prose",
      })[0],
    ).toMatchObject({ type: "svarfrist", deadline: "2026-12-11" });

    const rsvpConsent1 =
      "Log på Aula og indsend samtykkeseddel til årets lejrskole senest torsdag d. 10/12 kl. 16:00.";
    const rsvpConsent2 =
      "Flere mangler at godkende samtykkesedlen til lejrskolen, så log på Aula inden onsdag d. 9/12 kl. 16:00.";
    expect(classifyItemType(rsvpConsent1)).toBe("svarfrist");
    expect(classifyItemType(rsvpConsent2)).toBe("svarfrist");
    expect(
      extractHeuristicActions(rsvpConsent1, {
        today: TODAY,
        source: "prose",
      })[0],
    ).toMatchObject({ type: "svarfrist", deadline: "2026-12-10" });
    expect(
      extractHeuristicActions(rsvpConsent2, {
        today: TODAY,
        source: "post",
      })[0],
    ).toMatchObject({ type: "svarfrist", deadline: "2026-12-09" });

    expect(classifyItemType("Tilmelding til lejrskolen er lukket.")).toBe(
      "aendring",
    );
  });

  it("classifies new bus, bike, aquarium, overnighter, and spring workshop excursion cues as tur", () => {
    const tripCases = [
      {
        text: "Torsdag d. 10/12 kører 3.B i bus til skovhytten kl. 09:00-13:30.",
        date: "2026-12-10",
      },
      {
        text: "Fredag d. 11/12 tager klassen med bussen til kunstmuseet.",
        date: "2026-12-11",
      },
      {
        text: "Fredag d. 11/12 cykler hele 4.A ud til Fjordhuset og prøver kanoer kl. 08:45-14:00.",
        date: "2026-12-11",
      },
      {
        text: "Torsdag d. 10/12 besøger hele 2.A Øresundsakvariet kl. 09:00-13:15.",
        date: "2026-12-10",
      },
      {
        text: "Hele 3.A indbydes til hyggelig overnatning i skolens sal fredag d. 11/12.",
        date: "2026-12-11",
      },
      {
        text: "Klassen inviteres til forårsværksted torsdag d. 10/12 kl. 16:00-18:30.",
        date: "2026-12-10",
      },
    ];

    for (const item of tripCases) {
      expect(classifyItemType(item.text), item.text).toBe("tur");
      const out = extractHeuristicActions(item.text, {
        today: TODAY,
        source: "prose",
      });
      expect(out, item.text).toHaveLength(1);
      expect(out[0]).toMatchObject({ type: "tur", date: item.date });
    }

    // Preserves noise and standing-rule guards
    expect(isNoiseSegment("Skolebussen kører efter normal vinterplan.")).toBe(
      true,
    );
    expect(
      isStandingPolicyRule(
        "Ved ture ud af huset tager vi bussen og giver besked på Aula.",
      ),
    ).toBe(true);
    expect(isNoiseSegment("I går cyklede 4.A ud til fjorden.")).toBe(true);
  });

  it("extracts deadlines from kommentér/kommenter ... før/inden phrases", () => {
    expect(
      extractDeadlineFromText(
        "kommentér opslaget før torsdag d. 11/12",
        "2026-12-07",
      ),
    ).toBe("2026-12-11");
    expect(
      extractDeadlineFromText(
        "Kommenter på opslaget inden torsdag d. 10/12 kl. 18:00.",
        "2026-12-07",
      ),
    ).toBe("2026-12-10");
    expect(
      extractDeadlineFromText("Kommentér i tråden før mandag", "2026-12-09"),
    ).toBe("2026-12-14");

    const postActions = extractHeuristicActions(
      "Vi mangler to biler til stævnet – kommentér opslaget før torsdag d. 11/12 kl. 18:00.",
      { today: TODAY, source: "post" },
    );
    expect(postActions).toHaveLength(1);
    expect(postActions[0]).toMatchObject({
      type: "svarfrist",
      deadline: "2026-12-11",
    });

    const llmOut = normalizeLlmOutput(
      JSON.stringify({
        items: [
          {
            type: "husk",
            title: "Kørsel til stævne",
            quote: "Kommentér opslaget før torsdag d. 11/12.",
            deadline: null,
          },
        ],
      }),
      { today: TODAY, source: "post" },
    );
    expect(llmOut.actions[0]).toMatchObject({
      type: "svarfrist",
      deadline: "2026-12-11",
    });
  });
});
