import { describe, expect, it } from "vitest";
import {
  ACTION_CUE_RE,
  classifyItemType,
  collectSkemaTextSignals,
  deriveTimetableGearFallbacks,
  extractHeuristicActions,
  isActionableCalendarEntry,
  isLlmNoiseAction,
  isNoiseSegment,
  isStandingPolicyRule,
  type UgeplanSignalSink,
} from "../src/index.ts";
import { hasCompoundTurExcursion } from "../src/standing-rule-guard.ts";

const TODAY = "2026-11-30";
const WEEK = "2026-11-30";

describe("prose Fredagsbreve, SFO standing-rule shield & compound -tur words", () => {
  it("suppresses undated evergreen school/SFO standing policies across heuristics and LLM noise filter", () => {
    const standingPolicies = [
      "Der skal altid ligge skiftetøj og indesko i garderoben, så barnet kan skifte ved uheld.",
      "Børnene skal medbringe 10-mad, frokost og drikkedunk hver dag, gerne i skoletasken.",
      "Husk at registrere komme/gå-tider og legeaftaler i Aula på forhånd.",
      "Idrætstøj opbevares i pose på knagen og tages med hjem før ferier til vask.",
      "Slik og sodavand er ikke tilladt til hverdag i indskolingen og SFO'en.",
      "Husk at skrive tydeligt navn i alt tøj, fodtøj, madkasse og drikkedunk.",
      "Husk indendørsfodtøj eller hjemmesko i vinterhalvåret.",
      "Børnene skal møde på SFO'en senest kl. 9.30 på skolefridage og i ferier, medmindre andet er aftalt.",
      "Alle elever skal medbringe en opladet computer samt høretelefoner hver dag.",
      "Høretelefoner må ikke medbringes i skoletiden. Dette er generelle retningslinjer for alle hverdage.",
      "I den skal man altid have regntøj, gummistøvler og ekstra skiftetøj, da vi er ude hver dag.",
      "Ved ture ud af huset vil I altid blive informeret i god tid via opslag i Aula.",
      "Deadline er altid en måned før hver ferie begynder.",
      "Nødder er forbudt i klassen dagligt af hensyn til allergi.",
      "Badning er obligatorisk efter idræt i indskolingen. Husk et håndklæde i idrætstasken.",
    ];

    for (const rule of standingPolicies) {
      expect(isStandingPolicyRule(rule)).toBe(true);
      expect(
        extractHeuristicActions(rule, {
          today: TODAY,
          weekStartIso: WEEK,
          source: "prose",
          child: "Freja",
        }),
      ).toHaveLength(0);
      expect(
        isLlmNoiseAction({
          title: "Stående regel",
          quote: rule,
          type: "husk",
          deadline: null,
        }),
      ).toBe(true);
    }

    const mixed = [
      "Nyhedsbrev for 2. klasse",
      "",
      "Det er naturligvis ikke tilladt at medbringe slik, chips eller sodavand til hverdag, og alle elever skal medbringe opladet computer og høretelefoner hver dag.",
      "",
      "Tirsdag d. 1/12 går vi på biblioteket om formiddagen — husk lånekort og bogpose.",
    ].join("\n");
    const mixedOut = extractHeuristicActions(mixed, {
      today: TODAY,
      weekStartIso: WEEK,
      source: "prose",
      child: "Villads",
    });
    expect(mixedOut).toHaveLength(1);
    expect(mixedOut[0]?.date).toBe("2026-12-01");
    expect(mixedOut[0]?.quote).toContain("biblioteket");
  });

  it("never suppresses standing-like phrasing anchored to an explicit date, single weekday, or payment/RSVP", () => {
    const anchored = [
      {
        text: "Tøm garderoben og skiftetøjskassen helt senest fredag d. 18/12 inden juleferien.",
        deadline: "2026-12-18",
      },
      {
        text: "Feriepasning i jule-SFO skal meldes ind senest fredag d. 4/12 i Aula Komme/Gå.",
        deadline: "2026-12-04",
      },
      {
        text: "På fredag skal alle have indesko med i garderoben til rengøringsdagen.",
        date: "2026-12-04",
      },
      {
        text: "Husk betaling af 40 kr. på MobilePay 4512AB for julehygge i SFO.",
      },
      {
        text: "Ring eller skriv til os på 21456789 hvis der er spørgsmål til garderoben.",
      },
    ];

    for (const item of anchored) {
      expect(isStandingPolicyRule(item.text)).toBe(false);
      expect(isNoiseSegment(item.text)).toBe(false);
      const out = extractHeuristicActions(item.text, {
        today: TODAY,
        weekStartIso: WEEK,
        source: "post",
        child: "Oskar",
      });
      expect(out.length).toBeGreaterThanOrEqual(1);
      if (item.deadline) expect(out[0]?.deadline).toBe(item.deadline);
      if (item.date) expect(out[0]?.date).toBe(item.date);
    }
  });

  it("handles early dismissal, pedagogical/closure days, camp return & closing events", () => {
    const earlyCases = [
      "Bemærk venligst at hele 0.-3. klasse har tidligt fri fredag d. 4/12 kl. 12.30 pga. personalemøde.",
      "Eleverne får fri kl. 12.00 torsdag d. 3/12.",
      "Skoledagen slutter allerede kl. 11.45 på fredag d. 4/12.",
      "Pædagogisk dag: Skole og SFO lukker tidligt kl. 12.00 fredag d. 11/12.",
      "Skolefri fredag d. 18/12 for alle klasser.",
      "Lukkedag i SFO fredag d. 18/12.",
    ];
    for (const text of earlyCases) {
      expect(ACTION_CUE_RE.test(text)).toBe(true);
      expect(classifyItemType(text)).toBe("aendring");
      expect(isActionableCalendarEntry(text)).toBe(true);
      const out = extractHeuristicActions(text, {
        today: TODAY,
        weekStartIso: WEEK,
        source: "prose",
        child: "Villads",
      });
      expect(out).toHaveLength(1);
      expect(out[0]?.type).toBe("aendring");
    }

    const campReturn = [
      "Praktisk ved hjemkomst fra lejrtur",
      "",
      "Forventet hjemkomst er fredag d. 11/12 kl. 12.15 ved hallen — herefter har eleverne fri resten af dagen. Forældre bedes parkere ved boldbanen.",
    ].join("\n");
    const campOut = extractHeuristicActions(campReturn, {
      today: TODAY,
      weekStartIso: WEEK,
      source: "prose",
      child: "Oskar",
    });
    expect(campOut).toHaveLength(1);
    expect(campOut[0]?.date).toBe("2026-12-11");
    expect(campOut[0]?.timePlace).toContain("12.15");

    const busReturn = extractHeuristicActions(
      "Bussen er tilbage på skolen kl. 15.15 fredag d. 11/12.",
      { today: TODAY, source: "post", child: "Oskar" },
    );
    expect(busReturn).toHaveLength(1);
    expect(busReturn[0]?.type).toBe("tur");
    expect(busReturn[0]?.date).toBe("2026-12-11");
    expect(busReturn[0]?.timePlace).toContain("15.15");

    const easyIq = [
      "Generelt om ugen",
      "Ugens fokus i 2A er julefortællinger og geometri.",
      "",
      "2026-12-01 · Dansk",
      "Forløb: Nordiske historier — læs s. 16-19 i læsebogen.",
      "",
      "Vigtig information:",
      "Torsdag d. 3/12 skal alle medbringe penalhus, saks og limstift til klippeværksted.",
      "",
      "Til kalenderen:",
      "4/12: Juleafslutning i kirken kl. 10.00",
      "8/12: Teatertur med bussen kl. 8.45",
    ].join("\n");
    const easyOut = extractHeuristicActions(easyIq, {
      today: TODAY,
      weekStartIso: WEEK,
      source: "prose",
      child: "Freja",
    });
    expect(easyOut).toHaveLength(3);
    expect(easyOut.map((a) => a.date).sort()).toEqual([
      "2026-12-03",
      "2026-12-04",
      "2026-12-08",
    ]);
    const easyBlob = easyOut.map((a) => `${a.title} ${a.quote}`).join(" ");
    expect(easyBlob).not.toContain("Nordiske historier");
    expect(easyBlob).not.toContain("Ugens fokus");
    expect(easyBlob).not.toContain("læsebogen");
  });

  it("matches compound -tur words without false friends and suppresses PE gear in ugeplan signals", () => {
    const compounds = [
      "cykeltur",
      "teatertur",
      "skovtur",
      "svømmetur",
      "bustur",
      "togtur",
      "gåtur",
      "løbetur",
      "biotur",
      "biograftur",
      "zootur",
      "museumstur",
      "bondegårdstur",
      "strandtur",
      "skøjteløbstur",
      "skøjtetur",
      "skitur",
      "kælketur",
      "kanotur",
      "lejrtur",
      "klassetur",
      "udflugtstur",
      "hyggetur",
      "bytur",
      "heldagstur",
      "dagstur",
    ];
    for (const word of compounds) {
      expect(hasCompoundTurExcursion(`På onsdag tager vi på ${word}.`)).toBe(
        true,
      );
      expect(ACTION_CUE_RE.test(word)).toBe(true);
      expect(isActionableCalendarEntry(`${word} kl. 9.00`)).toBe(true);
      expect(classifyItemType(`Onsdag skal klassen på ${word}`)).toBe("tur");
    }

    const falseFriends = [
      "kultur",
      "kulturuge",
      "natur",
      "naturfag",
      "temperatur",
      "struktur",
      "litteratur",
      "retur",
      "signatur",
    ];
    for (const word of falseFriends) {
      expect(hasCompoundTurExcursion(word)).toBe(false);
      expect(classifyItemType(`Arbejde med ${word} i timen`)).not.toBe("tur");
    }

    const bikeTrip = extractHeuristicActions(
      "Ugebrev 3. klasse\n\nI mandags besøgte vi kirken og hørte julehistorier.\n\nOnsdag d. 2/12 skal 3. klasse på cykeltur ud i det blå. Alle skal medbringe cykel, cykelhjelm, turtaske og en ekstra madpakke.",
      { today: TODAY, weekStartIso: WEEK, source: "prose", child: "Ida" },
    );
    expect(bikeTrip).toHaveLength(1);
    expect(bikeTrip[0]?.type).toBe("tur");
    expect(bikeTrip[0]?.date).toBe("2026-12-02");
    expect(bikeTrip[0]?.quote).toContain("cykelhjelm");

    const sink: UgeplanSignalSink = {
      themeWeeks: [],
      offDates: [],
      excursionDates: [],
      cancelledRules: [],
    };
    collectSkemaTextSignals(
      {
        text: "Onsdag d. 2/12: Cykeltur til skoven hele formiddagen.",
        child: "Ida",
        anchorToday: TODAY,
        weekStartIso: WEEK,
        baseIsoWeek: "2026-W49",
        allowNextShift: true,
      },
      sink,
    );
    expect(sink.excursionDates).toEqual([{ child: "Ida", date: "2026-12-02" }]);
    const peGear = deriveTimetableGearFallbacks(
      [{ child: "Ida", date: "2026-12-02", subject: "Idræt" }],
      [],
      sink,
    );
    expect(peGear).toHaveLength(0);

    expect(isNoiseSegment("Billeder fra skovturen")).toBe(true);
    expect(isNoiseSegment("Klassetur udgår")).toBe(true);
    expect(classifyItemType("Fredag d. 4/12: Klassetur udgår")).toBe(
      "aendring",
    );
  });
});
