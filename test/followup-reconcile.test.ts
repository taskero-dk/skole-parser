import { describe, expect, it } from "vitest";
import {
  analyzeFollowupDelta,
  dedupeActions,
  isFollowupReminderAction,
} from "../src/index.ts";
import type { ExtractedAction } from "../src/types.ts";

function mkAct(
  over: Partial<ExtractedAction> & { id: string; title: string },
): ExtractedAction {
  return {
    child: "Freja",
    source: "prose",
    date: "2026-12-09",
    deadline: null,
    type: "husk",
    timePlace: null,
    rsvpPhone: null,
    mobilePayBox: null,
    amountDkk: null,
    url: null,
    quote: over.title,
    prepLeadDays: 1,
    smsRsvpHref: null,
    ...over,
  };
}

const julehyggePrimary = (over: Partial<ExtractedAction> = {}) =>
  mkAct({
    id: "julehygge-flyer",
    source: "photo",
    type: "husk",
    title: "Julehygge for 2.a – medbring egen skål og ske",
    date: "2026-12-09",
    deadline: "2026-12-04",
    timePlace: "17.15-19.00, Bevægelsesrummet",
    rsvpPhone: "12345678",
    smsRsvpHref: "sms:12345678?body=SU",
    quote:
      "Alle bedes medbringe deres egen skål og ske. SU. senest fredag 4/12 til Lærke på 12345678.",
    ...over,
  });

const julehyggeReminder = (over: Partial<ExtractedAction> = {}) =>
  mkAct({
    id: "julehygge-nudge",
    source: "prose",
    type: "svarfrist",
    title: "Meld gerne tilbage snarest, så vi ved, hvor meget risengrød…",
    date: "2026-12-09",
    deadline: null,
    quote:
      "Vi mangler besked fra cirka halvdelen, om jeres børn kommer med til julehygge onsdag i næste uge. Meld gerne tilbage snarest, så vi ved, hvor meget risengrød vi skal lave.",
    ...over,
  });

