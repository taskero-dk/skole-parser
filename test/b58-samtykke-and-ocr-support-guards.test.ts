import { describe, expect, it } from "vitest";
import {
  INVITATION_FLYER_CUE_RE,
  isSingleCohesiveInvitationFlyer,
} from "../src/flyer-helpers.ts";
import {
  hasExplicitConsentRequest,
  isSupportContactBoilerplateNoise,
} from "../src/hard-eval-guards.ts";
import { extractHeuristicActions } from "../src/heuristic-extractor.ts";
import { isLlmNoiseAction, isNoiseSegment } from "../src/noise-filters.ts";
import { applyOnnxGateToActions } from "../src/onnx-gate-candidates.ts";
import { classifyItemType } from "../src/post-layer.ts";

const SAMTYKKE_THREAD_BODY = [
  "Samtykke",
  "",
  "Kære forældre",
  "",
  "Sundhedsplejen i Aabenraa Kommune har ændret praksis i forhold til at indhente samtykke til, at elever må følge Sundhedsplejens generelle tilbud.",
  "",
  "Du kan læse mere om Sundhedsplejens tilbud her: Skolesundhedspleje",
  "",
  "Samtykke - VIGTIGT",
  "",
  "Fremadrettet indhenter vi samtykke via BørnUngeLiv.dk - Børne og Ungeportalen, hvilket også er der elever og forældre fremadrettet besvarer spørgeskema inden sundhedssamtalerne.",
  "",
  "Vi vil bede dig om at registrere dit samtykke hurtigst mulig.",
  "",
  "Det generelle samtykke skal gives af én forælder pr. barn. Vær opmærksom på, at forælderen skal have samme folkeregisteradresse som barnet for at kunne give samtykke via linket nedenfor.",
  "",
  "Det generelle samtykke gælder indtil barnet fylder 15 år. Derefter skal barnet selv give samtykke (dette gøres når sundhedsplejersken besøger eleverne i 8. klasse).",
  "",
  "Vi vil bede jer om at gøre følgende:",
  "",
  "Gå ind på BørnUngeLiv.dk",
  "",
  'Klik på "START"',
  "",
  'Klik på "Log ind med MitID"',
  "",
  "Log ind med MitID",
].join("\n");

const BORNUNGELIV_PDF_OCR = [
  "Samtykke",
  "Guide til forældre der skal give generelt samtykke på",
  "BørnUngeLiv",
  "",
  "BornUngeLiv",
  "Code rad og links information ti foraidre Support nformation ul elev Min aide",
  "START",
  "Information til foreeldre",
  "Sporgeskemaundersegelse om dit bans trivsel og",
  "Information til elever",
  "Spargeskema om din og dine klassekammeraters trvsel",
  "og sundhed",
  "Gode råd og links til elever",
  "Her kan du finde Iinks tl hjemesidet, hor du kan finde",
  "nformation, tldoving eler gode rd om nogen af de",
  "Support",
  "sundhed",
  "Har du sporgsmäl, er du velkommen til at kontakte os",
  "enten skriftiot p mad eller pr. telefon",
  "Klik her",
  "BornUngeLiv",
  "Skolegade 1, 6200 Aabenraa",
  "Tlf. 73 76 76 76",
].join("\n");

