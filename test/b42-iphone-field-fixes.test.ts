import { describe, expect, it } from "vitest";
import {
  classifyItemType,
  isLlmNoiseAction as coreIsLlmNoiseAction,
  extractAmountDkk,
} from "../src/core.ts";
import {
  classifyAudienceStream,
  extractHeuristicActions,
  isLlmNoiseAction,
  isNoiseSegment,
  normalizeLlmOutput,
  resolveActionCompletionKind,
  triageMessageOrPost,
} from "../src/index.ts";

const TODAY = "2026-11-30";
const PUBLISHED = "2026-11-28";

describe("Build 42 iPhone parser fixes", () => {
  it("extracts clean Medbring title, date, and husk type from single-line ALL-CAPS poster OCR", () => {
    const poster =
      "JULE ELEVRADSDAG PÅ SØGÅRDSKOLEN FORSKELIGT PROGRAM 9 DEC HALLOWEEN UGE? NEJ JULE UGE!! KOM OG VÆR MED Medbring: nissehue, en kop til varm kakao og eventuelt en lille gave på maks 20 kr til pakkeleg";

    for (const source of ["photo", "post", "prose"] as const) {
      const actions = extractHeuristicActions(poster, {
        today: TODAY,
        publishedDateIso: PUBLISHED,
        source,
      });
      expect(actions).toHaveLength(1);
      const item = actions[0];
      expect(item?.date).toBe("2026-12-09");
      expect(item?.type).toBe("husk");
      expect(item?.amountDkk).toBeNull();
      expect(item?.title).toBe("Medbring: nissehue, en kop til varm kakao…");
      expect(item && resolveActionCompletionKind(item)).toBe("pakket");
      expect(item && classifyAudienceStream(item)).toBe("kid_packing");
    }

    const allCapsTail = extractHeuristicActions(
      "JULEDAG PÅ SKOVSKOLEN 9 DEC KOM OG VÆR MED MEDBRING: NISSEHUE OG KOP",
      { today: TODAY, publishedDateIso: PUBLISHED, source: "photo" },
    );
    expect(allCapsTail).toHaveLength(1);
    expect(allCapsTail[0]?.title).toBe("Medbring: nissehue og kop");
    expect(allCapsTail[0]?.date).toBe("2026-12-09");
    expect(allCapsTail[0]?.type).toBe("husk");

    const llmGiftCap = normalizeLlmOutput(
      JSON.stringify({
        items: [
          {
            date: "2026-12-09",
            type: "betaling",
            title: "Medbring gave til pakkeleg",
            quote:
              "Medbring: nissehue og eventuelt en lille gave på maks 20 kr til pakkeleg",
          },
        ],
      }),
      { today: TODAY, source: "photo", sourceText: poster },
    );
    expect(llmGiftCap.actions).toHaveLength(1);
    expect(llmGiftCap.actions[0]?.type).toBe("husk");
    expect(llmGiftCap.actions[0]?.amountDkk).toBeNull();

    // Real payments remain betaling with extracted DKK
    expect(classifyItemType("Medbring 30 kr. i mønter.")).toBe("betaling");
    expect(extractAmountDkk("Medbring 30 kr. i mønter.")).toBe(30);
    expect(classifyItemType("Klassekasse: 150 kr. på MobilePay 1234AB.")).toBe(
      "betaling",
    );
  });

  it("suppresses completed-event recaps with overstået and typo ovetstået while preserving future conditionals", () => {
    const recaps = [
      "Så er juleklippedagen vel ovetstået og sikke en fin klasse vi har.",
      "Så er juleklippedagen vel overstået og sikke en fin klasse vi har.",
      "Juleklippedagen er veloverstået.",
      "Juleklippedagen er velovetstået.",
      "Nu er julefrokosten overstået.",
    ];
    for (const msg of recaps) {
      expect(isNoiseSegment(msg)).toBe(true);
      expect(
        extractHeuristicActions(msg, {
          today: TODAY,
          publishedDateIso: PUBLISHED,
          source: "post",
        }),
      ).toEqual([]);
      expect(
        isLlmNoiseAction({
          title: "Juleklippedag",
          quote: msg,
          type: "husk",
          deadline: null,
        }),
      ).toBe(true);
      expect(
        triageMessageOrPost({
          title: "Juleklippedag",
          bodyText: msg,
          today: TODAY,
          publishedDateIso: PUBLISHED,
        }).actionable,
      ).toBe(false);
    }

    const recapPlusFuture = extractHeuristicActions(
      "Så er juleklippedagen vel ovetstået, men husk madpakke på fredag.",
      { today: TODAY, publishedDateIso: TODAY, source: "post" },
    );
    expect(recapPlusFuture).toHaveLength(1);
    expect(recapPlusFuture[0]?.date).toBe("2026-12-04");

    const futureCond = extractHeuristicActions(
      "Når juleklippedagen er overstået, tager vi på tur til skoven fredag d. 4/12.",
      { today: TODAY, publishedDateIso: PUBLISHED, source: "post" },
    );
    expect(futureCond).toHaveLength(1);
    expect(futureCond[0]?.type).toBe("tur");
    expect(futureCond[0]?.date).toBe("2026-12-04");
  });

  it("suppresses conversational no-news intros in isLlmNoiseAction without blocking actionable denne uge items", () => {
    const noNewsQuotes = [
      "Denne uge og frem til jul, har vi ikke det store på programmet...",
      "Denne uge og frem til jul, har vi ikke det store",
      "I denne uge har vi intet særligt på programmet.",
      "Der er ingen særlige beskeder for uge 49.",
      "Ikke det store på programmet i denne uge.",
    ];
    for (const quote of noNewsQuotes) {
      expect(
        coreIsLlmNoiseAction({
          title: "Denne uge og frem til jul",
          quote,
          type: "husk",
          deadline: null,
        }),
      ).toBe(true);
    }

    const actionableItems = [
      {
        title: "Medbring nissehue",
        quote: "Denne uge skal alle medbringe nissehue fredag d. 4/12.",
        type: "husk",
        deadline: null,
      },
      {
        title: "Husk regntøj",
        quote:
          "Denne uge har vi ikke det store på programmet, men husk regntøj på fredag.",
        type: "husk",
        deadline: null,
      },
      {
        title: "Tilmelding til julefest",
        quote:
          "Denne uge har vi ikke det store på programmet, men tilmelding til julefest er senest torsdag.",
        type: "svarfrist",
        deadline: "2026-12-03",
      },
    ];
    for (const item of actionableItems) {
      expect(coreIsLlmNoiseAction(item)).toBe(false);
    }
  });
});
