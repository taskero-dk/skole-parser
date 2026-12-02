import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  ACTION_CUE_RE,
  extractHeuristicActions,
  isNoiseSegment,
  normalizePosterCase,
} from "../src/index.ts";
import { BIBLIOTEK_KEYWORD_RE } from "../src/skema-rules.ts";
import { ubRegExp, ubWrap, wordWrap } from "../src/unicode-boundary.ts";

const SRC_DIR = join(dirname(fileURLToPath(import.meta.url)), "..", "src");

function collectTsFiles(dir: string): string[] {
  const entries = readdirSync(dir, { withFileTypes: true });
  const files: string[] = [];
  for (const entry of entries) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...collectTsFiles(full));
    } else if (entry.isFile() && entry.name.endsWith(".ts")) {
      files.push(full);
    }
  }
  return files.sort();
}

function stripCommentsForAudit(source: string): string {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, " ")
    .replace(/(^|\s)\/\/.*$/gm, " ");
}

describe("Unicode word boundary guard across packages/skole-parser/src", () => {
  it("contains zero ASCII \\b assertions adjacent to Danish letters, in dynamic interpolation, or in regexes", () => {
    const files = collectTsFiles(SRC_DIR);
    expect(files.length).toBeGreaterThan(10);

    const danishAdjacentB =
      /(?:[æøåÆØÅ\])](?:\(\?:)?\\{1,2}b|\\{1,2}b(?:\(\?:|\(|\[)?[æøåÆØÅ])/;
    const dynamicB = /\\{1,2}b(?:\(\?:|\()/;
    const rawRegexB = /(?:^|[^\\])\\{1,2}b/;

    const violations: string[] = [];
    for (const file of files) {
      const code = stripCommentsForAudit(readFileSync(file, "utf8"));
      const lines = code.split("\n");
      lines.forEach((line, idx) => {
        if (
          danishAdjacentB.test(line) ||
          dynamicB.test(line) ||
          rawRegexB.test(line)
        ) {
          violations.push(`${file}:${idx + 1}: ${line.trim()}`);
        }
      });
    }

    expect(violations).toEqual([]);
  });

  it("matches Danish æ/ø/å words cleanly via wordWrap and ubWrap", () => {
    const words = [
      "på",
      "få",
      "gå",
      "ændret",
      "ændring",
      "æggebakker",
      "tøj",
      "møde",
      "børn",
      "år",
      "må",
      "ønsker",
      "øvelse",
      "åben",
    ];
    for (const word of words) {
      const re = wordWrap(word);
      expect(re.test(word)).toBe(true);
      expect(re.test(`Husk ${word} i morgen`)).toBe(true);
      expect(re.test(`(${word})`)).toBe(true);
      expect(re.test(`xx${word}yy`)).toBe(false);
    }

    expect(ubRegExp(ubWrap("ændret")).test("Ændret mødetid")).toBe(true);
    expect(wordWrap("på").test("Husk æggebakker på tirsdag")).toBe(true);
    expect(BIBLIOTEK_KEYWORD_RE.test("Husk biblioteksbøger torsdag")).toBe(
      true,
    );
  });

  it("parses and matches æ/ø/å cue words at word boundaries in parser helpers", () => {
    expect(ACTION_CUE_RE.test("Ændret mødetid i morgen")).toBe(true);
    expect(ACTION_CUE_RE.test("Husk æggebakker på tirsdag")).toBe(true);
    expect(ACTION_CUE_RE.test("Skiftetøj skal med")).toBe(true);
    expect(isNoiseSegment("Årsplan")).toBe(true);
    expect(normalizePosterCase("ÅBEN SKOLE")).not.toBe("");

    const actions = extractHeuristicActions(
      "Ændret mødetid på tirsdag: Husk æggebakker på tirsdag.",
      {
        today: "2026-11-30",
        weekStartIso: "2026-11-30",
        source: "prose",
      },
    );
    expect(actions.length).toBeGreaterThanOrEqual(1);
    expect(actions.some((a) => a.date === "2026-12-01")).toBe(true);
    expect(
      actions.some((a) => /æggebakker|ændret|mødetid/i.test(a.title)),
    ).toBe(true);
  });
});
