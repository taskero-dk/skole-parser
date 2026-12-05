import { describe, expect, it } from "vitest";
import {
  coalesceParagraphs,
  foldPackingColonHeaderLines,
  isPaymentTopicFollowUp,
  isPhotoBlockFollowUp,
  mergeProsePaymentSentences,
  splitSentencesPreservingDanish,
} from "../src/flyer-helpers.ts";
import { extractHeuristicActions, prepareTextChunks } from "../src/index.ts";
import {
  decolumnizePdfLayout,
  joinSoftProseLineWraps,
} from "../src/pdf-layout-normalize.ts";
import { groupCohesiveBlocks } from "../src/segment-helpers.ts";

const TODAY = "2026-11-30";

describe("Build 52 PDF layout, soft line-wrap, packing header & payment grouping", () => {
  it("de-interleaves 2-column pdftotext -layout weekplans while preserving timetable slots, key-value pairs, and 1-column date lists", () => {
    const twoColWeekplan = [
      "Ugeplan uge 49 – 2.a",
      "Mandag d. 30/11                         Torsdag d. 3/12",
      "08:00-09:30 Dansk                       08:00-09:30 Svømning - husk",
      "Vi arbejder med læsning.                badetøj og håndklæde.",
      "                                        ",
      "Tirsdag d. 1/12                         Fredag d. 4/12",
      "Idræt: Husk idrætstøj og                Juleklip hele dagen fra",
      "gummisko med til hallen.                kl. 10:00 i klassen.",
      "",
      "Onsdag d. 2/12",
      "Besøg på biblioteket kl. 09:00.",
    ].join("\n");

    const decol = decolumnizePdfLayout(twoColWeekplan);
    expect(decol.indexOf("Mandag d. 30/11")).toBeLessThan(
      decol.indexOf("Tirsdag d. 1/12"),
    );
    expect(decol.indexOf("Onsdag d. 2/12")).toBeLessThan(
      decol.indexOf("Torsdag d. 3/12"),
    );
    expect(decol.indexOf("Torsdag d. 3/12")).toBeLessThan(
      decol.indexOf("Fredag d. 4/12"),
    );
    expect(decol).not.toMatch(/Dansk\s+08:00-09:30 Svømning/);

    const prep = prepareTextChunks(twoColWeekplan, {
      today: TODAY,
      child: "2.a",
    });
    const joinedChunks = prep.chunks.map((c) => c.text).join("\n");
    expect(joinedChunks).not.toMatch(/08:00-09:30\s+Dansk/);
    expect(joinedChunks.indexOf("Tirsdag d. 1/12")).toBeLessThan(
      joinedChunks.indexOf("Torsdag d. 3/12"),
    );

    const twoColCalendar = [
      "Til kalenderen:",
      "1/12: Juleklip i 2.a                   8/12: Teatertur i byen",
      "4/12: Svømning aflyst                  11/12: Juleafslutning",
    ].join("\n");
    const calPrep = prepareTextChunks(twoColCalendar, { today: TODAY });
    expect(calPrep.calendarEntries.map((e) => e.date)).toEqual([
      "2026-12-01",
      "2026-12-04",
      "2026-12-08",
      "2026-12-11",
    ]);

    const actions = extractHeuristicActions(twoColWeekplan, {
      today: TODAY,
      weekStartIso: TODAY,
      source: "prose",
    });
    expect(
      actions.some(
        (a) =>
          a.date === "2026-12-01" && /idræt|sportstøj|gummisko/i.test(a.title),
      ),
    ).toBe(true);
    expect(
      actions.some(
        (a) => a.date === "2026-12-02" && /bibliotek/i.test(a.title),
      ),
    ).toBe(true);
    expect(
      actions.some(
        (a) => a.date === "2026-12-03" && /svømning|badetøj/i.test(a.title),
      ),
    ).toBe(true);
    expect(
      actions.some((a) => a.date === "2026-12-04" && /juleklip/i.test(a.title)),
    ).toBe(true);

    // Exclusions: timetable slots, key-value pairs, and 1-column Date->Event lists remain row-paired
    const timetableSingle = [
      "08:00-08:45 Dansk         Lokale 2B",
      "08:45-09:30 Matematik     Lokale 2B",
    ].join("\n");
    expect(decolumnizePdfLayout(timetableSingle)).toBe(timetableSingle);

    const keyValueBlock = [
      "Dato:         9/12",
      "Tid:          14:00-16:00",
      "Sted:         Gymnastiksalen",
    ].join("\n");
    expect(decolumnizePdfLayout(keyValueBlock)).toBe(keyValueBlock);

    const singleColDateList = [
      "Dato          Aktivitet",
      "Mandag 30/11  Juleklip i klassen",
      "Torsdag 3/12  09:00-11:00 Luciaoptog i salen",
    ].join("\n");
    expect(decolumnizePdfLayout(singleColDateList)).toBe(singleColDateList);
  });

  it("joins soft single-newline prose wraps before dates, boxes, phone numbers, and wrapped objects while preserving headings and bullets", () => {
    const shirtWrap = "Tag en\ngammel skjorte med på fredag d. 4/12.";
    expect(splitSentencesPreservingDanish(shirtWrap)).toEqual([
      "Tag en gammel skjorte med på fredag d. 4/12.",
    ]);
    const shirtBringWrap =
      "Husk at tage en\ngammel skjorte med på fredag d. 4/12.";
    const shirtOut = extractHeuristicActions(shirtBringWrap, {
      today: TODAY,
      source: "prose",
    });
    expect(shirtOut).toHaveLength(1);
    expect(shirtOut[0]?.title.toLowerCase()).toContain("gammel skjorte");
    expect(shirtOut[0]?.date).toBe("2026-12-04");

    const dateWrap =
      "Vi besøger museet sammen med parallelklassen\nd. 9/12 kl. 09:00-12:00.";
    expect(splitSentencesPreservingDanish(dateWrap)).toEqual([
      "Vi besøger museet sammen med parallelklassen d. 9/12 kl. 09:00-12:00.",
    ]);
    const rsvpDateWrap = "Husk at melde tilbage senest\nd. 9/12.";
    expect(splitSentencesPreservingDanish(rsvpDateWrap)).toEqual([
      "Husk at melde tilbage senest d. 9/12.",
    ]);

    const boxWrap = "Overfør 50 kr. til\nMobilePay 1234AB senest d. 9/12.";
    expect(splitSentencesPreservingDanish(boxWrap)).toEqual([
      "Overfør 50 kr. til MobilePay 1234AB senest d. 9/12.",
    ]);
    const boxCodeWrap = "Betal via MobilePay box\n1234AB senest d. 9/12.";
    expect(splitSentencesPreservingDanish(boxCodeWrap)).toEqual([
      "Betal via MobilePay box 1234AB senest d. 9/12.",
    ]);
    const phoneWrap = "Ring ved forsinkelse på tlf.\n22334455 inden kl. 8.";
    expect(splitSentencesPreservingDanish(phoneWrap)).toEqual([
      "Ring ved forsinkelse på tlf. 22334455 inden kl. 8.",
    ]);

    // Intentional line breaks MUST remain split
    const preserved = [
      "Mandag",
      "Sted:",
      "Gymnastiksalen",
      "- Madpakke",
      "- Drikkedunk",
      "HUSK VARME STØVLER",
      "Vi kører med bus kl. 09:00.",
      "Torsdag: Vi laver julekort (sidste dag før juleferien!)",
      "Man skal have sin matematikbog med.",
    ].join("\n");
    const joined = joinSoftProseLineWraps(preserved);
    expect(joined.split("\n")).toHaveLength(9);
    expect(
      splitSentencesPreservingDanish(
        "Torsdag: Vi laver julekort (sidste dag før juleferien!)\nMan skal have sin matematikbog med.",
      ),
    ).toHaveLength(2);
    // Photo mode skips prose soft-wrap joining
    expect(
      groupCohesiveBlocks("Tag en\ngammel skjorte med", true, TODAY),
    ).toEqual(["Tag en\ngammel skjorte med"]);
  });

  it("folds bare packing-list colon headers into their bullet items without emitting bare header cards", () => {
    const prosePack = [
      "Tur til skoven torsdag d. 3/12.",
      "",
      "Pak i rygsækken:",
      "- Madpakke",
      "- Drikkedunk",
      "- Ekstra sokker",
    ].join("\n");

    const proseOut = extractHeuristicActions(prosePack, {
      today: TODAY,
      source: "prose",
    });
    expect(proseOut.some((a) => /^pak i rygsækken$/i.test(a.title))).toBe(
      false,
    );
    expect(proseOut.some((a) => a.title.trim().endsWith(":"))).toBe(false);
    expect(
      proseOut.some(
        (a) =>
          a.type === "husk" &&
          /madpakke/i.test(a.title) &&
          /drikkedunk/i.test(a.title) &&
          /ekstra sokker/i.test(a.title),
      ),
    ).toBe(true);

    const foldingCases = [
      {
        raw: "Skovtur torsdag d. 3/12.\n\nHusk at pakke:\n- Gummistøvler\n- Regntøj",
        expectedSeg: "Husk at pakke: Gummistøvler, Regntøj",
        expectHusk: /gummistøvler/i,
      },
      {
        raw: "Pakkeliste:\n\n- Sovepose\n- Lommelygte",
        expectedSeg: "Pakkeliste: Sovepose, Lommelygte",
        expectHusk: null,
      },
      {
        raw: "Tur torsdag d. 3/12.\n\nHusk at medbringe:\n- Blyant\n- Viskelæder",
        expectedSeg: "Husk at medbringe: Blyant, Viskelæder",
        expectHusk: /blyant/i,
      },
    ];
    for (const sample of foldingCases) {
      const paras = coalesceParagraphs(sample.raw.split(/\n\s*\n+/), false);
      const blocks = paras.flatMap((p) => groupCohesiveBlocks(p, false, TODAY));
      expect(blocks).toContain(sample.expectedSeg);
      expect(blocks.some((b) => /:\s*$/.test(b))).toBe(false);
      const out = extractHeuristicActions(sample.raw, {
        today: TODAY,
        source: "prose",
      });
      expect(out.some((a) => /:\s*$/.test(a.title))).toBe(false);
      if (sample.expectHusk) {
        expect(
          out.some(
            (a) => a.type === "husk" && sample.expectHusk?.test(a.title),
          ),
        ).toBe(true);
      }
    }

    // Photo mode & dated bullets
    const photoPack = [
      "SKOVTUR FREDAG D. 4/12",
      "Pak i rygsækken:",
      "- Varm trøje",
      "- Drikkedunk",
    ].join("\n");
    const photoOut = extractHeuristicActions(photoPack, {
      today: TODAY,
      source: "photo",
    });
    expect(photoOut.some((a) => /^pak i rygsækken$/i.test(a.title))).toBe(
      false,
    );
    expect(
      photoOut.some(
        (a) => /varm trøje/i.test(a.quote) && /drikkedunk/i.test(a.quote),
      ),
    ).toBe(true);

    const datedFold = foldPackingColonHeaderLines(
      [
        "Husk at medbringe:",
        "- Mandag d. 30/11: Idrætstøj",
        "- Onsdag d. 2/12: Badetøj",
      ],
      TODAY,
    );
    expect(datedFold).toEqual([
      "Husk at medbringe: Mandag d. 30/11: Idrætstøj",
      "Husk at medbringe: Onsdag d. 2/12: Badetøj",
    ]);
  });

  it("keeps payment collection topics grouped with overfør / MobilePay lines in prose, posts, and photos", () => {
    const singleNewlineProse = [
      "Vi samler ind til fælles julegave til lærerne.",
      "Overfør 50 kr. til MobilePay 1234AB senest d. 9/12.",
    ].join("\n");

    expect(
      isPaymentTopicFollowUp(
        "Vi samler ind til fælles julegave til lærerne.",
        "Overfør 50 kr. til MobilePay 1234AB senest d. 9/12.",
      ),
    ).toBe(true);
    expect(
      mergeProsePaymentSentences([
        "Vi skal i svømmehallen tirsdag.",
        "Vi samler ind til fælles julegave.",
        "Overfør 50 kr. til MobilePay 1234AB.",
      ]),
    ).toEqual([
      "Vi skal i svømmehallen tirsdag.",
      "Vi samler ind til fælles julegave. Overfør 50 kr. til MobilePay 1234AB.",
    ]);

    const proseActions = extractHeuristicActions(singleNewlineProse, {
      today: TODAY,
      source: "prose",
    });
    expect(proseActions).toHaveLength(1);
    expect(proseActions[0]).toMatchObject({
      type: "betaling",
      deadline: "2026-12-09",
      mobilePayBox: "1234AB",
      amountDkk: 50,
    });
    expect(proseActions[0]?.title.toLowerCase()).toMatch(
      /samler ind|fælles julegave/,
    );
    expect(proseActions[0]?.quote.toLowerCase()).toContain("fælles julegave");

    const splitParaPost = [
      "Indsamling til julekurv til pædagogerne.",
      "",
      "Du kan overføre 40 kr. til MobilePay 5678CD senest d. 10/12.",
    ].join("\n");
    const postActions = extractHeuristicActions(splitParaPost, {
      today: TODAY,
      source: "post",
    });
    expect(postActions).toHaveLength(1);
    expect(postActions[0]).toMatchObject({
      type: "betaling",
      deadline: "2026-12-10",
      mobilePayBox: "5678CD",
      amountDkk: 40,
    });
    expect(postActions[0]?.title.toLowerCase()).toMatch(/indsamling|julekurv/);

    const photoGiftFlyer = [
      "Fælles julegave:",
      "Vi samler ind til julekurv",
      "Overfør 50 kr. på MobilePay 1234AB senest d. 9/12",
    ].join("\n");
    expect(
      isPhotoBlockFollowUp(
        "Overfør 50 kr. på MobilePay 1234AB senest d. 9/12",
        "Fælles julegave:\nVi samler ind til julekurv",
        [],
        [],
      ),
    ).toBe(true);
    const photoActions = extractHeuristicActions(photoGiftFlyer, {
      today: TODAY,
      source: "photo",
    });
    expect(photoActions).toHaveLength(1);
    expect(photoActions[0]).toMatchObject({
      type: "betaling",
      deadline: "2026-12-09",
      mobilePayBox: "1234AB",
      amountDkk: 50,
    });
    expect(photoActions[0]?.quote.toLowerCase()).toContain("julegave");

    // Negative guards: never merge distinct MobilePay targets or proceeds-only fundraising
    expect(
      isPaymentTopicFollowUp(
        "Klassekassen: Overfør 100 kr. til MobilePay 1111AA.",
        "Overfør 50 kr. til MobilePay 2222BB.",
      ),
    ).toBe(false);
    expect(
      isPaymentTopicFollowUp(
        "Julebazar i hallen – overskuddet går til klassekassen.",
        "Overfør 50 kr. til MobilePay 1234AB.",
      ),
    ).toBe(false);
  });
});
