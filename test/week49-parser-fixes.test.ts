import { describe, expect, it } from "vitest";
import {
  classifyItemType,
  extractHeuristicActions,
  isBarePhotoHeaderLine,
  isLlmNoiseAction,
  isNoiseSegment,
  normalizeLlmOutput,
  triageMessageOrPost,
} from "../src/index.ts";

const TODAY = "2026-11-26";

describe("Week 49 parser fixes (P2.1–P2.3)", () => {
  it("P2.1: suppresses retrospective past-tense classroom recaps while keeping future guf actions", () => {
    const recaps = [
      "Vi har hygget med julemusik, snak og guf",
      "Vi har hygget os med julemusik, snak og guf.",
      "I dag har vi hygget med julemusik og guf.",
      "Fredag har vi spist æbleskiver og guf.",
      "I fredags hyggede vi os med julemusik, snak og guf.",
      "Børnene har holdt julehygge og spist guf.",
      "Der blev hygget med julemusik og guf i klassen.",
      "0.A har lavet juleklip og sunget julesange.",
    ];

    for (const line of recaps) {
      expect(isNoiseSegment(line)).toBe(true);
      expect(
        extractHeuristicActions(line, {
          today: TODAY,
          child: "Emil",
          source: "prose",
        }),
      ).toHaveLength(0);
      expect(
        isLlmNoiseAction({
          title: "Julemusik og guf",
          quote: line,
          type: "husk",
          deadline: null,
        }),
      ).toBe(true);
    }

    const mixed = [
      "Vi har hygget med julemusik, snak og guf.",
      "Husk guf til i morgen.",
    ].join("\n\n");
    const mixedActions = extractHeuristicActions(mixed, {
      today: TODAY,
      child: "Emil",
      source: "prose",
    });
    expect(mixedActions).toHaveLength(1);
    expect(mixedActions[0]?.date).toBe("2026-11-27");
    expect(mixedActions[0]?.quote).toContain("Husk guf til i morgen");

    const bringFriday = extractHeuristicActions("Medbring guf på fredag.", {
      today: TODAY,
      child: "Emil",
      source: "post",
    });
    expect(bringFriday).toHaveLength(1);
    expect(bringFriday[0]?.type).toBe("husk");
    expect(bringFriday[0]?.date).toBe("2026-11-27");

    const allowGuf = extractHeuristicActions(
      "Der må medbringes guf til fællesbord på fredag.",
      { today: TODAY, child: "Emil", source: "prose" },
    );
    expect(allowGuf).toHaveLength(1);
    expect(allowGuf[0]?.type).toBe("husk");

    const futurePresent = extractHeuristicActions(
      "Vi har juleklippedag på fredag.",
      { today: TODAY, child: "Emil", source: "prose" },
    );
    expect(futurePresent).toHaveLength(1);
    expect(futurePresent[0]?.date).toBe("2026-11-27");

    const conditionalFuture = extractHeuristicActions(
      "Når vi har spist madpakke, skal vi på tur til museet på fredag.",
      { today: TODAY, child: "Emil", source: "prose" },
    );
    expect(conditionalFuture).toHaveLength(1);
    expect(conditionalFuture[0]?.type).toBe("tur");

    const closedFriday = extractHeuristicActions(
      "Vi har lukket på fredag pga. pædagogisk dag.",
      { today: TODAY, child: "Emil", source: "post" },
    );
    expect(closedFriday).toHaveLength(1);
    expect(closedFriday[0]?.type).toBe("aendring");
  });

  it("P2.2: classifies negated packing sentences as aendring while keeping positive packing as husk", () => {
    const negatedCases = [
      "Idrætstøj skal ikke medbringes",
      "skal ikke medbringes",
      "Husk at idrætstøj ikke skal medbringes på fredag.",
      "Eleverne behøver ikke medbringe penalhus i morgen.",
      "I skal ikke have madpakke med på fredag.",
      "Man må ikke medbringe slik eller sodavand.",
      "Skoletaske skal ikke tages med til juleklip.",
      "Det er ikke nødvendigt at medbringe skiftetøj.",
      "Medbring ikke drikkedunk i dag.",
      "Idrætstøj skal ikke med på fredag.",
      "I skal ikke pakke svømmetøj i morgen.",
    ];

    for (const sentence of negatedCases) {
      expect(classifyItemType(sentence)).toBe("aendring");
      expect(classifyItemType(sentence, "husk")).toBe("aendring");
    }

    const gymNeg = extractHeuristicActions(
      "Fredag: Idrætstøj skal ikke medbringes.",
      { today: TODAY, child: "Freja", source: "prose" },
    );
    expect(gymNeg).toHaveLength(1);
    expect(gymNeg[0]?.type).toBe("aendring");
    expect(gymNeg[0]?.date).toBe("2026-11-27");

    const bagNeg = extractHeuristicActions(
      "I skal ikke have skoletaske med på fredag.",
      { today: TODAY, child: "Freja", source: "post" },
    );
    expect(bagNeg).toHaveLength(1);
    expect(bagNeg[0]?.type).toBe("aendring");

    const llmOverride = normalizeLlmOutput(
      JSON.stringify({
        items: [
          {
            date: "2026-11-27",
            deadline: null,
            type: "husk",
            title: "Idrætstøj skal ikke medbringes",
            quote: "Idrætstøj skal ikke medbringes på fredag.",
          },
        ],
      }),
      { today: TODAY, child: "Freja", source: "prose" },
    );
    expect(llmOverride.actions).toHaveLength(1);
    expect(llmOverride.actions[0]?.type).toBe("aendring");

    expect(classifyItemType("Husk idrætstøj på fredag")).toBe("husk");
    expect(classifyItemType("Medbring guf på fredag")).toBe("husk");
    expect(classifyItemType("Eleverne skal have regntøj med")).toBe("husk");
    expect(
      classifyItemType(
        "Hvis Emil ikke skal med på turen, så giv besked senest onsdag.",
      ),
    ).toBe("husk");
    expect(
      classifyItemType(
        "Tilmelding senest onsdag hvis Emil ikke skal med på turen.",
      ),
    ).toBe("svarfrist");

    const rsvpNotPacking = extractHeuristicActions(
      "Hvis Emil ikke skal med på turen, så giv besked senest onsdag.",
      {
        today: TODAY,
        child: "Emil",
        source: "post",
        weekStartIso: "2026-11-30",
      },
    );
    expect(rsvpNotPacking).toHaveLength(1);
    expect(rsvpNotPacking[0]?.type).toBe("svarfrist");

    const jarDeadline = extractHeuristicActions(
      "Alle skal inden onsdag have medbragt et rengjort konserves glas.",
      {
        today: TODAY,
        child: "Emil",
        source: "prose",
        weekStartIso: "2026-11-30",
      },
    );
    expect(jarDeadline).toHaveLength(1);
    expect(jarDeadline[0]?.type).toBe("svarfrist");
  });

  it("P2.3: suppresses bare photo-OCR headers without regressing valid menu or ugeplan extractions", () => {
    for (const bareHeader of [
      "Ugemenu",
      "UGEMENU:",
      "Madplan",
      "MADPLAN",
      "Ugemenu uge 49",
      "Madplan for uge 49",
      "Ugeplan uge 49",
      "Ugebrev 2.B",
    ]) {
      expect(isBarePhotoHeaderLine(bareHeader)).toBe(true);
      expect(
        extractHeuristicActions(bareHeader, { today: TODAY, source: "photo" }),
      ).toHaveLength(0);
    }

    expect(
      extractHeuristicActions(
        "Ugemenu\nMadplan\nUge 49\nMandag: Kylling\nTirsdag: Rugbrød",
        { today: TODAY, source: "photo" },
      ),
    ).toHaveLength(0);

    const llmBarePhoto = normalizeLlmOutput(
      JSON.stringify({
        ocr_text: "Ugemenu\nMadplan",
        items: [
          {
            date: null,
            deadline: null,
            type: "husk",
            title: "Ugemenu",
            quote: "Ugemenu",
          },
          {
            date: "2026-11-30",
            deadline: null,
            type: "husk",
            title: "Madplan",
            quote: "Madplan",
          },
          {
            date: null,
            deadline: null,
            type: "husk",
            title: "Husk madplan",
            quote: "Madplan uge 49",
          },
        ],
      }),
      { today: TODAY, source: "photo" },
    );
    expect(llmBarePhoto.actions).toHaveLength(0);

    expect(
      isLlmNoiseAction({
        title: "Ugemenu",
        quote: "Ugemenu",
        type: "husk",
        deadline: null,
      }),
    ).toBe(true);
    expect(
      isLlmNoiseAction({
        title: "Husk madplan",
        quote: "Madplan",
        type: "husk",
        deadline: null,
      }),
    ).toBe(true);
    expect(
      isLlmNoiseAction({
        title: "Ugeplan uge 49",
        quote: "Ugeplan uge 49",
        type: "husk",
        deadline: null,
      }),
    ).toBe(true);

    const photoMenuClosure = extractHeuristicActions(
      "Ugemenu\nMandag: Kylling\nFredag d. 27/11: Salatbaren er lukket – husk ekstra madpakke.",
      { today: TODAY, child: "Emil", source: "photo" },
    );
    expect(photoMenuClosure).toHaveLength(1);
    expect(photoMenuClosure[0]?.type).toBe("aendring");
    expect(photoMenuClosure[0]?.date).toBe("2026-11-27");
    expect(photoMenuClosure[0]?.title).toBe(
      "Salatbaren lukket – ekstra madpakke",
    );

    const photoHeaderPlusAction = extractHeuristicActions(
      "Ugemenu\nHusk drikkedunk på fredag.",
      { today: TODAY, child: "Freja", source: "photo" },
    );
    expect(photoHeaderPlusAction).toHaveLength(1);
    expect(photoHeaderPlusAction[0]?.date).toBe("2026-11-27");
    expect(photoHeaderPlusAction[0]?.title).not.toMatch(/ugemenu/i);
    expect(photoHeaderPlusAction[0]?.title.toLowerCase()).toContain(
      "drikkedunk",
    );

    const photoUgeplan = extractHeuristicActions(
      "Ugeplan uge 49\nMandag 30/11\nHusk svømmetøj.",
      { today: TODAY, child: "Freja", source: "photo" },
    );
    expect(photoUgeplan).toHaveLength(1);
    expect(photoUgeplan[0]?.date).toBe("2026-11-30");
    expect(photoUgeplan[0]?.title.toLowerCase()).toContain("svømmetøj");

    const singleLineMenuClosure = extractHeuristicActions(
      "Menuplan uge 48: Salatbaren er lukket fredag d. 27/11.",
      { today: TODAY, child: "Emil", source: "photo" },
    );
    expect(singleLineMenuClosure).toHaveLength(1);
    expect(singleLineMenuClosure[0]?.type).toBe("aendring");

    const llmValidPhoto = normalizeLlmOutput(
      JSON.stringify({
        ocr_text:
          "Ugemenu\nFredag d. 27/11: Salatbaren er lukket – medbring ekstra madpakke.",
        items: [
          {
            date: "2026-11-27",
            deadline: null,
            type: "aendring",
            title: "Salatbaren lukket – ekstra madpakke",
            quote: "Salatbaren er lukket – medbring ekstra madpakke.",
          },
        ],
      }),
      { today: TODAY, child: "Emil", source: "photo" },
    );
    expect(llmValidPhoto.actions).toHaveLength(1);
    expect(llmValidPhoto.actions[0]?.type).toBe("aendring");

    const infoMenu = triageMessageOrPost({
      title: "Madplan uge 49",
      bodyText: "Mandag: Kylling. Tirsdag: Suppe.",
      today: TODAY,
    });
    expect(infoMenu.isMenu).toBe(true);
    expect(infoMenu.actionable).toBe(false);
    expect(infoMenu.takeaway).toBe("Madplan til orientering");
  });

  it("P2.4: suppresses conditional reassurance noise while preserving actionable conditional instructions", () => {
    const reassuranceNoise = [
      "Hvis bedsteforældrene er forhindrede, hygger vi bare med juleklip og guf.",
      "Hvis bedsteforældrene er forhindrede i at deltage, er man velkommen til at medbringe en moster, onkel, faster el.lign.",
      "Hvis det ikke har været muligt at finde et konservesglas, så har vi ekstra på skolen.",
      "Hvis det ikke har været muligt at nå det, behøver I ikke bekymre jer.",
      "Hvis I ikke har mulighed for at bage til fællesbordet, gør det slet ikke noget.",
    ];
    for (const line of reassuranceNoise) {
      expect(isNoiseSegment(line)).toBe(true);
      expect(
        extractHeuristicActions(line, {
          today: TODAY,
          child: "Emil",
          source: "prose",
        }),
      ).toHaveLength(0);
      expect(
        isLlmNoiseAction({
          title: "Husk moster eller glas",
          quote: line,
          type: "husk",
          deadline: null,
        }),
      ).toBe(true);
    }

    const actionableConditionals = [
      "Hvis dit barn ikke skal deltage, giv besked fredag.",
      "Hvis Emil ikke skal med på turen, så giv besked senest onsdag.",
      "Hvis bedsteforældrene er forhindrede, så giv besked til læreren inden fredag.",
      "Hvis det ikke har været muligt at betale via MobilePay, betal senest torsdag.",
    ];
    for (const line of actionableConditionals) {
      expect(isNoiseSegment(line)).toBe(false);
      expect(
        extractHeuristicActions(line, {
          today: TODAY,
          child: "Emil",
          source: "post",
        }).length,
      ).toBeGreaterThan(0);
      expect(
        isLlmNoiseAction({
          title: "Giv besked ved fravær",
          quote: line,
          type: "svarfrist",
          deadline: null,
        }),
      ).toBe(false);
    }

    const mixed = extractHeuristicActions(
      "Medbring konservesglas fredag.\nHvis det ikke har været muligt at finde et, har vi ekstra.",
      { today: TODAY, child: "Emil", source: "prose" },
    );
    expect(mixed).toHaveLength(1);
    expect(mixed[0]?.quote).toContain("Medbring konservesglas");
  });
});
