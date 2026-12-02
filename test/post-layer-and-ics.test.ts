import { describe, expect, it } from "vitest";
import {
  buildImageExtractionPrompt,
  buildTextExtractionPrompt,
  buildTomorrowSummary,
  calendarEntryToAction,
  dedupeActions,
  generateIcs,
  normalizeLlmOutput,
  parseLlmResponse,
} from "../src/index.ts";

const TODAY = "2026-11-26";

describe("post-layer, recovery, and ics", () => {
  it("Fixture 1: recovers unescaped-newline OCR JSON, SU phone, SMS link, and merges birthday + svarfrist", () => {
    const rawBirthday = `{
  "ocr_text": "Invitation til min 6 års fødselsdag
Kære EMIL
d. 19. december kl. 10-12
Skovvej 12
Vi skal spise boller, lege og på skattejagt!
SU. på 12345678
senest d. 10. december.
Mange hilsner Maja",
  "items": [
    {
      "date_text": "19. december",
      "date": "2026-12-19",
      "deadline": null,
      "type": "foedselsdag",
      "title": "6 års fødselsdag – Maja inviterer!",
      "time_place": "kl. 10-12, Skovvej 12",
      "payment_or_rsvp": null,
      "quote": "Vi skal spise boller, lege og på skattejagt!"
    },
    {
      "date_text": "10. december",
      "date": null,
      "deadline": "2026-12-10",
      "type": "svarfrist",
      "title": "Svarfrist til Majas fødselsdag",
      "time_place": null,
      "payment_or_rsvp": null,
      "quote": "senest d. 10. december."
    }
  ]
}`;

    const out = normalizeLlmOutput(rawBirthday, {
      today: TODAY,
      child: "Emil",
      source: "photo",
    });

    expect(out.parseError).toBeUndefined();
    expect(out.ocrText).toContain("SU. på 12345678");
    expect(out.actions).toHaveLength(1);

    const card = out.actions[0];
    expect(card?.type).toBe("foedselsdag");
    expect(card?.date).toBe("2026-12-19");
    expect(card?.deadline).toBe("2026-12-10");
    expect(card?.prepLeadDays).toBe(4);
    expect(card?.timePlace).toBe("kl. 10-12, Skovvej 12");
    expect(card?.rsvpPhone).toBe("12345678");
    expect(card?.smsRsvpHref).toMatch(/^sms:12345678\?body=/);
    expect(decodeURIComponent(card?.smsRsvpHref ?? "")).toContain("19/12");
  });

  it("Fixture 2: keeps multi-topic klassekasse + parent-party flyer as 2 distinct cards without cross-leak", () => {
    const rawFlyer = `{
  "ocr_text": "Sæt kryds i kalenderen!
Fredag d. 16.04.27
Forældrerådet inviterer til forældrefest!

Påmindelse om indbetaling til klassekassen:
200,-
overføres via MobilePay
1234AB",
  "items": [
    {
      "date_text": "Fredag d. 16.04.27",
      "date": "2027-04-16",
      "deadline": null,
      "type": "tur",
      "title": "Forældrefest",
      "time_place": null,
      "payment_or_rsvp": null,
      "quote": "Forældrerådet inviterer til forældrefest!"
    },
    {
      "date_text": "Ikke angivet",
      "date": null,
      "deadline": null,
      "type": "betaling",
      "title": "Indbetaling til klassekassen",
      "time_place": null,
      "payment_or_rsvp": "200,- MobilePay 1234AB",
      "quote": "Påmindelse om indbetaling til klassekassen:"
    }
  ]
}`;

    const out = normalizeLlmOutput(rawFlyer, {
      today: TODAY,
      child: "Freja",
      source: "photo",
    });

    expect(out.parseError).toBeUndefined();
    expect(out.actions).toHaveLength(2);

    const party = out.actions[0];
    const pay = out.actions[1];
    expect(party?.date).toBe("2027-04-16");
    expect(party?.type).toBe("tur");
    expect(party?.mobilePayBox).toBeNull();
    expect(party?.amountDkk).toBeNull();

    expect(pay?.date).toBeNull();
    expect(pay?.type).toBe("betaling");
    expect(pay?.amountDkk).toBe(200);
    expect(pay?.mobilePayBox).toBe("1234AB");
    expect(pay?.prepLeadDays).toBe(2);
  });

  it("Fixture 3: fixes string 'null', 1/12->2027-01-01 drift, misclassified types, and extracts bare .dk URLs", () => {
    const rawOpslag = JSON.stringify({
      items: [
        {
          date_text: "fredag d. 27. november",
          date: "2026-11-27",
          deadline: "2026-11-27",
          type: "betaling",
          title: "Tilmelding til julefest",
          time_place: "null",
          rsvp_or_pay: "null",
          quote:
            "Sidste frist for tilmelding til julefesten på sedlen eller stuetelefon.",
        },
        {
          date_text: "6. januar",
          date: "2027-01-06",
          deadline: "2027-01-06",
          type: "aendring",
          title: "Skoleindskrivning lukker",
          time_place: "null",
          rsvp_or_pay: "kommune.dk/indskrivning",
          quote: "Skriv barnet ind senest den 6. januar.",
        },
        {
          date_text: "fredag d. 27/11",
          date: "2026-11-27",
          deadline: "null",
          type: "husk",
          title: "Salatbar er lukket fredag",
          time_place: "null",
          rsvp_or_pay: "null",
          quote: "HUSK salatbaren er lukket fredag d. 27/11 pga. møde.",
        },
        {
          date_text: "Tirsdag d. 1/12",
          date: "2027-01-01",
          deadline: "null",
          type: "foedselsdag",
          title: "Afhentning af småkagedej",
          time_place: "kl. 06:30-14:00",
          rsvp_or_pay: "null",
          quote: "Tider for afhentning af småkagedej tirsdag d. 1/12.",
        },
      ],
    });

    const out = normalizeLlmOutput(rawOpslag, {
      today: TODAY,
      source: "post",
    });

    expect(out.actions).toHaveLength(4);
    const [julefest, indskrivning, salatbar, cookies] = out.actions;

    expect(julefest?.type).toBe("svarfrist");
    expect(julefest?.timePlace).toBeNull();
    expect(julefest?.prepLeadDays).toBe(2);

    expect(indskrivning?.type).toBe("svarfrist");
    expect(indskrivning?.url).toBe("https://kommune.dk/indskrivning");

    expect(salatbar?.type).toBe("aendring");
    expect(salatbar?.deadline).toBeNull();

    expect(cookies?.date).toBe("2026-12-01");
    expect(cookies?.type).toBe("husk");
    expect(cookies?.deadline).toBeNull();
  });

  it("Fixture 4: parses Prompt B v2.1 two-section OCR + JSON and salvages truncated E2B responses", () => {
    const v21Response = `OCR:
Julehygge i Solstuen
Onsdag 9/12 kl. 17.15-19.00
SU senest 4/12 på 87654321

\`\`\`json
{
  "items": [
    {
      "date_text": "Onsdag 9/12",
      "date": "2026-12-09",
      "deadline": "2026-12-04",
      "type": "husk",
      "title": "Julehygge i Solstuen",
      "time_place": "kl. 17.15-19.00, Solstuen",
      "rsvp_or_pay": "SU senest 4/12 på 87654321",
      "quote": "Medbring egen skål og ske."
    }
  ]
}
\`\`\``;

    const v21Out = normalizeLlmOutput(v21Response, {
      today: TODAY,
      source: "photo",
    });
    expect(v21Out.parseError).toBeUndefined();
    expect(v21Out.ocrText).toContain("Onsdag 9/12");
    expect(v21Out.actions[0]?.rsvpPhone).toBe("87654321");
    expect(v21Out.actions[0]?.deadline).toBe("2026-12-04");

    const truncated = `{
  "items": [
    { "date": "2026-11-27", "type": "husk", "title": "Juleklippedag", "quote": "Medbring ekstra stol." },
    { "date": "2026-12-03", "type": "svarfrist", "title": "Månedsopgave", "quote": "Deadline torsdag 3/12." },
    { "date": "2026-11-25", "title": "Afbrudt`;

    const salvaged = parseLlmResponse(truncated);
    expect(salvaged.parseError).toBeTruthy();
    expect(salvaged.items).toHaveLength(2);
    expect(salvaged.items[0]?.title).toBe("Juleklippedag");
    expect(salvaged.items[1]?.title).toBe("Månedsopgave");
  });

  it("Fixture 5: deduplicates overlapping reminders, summarizes tomorrow, and emits RFC 5545 .ics", () => {
    const prose = normalizeLlmOutput(
      JSON.stringify({
        items: [
          {
            date: "2026-11-27",
            type: "husk",
            title: "Juleklippedag med bedsteforældre",
            time_place: "kl. 10:00-11:45",
            quote: "Medbring lækkerier og ekstra stol til juleklippedag.",
          },
          {
            date: "2026-11-27",
            type: "aendring",
            title: "Ingen idræt fredag",
            quote: "Ingen idræt fredag grundet klippedagen.",
          },
        ],
      }),
      { today: TODAY, child: "Emil", source: "prose" },
    ).actions;

    const cal = calendarEntryToAction({
      date: "2026-11-27",
      rawDate: "27/11",
      text: "Juleklippedag med bedsteforældre, medbring ekstra stol",
      child: "Emil",
    });

    const deduped = dedupeActions([...prose, cal]);
    expect(deduped).toHaveLength(2);
    expect(deduped[0]?.timePlace).toBe("kl. 10:00-11:45");

    expect(buildTomorrowSummary(deduped, TODAY)).toBe(
      "I morgen: Emil: Juleklippedag med bedsteforældre · Emil: Ingen idræt fredag.",
    );
    expect(buildTomorrowSummary([], TODAY)).toBe("Intet særligt til i morgen.");

    const p0 = prose[0];
    const p1 = prose[1];
    if (!p0 || !p1) throw new Error("Missing base actions");
    const siblingAndSummary = dedupeActions([
      { ...p0, id: "e1", child: "Emil", date: "2026-11-27" },
      { ...p0, id: "f1", child: "Freja", date: "2026-11-27" },
      {
        ...p0,
        id: "ef1",
        child: "Emil & Freja",
        date: "2026-11-27",
        title: "Fredag er der juleklippedag med bedsteforældre",
      },
      {
        ...p1,
        id: "n1",
        child: "Noah",
        date: "2026-11-27",
        title: "Lukket pga. pædagogisk dag",
        quote: "Vi har lukket på fredag da vi holder pædagogisk dag.",
      },
      {
        ...p1,
        id: "n2",
        child: "Noah",
        date: "2026-11-27",
        title: "Husk vi har lukket på fredag",
        quote: "Nye folk i huset og husk vi har lukket på fredag.",
      },
    ]);
    expect(siblingAndSummary.some((a) => a.child === "Emil & Freja")).toBe(
      false,
    );
    expect(siblingAndSummary.filter((a) => a.child === "Noah")).toHaveLength(1);

    const fourTomorrow = [
      ...siblingAndSummary,
      {
        ...p1,
        id: "ex1",
        child: "Emil",
        type: "betaling" as const,
        date: "2026-11-27",
        title: "Medbring 30 kr. i mønter",
        quote: "Medbring 30 kr. i mønter.",
      },
    ];
    expect(buildTomorrowSummary(fourTomorrow, TODAY)).toContain("(+1 mere).");

    const birthday = normalizeLlmOutput(
      JSON.stringify({
        ocr_text: "SU senest 10/12 på 12345678",
        items: [
          {
            date: "2026-12-19",
            deadline: "2026-12-10",
            type: "foedselsdag",
            title: "6 års fødselsdag",
            time_place: "Skovvej 12",
            quote: "Kom til boller og leg.",
          },
        ],
      }),
      { today: TODAY, child: "Emil", source: "photo" },
    ).actions;

    const ics = generateIcs(birthday, { dtstampIso: "2026-11-26T12:00:00Z" });
    expect(ics.startsWith("BEGIN:VCALENDAR\r\n")).toBe(true);
    expect(ics).toContain("PRODID:-//Taskero//skole-parser//DA\r\n");
    expect(ics.endsWith("END:VCALENDAR\r\n")).toBe(true);
    expect(ics).toContain("DTSTART;VALUE=DATE:20261219\r\n");
    expect(ics).toContain("TRIGGER:-P4D\r\n");
    expect(ics).toContain("DTSTART;VALUE=DATE:20261210\r\n");
    expect(ics).toContain("SUMMARY:Frist: Emil: 6 års fødselsdag\r\n");
  });

  it("builds Prompt A v2.1 and Prompt B v2.1 templates", () => {
    const pText = buildTextExtractionPrompt({
      today: "torsdag 2026-11-26",
      weekLabel: "uge 48",
      sourceLabel: "Klasse-ugebrev",
      chunkText: "Husk regntøj.",
    });
    expect(pText).toContain("udtræksværktøj til skoletasken");
    expect(pText).not.toMatch(/assistent/i);
    expect(pText).toContain("rsvp_or_pay");
    expect(pText).toContain("OMSKRIV IKKE");
    expect(pText).toContain("Husk regntøj.");

    const pImg = buildImageExtractionPrompt({
      today: "torsdag 2026-11-26",
      weekLabel: "uge 48",
    });
    expect(pImg).toContain("udtræksværktøj til skoletasken");
    expect(pImg).not.toMatch(/assistent/i);
    expect(pImg).toContain("OCR:");
    expect(pImg).toContain("rsvp_or_pay");
    expect(pImg).toContain("12345678");
    expect(pImg).toContain("1234AB");
  });
});
