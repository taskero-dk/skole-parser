import { describe, expect, it } from "vitest";
import { EXTENDED_MESSAGES_OCR_CORPUS } from "../bench/corpus-extended-messages-ocr.ts";
import { EXTENDED_UGEPLAN_CORPUS } from "../bench/corpus-extended-ugeplaner.ts";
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

const ALL_CASES = [
  ...UGEPLAN_CORPUS,
  ...EXTENDED_UGEPLAN_CORPUS,
  ...MESSAGES_OCR_CORPUS,
  ...EXTENDED_MESSAGES_OCR_CORPUS,
];

describe("skole-parser 100-case public synthetic benchmark", () => {
  it("contains 100 unique cases covering all 4 categories and 7 platforms", () => {
    expect(UGEPLAN_CORPUS).toHaveLength(30);
    expect(EXTENDED_UGEPLAN_CORPUS).toHaveLength(20);
    expect(MESSAGES_OCR_CORPUS).toHaveLength(30);
    expect(EXTENDED_MESSAGES_OCR_CORPUS).toHaveLength(20);
    expect(ALL_CASES).toHaveLength(100);

    const ids = new Set(ALL_CASES.map((c) => c.id));
    expect(ids.size).toBe(ALL_CASES.length);

    const categories = new Set(ALL_CASES.map((c) => c.category));
    expect(categories).toEqual(
      new Set(["ugeplan", "aula_message", "ocr_slip", "adversarial_noise"]),
    );

    const platforms = new Set(ALL_CASES.map((c) => c.platform));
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
    const emailRe = /[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/i;
    const phoneRe = /\b(\d{8})\b/g;

    for (const c of ALL_CASES) {
      expect(emailRe.test(c.input), c.id).toBe(false);
      for (const m of c.input.matchAll(phoneRe)) {
        const digits = m[1];
        if (!digits) continue;
        expect(ALLOWED_PHONES.has(digits), `${c.id}:${digits}`).toBe(true);
      }
    }
  });

  it("produces deterministic metrics and meets regression floors", {
    timeout: 30_000,
  }, () => {
    const first = evaluatePublicCorpus();
    const second = evaluatePublicCorpus();
    expect(second).toEqual(first);

    expect(first.totalCases).toBe(100);
    expect(first.overall.precision).toBeGreaterThanOrEqual(0.95);
    expect(first.overall.recall).toBeGreaterThanOrEqual(0.92);
    expect(first.overall.criticalDeadlineRecall).toBeGreaterThanOrEqual(0.95);
    expect(first.overall.noiseRejection).toBeGreaterThanOrEqual(0.95);

    const md = formatBenchmarkMarkdown(first);
    expect(md).toContain("| Category |");
    expect(md).toContain("| ugeplan |");
    expect(md).toContain("| aula_message |");
    expect(md).toContain("| ocr_slip |");
    expect(md).toContain("| adversarial_noise |");
    expect(md).toContain("| **Overall** |");
  });
});
