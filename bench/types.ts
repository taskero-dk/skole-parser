import type { ActionSource, ItemType } from "../src/index.ts";

export type BenchmarkCategory =
  | "ugeplan"
  | "aula_message"
  | "ocr_slip"
  | "adversarial_noise";

export type PlatformKind =
  | "EasyIQ"
  | "MinUddannelse"
  | "Meebook"
  | "Docendo"
  | "SystematicMomo"
  | "Aula"
  | "OCR";

export interface ExpectedActionSpec {
  type: ItemType;
  date?: string | null;
  deadline?: string | null;
  rsvpPhone?: string | null;
  mobilePayBox?: string | null;
  amountDkk?: number | null;
  critical?: boolean;
  keywords: string[];
}

export interface BenchmarkCase {
  id: string;
  category: BenchmarkCategory;
  platform: PlatformKind;
  description: string;
  today: string;
  child?: string;
  source: ActionSource;
  weekStartIso?: string;
  publishedDateIso?: string;
  subjectHint?: string;
  includeTimetableGear?: boolean;
  normalizeOcr?: boolean;
  input: string;
  expected: ExpectedActionSpec[];
}

export interface CategoryMetrics {
  category: BenchmarkCategory;
  totalCases: number;
  expectedActions: number;
  predictedActions: number;
  truePositives: number;
  falsePositives: number;
  falseNegatives: number;
  precision: number;
  recall: number;
  f1: number;
  criticalExpected: number;
  criticalMatched: number;
  criticalDeadlineRecall: number;
  noiseCases: number;
  noiseRejected: number;
  noiseRejection: number;
}

export interface BenchmarkReport {
  totalCases: number;
  overall: Omit<CategoryMetrics, "category">;
  byCategory: Record<BenchmarkCategory, CategoryMetrics>;
  misses: Array<{ caseId: string; reason: string }>;
}
