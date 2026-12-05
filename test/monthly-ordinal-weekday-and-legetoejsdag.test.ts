import { describe, expect, it } from "vitest";
import {
  applyOnnxGateToActions,
  extractHeuristicActions,
  extractOnnxRescueCandidates,
  groundDate,
  isHardAnchoredOnnxAction,
  parseDanishDate,
  resolveActionCompletionKind,
} from "../src/index.ts";

const DUS_LEGETOEJSDAG_POST = `Hej alle forældre til børn i DUS

Vi har lyttet til børnenes ønsker og har valgt at lave legetøjsdag sidste fredag i hver måned.

Dette betyder at børnene må tage et stykke legetøj med hjemme fra. Legetøjet skal ligge i garderoben under skoledagen. Der må IKKE være nogen form it device med.

Vi glæder os til, at have en hyggeeftermiddag og hvad børnene har lyst til at vise.

OBS! Alt legetøj der bliver medbragt er på børnenes EGET ansvar ! Så lad være med at give dem noget med, der ikke må gå i stykker. Vi tager ikke ansvar i, hvis der er et stykke legetøj der bliver ødelagt, eller det bliver væk.`;

describe("Monthly ordinal weekdays, legetøjsdag, and liability disclaimer filtering", () => {
  it("resolves DUS legetøjsdag post to last Friday of the month instead of flagging the liability disclaimer", () => {
    const actions = extractHeuristicActions(DUS_LEGETOEJSDAG_POST, {
      today: "2026-12-04",
      publishedDateIso: "2026-12-04",
      child: "Barn A",
      source: "post",
      subjectHint: "Legetøjsdag",
    });
    expect(actions).toHaveLength(1);
    expect(actions[0]?.type).toBe("husk");
    expect(actions[0]?.date).toBe("2026-12-25");
    expect(actions[0]?.title).toBe("Legetøjsdag (sidste fredag i hver måned)");
    expect(actions[0]?.quote).toContain(
      "legetøjsdag sidste fredag i hver måned",
    );
    expect(actions[0]?.quote.toLowerCase()).not.toContain("eget ansvar");
    if (actions[0]) {
      expect(resolveActionCompletionKind(actions[0])).toBe("pakket");
      expect(isHardAnchoredOnnxAction(actions[0])).toBe(true);
    }

    const fromStalePost = extractHeuristicActions(DUS_LEGETOEJSDAG_POST, {
      today: "2026-12-04",
      publishedDateIso: "2026-10-12",
      child: "Barn A",
      source: "post",
    });
    expect(fromStalePost).toHaveLength(1);
    expect(fromStalePost[0]?.date).toBe("2026-12-25");

    const rolledOver = extractHeuristicActions(DUS_LEGETOEJSDAG_POST, {
      today: "2026-12-26",
      publishedDateIso: "2026-10-12",
      child: "Barn A",
      source: "post",
    });
    expect(rolledOver).toHaveLength(1);
    expect(rolledOver[0]?.date).toBe("2027-01-29");
  });

  it("keeps legetøjsdag immune to ONNX noise suppression and prevents companion duplicate rescue", () => {
    const options = {
      today: "2026-12-04",
      publishedDateIso: "2026-12-04",
      child: "Barn A",
      source: "post" as const,
    };
    const heuristicActions = extractHeuristicActions(
      DUS_LEGETOEJSDAG_POST,
      options,
    );
    const rescueCandidates = extractOnnxRescueCandidates(
      DUS_LEGETOEJSDAG_POST,
      options,
      heuristicActions,
    );
    const fused = applyOnnxGateToActions({
      heuristicActions,
      heuristicGateScores: heuristicActions.map(() => ({
        label: "stoej" as const,
        confidence: 0.95,
        probs: { stoej: 0.95, pakke: 0.03, opgave: 0.01, aendring: 0.01 },
      })),
      rescueCandidates,
      rescueGateScores: rescueCandidates.map(() => ({
        label: "pakke" as const,
        confidence: 0.95,
        probs: { stoej: 0.02, pakke: 0.95, opgave: 0.02, aendring: 0.01 },
      })),
      options,
    });
    expect(fused.suppressedCount).toBe(0);
    expect(fused.rescuedCount).toBe(0);
    expect(fused.actions).toHaveLength(1);
    expect(fused.actions[0]?.date).toBe("2026-12-25");
    expect(fused.actions[0]?.title).toBe(
      "Legetøjsdag (sidste fredag i hver måned)",
    );
  });

  it("parses monthly ordinal weekday expressions accurately and leaves bare recaps untouched", () => {
    expect(parseDanishDate("sidste fredag i hver måned", "2026-12-04")).toBe(
      "2026-12-25",
    );
    expect(parseDanishDate("sidste fredag i hver måned", "2026-12-25")).toBe(
      "2026-12-25",
    );
    expect(parseDanishDate("sidste fredag i hver måned", "2026-12-26")).toBe(
      "2027-01-29",
    );
    expect(parseDanishDate("den første onsdag i måneden", "2026-12-04")).toBe(
      "2027-01-06",
    );
    expect(parseDanishDate("2. tirsdag i hver måned", "2026-12-04")).toBe(
      "2026-12-08",
    );
    expect(parseDanishDate("sidste fredag i januar", "2026-12-04")).toBe(
      "2027-01-29",
    );
    expect(parseDanishDate("sidste fredag i næste måned", "2026-12-04")).toBe(
      "2027-01-29",
    );
    expect(parseDanishDate("sidste fredag i denne måned", "2026-12-04")).toBe(
      "2026-12-25",
    );
    expect(parseDanishDate("julefrokost sidste fredag", "2026-12-04")).toBe(
      "2026-12-04",
    );
    expect(
      groundDate(
        "2026-12-04",
        null,
        "Vi har valgt at lave legetøjsdag sidste fredag i hver måned.",
        "2026-12-04",
      ),
    ).toBe("2026-12-25");
  });

  it("suppresses standalone liability disclaimers while preserving anchored pack/bring instructions and open-library guard", () => {
    expect(
      extractHeuristicActions(
        "OBS! Alt legetøj der bliver medbragt er på børnenes EGET ansvar ! Vi tager ikke ansvar, hvis det bliver væk.",
        { today: "2026-12-04", source: "post" },
      ),
    ).toEqual([]);

    const keptAnchored = extractHeuristicActions(
      "Husk cykelhjelm og cykel d. 12/5 - cyklen er på eget ansvar.",
      { today: "2026-05-01", source: "post" },
    );
    expect(keptAnchored).toHaveLength(1);
    expect(keptAnchored[0]?.date).toBe("2026-05-12");

    expect(
      extractHeuristicActions(
        "ÅBENT BIBLIOTEK\nGå på biblioteket med dit barn! Skolebiblioteket holder åbent den første onsdag i måneden fra 15.30-17.00.",
        { today: "2026-12-01", source: "photo" },
      ),
    ).toEqual([]);
  });

  it("classifies pakkeleg gift budget caps as husk (not betaling), keeps STED: KANTINEN, and extracts medbring da hint", () => {
    const posterOcr = `Afsendernavn på 2. årgang inviterer til
JULEHYGGE!
for 2. ÅRGANG
JULETEGNING JULELEGE
/OI JULEMAD
1JULE
PAKKELEG
DATO: MANDAG D. 14. DECEMBER 2026
KLOKKEN: 16:30 - 18:30
STED: KANTINEN
PAKKELEG: Ønsker du at deltage, medbring da en gave
som både piger og drenge kan bruge til mellem 20-30 kr.
Vi glæder os til en hyggelig aften!
Hilsen Afsendernavn`;

    const actions = extractHeuristicActions(posterOcr, {
      today: "2026-12-04",
      child: "Barn B",
      source: "photo",
    });
    expect(actions).toHaveLength(1);
    const a = actions[0];
    expect(a?.type).toBe("husk");
    expect(a?.amountDkk).toBeNull();
    expect(a?.date).toBe("2026-12-14");
    expect(a?.title).toBe("Julehygge – medbring en gave til pakkeleg");
    expect(a?.timePlace).toContain("16:30");
    expect(a?.timePlace?.toLowerCase()).toContain("kantinen");
    if (a) {
      expect(resolveActionCompletionKind(a)).toBe("pakket");
    }

    const paidGift = extractHeuristicActions(
      "Klassens fælles gave til pædagog: Indbetal mellem 20-30 kr. via MobilePay 1234AB senest 14/12.",
      { today: "2026-12-04", child: "Barn B", source: "post" },
    );
    expect(paidGift).toHaveLength(1);
    expect(paidGift[0]?.type).toBe("betaling");
    expect(paidGift[0]?.amountDkk).toBe(30);
  });
});