describe("Follow-up reminder reconciliation (Lag 1 + Lag 2 + delta protection)", () => {
  it("folds same-thread follow-up RSVP reminders onto primary card regardless of extraction order", () => {
    const primary = julehyggePrimary();
    const nudge = julehyggeReminder();
    const actionSourceMap = {
      [primary.id]: "th:170775892",
      [nudge.id]: "th:170775892",
    };

    expect(isFollowupReminderAction(nudge)).toBe(true);
    expect(isFollowupReminderAction(primary)).toBe(false);

    for (const ordered of [
      [nudge, primary],
      [primary, nudge],
    ]) {
      const merged = dedupeActions(ordered, undefined, { actionSourceMap });
      expect(merged).toHaveLength(1);
      expect(merged[0]?.id).toBe(primary.id);
      expect(merged[0]?.date).toBe("2026-12-09");
      expect(merged[0]?.deadline).toBe("2026-12-04");
      expect(merged[0]?.timePlace).toBe("17.15-19.00, Bevægelsesrummet");
      expect(merged[0]?.rsvpPhone).toBe("12345678");
    }
  });

  it("enriches missing timePlace, phone, URL, and extended deadlines without replacing primary.id", () => {
    const primary = julehyggePrimary({
      deadline: "2026-12-04",
      timePlace: null,
      rsvpPhone: null,
      url: null,
      smsRsvpHref: null,
    });
    const nudge = julehyggeReminder({
      deadline: "2026-12-06",
      timePlace: "17.15-19.00, Bevægelsesrummet",
      rsvpPhone: "87654321",
      url: "https://example.org/tilmeld",
      quote: "Venlig påmindelse: meld gerne tilbage inden 6/12 på linket.",
    });

    const merged = dedupeActions([nudge, primary], undefined, {
      actionSourceMap: {
        [primary.id]: "th:170775892",
        [nudge.id]: "th:170775892",
      },
    });
    expect(merged).toHaveLength(1);
    expect(merged[0]?.id).toBe(primary.id);
    expect(merged[0]?.deadline).toBe("2026-12-06");
    expect(merged[0]?.timePlace).toBe("17.15-19.00, Bevægelsesrummet");
    expect(merged[0]?.rsvpPhone).toBe("87654321");
    expect(merged[0]?.url).toBe("https://example.org/tilmeld");
    expect(merged[0]?.smsRsvpHref).toContain("sms:87654321?");
  });

  it("folds cross-post reminders via topic, sourceContextByKey, and unique same-day social match", () => {
    const primary = julehyggePrimary();
    const postNudge = julehyggeReminder({
      id: "post-nudge-1",
      title: "Påmindelse: Husk at give besked om julehygge onsdag",
      quote: "Påmindelse: Husk at give besked om julehygge onsdag i næste uge.",
    });
    const map1 = {
      [primary.id]: "th:170775892",
      [postNudge.id]: "post:999",
    };
    const res1 = dedupeActions([primary, postNudge], undefined, {
      actionSourceMap: map1,
    });
    expect(res1.map((a) => a.id)).toEqual([primary.id]);

    const genericContextNudge = julehyggeReminder({
      id: "post-nudge-ctx",
      title: "Venlig påmindelse",
      quote: "Vi har endnu ikke hørt svar fra alle.",
    });
    const res2 = dedupeActions([primary, genericContextNudge], undefined, {
      actionSourceMap: {
        [primary.id]: "th:170775892",
        [genericContextNudge.id]: "post:999",
      },
      sourceContextByKey: {
        "th:170775892": "Juletrivselsarrangement for 2.a",
        "post:999": "Julehygge onsdag - husk at svare",
      },
    });
    expect(res2.map((a) => a.id)).toEqual([primary.id]);

    const uniqueSocialNudge = julehyggeReminder({
      id: "post-nudge-unique",
      title: "Husk at give besked",
      quote: "Hører meget gerne fra jer snarest.",
    });
    const res3 = dedupeActions([primary, uniqueSocialNudge], undefined, {
      actionSourceMap: {
        [primary.id]: "th:170775892",
        [uniqueSocialNudge.id]: "post:888",
      },
    });
    expect(res3.map((a) => a.id)).toEqual([primary.id]);
  });

  it("preserves follow-ups containing substantive new info while folding repeated packing cues", () => {
    const primary = julehyggePrimary();
    const src = (id: string) => ({
      actionSourceMap: { [primary.id]: "th:1", [id]: "th:1" },
    });

    const repeatedGear = julehyggeReminder({
      id: "rep-gear",
      quote: "Meld gerne tilbage snarest. Husk stadig egen skål og ske.",
    });
    expect(analyzeFollowupDelta(repeatedGear, primary)).toEqual({
      hasSubstantiveNewInfo: false,
      reason: null,
    });
    expect(
      dedupeActions([primary, repeatedGear], undefined, src("rep-gear")),
    ).toHaveLength(1);

    const deltaCases: Array<[ExtractedAction, string]> = [
      [
        julehyggeReminder({
          id: "new-nissehue",
          quote: "Meld gerne tilbage snarest. Husk også nissehue.",
        }),
        "new_packing",
      ],
      [
        julehyggeReminder({
          id: "new-lommelygte",
          quote:
            "Meld gerne tilbage snarest. Bed alle medbringe en lommelygte.",
        }),
        "new_packing",
      ],
      [
        julehyggeReminder({
          id: "new-pakkeleg",
          quote: "Venlig påmindelse om svar. Husk pakkelegsgave.",
        }),
        "new_packing",
      ],
      [
        julehyggeReminder({
          id: "new-timeplace",
          timePlace: "kl. 17.30, Festsalen",
          quote:
            "Meld gerne tilbage snarest. Vi starter kl. 17.30 i festsalen i stedet.",
        }),
        "time_place_conflict",
      ],
      [
        mkAct({
          id: "cancelled",
          type: "aendring",
          title: "Julehygge er aflyst",
          quote: "Desværre er julehygge aflyst pga. sygdom.",
        }),
        "change",
      ],
      [
        julehyggeReminder({
          id: "new-payment",
          mobilePayBox: "1234AB",
          amountDkk: 35,
          quote:
            "Meld gerne tilbage snarest og betal 35 kr på MobilePay 1234AB.",
        }),
        "new_payment",
      ],
      [
        julehyggeReminder({
          id: "earlier-dl",
          deadline: "2026-12-02",
          quote: "Sidste frist for tilmelding er nu d. 2/12.",
        }),
        "tighter_deadline",
      ],
    ];

    for (const [candidate, expectedReason] of deltaCases) {
      if (candidate.type !== "aendring") {
        expect(
          analyzeFollowupDelta(candidate, primary).reason,
          candidate.id,
        ).toBe(expectedReason);
      }
      const res = dedupeActions(
        [primary, candidate],
        undefined,
        src(candidate.id),
      );
      expect(res, candidate.id).toHaveLength(2);
    }

    const sameTopicNewPacking = mkAct({
      id: "prose-julehygge-nissehue",
      source: "prose",
      type: "husk",
      title: "Julehygge: husk også nissehue",
      quote: "Husk også nissehue til julehygge onsdag.",
    });
    expect(
      dedupeActions([primary, sameTopicNewPacking], undefined, {
        actionSourceMap: {
          [primary.id]: "th:1",
          [sameTopicNewPacking.id]: "th:1",
        },
      }),
    ).toHaveLength(2);
  });

  it("never merges disjoint domains, timetable fallbacks, or passive classmate birthdays", () => {
    const meeting = mkAct({
      id: "mtg-1",
      type: "svarfrist",
      date: "2026-12-09",
      deadline: "2026-12-04",
      title: "Book tid til skole-hjem-samtale",
      quote: "Book tid til skole-hjem-samtale senest 4/12.",
    });
    const juleNudge = julehyggeReminder({
      id: "jule-nudge",
      quote: "Påmindelse om julehygge: meld gerne tilbage snarest.",
    });
    expect(
      dedupeActions([meeting, juleNudge], undefined, {
        actionSourceMap: { [meeting.id]: "post:1", [juleNudge.id]: "post:2" },
      }),
    ).toHaveLength(2);

    const timetableGear = mkAct({
      id: "tt-1",
      source: "timetable",
      type: "husk",
      date: "2026-12-09",
      title: "Husk idrætstøj (fra skema)",
    });
    const classmateBday = mkAct({
      id: "cal-bday",
      source: "calendar",
      type: "foedselsdag",
      date: "2026-12-09",
      title: "Klassekammerat Person 27 (6 år) har fødselsdag",
    });
    const rsvpNudge = julehyggeReminder({
      id: "lonely-nudge",
      title: "Husk at give besked",
      quote: "Vi mangler svar fra nogle familier.",
    });

    const kept = dedupeActions(
      [timetableGear, classmateBday, rsvpNudge],
      undefined,
      { actionSourceMap: { [rsvpNudge.id]: "post:3" } },
    );
    expect(kept).toHaveLength(3);
  });
});
