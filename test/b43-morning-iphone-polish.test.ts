import { describe, expect, it } from "vitest";
import {
  dedupeActions,
  type ExtractedAction,
  extractHeuristicActions,
  isLlmNoiseAction,
  isNoiseSegment,
  normalizeLlmOutput,
  triageMessageOrPost,
} from "../src/index.ts";

const POST = {
  today: "2026-11-30",
  publishedDateIso: "2026-11-30",
  child: "Alma",
  source: "post" as const,
};
const triage = (title: string, bodyText: string) =>
  triageMessageOrPost({ title, bodyText, ...POST });
const mk = (o: Partial<ExtractedAction>): ExtractedAction => ({
  id: o.id ?? "act-1",
  child: "Alma",
  source: "post",
  date: null,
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
  ...o,
});

describe("Build 43 morning iPhone parser polish", () => {
  it("1. wires isConversationalNoNewsIntro into isNoiseSegment without dropping actionable notices", () => {
    for (const seg of [
      "Denne uge og frem til jul, har vi ikke det store på programmet.",
      "Denne uge og frem til jul, har vi ikke det store på programmet, kun lidt julehygge i stuen.",
      "I denne uge har vi intet særligt på programmet.",
      "Alt kører planmæssigt i denne uge uden særlige ændringer.",
    ]) {
      expect(isNoiseSegment(seg)).toBe(true);
      expect(extractHeuristicActions(seg, POST)).toEqual([]);
    }
    expect(
      triage(
        "Jul i stuen",
        "Denne uge og frem til jul, har vi ikke det store på programmet, kun lidt julehygge.",
      ).actionable,
    ).toBe(false);

    for (const seg of [
      "Denne uge har vi ikke det store på programmet, men husk regntøj på fredag.",
      "Denne uge har vi ikke det store på programmet, men tilmelding til julefest er senest torsdag.",
      "I denne uge har vi ikke det store på programmet, men børnene skal have svømmetøj med på torsdag.",
    ]) {
      expect(isNoiseSegment(seg)).toBe(false);
      expect(extractHeuristicActions(seg, POST)).toHaveLength(1);
    }
  });

  it("2a. suppresses pure undated cozy anticipation openers while preserving dated/concrete ones", () => {
    const llm = {
      title: "Så er det snart tid til bedsteforældredag…",
      type: "husk",
      deadline: null,
    };
    for (const line of [
      "Så er det snart tid til bedsteforældredag, og vi glæder os til at se jer.",
      "Så er det snart tid til bedsteforældredag, og vi glæder os meget til en hyggelig formiddag.",
      "Så er det snart tid til juleklip!",
      "Nu nærmer julehyggen sig, og vi ser frem til at hygge med børnene.",
    ]) {
      expect(isNoiseSegment(line)).toBe(true);
      expect(extractHeuristicActions(line, POST)).toEqual([]);
      expect(isLlmNoiseAction({ ...llm, quote: line })).toBe(true);
      expect(triage("Bedsteforældredag", line).actionable).toBe(false);
    }
    const dated = extractHeuristicActions(
      "Så er det snart tid til bedsteforældredag fredag d. 11/12 kl. 9.00-11.00.",
      POST,
    );
    expect(dated.map((a) => `${a.date}|${a.timePlace}`)).toEqual([
      "2026-12-11|kl. 9.00-11.00",
    ]);
    expect(
      extractHeuristicActions(
        "Så er det snart tid til juleklip – husk saks og lim.",
        POST,
      ),
    ).toHaveLength(1);
  });

  it("2b. collapses duplicate undated invite prose into richer RSVP/dated cards while keeping distinct events", () => {
    const grandpaPost = [
      "Så er det snart tid til bedsteforældredag, og vi glæder os meget til at byde velkommen.",
      "Vi vil gerne invitere bedsteforældre forbi til kaffe og hygge i børnehaven.",
      "For at vi kan forberede os bedst muligt, vil vi sætte stor pris på, at I giver besked til stuen, hvis og hvor mange bedsteforældre der kommer på besøg hos jeres barn.",
    ].join("\n\n");
    const triaged = triage("Bedsteforældredag", grandpaPost);
    expect(triaged.actionable).toBe(true);
    expect(triaged.actions.map((a) => `${a.type}|${a.title}`)).toEqual([
      "svarfrist|Bedsteforældredag – giv besked til stuen",
    ]);

    const inv = mk({
      id: "inv-1",
      title: "Vi vil gerne invitere bedsteforældre forbi…",
      quote: "Vi vil gerne invitere bedsteforældre forbi til hygge på stuen.",
    });
    const rsvp = mk({
      id: "rsvp-1",
      type: "svarfrist",
      title: "Bedsteforældredag – giv besked til stuen",
      quote: "Giv besked til stuen, hvis I kommer.",
    });
    for (const pair of [
      [inv, rsvp],
      [rsvp, inv],
    ]) {
      expect(dedupeActions(pair).map((a) => `${a.type}|${a.title}`)).toEqual([
        "svarfrist|Bedsteforældredag – giv besked til stuen",
      ]);
    }
    expect(
      dedupeActions([inv, mk({ ...rsvp, id: "rsvp-2", child: "Emil" })]),
    ).toHaveLength(2);
    const twoEvents = extractHeuristicActions(
      "Onsdag d. 9/12: Forældrekaffe i børnehaven kl. 14.30-16.00.\n\nFredag d. 11/12: Luciaoptog i salen kl. 8.30.",
      POST,
    );
    expect(twoEvents.map((a) => a.date)).toEqual(["2026-12-09", "2026-12-11"]);
  });

  it("3. strips leading decorative emojis and boilerplate invitation openers from normalized titles", () => {
    const longCoffee = extractHeuristicActions(
      "🎄Vi vil gerne invitere til forældrekaffe onsdag d. 9. december fra kl. 14.30 til 16.00 i børnehaven.",
      POST,
    );
    expect(longCoffee).toHaveLength(1);
    expect(longCoffee[0]?.date).toBe("2026-12-09");
    expect(longCoffee[0]?.title).toMatch(/^Forældrekaffe.*…$/);
    expect(longCoffee[0]?.title).not.toMatch(/🎄|invitere/i);

    const cases: Array<[string, string]> = [
      [
        "🎄Vi vil gerne invitere forældre til julehygge onsdag d. 9. december.",
        "Julehygge onsdag d. 9. december",
      ],
      [
        "🎅Hermed invitation til forældrekaffe onsdag d. 9/12 kl. 15.00.",
        "Forældrekaffe onsdag d. 9/12 kl. 15.00",
      ],
      [
        "✨Vi vil gerne invitere til adventshygge onsdag d. 9. december.",
        "Adventshygge onsdag d. 9. december",
      ],
      [
        "Kære forældre. 📅Vi vil gerne invitere til forældrekaffe onsdag d. 9. december.",
        "Forældrekaffe onsdag d. 9. december",
      ],
    ];
    for (const [text, expected] of cases) {
      expect(
        extractHeuristicActions(text, POST).map((a) => `${a.date}|${a.title}`),
      ).toEqual([`2026-12-09|${expected}`]);
    }

    const llmRaw =
      '{"items":[{"date":"2026-12-09","type":"husk","title":"🎄Vi vil gerne invitere til forældrekaffe onsdag d. 9…","quote":"🎄Vi vil gerne invitere til forældrekaffe onsdag d. 9. december."}]}';
    expect(
      normalizeLlmOutput(llmRaw, POST).actions.map(
        (a) => `${a.date}|${a.title}`,
      ),
    ).toEqual(["2026-12-09|Forældrekaffe onsdag d. 9…"]);
  });
});
