# skole-parser

[Dansk dokumentation (README.da.md)](README.da.md)

**Zero-dependency, offline-first Danish school & Aula message parser under the MIT license.**

`skole-parser` is the shared zero-cloud Danish school parsing engine powering the 100 % free, open-source [Taskero](https://github.com/taskero-dk/taskero) mobile app (*"Skoletaske + Ro"*, GNU AGPLv3) as well as self-hosted local smart-home engines (`aula-local-engine` / `aula-smart-ha`), family calendars, and automation tools. It turns Danish school weekly plans (*ugeplaner*), Aula threads, parent messages, and OCR-scanned flyers (*skole sedler*) into structured calendar and task actions with **0 network calls** and **0 runtime dependencies**.

---

## Quick Start (`skole-parser/core` & `skole-parser/aula`)

```ts
import { extractHeuristicActions } from "skole-parser/core";
import { shouldFlipToTomorrow } from "skole-parser/aula";

const actions = extractHeuristicActions(
  "Emil (0. kl.): Juleklip fredag 27/11 kl. 14:00-16:00 i festsalen. Husk saks og lim. Ingen idræt fredag.",
  {
    today: "2026-11-26",
    child: "Emil",
    source: "prose",
  },
);

const eveningState = shouldFlipToTomorrow({
  presenceState: "Tjekket ud",
  isEveningWindow: false,
});

console.log(JSON.stringify(actions, null, 2));
console.log(eveningState); // { showTomorrow: true, reason: "picked_up" }
```

Exact output from `extractHeuristicActions(...)`:

```json
[
  {
    "id": "a1ee284627670f06",
    "source": "prose",
    "date": "2026-11-27",
    "deadline": null,
    "type": "husk",
    "title": "Emil (0. kl.): Juleklip fredag 27/11 kl. 14:00-16:00…",
    "timePlace": "kl. 14:00-16:00",
    "rsvpPhone": null,
    "mobilePayBox": null,
    "amountDkk": null,
    "url": null,
    "quote": "Emil (0. kl.): Juleklip fredag 27/11 kl. 14:00-16:00 i festsalen. Husk saks og lim.",
    "prepLeadDays": 1,
    "smsRsvpHref": null,
    "child": "Emil"
  },
  {
    "id": "2b7e44f8a7186138",
    "source": "prose",
    "date": "2026-11-27",
    "deadline": null,
    "type": "aendring",
    "title": "Ingen idræt (skemaændring)",
    "timePlace": null,
    "rsvpPhone": null,
    "mobilePayBox": null,
    "amountDkk": null,
    "url": null,
    "quote": "Ingen idræt fredag.",
    "prepLeadDays": 1,
    "smsRsvpHref": null,
    "child": "Emil"
  }
]
```

---

## Architecture: `skole-parser/core` vs `skole-parser/aula`

`skole-parser` separates general Danish text parsing from optional family-app / Aula workflow helpers while keeping the root `"skole-parser"` entrypoint 100% backwards compatible:

| Subpath | Purpose | Key Exports |
| --- | --- | --- |
| `"skole-parser/core"` | Pure Danish parsing, dates, OCR cleanup, LLM prompt contracts, deduplication, `.ics` export (0 SFO/UI assumptions) | `extractHeuristicActions`, `normalizeOcrText`, `prepareTextChunks`, `stripTimetableBoilerplate`, `extractStructuredCalendar`, `parseDanishDate`, `groundDate`, `buildTextExtractionPrompt`, `buildCompactExtractionPrompt`, `buildImageExtractionPrompt`, `parseLlmResponse`, `normalizeLlmOutput`, `dedupeActions`, `buildIcsCalendar` |
| `"skole-parser/aula"` | Optional Aula / daily-prep companion helpers | `shouldFlipToTomorrow`, `deriveTimetableGearFallbacks`, `extractUgeplanTimetableLessons`, `resolveDefaultPlanWeek`, `classifyAudienceStream`, `resolveActionCompletionKind`, `TIMETABLE_GEAR_RULES` |
| `"skole-parser"` | Full backwards-compatible barrel | Re-exports everything from `./core` and `./aula` (`generateIcs` alias preserved) |

### Caller-Configurable Companions (`./aula`)

- `shouldFlipToTomorrow({ presenceState, isEveningWindow, checkedOutStates, noisyPresenceStates })` defaults to Danish SFO presence strings (such as `"Tjekket ud"` and `"Hentet"`), and accepts caller-supplied `checkedOutStates` / `noisyPresenceStates` iterables to adapt to any institution or locale without modifying library code.
- `deriveTimetableGearFallbacks(lessons, existingActions, { gearRules, ... })` defaults to `TIMETABLE_GEAR_RULES` (`idraet`, `svoemning`, `udeskole`, `bibliotek`) and accepts custom `gearRules?: GearRule[]`, theme-week exclusions, cancellations, and excursion overrides.

### 3-Layer Hybrid Pipeline

1. **Layer 1 - Deterministic Preprocessing & OCR Cleanup (`pre-layer.ts`, `ocr-clean.ts`):** Normalizes OCR glitches (`normalizeOcrText`), strips hourly timetable rows and EasyIQ boilerplate (`stripTimetableBoilerplate`), extracts structured calendar lines (`extractStructuredCalendar`), and chunks prose (`<= 2.8 KB`) with deterministic FNV-1a hashes (`hashContent`).
2. **Layer 2 - Heuristic Extractor or Local On-Device LLM (`heuristic-extractor.ts`, `prompts.ts`, `llm-json.ts`):** Runs offline heuristics (`extractHeuristicActions`) or feeds bounded chunks to an on-device LLM via `buildTextExtractionPrompt` / `buildCompactExtractionPrompt` / `buildImageExtractionPrompt`, then recovers malformed or truncated JSON via `parseLlmResponse` and `escapeRawControlCharsInJsonStrings`.
3. **Layer 3 - Danish Grounding, Deduplication & Export (`post-layer.ts`, `danish-date.ts`, `date-grounding.ts`, `dedupe.ts`, `ics.ts`):** Resolves `DD/MM` dates across school-year rollovers (`resolveSchoolYearDate`, `groundDate`), extracts 8-digit RSVP phone links (`smsRsvpHref`), MobilePay boxes (`mobilePayBox`), and DKK amounts (`amountDkk`), merges/deduplicates reminders (`dedupeActions`), and exports RFC 5545 calendars (`buildIcsCalendar`).

---

## Reproducible Evaluation Benchmark (`npm run bench`)

Run `npm run bench` (source in [`bench/`](bench/)) to evaluate deterministic extraction across a **100-case anonymized synthetic Danish corpus** spanning EasyIQ (including `0128` udskoling assignments), MinUddannelse, Meebook, Docendo, SystematicMomo, Aula threads, daycare (`dagtilbud`) notes, multi-column PDFs, crumpled OCR flyers (`æ/ø/å` noise), explicit `samtykke`/payment grouping, PE omission vs. cancellation, and adversarial noise traps:

| Category | Cases | Expected | Predicted | TP | FP | FN | Precision | Recall | F1 | Critical Recall | Noise Rejection |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| ugeplan | 50 | 83 | 80 | 79 | 1 | 4 | 98.8% | 95.2% | 96.9% | 95.9% | 100.0% |
| aula_message | 18 | 20 | 19 | 19 | 0 | 1 | 100.0% | 95.0% | 97.4% | 100.0% | 100.0% |
| ocr_slip | 16 | 17 | 17 | 16 | 1 | 1 | 94.1% | 94.1% | 94.1% | 100.0% | 100.0% |
| adversarial_noise | 16 | 2 | 2 | 2 | 0 | 0 | 100.0% | 100.0% | 100.0% | 100.0% | 100.0% |
| **Overall** | 100 | 122 | 118 | 116 | 2 | 6 | 98.3% | 95.1% | 96.7% | 97.5% | 100.0% |

- **Overall metrics (`evaluatePublicCorpus()`):** `100` cases, `122` expected actions, `118` predicted actions (`116` TP, `2` FP, `6` FN) - **Precision `98.3%`**, **Recall `95.1%`**, **F1 `96.7%`**, **Critical-Deadline Recall `97.5%` (`79/81`)**, **Noise-Trap Rejection `100.0%` (`20/20`)**.
- **Benchmark files (`bench/`):** `bench/types.ts`, `bench/corpus-ugeplaner.ts` (30 baseline weekly-plan cases), `bench/corpus-extended-ugeplaner.ts` (20 extended weekly-plan, PDF, udskoling, PE, and daycare cases), `bench/corpus-messages-ocr.ts` (30 baseline message, OCR slip, and adversarial noise cases), `bench/corpus-extended-messages-ocr.ts` (20 extended samtykke, payment, daycare, crumpled OCR, and noise cases), and `bench/run-bench.ts` (`evaluatePublicCorpus()`, `formatBenchmarkMarkdown()`).

### Unit & Regression Suite (`test/` - 41 Files)

| Test File | Scope |
| --- | --- |
| `test/danish-date-and-pre.test.ts` | Danish numeric/month/weekday dates, school-year rollover, grounding, pre-layer stripping |
| `test/post-layer-and-ics.test.ts` | LLM JSON salvage, normalization, birthday/payment merging, RFC 5545 `.ics` export |
| `test/heuristic-extractor.test.ts` | Offline prose/flyer extraction, silent inbox triage, noise suppression |
| `test/daily-driver.test.ts` | Timetable gear fallbacks, audience streams, `shouldFlipToTomorrow`, plan week default |
| `test/skema-rules.test.ts` | Theme-week suppression, PE vs. movement guard, excursion/day-off rules, priority sorting |
| `test/action-completion-kind.test.ts` | 3-way `"pakket"` vs `"udfoert"` vs `"set"` completion classification |
| `test/week-prompt-menu.test.ts` | Week-scoped weekday deadlines, compact GGUF prompt contract, canteen/menu header noise |
| `test/week49-parser-fixes.test.ts` | Past-tense recap suppression, negated packing as `aendring`, conditional reassurance, photo headers |
| `test/v0310-polish.test.ts` | Save-the-date filtering, calendar lookahead cap, undated dedupe, `Bio` cinema excursions |
| `test/generalization.test.ts` | Cross-school generalization across municipal naming, rooms, and canteens |
| `test/core-aula-ocr-compat.test.ts` | `./core` vs `./aula` isolation, custom state/gear rules, `normalizeOcrText`, zero-network audit |
| `test/public-benchmark.test.ts` | 100-case synthetic corpus invariants, zero-PII enforcement, deterministic regression floors |

---

## Known Limitations, Recall Long-Tail & High-Stakes Deadlines

Deterministic regex and rule engines have a **recall long-tail** on free-form Danish prose with implicit wording (e.g. indirect reminders lacking explicit cues), unusual abbreviations, or severely degraded OCR scans (the `4.9%` miss rate in the 100-case benchmark reflects these edge cases).

For **safety-critical flows** - payments, field-trip permissions, and hard RSVP deadlines - do not rely on heuristics alone:

1. Pair `skole-parser/core` (`prepareTextChunks` + `prompts.ts`) with a **Layer-2 on-device LLM** normalized via `normalizeLlmOutput`.
2. Present a **human-in-the-loop confirmation step** before saving deadlines or notifications (just like Taskero's 2-step slip confirmation modal).

---

## Language Design Rationale

TypeScript symbols, types, test descriptions, and public documentation are written in **English** for international auditability, while [`src/prompts.ts`](src/prompts.ts) and parsing rules are written in **Danish**:

- Small **2B-4B on-device models** achieve substantially higher extraction fidelity and date accuracy (`DD/MM` vs US `MM/DD`) when system instructions and examples match the Danish source prose directly.
- Prompt structure and output normalization contracts are continuously regression-tested in `test/week-prompt-menu.test.ts` and `test/post-layer-and-ics.test.ts`.

---

## OCR Input Contract (`normalizeOcrText`)

`normalizeOcrText(raw: string): string` prepares raw text from mobile OCR or PDF text layers:

- Rejoins line-wrap hyphenation (e.g. `"fødsels-\ndag"` -> `"fødselsdag"`).
- Repairs `O`/`o` -> `0` and `I`/`l` -> `1` **strictly inside explicit Danish time/date contexts** (e.g. `"kl. l4:OO"` -> `"kl. 14:00"`, `"d. l5/l2"` -> `"d. 15/12"`, `"kl. O9:3O"` -> `"kl. 09:30"`) without corrupting ordinary words (`"Ole"`, `"maj"`, `"I/O"`).
- Strips stray pipe (`|`, `¦`) and bullet artifacts while preserving meaningful line breaks.

`extractHeuristicActions` automatically invokes `normalizeOcrText` when `source: "photo"` or `normalizeOcr: true` is passed. Supported upstream OCR and PDF text sources include **Android `PdfBox-Android`**, **Google ML Kit** (Android fallback OCR), **Apple Vision** (iOS), **Android `PdfRenderer`**, and **Apple `PDFKit`**.

---

## Installation & Runtime Compatibility (`Node >= 18`, React Native / Hermes, Browsers)

Release builds commit precompiled ES2022 JavaScript (`dist/*.js`) and TypeScript declarations (`dist/*.d.ts`) with `"sideEffects": false` and `"react-native"`, `"import"`, `"default"`, and `"types"` export conditions for **Node.js `>= 18`**, **React Native / Metro / Hermes**, and **modern browsers** with zero TypeScript loader required.

1. **Immutable GitHub Release Tarball (with SHA-256 verification):**
   ```bash
   curl -fsSLO https://github.com/taskero-dk/skole-parser/releases/download/v0.3.3/skole-parser-0.3.3.tgz
   sha256sum skole-parser-0.3.3.tgz   # compare with the SHA-256 published in the v0.3.3 release notes
   npm install ./skole-parser-0.3.3.tgz
   ```
2. **Prebuilt GitHub Tag (`#v0.3.3`):**
   ```bash
   npm install github:taskero-dk/skole-parser#v0.3.3
   ```
3. **npm Registry Readiness:** `package.json` includes `"publishConfig": { "access": "public", "provenance": true }` for public npm publishing.

---

## Open CPU Model Weights (`SkoleGateV7`, MIT)

Alongside the deterministic parser, we publish the pre-trained weights for our compact **26 MB Danish CPU sentence classifier (`SkoleGateV7`)** under the **MIT License** on GitHub Releases ([`skole-gate-v7`](https://github.com/taskero-dk/skole-parser/releases/tag/skole-gate-v7)):

- **Base Model:** `Maltehb/aelaectra-danish-electra-small-cased` (MIT)
- **Labels & Thresholds:** `["stoej", "pakke", "opgave", "aendring"]` · `maxLength: 96` · recommended thresholds `noiseThreshold: 0.80` / `rescueThreshold: 0.99` (integrates directly with `applyOnnxGateToActions` and `extractOnnxRescueCandidates` in `skole-parser/core`)
- **Training Provenance:** 13,019 labeled Danish lines built strictly from public Danish school documents, synthetic examples, and synthetic OCR noise with automated anti-echo and PII verification (never trained on users' live Aula data)
- **Artifacts & SHA-256:** `skole-gate-v7-fp16.onnx` (`27,777,267` bytes, ~15-25 ms/line on CPU via ONNX Runtime on Android/desktop or Core ML on iOS) - SHA-256 `3db5377f3caa9bf9ac68717efe2b14feb635b0a167ff8502be23057286cdc239`, bundled with `vocab.txt` and `model_meta.json`

---

## Verifiable Zero-Network & Zero-Dependency Guarantee

- `package.json` has zero runtime dependencies (omits any `dependencies` field).
- Static audit command:
  ```bash
  grep -rnE "fetch|XMLHttpRequest|WebSocket|http|node:" src/
  ```
  Returns only pure URL-matching regex patterns across 9 `src/` files (zero HTTP clients, telemetry, file I/O, or Node built-ins).
- Enforced automatically on every test run in [`test/core-aula-ocr-compat.test.ts`](test/core-aula-ocr-compat.test.ts).

---

## License, Governance & Engine-First Ecosystem (`MIT` + `AGPLv3`)

- **`skole-parser` & `SkoleGateV7` (MIT, 0 CLA):** Independent zero-cloud Danish parsing engine and 26 MB CPU model weights under the [MIT License](LICENSE), versioned independently in [CHANGELOG.md](CHANGELOG.md) with no Contributor License Agreement required. Built for reuse across mobile apps, self-hosted local smart-home engines (`aula-local-engine` / `aula-smart-ha`), family calendars, and automation pipelines. See [CONTRIBUTING.md](CONTRIBUTING.md) and [SECURITY.md](SECURITY.md).
- **Taskero Mobile App (100 % Free, AGPLv3):** [github.com/taskero-dk/taskero](https://github.com/taskero-dk/taskero) is a 100 % free, ad-free, account-free mobile app under **GNU AGPLv3** (`AGPL-3.0-or-later`) with Aula, 5 weekly-plan providers, Holdsport, custom recurring reminders (`+Husk`), and offline OCR. Download free with zero login via [Apple App Store](https://apps.apple.com/dk/app/taskero/id6840177449), 1-click Android APK at [taskero.dk/beta/apk](https://taskero.dk/beta/apk), and Google Play.
- **Roadmap:** Publish directly to the public npm registry with provenance attestation, expand the `bench/` synthetic corpus across additional Danish school platforms and degraded OCR patterns, and continue refining `prompts.ts` + post-layer normalization for compact on-device models.

*Taskero and `skole-parser` are independent parent tools and are not affiliated with KOMBIT A/S, Aula, or MitID.*
