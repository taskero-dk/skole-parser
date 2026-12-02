import { describe, expect, it } from "vitest";
import {
  classifyAudienceStream,
  type ExtractedAction,
  getActionPriorityRank,
  resolveActionCompletionKind,
} from "../src/index.ts";

function makeAction(
  overrides: Partial<ExtractedAction> & { title: string },
): ExtractedAction {
  return {
    id: overrides.id ?? "act-1",
    child: "Alma",
    source: "prose",
    date: "2026-12-03",
    deadline: null,
    type: "husk",
    timePlace: null,
    rsvpPhone: null,
    mobilePayBox: null,
    amountDkk: null,
    url: null,
    quote: overrides.title,
    prepLeadDays: 1,
    smsRsvpHref: null,
    ...overrides,
  };
}

describe("resolveActionCompletionKind ('pakket' | 'udfoert' | 'set')", () => {
  it("classifies physical bag/wear items and timetable gear as 'pakket'", () => {
    const bagItems: ExtractedAction[] = [
      makeAction({
        source: "timetable",
        type: "husk",
        title: "Husk idrætstøj (fra skema)",
        quote:
          "Skoleskemaet viser idræt — tilføjet automatisk som sikkerhedsnet.",
      }),
      makeAction({
        type: "husk",
        title: "Husk frugt og drikkedunk",
      }),
      makeAction({
        type: "husk",
        title: "Ekstra skiftetøj og hjemmesko til SFO",
      }),
      makeAction({
        type: "husk",
        title: "Gymnastiksko og indesko i posen",
      }),
      makeAction({
        type: "husk",
        title: "Sutsko og støvler til legepladsen",
      }),
      makeAction({
        type: "husk",
        title: "Hue, vanter og handsker",
      }),
      makeAction({
        type: "husk",
        title: "Solcreme, solhat og kasket",
      }),
      makeAction({
        type: "husk",
        title: "Tag cykel eller løbehjul med",
      }),
      makeAction({
        type: "husk",
        title: "Lommepenge eller penge til julebod",
      }),
      makeAction({
        type: "husk",
        title: "Sangbog, mappe og kontaktbog",
      }),
      makeAction({
        type: "husk",
        title: "Seddel med underskrift i tasken",
      }),
      makeAction({
        type: "husk",
        title: "Legetøj og bamse til sovedag",
      }),
      makeAction({
        type: "husk",
        title: "Nissehue og udklædning til fastelavn",
      }),
      makeAction({
        type: "husk",
        title: "Et rengjort glas til billedkunst",
      }),
      makeAction({
        type: "husk",
        title: "Kage og boller til klassens time",
      }),
      makeAction({
        type: "tur",
        title: "Skovtur til Dyrehaven med madpakke",
      }),
      makeAction({
        type: "svarfrist",
        title: "Inden onsdag har medbragt et rengjort konserves glas",
        quote:
          "Det er derfor vigtigt at alle inden onsdag har medbragt et rengjort konserves glas.",
      }),
      makeAction({
        type: "svarfrist",
        title: "Aflever seddel med underskrift senest fredag",
      }),
    ];

    for (const item of bagItems) {
      expect(
        resolveActionCompletionKind(item),
        `Expected 'pakket' for "${item.title}"`,
      ).toBe("pakket");
    }
  });

  it("classifies parent admin, RSVP, payment, birthday, and homework as 'udfoert'", () => {
    const taskItems: ExtractedAction[] = [
      makeAction({
        type: "betaling",
        title: "Klassekasse",
        mobilePayBox: "1234AB",
        amountDkk: 150,
      }),
      makeAction({
        type: "foedselsdag",
        title: "7 års fødselsdag – Emil",
      }),
      makeAction({
        type: "husk",
        title: "Giv besked om deltagelse",
        rsvpPhone: "12345678",
      }),
      makeAction({
        type: "husk",
        title: "Indbetaling til tur",
        mobilePayBox: "9876XY",
      }),
      makeAction({
        type: "husk",
        title: "Bidrag til gave 50 kr.",
        amountDkk: 50,
      }),
      makeAction({
        type: "svarfrist",
        title: "Book skole-hjem samtale",
        deadline: "2026-12-04",
      }),
      makeAction({
        type: "svarfrist",
        title: "Ferie-registrering til juleferien",
        deadline: "2026-12-05",
      }),
      makeAction({
        type: "svarfrist",
        title: "Tilmelding til julefest – husk nissehue",
        deadline: "2026-12-05",
      }),
      makeAction({
        type: "husk",
        title: "Forældremøde i 0.A",
      }),
      makeAction({
        type: "svarfrist",
        title: "Deadline for aflevering af månedsopgaven i matematik",
        quote: "Deadline for aflevering af månedsopgaven i matematik.",
      }),
      makeAction({
        type: "husk",
        title: "Læsebogen s. 118–120",
        quote: "Læsebogen s. 118–120 hele ugen.",
      }),
    ];

    for (const item of taskItems) {
      expect(
        resolveActionCompletionKind(item),
        `Expected 'udfoert' for "${item.title}"`,
      ).toBe("udfoert");
    }
  });

  it("classifies informational awareness posts ('might need to know') as 'set'", () => {
    const infoItems: ExtractedAction[] = [
      makeAction({
        type: "aendring",
        title: "Mødetid flyttet til kl. 09:00",
      }),
      makeAction({
        type: "aendring",
        title: "Ingen idræt fredag (skemaændring)",
        quote: "Ingen idræt fredag grundet juleklippedagen.",
      }),
      makeAction({
        type: "aendring",
        title: "Idrætstøj skal ikke medbringes",
        quote: "Idrætstøj skal ikke medbringes på fredag.",
      }),
      makeAction({
        type: "husk",
        title: "Ingen idræt i morgen",
        quote: "Der er ingen idræt i morgen.",
      }),
      makeAction({
        type: "husk",
        title: "Madpakke skal ikke medbringes",
        quote: "I skal ikke have madpakke med på fredag.",
      }),
      makeAction({
        type: "husk",
        title: "Gå-selv kl. 14:45",
        quote: "Alma må gå selv kl. 14:45.",
      }),
      makeAction({
        type: "tur",
        title: "Bio 10:00-13:00",
        quote: "Klassen skal i biografen kl. 10:00-13:00.",
      }),
      makeAction({
        type: "tur",
        title: "Besøg på museum",
        quote: "Vi besøger museet torsdag formiddag.",
      }),
      makeAction({
        type: "husk",
        title: "Fotograf på skolen",
        quote: "Skolefotograf kommer torsdag.",
      }),
      makeAction({
        type: "husk",
        title: "Juleklip i klassen",
        quote: "Vi har juleklip fredag formiddag.",
      }),
      makeAction({
        type: "husk",
        title: "Morgensang i hallen",
        quote: "Fælles morgensang kl. 08:15.",
      }),
      makeAction({
        type: "husk",
        title: "Tidlig fri kl. 12:00",
        quote: "Børnene får tidlig fri kl. 12:00 på fredag.",
      }),
    ];

    for (const item of infoItems) {
      expect(
        resolveActionCompletionKind(item),
        `Expected 'set' for "${item.title}"`,
      ).toBe("set");
    }
  });

  it("keeps classifyAudienceStream and getActionPriorityRank backwards compatible", () => {
    const goSelf = makeAction({
      type: "husk",
      title: "Gå-selv kl. 14:45",
      quote: "Freja må gå selv kl. 14:45.",
    });
    const hw = makeAction({
      type: "svarfrist",
      title: "Deadline for aflevering af månedsopgaven i matematik",
      quote: "Deadline for aflevering af månedsopgaven i matematik.",
    });
    expect(classifyAudienceStream(goSelf)).toBe("kid_packing");
    expect(classifyAudienceStream(hw)).toBe("kid_packing");
    expect(getActionPriorityRank(goSelf)).toBe(2);
    expect(getActionPriorityRank(hw)).toBe(5);
    expect(resolveActionCompletionKind(goSelf)).toBe("set");
    expect(resolveActionCompletionKind(hw)).toBe("udfoert");
  });
});
