import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import * as aula from "../src/aula.ts";
import * as core from "../src/core.ts";
import * as compat from "../src/index.ts";

const SRC_DIR = join(dirname(fileURLToPath(import.meta.url)), "../src");

describe("skole-parser v0.2.0 core/aula split, OCR normalization & portability", () => {
  it("keeps core free of SFO presence states & app flip helpers while preserving index compat", () => {
    expect("shouldFlipToTomorrow" in core).toBe(false);
    expect("resolveDefaultPlanWeek" in core).toBe(false);
    expect("deriveTimetableGearFallbacks" in core).toBe(false);
    expect("TIMETABLE_GEAR_RULES" in core).toBe(false);
    expect("extractUgeplanTimetableLessons" in core).toBe(false);
    expect("classifyAudienceStream" in core).toBe(false);
    expect("resolveActionCompletionKind" in core).toBe(false);

    expect(typeof core.extractHeuristicActions).toBe("function");
    expect(typeof core.normalizeOcrText).toBe("function");
    expect(typeof core.buildIcsCalendar).toBe("function");
    expect(typeof core.prepareTextChunks).toBe("function");
    expect(typeof core.parseDanishDate).toBe("function");
    expect(typeof core.normalizeLlmOutput).toBe("function");
    expect(typeof core.dedupeActions).toBe("function");
    expect(typeof core.buildTextExtractionPrompt).toBe("function");

    expect(typeof aula.shouldFlipToTomorrow).toBe("function");
    expect(typeof aula.resolveDefaultPlanWeek).toBe("function");
    expect(typeof aula.deriveTimetableGearFallbacks).toBe("function");
    expect(typeof aula.extractUgeplanTimetableLessons).toBe("function");
    expect(typeof aula.classifyAudienceStream).toBe("function");
    expect(typeof aula.resolveActionCompletionKind).toBe("function");
    expect(Array.isArray(aula.TIMETABLE_GEAR_RULES)).toBe(true);

    expect(compat.buildIcsCalendar).toBe(compat.generateIcs);
    expect(compat.normalizeOcrText).toBe(core.normalizeOcrText);
    expect(compat.shouldFlipToTomorrow).toBe(aula.shouldFlipToTomorrow);
  });

  it("supports custom checkedOutStates, noisyPresenceStates, and custom gearRules without mutating defaults", () => {
    expect(aula.shouldFlipToTomorrow({ presenceState: "tjekket ud" })).toEqual({
      showTomorrow: true,
      reason: "picked_up",
    });

    expect(
      aula.shouldFlipToTomorrow({
        presenceState: "Dismissed",
        checkedOutStates: ["dismissed", "afterschool_done"],
        noisyPresenceStates: ["pending_rollover"],
      }),
    ).toEqual({ showTomorrow: true, reason: "picked_up" });

    expect(
      aula.shouldFlipToTomorrow({
        presenceState: "Pending_Rollover",
        checkedOutStates: ["dismissed", "pending_rollover"],
        noisyPresenceStates: ["pending_rollover"],
      }),
    ).toEqual({ showTomorrow: false, reason: "today" });

    expect(
      aula.shouldFlipToTomorrow({
        presenceState: "Hentet",
        checkedOutStates: ["dismissed"],
      }),
    ).toEqual({ showTomorrow: false, reason: "today" });

    expect(aula.shouldFlipToTomorrow({ presenceState: "Hentet" })).toEqual({
      showTomorrow: true,
      reason: "picked_up",
    });

    const customRule: aula.GearRule = {
      id: "madkundskab",
      subjectRe: /madkundskab/i,
      keywordRe: /forklæde/i,
      title: "Husk forklæde (fra skema)",
      quote: "Skemaet viser madkundskab.",
    };
    const lessons = [
      { child: "Freja", date: "2026-12-02", subject: "Madkundskab" },
      { child: "Freja", date: "2026-12-03", subject: "Idræt" },
    ];

    const customOnly = aula.deriveTimetableGearFallbacks(lessons, [], {
      gearRules: [customRule],
    });
    expect(customOnly.map((a) => a.title)).toEqual([
      "Husk forklæde (fra skema)",
    ]);

    const suppressed = aula.deriveTimetableGearFallbacks(lessons, [], {
      gearRules: [customRule],
      suppressedGearKeys: new Set(["freja|2026-12-02|madkundskab"]),
    });
    expect(suppressed).toHaveLength(0);

    const defaultsUntouched = aula.deriveTimetableGearFallbacks(
      [{ child: "Freja", date: "2026-12-03", subject: "Idræt" }],
      [],
    );
    expect(defaultsUntouched.map((a) => a.title)).toEqual([
      "Husk idrætstøj (fra skema)",
    ]);
  });

  it("normalizes OCR hyphenation, pipe/bullet artifacts, and O/l digit glitches safely", () => {
    const raw = [
      "| Invitation til fødsels-",
      "dag hos Maja |",
      "▪ Fredag d. l5/l2 kl. l4:OO",
      "• | Mødetid kl. O9:3O eller kl. 14.OO",
      "I maj har Ole og Olivia Opgaver med I/O i O. klasse.",
    ].join("\n");

    const cleaned = core.normalizeOcrText(raw);
    expect(cleaned).toContain("Invitation til fødselsdag hos Maja");
    expect(cleaned).toContain("- Fredag d. 15/12 kl. 14:00");
    expect(cleaned).toContain("• Mødetid kl. 09:30 eller kl. 14:00");
    expect(cleaned).toContain(
      "I maj har Ole og Olivia Opgaver med I/O i O. klasse.",
    );

    const ocrSlip = [
      "| Invitation til min 7 års fødsels-",
      "dag |",
      "▪ Fredag d. l8/l2 kl. l4:OO-l6:OO",
      "Skovvej 12",
      "SU senest d. l0/l2 på 12345678",
      "Mange hilsner Maja",
    ].join("\n");

    const photoActions = core.extractHeuristicActions(ocrSlip, {
      today: "2026-11-26",
      child: "Emil",
      source: "photo",
    });
    expect(photoActions).toHaveLength(1);
    expect(photoActions[0]?.type).toBe("foedselsdag");
    expect(photoActions[0]?.date).toBe("2026-12-18");
    expect(photoActions[0]?.deadline).toBe("2026-12-10");
    expect(photoActions[0]?.rsvpPhone).toBe("12345678");
    expect(photoActions[0]?.timePlace).toContain("14:00-16:00");

    const optInActions = core.extractHeuristicActions(
      "Husk med-\nbring svømmetøj fredag d. 27/ll kl. O9:3O.",
      { today: "2026-11-26", source: "prose", normalizeOcr: true },
    );
    expect(optInActions).toHaveLength(1);
    expect(optInActions[0]?.date).toBe("2026-11-27");
    expect(optInActions[0]?.timePlace).toContain("09:30");
  });

  it("audits all src/*.ts files for zero network calls, zero Node built-ins, and full runtime portability", () => {
    const srcFiles = readdirSync(SRC_DIR)
      .filter((name) => name.endsWith(".ts"))
      .sort();
    expect(srcFiles.length).toBeGreaterThanOrEqual(18);

    const forbiddenPatterns: Array<{ label: string; re: RegExp }> = [
      { label: "fetch(", re: /\bfetch\s*\(/ },
      { label: "XMLHttpRequest", re: /\bXMLHttpRequest\b/ },
      { label: "WebSocket", re: /\bWebSocket\b/ },
      { label: "node: specifier", re: /\bnode:/ },
      { label: "require(", re: /\brequire\s*\(/ },
      { label: "process.", re: /\bprocess\./ },
      { label: "Buffer.", re: /\bBuffer\./ },
      {
        label: "Node builtin import/fs usage",
        re: /\bfrom\s+["'](?:node:)?(?:fs|http|https|net|tls|dns|child_process|path|os|crypto)["']|\bfs\.(?:read|write|stat|readdir|exists|mkdir|unlink|rm)/,
      },
      {
        label: "hardcoded http(s) endpoint",
        re: /\bhttps?:\/\/[a-z0-9]/i,
      },
    ];

    for (const file of srcFiles) {
      const content = readFileSync(join(SRC_DIR, file), "utf8");
      for (const rule of forbiddenPatterns) {
        expect(content, `${file} violated ${rule.label}`).not.toMatch(rule.re);
      }
      for (const match of content.matchAll(/\bhttps?:/gi)) {
        const idx = match.index ?? 0;
        const snippet = content.slice(idx, idx + 24);
        expect(
          snippet,
          `${file} contains unexpected protocol literal: ${snippet}`,
        ).toMatch(/^https?(?:\?:\\\/\\\/|:\/\/\$\{)/);
      }
    }
  });
});
