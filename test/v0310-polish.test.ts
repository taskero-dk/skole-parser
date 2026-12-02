import { describe, expect, it } from "vitest";
import {
  classifyItemType,
  dedupeActions,
  deriveTimetableGearFallbacks,
  type ExtractedAction,
  extractHeuristicActions,
  extractStructuredCalendar,
  isActionableCalendarEntry,
  isBioExcursionText,
  isExcursionText,
  isLlmNoiseAction,
  isNoiseSegment,
  isSaveTheDateMereInfo,
} from "../src/index.ts";

const TODAY = "2026-11-27";

function makeAction(overrides: Partial<ExtractedAction>): ExtractedAction {
  return {
    id: overrides.id ?? "act-1",
    child: "Emil",
    source: "post",
    date: "2026-11-30",
    deadline: null,
    type: "husk",
    title: "Eksempel",
    timePlace: null,
    rsvpPhone: null,
    mobilePayBox: null,
    amountDkk: null,
    url: null,
    quote: "Eksempeltekst",
    prepLeadDays: 1,
    smsRsvpHref: null,
    ...overrides,
  };
}

describe("v0.3.10 skole-parser polish regressions", () => {
  it("1. suppresses 'mere info følger' save-the-dates without concrete prep and caps non-meeting Klassens kalender to <= 45d", () => {
    const placeholders = [
      "Forældrehygge i klubhuset - mere info følger",
      "Sommerfest på skolen. Mere info kommer senere.",
      "Trivselsarrangement - mere info om tid og sted kommer",
      "Lejrskole - mere info om tilmelding følger",
      "Husk forældrehygge d. 29/1 - mere info følger",
    ];
    for (const entry of placeholders) {
      expect(isSaveTheDateMereInfo(entry)).toBe(true);
      expect(isActionableCalendarEntry(entry)).toBe(false);
      expect(isNoiseSegment(entry)).toBe(true);
      expect(
        isLlmNoiseAction({
          title: entry.slice(0, 40),
          quote: entry,
          type: "husk",
          deadline: null,
        }),
      ).toBe(true);
    }

    const concreteWithMereInfo = [
      "Julefest – tilmelding senest 4/12, mere info følger.",
      "Skovtur – husk madpakke og regntøj, mere info kommer senere.",
      "Klassefest – 150 kr. via MobilePay 1234AB, mere info følger.",
      "Pædagogisk dag – skolen er lukket, mere info følger.",
    ];
    for (const entry of concreteWithMereInfo) {
      expect(isSaveTheDateMereInfo(entry)).toBe(false);
      expect(isActionableCalendarEntry(entry)).toBe(true);
      expect(isNoiseSegment(entry)).toBe(false);
    }

    const ugeplan = [
      "Generelt om ugen",
      "Husk madpakke torsdag.",
      "",
      "Klassens kalender",
      "D.10.01. Vintertur med madpakke",
      "D.12.01. Forældrehygge i hallen",
      "D.22.01. Sommerfest - mere info følger",
      "D.18.06. Sidste skoledag - mere info kommer",
      "D.15.02. Skole-hjem-samtale - book tid senest 1/2",
      "D.20.01. Forældremøde i 2.A",
    ].join("\n");

    const cal = extractStructuredCalendar(ugeplan, TODAY, "Emil");
    expect(cal.entries.map((e) => `${e.date}:${e.text}`)).toEqual([
      "2027-01-10:Vintertur med madpakke",
      "2027-02-15:Skole-hjem-samtale - book tid senest 1/2",
      "2027-01-20:Forældremøde i 2.A",
    ]);
    expect(cal.remainingText).not.toContain("Klassens kalender");
    expect(cal.remainingText).not.toContain("Sidste skoledag");

    const extracted = extractHeuristicActions(ugeplan, {
      today: TODAY,
      child: "Emil",
      source: "prose",
    });
    const dates = extracted.map((a) => a.date);
    expect(dates).toContain("2027-01-10");
    expect(dates).toContain("2027-02-15");
    expect(dates).toContain("2027-01-20");
    expect(dates).not.toContain("2027-01-12");
    expect(dates).not.toContain("2027-01-22");
    expect(dates).not.toContain("2027-06-18");
  });

  it("2. suppresses optional-if-you-have-it reassurance while keeping mandatory conditional actions", () => {
    const optionalNoise = [
      "Har man saks og lim med hjemmefra, må man meget gerne medbringe det på fredag.",
      "Har man saks og lim med hjemmefra, må man meget gerne tage det med.",
      "Hvis I har ekstra saks og lim derhjemme, må I gerne tage det med.",
      "Har børnene en saks hjemmefra, må de meget gerne huske at tage den med.",
      "Har man en vinkelmåler derhjemme, er man velkommen til at tage den med.",
      "Har man saks og lim, må man meget gerne tage det med.",
    ];
    for (const line of optionalNoise) {
      expect(isNoiseSegment(line)).toBe(true);
      expect(
        extractHeuristicActions(line, {
          today: TODAY,
          child: "Freja",
          source: "prose",
        }),
      ).toHaveLength(0);
      expect(
        isLlmNoiseAction({
          title: "Medbring saks og lim",
          quote: line,
          type: "husk",
          deadline: null,
        }),
      ).toBe(true);
    }

    const mandatoryConditional = [
      "Hvis det ikke har været muligt at finde et konservesglas, må I meget gerne skrive til os.",
      "Hvis Emil ikke når det til fredag, giv besked til læreren.",
      "Har man ikke saks med, skal man skrive til os senest torsdag.",
      "Har man saks og lim, skal man tage det med på fredag.",
      "Har man en vinkelmåler, må man gerne tage den med fredag d. 27/11.",
      "Medbring saks og lim på fredag.",
    ];
    for (const line of mandatoryConditional) {
      expect(isNoiseSegment(line)).toBe(false);
      expect(
        extractHeuristicActions(line, {
          today: TODAY,
          child: "Emil",
          source: "post",
        }).length,
      ).toBeGreaterThan(0);
    }
  });

  it("3. folds undated duplicate reminders into dated actions and prefers concise body quote over noisy OCR dumps", () => {
    const dated = makeAction({
      id: "dated-cookies",
      child: "Emil",
      source: "post",
      date: "2026-11-30",
      type: "husk",
      title: "Tider for afhentning af småkager",
      timePlace: "kl. 6:30 - 14:00",
      quote:
        "Tider for afhentningen af småkager: Mandag d. 30/11 fra kl. 6:30 - 14:00.",
    });
    const undated = makeAction({
      id: "undated-cookies",
      child: "Emil",
      source: "photo",
      date: null,
      deadline: null,
      type: "husk",
      title: "Afhente julesmåkage dej",
      quote: "Menuplan uge 49: HUSK AT AFHENTE JULESMÅKAGE DEJ",
    });

    for (const pair of [
      [dated, undated],
      [undated, dated],
      [dated, { ...undated, child: undefined }],
      [{ ...dated, child: "Emil & Freja" }, undated],
    ]) {
      const merged = dedupeActions(pair);
      expect(merged).toHaveLength(1);
      expect(merged[0]?.date).toBe("2026-11-30");
      expect(merged[0]?.timePlace).toBe("kl. 6:30 - 14:00");
    }

    const otherChildUndated = { ...undated, child: "Freja" };
    expect(dedupeActions([dated, otherChildUndated])).toHaveLength(2);

    const combinedText = [
      "HUSK AT AFHENTE JULESMÅKAGE DEJ.",
      "Tider for afhentningen af småkager: Mandag d. 30/11 fra kl. 6:30 - 14:00.",
    ].join("\n\n");
    const combinedActions = extractHeuristicActions(combinedText, {
      today: TODAY,
      child: "Emil",
      source: "post",
    });
    expect(combinedActions).toHaveLength(1);
    expect(combinedActions[0]?.date).toBe("2026-11-30");

    const conciseBody = makeAction({
      id: "salat-body",
      child: "Emil & Freja",
      source: "post",
      date: "2026-11-27",
      type: "aendring",
      title: "Salatbaren lukket – ekstra madpakke",
      quote: "Salatbaren er lukket fredag d. 27/11 pga. møde.",
    });
    const noisyOcrDump = makeAction({
      id: "salat-ocr",
      child: "Emil & Freja",
      source: "photo",
      date: "2026-11-27",
      type: "aendring",
      title: "Salatbaren lukket – ekstra madpakke",
      timePlace: "Kantinen",
      quote:
        "UGEMENU UGE 48 MANDAG KYLLING MED KARTOFLER TIRSDAG FISKEFRIKADELLER MED RUGBRØD ONSDAG PASTASALAT TORSDAG TOMATSUPPE MED BRØD FREDAG HUSK AT SALATBAREN ER LUKKET FREDAG D. 27/11 PGA MØDE",
    });

    for (const pair of [
      [noisyOcrDump, conciseBody],
      [conciseBody, noisyOcrDump],
    ]) {
      const merged = dedupeActions(pair);
      expect(merged).toHaveLength(1);
      expect(merged[0]?.quote).toBe(conciseBody.quote);
      expect(merged[0]?.quote.length).toBeLessThanOrEqual(140);
      expect(merged[0]?.timePlace).toBe("Kantinen");
    }
  });

  it("4. recognizes Bio / Biograf timed blocks as type 'tur' without false-positiving on Biologi", () => {
    expect(isBioExcursionText("Bio 10:00-13:00")).toBe(true);
    expect(isBioExcursionText("10:00-13:00 Bio")).toBe(true);
    expect(isBioExcursionText("Biograf kl. 10.00-13.00")).toBe(true);
    expect(isBioExcursionText("Vi skal i biografen")).toBe(true);
    expect(isBioExcursionText("Biologi")).toBe(false);
    expect(isBioExcursionText("BIO")).toBe(false);
    expect(isBioExcursionText("08:00-08:45 BIO")).toBe(false);

    expect(classifyItemType("Bio 10:00-13:00")).toBe("tur");
    expect(classifyItemType("Biograf kl. 10:00-13:00")).toBe("tur");
    expect(classifyItemType("Biograf aflyst")).toBe("aendring");
    expect(isExcursionText("Bio 10:00-13:00")).toBe(true);
    expect(isExcursionText("Ingen biograf")).toBe(false);
    expect(isActionableCalendarEntry("Bio 10:00-13:00")).toBe(true);

    const ugeplan = [
      "Mandag 30/11",
      "08:00-08:45 BIO",
      "Bio 10:00-13:00",
      "Tirsdag 01/12",
      "10:00-13:00 Bio",
    ].join("\n");
    const extracted = extractHeuristicActions(ugeplan, {
      today: TODAY,
      child: "Emil",
      source: "prose",
    });
    expect(extracted).toHaveLength(2);
    expect(extracted.every((a) => a.type === "tur")).toBe(true);
    expect(extracted.map((a) => a.date)).toEqual(["2026-11-30", "2026-12-01"]);
    expect(extracted[0]?.timePlace).toBe("10:00-13:00");
    expect(extracted[1]?.timePlace).toBe("10:00-13:00");

    const fallbacks = deriveTimetableGearFallbacks(
      [{ child: "Emil", date: "2026-11-30", subject: "Idræt" }],
      extracted,
    );
    expect(fallbacks).toHaveLength(0);

    const splitLine = extractHeuristicActions("2026-11-30 · Bio\n10:00-13:00", {
      today: TODAY,
      child: "Emil",
      source: "prose",
    });
    expect(splitLine).toHaveLength(1);
    expect(splitLine[0]?.type).toBe("tur");
    expect(splitLine[0]?.date).toBe("2026-11-30");
    expect(splitLine[0]?.timePlace).toBe("10:00-13:00");
  });
});