describe("b58 explicit samtykke request & OCR support boilerplate guards", () => {
  it("extracts exactly 1 svarfrist action from Samtykke thread and shields it from ONNX noise", () => {
    const opts = {
      child: "Barn B",
      today: "2026-12-10",
      publishedDateIso: "2026-12-09",
      source: "prose" as const,
      subjectHint: "Samtykke",
    };
    const actions = extractHeuristicActions(SAMTYKKE_THREAD_BODY, opts);

    expect(actions).toHaveLength(1);
    expect(actions[0]?.type).toBe("svarfrist");
    expect(actions[0]?.quote).toContain(
      "Vi vil bede dig om at registrere dit samtykke hurtigst mulig.",
    );
    expect(actions[0]?.title).not.toMatch(/ændret\s+praksis/i);

    const gated = applyOnnxGateToActions({
      heuristicActions: actions,
      heuristicGateScores: [
        {
          label: "stoej",
          confidence: 0.99,
          probs: { stoej: 0.99, pakke: 0.005, opgave: 0.003, aendring: 0.002 },
        },
      ],
      options: opts,
    });
    expect(gated.suppressedCount).toBe(0);
    expect(gated.actions).toHaveLength(1);
    expect(gated.actions[0]?.type).toBe("svarfrist");
  });

  it("matches positive parent consent directives and rejects passive/third-person/municipal collection prose", () => {
    const positives = [
      "Vi vil bede dig om at registrere dit samtykke hurtigst mulig.",
      "Husk at godkende fotosamtykke på Aula.",
      "I bedes udfylde og underskrive samtykkeerklæringen hurtigst muligt.",
      "I skal registrere samtykke via MitID.",
      "Registrer dit samtykke på BørnUngeLiv.dk hurtigst muligt.",
    ];
    for (const line of positives) {
      expect(hasExplicitConsentRequest(line), line).toBe(true);
      expect(classifyItemType(line), line).toBe("svarfrist");
      const extracted = extractHeuristicActions(line, {
        today: "2026-12-10",
        source: "prose",
      });
      expect(extracted, line).toHaveLength(1);
      expect(extracted[0]?.type, line).toBe("svarfrist");
    }

    const negatives = [
      "Tak for jeres samtykke",
      "Sundhedsplejen har ændret praksis i forhold til at indhente samtykke.",
      "Fremadrettet indhenter vi samtykke via BørnUngeLiv.dk.",
      "Det generelle samtykke skal gives af én forælder pr. barn.",
      "Derefter skal barnet selv give samtykke (dette gøres i 8. klasse).",
      "Guide til forældre der skal give generelt samtykke på BørnUngeLiv",
      "Guide til forældre der skal give generelt samtykke på BørnUngeLiv.dk",
    ];
    for (const line of negatives) {
      expect(hasExplicitConsentRequest(line), line).toBe(false);
      expect(
        extractHeuristicActions(line, {
          today: "2026-12-10",
          publishedDateIso: "2026-12-09",
          source: "prose",
        }),
        line,
      ).toHaveLength(0);
    }
  });

  it("suppresses BørnUngeLiv support contact OCR boilerplate without dropping invitation flyers or real actions", () => {
    expect(
      isSingleCohesiveInvitationFlyer(BORNUNGELIV_PDF_OCR, "2026-12-10"),
    ).toBe(false);
    expect(
      extractHeuristicActions(BORNUNGELIV_PDF_OCR, {
        child: "Barn B",
        today: "2026-12-10",
        source: "photo",
      }),
    ).toHaveLength(0);

    const supportLine =
      "Har du sporgsmäl, er du velkommen til at kontakte os enten skriftiot p mad eller pr. telefon";
    expect(isSupportContactBoilerplateNoise(supportLine)).toBe(true);
    expect(isNoiseSegment(supportLine)).toBe(true);
    expect(
      isLlmNoiseAction({
        title: "Har du sporgsmäl, er du velkommen til at kontakte os enten…",
        quote: supportLine,
        type: "husk",
        deadline: null,
      }),
    ).toBe(true);

    const realInvite = "Velkommen til julehygge fredag d. 12/12 kl. 14:00";
    expect(INVITATION_FLYER_CUE_RE.test(realInvite)).toBe(true);
    expect(isSingleCohesiveInvitationFlyer(realInvite, "2026-12-10")).toBe(
      true,
    );
    expect(
      extractHeuristicActions(realInvite, {
        today: "2026-12-10",
        source: "photo",
      }),
    ).toHaveLength(1);

    const mixedBringAndSupport =
      "Husk regntøj fredag d. 12/12. Har I spørgsmål, er I velkomne til at kontakte os.";
    expect(isSupportContactBoilerplateNoise(mixedBringAndSupport)).toBe(false);
    const mixedActions = extractHeuristicActions(mixedBringAndSupport, {
      today: "2026-12-10",
      source: "prose",
    });
    expect(mixedActions).toHaveLength(1);
    expect(mixedActions[0]?.date).toBe("2026-12-12");
    expect(mixedActions[0]?.quote.toLowerCase()).toContain("regntøj");
  });
});
