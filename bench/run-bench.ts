import {
  deriveTimetableGearFallbacks,
  type ExtractedAction,
  extractHeuristicActions,
  extractUgeplanTimetableLessons,
} from "../src/index.ts";
import { EXTENDED_MESSAGES_OCR_CORPUS } from "./corpus-extended-messages-ocr.ts";
import { EXTENDED_UGEPLAN_CORPUS } from "./corpus-extended-ugeplaner.ts";
import { MESSAGES_OCR_CORPUS } from "./corpus-messages-ocr.ts";
import { UGEPLAN_CORPUS } from "./corpus-ugeplaner.ts";
import type {
  BenchmarkCase,
  BenchmarkCategory,
  BenchmarkReport,
  CategoryMetrics,
  ExpectedActionSpec,
} from "./types.ts";

const CATEGORIES: BenchmarkCategory[] = [
  "ugeplan",
  "aula_message",
  "ocr_slip",
  "adversarial_noise",
];

type RawCounts = Omit<
  CategoryMetrics,
  | "category"
  | "precision"
  | "recall"
  | "f1"
  | "criticalDeadlineRecall"
  | "noiseRejection"
>;

const COUNT_KEYS: Array<keyof RawCounts> = [
  "totalCases",
  "expectedActions",
  "predictedActions",
  "truePositives",
  "falsePositives",
  "falseNegatives",
  "criticalExpected",
  "criticalMatched",
  "noiseCases",
  "noiseRejected",
];

const isCritical = (s: ExpectedActionSpec): boolean =>
  Boolean(
    s.critical ||
      s.deadline != null ||
      s.type === "svarfrist" ||
      s.type === "betaling" ||
      s.type === "tur" ||
      s.type === "aendring",
  );

const optBad = <T>(exp: T | undefined, act: T): boolean =>
  exp !== undefined && act !== exp;

function matchesExpected(p: ExtractedAction, e: ExpectedActionSpec): boolean {
  if (
    p.type !== e.type ||
    optBad(e.date, p.date) ||
    optBad(e.deadline, p.deadline) ||
    optBad(e.rsvpPhone, p.rsvpPhone) ||
    optBad(e.mobilePayBox, p.mobilePayBox) ||
    optBad(e.amountDkk, p.amountDkk)
  ) {
    return false;
  }
  const hay = `${p.title} ${p.quote} ${p.timePlace ?? ""}`.toLowerCase();
  return e.keywords.every((kw) => hay.includes(kw.toLowerCase()));
}

function findOptimalMatch(
  expected: ExpectedActionSpec[],
  predicted: ExtractedAction[],
): { matchedExp: Set<number>; matchedPred: Set<number> } {
  const adj = expected.map((exp) =>
    predicted
      .map((pred, pi) => (matchesExpected(pred, exp) ? pi : -1))
      .filter((pi) => pi >= 0),
  );
  const predToExp = new Array<number>(predicted.length).fill(-1);
  const tryAugment = (ei: number, seen: Set<number>): boolean => {
    for (const pi of adj[ei] ?? []) {
      if (seen.has(pi)) continue;
      seen.add(pi);
      const owner = predToExp[pi] ?? -1;
      if (owner === -1 || tryAugment(owner, seen)) {
        predToExp[pi] = ei;
        return true;
      }
    }
    return false;
  };
  for (let ei = 0; ei < expected.length; ei += 1) {
    tryAugment(ei, new Set<number>());
  }
  const matchedExp = new Set<number>();
  const matchedPred = new Set<number>();
  predToExp.forEach((ei, pi) => {
    if (ei >= 0) {
      matchedExp.add(ei);
      matchedPred.add(pi);
    }
  });
  return { matchedExp, matchedPred };
}

function runCase(c: BenchmarkCase): ExtractedAction[] {
  const actions = extractHeuristicActions(c.input, {
    today: c.today,
    source: c.source,
    ...(c.child ? { child: c.child } : {}),
    ...(c.weekStartIso ? { weekStartIso: c.weekStartIso } : {}),
    ...(c.publishedDateIso ? { publishedDateIso: c.publishedDateIso } : {}),
    ...(c.subjectHint ? { subjectHint: c.subjectHint } : {}),
    ...(c.normalizeOcr ? { normalizeOcr: c.normalizeOcr } : {}),
  });
  if (!c.includeTimetableGear) return actions;
  const lessons = extractUgeplanTimetableLessons(c.input, c.today, c.child);
  return [...actions, ...deriveTimetableGearFallbacks(lessons, actions)];
}

const emptyCounts = (): RawCounts => ({
  totalCases: 0,
  expectedActions: 0,
  predictedActions: 0,
  truePositives: 0,
  falsePositives: 0,
  falseNegatives: 0,
  criticalExpected: 0,
  criticalMatched: 0,
  noiseCases: 0,
  noiseRejected: 0,
});

