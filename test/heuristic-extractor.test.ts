import { describe, expect, it } from "vitest";
import {
  dedupeActions,
  deriveTimetableGearFallbacks,
  extractHeuristicActions,
  isActionableCalendarEntry,
  isExternalFlyerGroups,
  isLlmNoiseAction,
  triageMessageOrPost,
  truncateActionTitle,
} from "../src/index.ts";

const TODAY = "2026-11-26";

describe("heuristic-extractor & silent inbox triage", () => {
  it("extracts ugebrev actions, inherits dates, cancels sports, and ignores routine homework", () => {
    const ugebrev = [
      "Generelt om ugen",
      "08:00 - 11:30 Dansk og matematik",
      "Emil (0. kl.): Juleklippedag fredag 27/11. Medbring guf og ekstra stol. Ingen idræt fredag.",
      "Læsebogen s. 118–120 og arbejdsbog side 14 hele ugen.",
      "Freja (2. kl.): Månedsopgave i matematik afleveres senest 3/12.",
      "Vi havde en dejlig tur i skoven i går og glæder os til næste uge.",
    ].join("\n\n");

    const actions = extractHeuristicActions(ugebrev, {
      today: TODAY,
      child: "Emil",
      source: "prose",
    });

    expect(actions.length).toBeGreaterThanOrEqual(3);
    const titles = actions.map((a) => a.title.toLowerCase()).join(" | ");
    expect(titles).toContain("juleklippedag");
    expect(titles).toContain("ingen idræt");
    expect(titles).toContain("månedsopgave");
    expect(titles).not.toContain("læsebogen");
    expect(titles).not.toContain("skoven");

    const deadlineItem = actions.find((a) => /månedsopgave/i.test(a.title));
    expect(deadlineItem?.deadline).toBe("2026-12-03");
    expect(deadlineItem?.type).toBe("svarfrist");

    const fallbacks = deriveTimetableGearFallbacks(
      [{ child: "Emil", date: "2026-11-27", subject: "Idræt" }],
      actions,
    );
    expect(fallbacks).toHaveLength(0);
  });

  it("extracts birthday flyer OCR into 1 card with SMS RSVP, date, deadline, and -4d lead", () => {
    const birthdayOcr = [
      "Invitation til min 6 års fødselsdag",
      "Kære EMIL",
      "d. 19. december kl. 10-12",
      "Skovvej 12",
      "Vi skal spise boller, lege og på skattejagt!",
      "SU. på 12345678 senest d. 10. december.",
      "Mange hilsner Maja",
    ].join("\n");

    const actions = extractHeuristicActions(birthdayOcr, {
      today: TODAY,
      child: "Emil",
      source: "photo",
    });

    expect(actions).toHaveLength(1);
    const bday = actions[0];
    expect(bday?.type).toBe("foedselsdag");
    expect(bday?.date).toBe("2026-12-19");
    expect(bday?.deadline).toBe("2026-12-10");
    expect(bday?.rsvpPhone).toBe("12345678");
    expect(bday?.timePlace).toContain("Skovvej 12");
    expect(bday?.prepLeadDays).toBe(4);
    expect(bday?.smsRsvpHref).toMatch(/^sms:12345678\?body=/);
  });

  it("splits multi-topic klassekasse + parent party flyer without MobilePay cross-leak", () => {
    const flyerOcr = [
      "Sæt kryds i kalenderen!",
      "Fredag d. 16.04.27",
      "Forældrerådet inviterer til forældrefest!",
      "",
      "Påmindelse om indbetaling til klassekassen:",
      "200,-",
      "overføres via MobilePay",
      "1234AB",
    ].join("\n");

    const actions = extractHeuristicActions(flyerOcr, {
      today: TODAY,
      child: "Freja",
      source: "photo",
    });

    expect(actions).toHaveLength(2);
    const party = actions.find((a) => a.type === "tur");
    const pay = actions.find((a) => a.type === "betaling");
    expect(party?.date).toBe("2027-04-16");
    expect(party?.mobilePayBox).toBeNull();
    expect(pay?.amountDkk).toBe(200);
    expect(pay?.mobilePayBox).toBe("1234AB");
  });

  it("triages silent inbox messages and detects lunch menus", () => {
    const noisy = triageMessageOrPost({
      title: "Hygge fra båldag",
      bodyText:
        "Tak for sidst til alle! Vi havde en dejlig formiddag i skoven.",
      today: TODAY,
    });
    expect(noisy.actionable).toBe(false);
    expect(noisy.takeaway).toBe("Ingen handling");
    expect(noisy.isMenu).toBe(false);

    const meeting = triageMessageOrPost({
      title: "Skole-hjem samtaler i 2. kl.",
      bodyText: "Husk at booke tid til skole-hjem samtale senest tirsdag 1/12.",
      today: TODAY,
      child: "Freja",
      source: "post",
    });
    expect(meeting.actionable).toBe(true);
    expect(meeting.actions[0]?.deadline).toBe("2026-12-01");
    expect(meeting.actions[0]?.type).toBe("svarfrist");

    const menu = triageMessageOrPost({
      title: "Menuplan uge 48",
      bodyText: "Mandag: Kylling. Tirsdag: Fiskefrikadeller. Onsdag: Pasta.",
      today: TODAY,
    });
    expect(menu.isMenu).toBe(true);
    expect(menu.actionable).toBe(false);
    expect(menu.takeaway).toBe("Madplan til orientering");
  });

  it("suppresses canteen unit prices, external charity flyers, blank OCR forms, conversational birthdays, and V2 cozy prose", () => {
    const canteenMenuOrder = [
      "Appelsinjuice 8 kr. stk.",
      "Marmelade 3 kr. pr pers.",
      "Frugt 4 kr. pr. stk. (clementin)",
      "Pebernødder 400g 20 kr. pr. ps",
      "SIDSTE FRIST FOR BESTILLING ER FREDAG D. 11.12.26 KL 12.00.",
    ].join("\n");
    const menuActions = extractHeuristicActions(canteenMenuOrder, {
      today: TODAY,
      source: "post",
    });
    expect(menuActions).toHaveLength(1);
    expect(menuActions[0]?.deadline).toBe("2026-12-11");

    expect(
      extractHeuristicActions(
        "Ønsker du at søge julehjælp, skal du udfylde det vedhæftede ansøgningsskema og aflevere det senest tirsdag d. 1. december kl. 15.00.",
        { today: TODAY, source: "post" },
      ),
    ).toHaveLength(0);

    expect(
      extractHeuristicActions(
        "Ansøgning om Julehjælp\nNavn: Adresse: Telefon: E-mail: Civilstatus:",
        { today: TODAY, source: "photo" },
      ),
    ).toHaveLength(0);

    expect(
      extractHeuristicActions(
        "Det er jeg rigtig ked af at høre - sådan skal man selvfølgelig ikke have det, når man fejrer fødselsdag.",
        { today: TODAY, source: "prose" },
      ),
    ).toHaveLength(0);

    expect(
      extractHeuristicActions(
        "Fredag glæder vi os til at se bedsteforældrene til juleklippedag.",
        { today: TODAY, source: "prose" },
      ),
    ).toHaveLength(0);

    expect(isExternalFlyerGroups(["Information udefra"])).toBe(true);
    expect(isExternalFlyerGroups(["2.B", "Information udefra"])).toBe(false);
  });

  it("enforces action-only filtering on VIA visits, holidays, madpakke chat, past recaps, contrast clauses, and stale weeks", () => {
    expect(isActionableCalendarEntry("Besøg af studerende fra VIA.")).toBe(
      false,
    );
    expect(isActionableCalendarEntry("Ferie/fri")).toBe(false);
    expect(isActionableCalendarEntry("Juleferie")).toBe(false);
    expect(isActionableCalendarEntry("Sidste skoledag 9. årgang")).toBe(false);
    expect(
      isActionableCalendarEntry("Skolernes skakdag - foregår i skoletiden"),
    ).toBe(false);
    expect(isActionableCalendarEntry("Skole-hjem-samtaler")).toBe(false);
    expect(isActionableCalendarEntry("Besøg i Bøgeskov kirke.")).toBe(true);
    expect(
      isActionableCalendarEntry("Erstatningsfridag fællesskabsdagen"),
    ).toBe(true);
    expect(
      isActionableCalendarEntry("Bedsteforældre juleklippedag i 0.A"),
    ).toBe(true);
    expect(isActionableCalendarEntry("Forældrehygge i Klubhuset")).toBe(true);

    const chatAndPast = [
      "I dag har han spist et æble og nachos, og han siger, at han ikke kan lide resten af sin madpakke.",
      "Der blev købt lidt lækkert i en af boderne og hygget inden vi besøgte nisseloftet.",
      "Vi takker 0.A for en dejlig tur i den gamle by.",
      "Vi har afholdt de første skole-hjem-samtaler.",
      "Onsdag i næste uge får vi besøg af Trio Eksempel som spiller koncert for os.",
      "Den må gerne afleveres før/så snart man har lavet den.",
    ].join("\n\n");
    expect(
      extractHeuristicActions(chatAndPast, {
        today: TODAY,
        child: "Emil",
        source: "prose",
      }),
    ).toHaveLength(0);

    const splitAndMerged = [
      "Bibliotek torsdag men ingen idræt fredag grundet klippedagen.",
      "De har fået udleveret den nye månedsopgave.\nDeadline er torsdag 3/12.",
    ].join("\n\n");
    const realItems = extractHeuristicActions(splitAndMerged, {
      today: TODAY,
      child: "Freja",
      source: "prose",
    });
    expect(realItems).toHaveLength(2);
    const noGym = realItems.find((a) => a.type === "aendring");
    const monthlyTask = realItems.find((a) => a.type === "svarfrist");
    expect(noGym?.date).toBe("2026-11-27");
    expect(monthlyTask?.deadline).toBe("2026-12-03");

    expect(
      extractHeuristicActions("Fredag er der juleklippedag.", {
        today: TODAY,
        child: "Emil",
        source: "prose",
        publishedDateIso: "2026-11-21",
      }),
    ).toHaveLength(0);
  });

  it("enriches ALL-CAPS generic order deadlines with subjectHint and deduplicates cross-week deadlines", () => {
    const orderActions = extractHeuristicActions(
      "SIDSTE FRIST FOR BESTILLING ER FREDAG D. 11.12.26 KL 12.00",
      {
        today: TODAY,
        child: "Emil & Freja",
        source: "post",
        subjectHint: "Bestille morgenmad til sidste skoledag inden juleferien",
        publishedDateIso: "2026-11-19",
      },
    );
    expect(orderActions).toHaveLength(1);
    expect(orderActions[0]?.title.toLowerCase()).toContain("morgenmad");
    expect(orderActions[0]?.title).not.toBe(
      orderActions[0]?.title.toUpperCase(),
    );
    expect(orderActions[0]?.deadline).toBe("2026-12-11");

    const w48 = extractHeuristicActions(
      "De har fået udleveret den nye månedsopgave.\nDeadline er torsdag 3/12.",
      { today: TODAY, child: "Emil", source: "prose" },
    );
    const w49 = extractHeuristicActions(
      "2026-12-03 · Ugeplan\nDeadline for aflevering af månedsopgaven i matematik.",
      { today: TODAY, child: "Emil", source: "prose" },
    );
    const merged = dedupeActions([...w48, ...w49]);
    expect(merged).toHaveLength(1);
    expect(merged[0]?.deadline).toBe("2026-12-03");
    expect(merged[0]?.date).toBeNull();
    expect(merged[0]?.title).toBe(
      "Deadline for aflevering af månedsopgaven i matematik",
    );
  });

  it("handles v0.2.9 real-world extraction upgrades, clean title truncation, and LLM noise guards", () => {
    const jarText =
      "På onsdag skal vi igen have julekrea.\nDet er derfor vigtigt at alle inden onsdag har medbragt et rengjort konserves glas.";
    expect(
      extractHeuristicActions(jarText, {
        today: TODAY,
        child: "Emil",
        source: "prose",
        weekStartIso: "2026-11-23",
      }),
    ).toHaveLength(0);
    const jarActions = extractHeuristicActions(jarText, {
      today: "2026-11-23",
      child: "Emil",
      source: "prose",
      weekStartIso: "2026-11-23",
    });
    expect(jarActions).toHaveLength(1);
    expect(jarActions[0]?.deadline).toBe("2026-11-25");
    expect(jarActions[0]?.title.toLowerCase()).toContain("konserves glas");

    const cookieActions = extractHeuristicActions(
      "HUSK. salatbaren er lukket fredag d. 27/11, pga. møde Tider for afhentningen af småkager: Mandag d. 30/11 fra kl. 6:30 - 14:00.",
      {
        today: TODAY,
        child: "Emil & Freja",
        source: "post",
        publishedDateIso: "2026-11-20",
      },
    );
    expect(cookieActions.some((a) => a.date === "2026-11-27")).toBe(true);
    expect(
      cookieActions.some(
        (a) => a.date === "2026-11-30" && /afhentning|småkager/i.test(a.title),
      ),
    ).toBe(true);

    expect(
      extractHeuristicActions(
        "Aflysning af fakkeltur i SFO'en\nPå grund af regnvejr har vi valgt at aflyse dagens fakkeltur i SFO'en.",
        {
          today: TODAY,
          child: "Emil",
          source: "post",
          publishedDateIso: "2026-11-18",
        },
      ),
    ).toHaveLength(0);

    const libraryActions = extractHeuristicActions(
      "Husk at billedkunst og dansk fortsat er byttet rundt tirsdag og torsdag, og at eleverne derfor skal huske deres biblioteksbøger torsdag!",
      {
        today: TODAY,
        child: "Freja",
        source: "prose",
        weekStartIso: "2026-11-23",
      },
    );
    expect(libraryActions).toHaveLength(1);
    expect(libraryActions[0]?.date).toBe("2026-11-26");

    const eventTriage = triageMessageOrPost({
      title: "Juletrivselsarrangement",
      bodyText:
        "Hej med jer I dag får jeres børn en invitation med hjem til trivselsarrangement 9. december.",
      today: TODAY,
      child: "Freja",
      source: "prose",
      publishedDateIso: "2026-11-12",
    });
    expect(eventTriage.actionable).toBe(true);
    expect(eventTriage.actions[0]?.date).toBe("2026-12-09");

    const t1 = truncateActionTitle(
      "Forældrehygge i hallen - mere info følger fra klasserådet",
      54,
    );
    expect(t1.endsWith("…")).toBe(true);
    expect(t1).not.toMatch(/\bfra…$/);
    const t2 = truncateActionTitle(
      "Emne besøg af forældre. Flere hold mellem Kl.16.00-17.00.",
      52,
    );
    expect(t2).not.toMatch(/Kl\.16\.00-…$/);

    expect(
      isLlmNoiseAction({
        title: "Dansk læsning s. 118-120",
        quote: "Læsebogen: s. 118-120 læses hjemmefra.",
        type: "husk",
        deadline: null,
      }),
    ).toBe(true);
    expect(
      isLlmNoiseAction({
        title: "Besøg af studerende fra VIA",
        quote: "D. 09.12. Besøg af studerende fra VIA.",
        type: "husk",
        deadline: null,
      }),
    ).toBe(true);
    expect(
      isLlmNoiseAction({
        title: "Månedsopgave matematik",
        quote: "Deadline er torsdag 3/12.",
        type: "svarfrist",
        deadline: "2026-12-03",
      }),
    ).toBe(false);
  });
});
