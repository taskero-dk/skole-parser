import { describe, expect, it } from "vitest";
import { MESSAGES_OCR_CORPUS } from "../bench/corpus-messages-ocr.ts";
import { UGEPLAN_CORPUS } from "../bench/corpus-ugeplaner.ts";
import {
  evaluatePublicCorpus,
  formatBenchmarkMarkdown,
} from "../bench/run-bench.ts";

const ALLOWED_PHONES = new Set([
  "12345678",
  "20304050",
  "11223344",
  "87654321",
  "30405060",
  "40506070",
]);

describe("skole-parser 60-case public synthetic benchmark", () => {
  it("contains >= 60 unique cases covering all 4 categories and platforms", () => {
    const allCases = [...UGEPLAN_CORPUS, ...MESSAGES_OCR_CORPUS];
    expect(UGEPLAN_CORPUS).toHaveLength(30);
    expect(MESSAGES_OCR_CORPUS).toHaveLength(30);
    expect(allCases.length).toBeGreaterThanOrEqual(60);

    const ids = new Set(allCases.map((c) => c.id));
    expect(ids.size).toBe(allCases.length);

    const categories = new Set(allCases.map((c) => c.category));
    expect(categories).toEqual(
      new Set(["ugeplan", "aula_message", "ocr_slip", "adversarial_noise"]),
    );

    const platforms = new Set(allCases.map((c) => c.platform));
    expect(platforms).toEqual(
      new Set([
        "EasyIQ",
        "MinUddannelse",
        "Meebook",
        "Docendo",
        "SystematicMomo",
        "Aula",
        "OCR",
      ]),
    );
  });

  it("contains zero real PII patterns (no emails, only synthetic phones)", () => {
    const allCases = [...UGEPLAN_CORPUS, ...MESSAGES_OCR_CORPUS];
    const emailRe = /[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/i;
    const phoneRe = /\b(\d{8})\b/g;

    for (const c of allCases) {
      expect(emailRe.test(c.input)).toBe(false);
      for (const m of c.input.matchAll(phoneRe)) {
        const digits = m[1];
        if (!digits) continue;
        expect(ALLOWED_PHONES.has(digits)).toBe(true);
      }
    }
  });

  it("produces deterministic metrics and meets regression floors", () => {
    const first = evaluatePublicCorpus();
    const second = evaluatePublicCorpus();
    expect(second).toEqual(first);

    expect(first.totalCases).toBe(60);
    expect(first.overall.precision).toBeGreaterThanOrEqual(0.9);
    expect(first.overall.recall).toBeGreaterThanOrEqual(0.88);
    expect(first.overall.criticalDeadlineRecall).toBeGreaterThanOrEqual(0.9);
    expect(first.overall.noiseRejection).toBeGreaterThanOrEqual(0.9);

    const md = formatBenchmarkMarkdown(first);
    expect(md).toContain("| Category |");
    expect(md).toContain("| ugeplan |");
    expect(md).toContain("| aula_message |");
    expect(md).toContain("| ocr_slip |");
    expect(md).toContain("| adversarial_noise |");
    expect(md).toContain("| **Overall** |");
  });
});