const safeDiv = (num: number, den: number): number =>
  den === 0 ? 1 : num / den;

function finalizeRates(c: RawCounts): Omit<CategoryMetrics, "category"> {
  const precision = safeDiv(c.truePositives, c.predictedActions);
  const recall = safeDiv(c.truePositives, c.expectedActions);
  const f1 =
    precision + recall === 0
      ? 0
      : (2 * precision * recall) / (precision + recall);
  return {
    ...c,
    precision,
    recall,
    f1,
    criticalDeadlineRecall: safeDiv(c.criticalMatched, c.criticalExpected),
    noiseRejection: safeDiv(c.noiseRejected, c.noiseCases),
  };
}

export function evaluatePublicCorpus(cases?: BenchmarkCase[]): BenchmarkReport {
  const corpus: BenchmarkCase[] = cases ?? [
    ...UGEPLAN_CORPUS,
    ...EXTENDED_UGEPLAN_CORPUS,
    ...MESSAGES_OCR_CORPUS,
    ...EXTENDED_MESSAGES_OCR_CORPUS,
  ];
  const buckets: Record<BenchmarkCategory, RawCounts> = {
    ugeplan: emptyCounts(),
    aula_message: emptyCounts(),
    ocr_slip: emptyCounts(),
    adversarial_noise: emptyCounts(),
  };
  const misses: Array<{ caseId: string; reason: string }> = [];

  for (const c of corpus) {
    const b = buckets[c.category];
    const predicted = runCase(c);
    const { matchedExp, matchedPred } = findOptimalMatch(c.expected, predicted);
    b.totalCases += 1;
    b.expectedActions += c.expected.length;
    b.predictedActions += predicted.length;
    b.truePositives += matchedExp.size;
    b.falsePositives += predicted.length - matchedPred.size;
    b.falseNegatives += c.expected.length - matchedExp.size;

    c.expected.forEach((spec, ei) => {
      const hit = matchedExp.has(ei);
      if (isCritical(spec)) {
        b.criticalExpected += 1;
        if (hit) b.criticalMatched += 1;
      }
      if (!hit) {
        misses.push({
          caseId: c.id,
          reason: `FN (${spec.type} ${spec.keywords.join(",")})`,
        });
      }
    });
    predicted.forEach((extra, pi) => {
      if (!matchedPred.has(pi)) {
        misses.push({
          caseId: c.id,
          reason: `FP (${extra.type}: ${extra.title})`,
        });
      }
    });
    if (c.expected.length === 0) {
      b.noiseCases += 1;
      if (predicted.length === 0) b.noiseRejected += 1;
    }
  }

  const total = emptyCounts();
  for (const cat of CATEGORIES) {
    for (const k of COUNT_KEYS) total[k] += buckets[cat][k];
  }

  return {
    totalCases: corpus.length,
    overall: finalizeRates(total),
    byCategory: {
      ugeplan: { category: "ugeplan", ...finalizeRates(buckets.ugeplan) },
      aula_message: {
        category: "aula_message",
        ...finalizeRates(buckets.aula_message),
      },
      ocr_slip: { category: "ocr_slip", ...finalizeRates(buckets.ocr_slip) },
      adversarial_noise: {
        category: "adversarial_noise",
        ...finalizeRates(buckets.adversarial_noise),
      },
    },
    misses,
  };
}

const pct = (v: number): string => `${(v * 100).toFixed(1)}%`;

export function formatBenchmarkMarkdown(report: BenchmarkReport): string {
  const header =
    "| Category | Cases | Expected | Predicted | TP | FP | FN | Precision | Recall | F1 | Critical Recall | Noise Rejection |";
  const sep =
    "| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |";
  const row = (label: string, m: Omit<CategoryMetrics, "category">): string => {
    const crit = m.criticalExpected === 0 ? "-" : pct(m.criticalDeadlineRecall);
    const noise = m.noiseCases === 0 ? "-" : pct(m.noiseRejection);
    return `| ${label} | ${m.totalCases} | ${m.expectedActions} | ${m.predictedActions} | ${m.truePositives} | ${m.falsePositives} | ${m.falseNegatives} | ${pct(m.precision)} | ${pct(m.recall)} | ${pct(m.f1)} | ${crit} | ${noise} |`;
  };
  return [
    header,
    sep,
    ...CATEGORIES.map((cat) => row(cat, report.byCategory[cat])),
    row("**Overall**", report.overall),
  ].join("\n");
}

const nodeProc = (globalThis as { process?: { argv?: string[] } }).process;
if (/(?:^|[\\/])run-bench\.(?:[cm]?js|ts)$/.test(nodeProc?.argv?.[1] ?? "")) {
  console.log(formatBenchmarkMarkdown(evaluatePublicCorpus()));
}
