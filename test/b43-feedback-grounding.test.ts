import { describe, expect, it } from "vitest";
import {
  extractHeuristicActions,
  normalizeLlmOutput,
  triageMessageOrPost,
} from "../src/index.ts";
import { findTimeExpression, sanitizeLlmTimePlace } from "../src/ocr-clean.ts";
import { sanitizeLlmTimePlaceWithGuard } from "../src/ocr-place-time.ts";
import { groundExtractedActionWithSource } from "../src/source-grounding.ts";
import type { ExtractedAction } from "../src/types.ts";

const TODAY = "2026-12-01";
const BASE = JSON.parse(
  '{"id":"a1","source":"photo","date":null,"deadline":null,"type":"husk","title":"Skole-opgave","timePlace":null,"rsvpPhone":null,"mobilePayBox":null,"amountDkk":null,"url":null,"quote":"","prepLeadDays":1,"smsRsvpHref":null}',
) as ExtractedAction;
const ground = (over: Partial<ExtractedAction>, src: string) =>
  groundExtractedActionWithSource({ ...BASE, ...over }, src, TODAY);
const item = (
  type: string,
  title: string,
  quote: string,
  time_place: string | null = null,
) => ({ date: null, deadline: TODAY, type, title, time_place, quote });
const norm = (items: Record<string, unknown>[], sourceText: string) =>
  normalizeLlmOutput(JSON.stringify({ items }), {
    today: TODAY,
    source: "photo",
    sourceText,
  });

describe("Apple Intelligence prompt-echo & source grounding", () => {
  it("unconditionally rejects echoed prompt schema template strings in sanitizeLlmTimePlaceWithGuard", () => {
    for (const raw of [
      "Klokkeslæt og sted ordret eller null",
      "Klokkeslæt og sted/adresse ordret eller null",
      "Dato/ugedag ordret fra teksten",
      "Kort dansk handling (maks 60 tegn)",
      "SU-nummer, beløb, MobilePay, frist eller link",
      "1-2 korte sætninger ORDRET fra teksten — OMSKRIV IKKE",
      "YYYY-MM-DD eller null",
    ]) {
      expect(
        sanitizeLlmTimePlaceWithGuard(raw, false, findTimeExpression),
        raw,
      ).toBeNull();
      expect(sanitizeLlmTimePlace(raw, false), raw).toBeNull();
    }
    expect(sanitizeLlmTimePlace("Kl. 10:00, CENEN", false)).toBe(
      "Kl. 10:00, CENEN",
    );
    expect(sanitizeLlmTimePlace("kl. 17.15-19.00, Solstuen", false)).toBe(
      "kl. 17.15-19.00, Solstuen",
    );
  });

  it("drops Nisseradio betaling/prompt-echo hallucinations and ungrounded todayIso deadlines", () => {
    const src =
      "Nisseradio\nHver formiddag i december hører børnene nisseradio på stuen.";
    expect(
      norm(
        [
          item(
            "betaling",
            "Aflevere MUf fIN",
            "Aflevere MUf fIN",
            "Klokkeslæt og sted ordret eller null",
          ),
          item("betaling", "Tur til CENEN", "Nisseradio", "Kl. 10:00, CENEN"),
          item(
            "husk",
            "Kort dansk handling",
            "Omskriv ikke",
            "Dato/ugedag ordret fra teksten",
          ),
        ],
        src,
      ).actions,
    ).toEqual([]);

    expect(
      norm(
        [
          item(
            "tur",
            "Tur til CENEN",
            "Nisseradio / Tur til...",
            "Kl. 10:00, CENEN",
          ),
          item("husk", "Husk Nisseradio", "Nisseradio"),
        ],
        "Nisseradio / Tur til...",
      ).actions,
    ).toEqual([]);
  });

  it("clears ungrounded deadline=todayIso while preserving grounded deadlines and concrete undated actions", () => {
    const cleared = ground(
      {
        date: "2026-12-10",
        deadline: TODAY,
        title: "Skolefest med ekstra sko",
        quote: "Skolefest torsdag d. 10/12. Husk ekstra sko.",
      },
      "Skolefest torsdag d. 10/12. Husk ekstra sko.",
    );
    expect([cleared?.date, cleared?.deadline]).toEqual(["2026-12-10", null]);
    expect(
      ground(
        {
          type: "svarfrist",
          deadline: TODAY,
          title: "Tilmelding til julefest",
          quote: "Tilmelding til julefest senest i dag.",
        },
        "Tilmelding til julefest senest i dag.",
      )?.deadline,
    ).toBe(TODAY);
    expect(
      ground(
        {
          type: "betaling",
          deadline: TODAY,
          amountDkk: 50,
          title: "Betal 50 kr. til julefrokost",
          quote: "Betal 50 kr. senest tirsdag.",
        },
        "Betal 50 kr. senest tirsdag.",
      )?.deadline,
    ).toBe(TODAY);
    expect(
      ground(
        {
          type: "svarfrist",
          title: "Bedsteforældredag – giv besked til stuen",
          quote: "Giv besked til stuen hvis I kommer.",
        },
        "Bedsteforældredag\nGiv besked til stuen hvis I kommer.",
      )?.title,
    ).toBe("Bedsteforældredag – giv besked til stuen");
    expect(
      ground(
        {
          title: "Tur til CENEN",
          timePlace: "Klokkeslæt og sted ordret eller null",
          deadline: TODAY,
          quote: "Nisseradio",
        },
        "Nisseradio i december",
      ),
    ).toBeNull();
  });
});

