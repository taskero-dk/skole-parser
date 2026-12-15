# Contributing to `skole-parser`

Thank you for helping make Danish school and parent-message parsing sharper and more reliable.

`skole-parser` is released under the [MIT License](LICENSE). **No Contributor License Agreement (CLA)** is required for pull requests.

## Repository Layout & Test Corpus

- `src/` - Zero-dependency, pure TypeScript modules (`< 400` lines per file):
  - `src/core.ts` (`skole-parser/core`): general-purpose Danish school-text parsing, OCR cleanup (`ocr-clean.ts`), date grounding, ONNX gate adapters (`applyOnnxGateToActions`, `extractOnnxRescueCandidates`), LLM prompt contracts, normalization, deduplication, and `.ics` export.
  - `src/aula.ts` (`skole-parser/aula`): optional family-app and Aula companions (`shouldFlipToTomorrow`, `deriveTimetableGearFallbacks`, `extractUgeplanTimetableLessons`, `resolveDefaultPlanWeek`, `classifyAudienceStream`, `resolveActionCompletionKind`, `reconcileFamilyAulaPlan`).
- `test/` - 44 Vitest suites covering Danish dates, pre/post layers, heuristic extraction, noise filters, timetable rules, completion classification, prompt contracts, OCR/runtime portability, and synthetic benchmark regression floors.
- `bench/` - A 100-case anonymized multi-platform synthetic regression corpus (`corpus-ugeplaner.ts`, `corpus-extended-ugeplaner.ts`, `corpus-messages-ocr.ts`, and `corpus-extended-messages-ocr.ts`) executed by `run-bench.ts`.

## Local Verification

Runtime supports Node.js `>= 18` (`npm test` uses Vitest, which requires Node.js `>= 22.12`):

```bash
npm install
npm run build
npm run typecheck
npm test
npm run bench
```

Before opening a pull request, verify:

1. **All source and test files stay strictly `< 400` lines** to keep the codebase easy to audit and maintain.
2. **Zero runtime dependencies** (`"dependencies"` remains empty) and **zero network or Node-only calls** in `src/` (`fetch`, `XMLHttpRequest`, `WebSocket`, `node:*`, `require`, `process`, `Buffer`, `fs`).
3. **Strict TypeScript compliance** (`strict: true`, `noUncheckedIndexedAccess: true`).
4. **Core vs. Aula separation:** general Danish parsing improvements belong in `./core`; optional app-workflow or Aula state helpers belong in `./aula` with caller-configurable options.

## Adding Synthetic Regressions

- **Targeted parser bug or Danish edge case:** add a minimal synthetic unit test in the relevant `test/*.test.ts` file alongside your fix.
- **Realistic school-platform or adversarial scenario:** add a synthetic case (with expected actions or explicit empty expectation) to `bench/corpus-ugeplaner.ts` or `bench/corpus-messages-ocr.ts` and confirm `npm run bench` maintains or improves Precision, Recall, Critical-Deadline Recall, and Noise-Trap Rejection.
- **Prompt or normalization change:** keep `prompts.ts` and `post-layer.ts` aligned and add regression coverage in `test/week-prompt-menu.test.ts` or `test/post-layer-and-ics.test.ts`.

## Strict Zero-PII Policy

**Never commit real personal data** in code, tests, benchmarks, examples, or issues:

- Use **synthetic placeholders only** - e.g. fictional children (`Emil`, `Freja`, `Noah`), fictional schools (`Bøgeskolen`, `Nordskolen`), fictional streets (`Solsikkevej 12`, `Skovvej 12`), and dummy numbers (`12345678`, `20304050`, `1234AB`).
- Never submit real Aula exports, real school weekly letters, photos of real birthday slips or flyers, real parent phone numbers, or real MobilePay box IDs.
- Pull requests or issues containing real personal data will be closed and purged to protect children's and families' privacy.