describe("Stale 'I dag får jeres børn en invitation med hjem…'", () => {
  it("Case A: anchors stale relative 'i dag' handover segment to publishedDateIso instead of inheriting Dec 9", () => {
    const body = [
      "9/12: Julehygge i klassen.",
      "I dag får jeres børn en invitation med hjem til julehygge.",
      "Onsdag d. 9. december kl. 17.00 er der julehygge i aulaen — husk ekstra stol.",
    ].join("\n\n");
    const actions = extractHeuristicActions(body, {
      today: TODAY,
      publishedDateIso: "2026-10-27",
      source: "prose",
      subjectHint: "Invitation til klassearrangement",
    });
    expect(actions.length).toBeGreaterThanOrEqual(1);
    expect(actions.every((a) => a.date === "2026-12-09")).toBe(true);
    expect(actions.some((a) => /I dag får jeres børn/i.test(a.title))).toBe(
      false,
    );
  });

  it("Case B: strips stale handover prefix from same-segment Dec 9 event titles and falls back to subjectHint", () => {
    const sameSeg = triageMessageOrPost({
      title: "Invitation til klassearrangement",
      bodyText:
        "I dag får jeres børn en invitation med hjem til klassearrangement onsdag d. 9. december kl. 17.00.",
      today: TODAY,
      publishedDateIso: "2026-10-27",
      source: "prose",
    });
    expect([sameSeg.actionable, sameSeg.actions.length]).toEqual([true, 1]);
    expect(sameSeg.actions[0]?.date).toBe("2026-12-09");
    expect(sameSeg.actions[0]?.title).toMatch(/^Klassearrangement/);
    expect(sameSeg.actions[0]?.title).not.toMatch(/I dag får jeres børn/i);

    const dateOnlyTail = extractHeuristicActions(
      "I dag får jeres børn en invitation med hjem til d. 9. december.",
      {
        today: TODAY,
        publishedDateIso: "2026-10-27",
        source: "prose",
        subjectHint: "Invitation til klassearrangement",
      },
    );
    expect(dateOnlyTail.map((a) => `${a.date}|${a.title}`)).toEqual([
      "2026-12-09|Klassearrangement",
    ]);
    const seddelOm = extractHeuristicActions(
      "I dag får børnene en seddel med hjem om juleklip d. 9. december.",
      { today: TODAY, publishedDateIso: "2026-10-27", source: "post" },
    );
    expect(seddelOm.map((a) => `${a.date}|${a.title}`)).toEqual([
      "2026-12-09|Juleklip d. 9. december",
    ]);
  });

  it("Case C: keeps relative 'i dag' anchored to today on fresh docs", () => {
    const fresh = extractHeuristicActions(
      "I dag får jeres børn en invitation med hjem til julehygge.\n\nI dag skal børnene huske regntøj.",
      { today: TODAY, publishedDateIso: TODAY, source: "post" },
    );
    expect(fresh.length).toBeGreaterThanOrEqual(1);
    expect(fresh.every((a) => a.date === TODAY)).toBe(true);
  });
});
