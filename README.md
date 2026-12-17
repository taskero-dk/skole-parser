# skole-parser

[Dansk dokumentation (README.da.md)](README.da.md)

**Zero-dependency, offline-first Danish school & Aula message parser under the MIT license.**

`skole-parser` extracts dates, deadlines, packing items, schedule changes, and parent tasks from Danish school weekly plans (*ugeplaner*), Aula threads, messages, and OCR-scanned flyers (*skolesedler*) with **0 network calls** and **0 runtime dependencies**. It powers the 100 % free, open-source [Taskero](https://github.com/taskero-dk/taskero) mobile app (GNU AGPLv3) as well as self-hosted local smart-home engines (`aula-local-engine` / `aula-smart-ha`), family calendars, and automation tools.

> **Installation note:** `skole-parser` is not yet published on the public npm registry. Install it directly from a [GitHub Release tarball or tag (`v0.3.7`)](#installation--runtime-compatibility-node--18-react-native--hermes-browsers) below.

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

`skole-parser` separates general Danish text parsing from optional family-app / Aula workflow helpers while keeping the root `"skole-parser"` entrypoint backwards compatible:

| Subpath | Purpose | Key Exports |
| --- | --- | --- |
| `"skole-parser/core"` | Pure Danish parsing, dates, OCR cleanup, ONNX gate adapters, LLM prompt contracts, deduplication, `.ics` export (0 SFO/UI assumptions) | `extractHeuristicActions`, `normalizeOcrText`, `prepareTextChunks`, `stripTimetableBoilerplate`, `extractStructuredCalendar`, `parseDanishDate`, `groundDate`, `applyOnnxGateToActions`, `extractOnnxRescueCandidates`, `buildTextExtractionPrompt`, `buildCompactExtractionPrompt`, `buildImageExtractionPrompt`, `parseLlmResponse`, `normalizeLlmOutput`, `dedupeActions`, `buildIcsCalendar` |
| `"skole-parser/aula"` | Optional Aula / daily-prep companion helpers | `shouldFlipToTomorrow`, `deriveTimetableGearFallbacks`, `extractUgeplanTimetableLessons`, `resolveDefaultPlanWeek`, `classifyAudienceStream`, `resolveActionCompletionKind`, `reconcileFamilyAulaPlan`, `TIMETABLE_GEAR_RULES` |
| `"skole-parser"` | Full backwards-compatible barrel | Re-exports everything from `./core` and `./aula`, plus governance/OCR guards (`isHardAnchoredOnnxAction`, `isUsablePhotoOcrText`) and the `generateIcs` alias |

### Caller-Configurable Companions (`./aula`)

- `shouldFlipToTomorrow({ presenceState, isEveningWindow, checkedOutStates, noisyPresenceStates })` defaults to Danish SFO presence strings (such as `"Tjekket ud"`, `"Hentet"`, and `"Gået"`), and accepts caller-supplied `checkedOutStates` / `noisyPresenceStates` iterables to adapt to any institution or locale without modifying library code.
- `deriveTimetableGearFallbacks(lessons, existingActions, { gearRules, ... })` defaults to `TIMETABLE_GEAR_RULES` (`idraet`, `svoemning`, `udeskole`, `bibliotek`) and accepts custom `gearRules?: GearRule[]`, theme-week exclusions, cancellations, and excursion overrides.

### Internal 3-Stage Pipeline (Mobile Layer 1)

Inside `skole-parser`, parsing runs through three deterministic stages:

1. **Stage 1 - Pre-layer & OCR Cleanup (`pre-layer.ts`, `ocr-clean.ts`, `pdf-layout-normalize.ts`):** Normalizes OCR glitches (`normalizeOcrText`), de-columnizes 2-column PDF text, strips hourly timetable rows and EasyIQ boilerplate (`stripTimetableBoilerplate`), extracts structured calendar lines (`extractStructuredCalendar`), and chunks prose (`<= 2.8 KB`) with FNV-1a hashes (`hashContent`).
2. **Stage 2 - Extractor & Local AI Hooks (`heuristic-extractor.ts`, `onnx-gate-candidates.ts`, `prompts.ts`, `llm-json.ts`):** Runs offline heuristics (`extractHeuristicActions`), optionally fused with a local CPU sentence classifier (`applyOnnxGateToActions` / `SkoleGateV7`) or an on-device LLM via `buildTextExtractionPrompt` / `buildCompactExtractionPrompt` / `buildImageExtractionPrompt` with JSON recovery (`parseLlmResponse`, `escapeRawControlCharsInJsonStrings`).
3. **Stage 3 - Post-layer Grounding, Deduplication & Export (`post-layer.ts`, `danish-date.ts`, `date-grounding.ts`, `dedupe.ts`, `reconcile-plan.ts`, `ics.ts`):** Resolves `DD/MM` dates across school-year rollovers (`resolveSchoolYearDate`, `groundDate`), extracts 8-digit RSVP phone links (`smsRsvpHref`), MobilePay boxes (`mobilePayBox`), and DKK amounts (`amountDkk`), merges/deduplicates reminders (`dedupeActions`), and exports RFC 5545 calendars (`buildIcsCalendar`).

> **How this maps to the Taskero mobile app:** In [Taskero](https://github.com/taskero-dk/taskero), the entire `skole-parser` library is **Layer 1**, followed by **Layer 2** (`SkoleGateV7` ONNX / Core ML sentence classifier, active by default on prose, posts, and PDF attachments) and optional **Layer 3** (opt-in on-device LLM, off by default for Aula and weekly-plan sync).

---

## Synthetic Regression Benchmark (`npm run bench`)

Run `npm run bench` (source in [`bench/`](bench/)) to check **pure deterministic `skole-parser` (without ONNX / `SkoleGateV7`)** across a **100-case anonymized synthetic regression corpus** spanning EasyIQ (including `0128` udskoling assignments), MinUddannelse, Meebook, Docendo, SystematicMomo, Aula threads, daycare (`dagtilbud`) notes, multi-column PDFs, crumpled OCR flyers (`æ/ø/å` noise), explicit `samtykke`/payment grouping, PE omission vs. cancellation, and noise traps.

> **Note on benchmark scope:** `bench/` is an internal **synthetic regression benchmark**, not an independent unseen holdout evaluation. Many cases overlap patterns covered by unit tests in `test/`, so these scores guard against regressions rather than measuring generalization to unseen schools.

| Category | Cases | Expected | Predicted | TP | FP | FN | Precision | Recall | F1 | Critical Recall | Noise Rejection |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| ugeplan | 50 | 83 | 80 | 79 | 1 | 4 | 98.8% | 95.2% | 96.9% | 95.9% | 100.0% |
| aula_message | 18 | 20 | 19 | 19 | 0 | 1 | 100.0% | 95.0% | 97.4% | 100.0% | 100.0% |
| ocr_slip | 16 | 17 | 17 | 16 | 1 | 1 | 94.1% | 94.1% | 94.1% | 100.0% | 100.0% |
| adversarial_noise | 16 | 2 | 2 | 2 | 0 | 0 | 100.0% | 100.0% | 100.0% | 100.0% | 100.0% |
| **Overall** | 100 | 122 | 118 | 116 | 2 | 6 | 98.3% | 95.1% | 96.7% | 97.5% | 100.0% |

- **Overall metrics (`evaluatePublicCorpus()`, deterministic `skole-parser` only, no ONNX):** `100` cases, `122` expected actions, `118` predicted actions (`116` TP, `2` FP, `6` FN) - **Precision `98.3%`**, **Recall `95.1%`**, **F1 `96.7%`**, **Critical-Deadline Recall `97.5%` (`79/81`)**, **Noise-Trap Rejection `100.0%` (`20/20`)**, `~3 ms/case`.
- **Benchmark files (`bench/`):** `bench/types.ts`, `bench/corpus-ugeplaner.ts` (30 baseline weekly-plan cases), `bench/corpus-extended-ugeplaner.ts` (20 extended weekly-plan, PDF, udskoling, PE, and daycare cases), `bench/corpus-messages-ocr.ts` (30 baseline message, OCR slip, and noise cases), `bench/corpus-extended-messages-ocr.ts` (20 extended samtykke, payment, daycare, crumpled OCR, and noise cases), and `bench/run-bench.ts`.

### Unit & Regression Suite (`test/` - 44 Files)

Key suites (12 representative files shown out of 44 total in `test/`):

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
| `test/public-benchmark.test.ts` | 100-case synthetic regression floors and zero-PII phone/MobilePay hygiene checks across `src/`, `test/`, and `bench/` |

---

## Known Limitations & High-Stakes Deadlines

Deterministic regex and rule engines have a **recall long-tail** on free-form Danish prose with implicit wording (indirect reminders lacking explicit cues), unusual abbreviations, or severely degraded OCR scans.

For important deadlines - payments, field-trip permissions, and hard RSVPs - do not rely on heuristics alone:

1. Pair `skole-parser/core` with **`SkoleGateV7`** (`applyOnnxGateToActions` + `extractOnnxRescueCandidates`) for precision shielding and recall rescue, and optionally an on-device LLM (`prepareTextChunks` + `prompts.ts` normalized via `normalizeLlmOutput`).
2. Present a **human-in-the-loop confirmation step** before saving deadlines or notifications (such as Taskero's 2-step slip confirmation modal).

---

## Language Design Rationale

TypeScript symbols, types, test descriptions, and English documentation are written in **English**, while [`src/prompts.ts`](src/prompts.ts) and parsing rules are written in **Danish**:

- Compact **2B-4B on-device models** achieve higher extraction fidelity and Danish date accuracy (`DD/MM` vs US `MM/DD`) when system instructions and examples match the Danish source prose directly.
- Prompt structure and output normalization contracts are regression-tested in `test/week-prompt-menu.test.ts` and `test/post-layer-and-ics.test.ts`.

---

## OCR Input Contract (`normalizeOcrText`)

`normalizeOcrText(raw: string): string` prepares raw text from mobile OCR or PDF text layers:

- Rejoins line-wrap hyphenation (e.g. `"fødsels-\ndag"` -> `"fødselsdag"`).
- Repairs `O`/`o` -> `0` and `I`/`l` -> `1` **strictly inside explicit Danish time/date contexts** (e.g. `"kl. l4:OO"` -> `"kl. 14:00"`, `"d. l5/l2"` -> `"d. 15/12"`, `"kl. O9:3O"` -> `"kl. 09:30"`) without corrupting ordinary words (`"Ole"`, `"maj"`, `"I/O"`).
- Strips stray pipe (`|`, `¦`) and bullet artifacts while preserving meaningful line breaks.

`extractHeuristicActions` automatically invokes `normalizeOcrText` when `source: "photo"` or `normalizeOcr: true` is passed. Tested upstream text sources include **Android `PdfBox-Android`**, **Google ML Kit**, **Apple Vision**, **Android `PdfRenderer`**, **Apple `PDFKit`**, and **Tesseract OCR**.

---

## Installation & Runtime Compatibility (`Node >= 18`, React Native / Hermes, Browsers)

Release builds commit precompiled ES2022 JavaScript (`dist/*.js`) and TypeScript declarations (`dist/*.d.ts`) with `"sideEffects": false` and `"react-native"`, `"import"`, `"default"`, and `"types"` export conditions for **Node.js `>= 18`**, **React Native / Metro / Hermes**, and **modern browsers** with no TypeScript loader required.

1. **GitHub Release Tarball (verify SHA-256 against the release notes):**
   ```bash
   curl -fsSLO https://github.com/taskero-dk/skole-parser/releases/download/v0.3.7/skole-parser-0.3.7.tgz
   sha256sum skole-parser-0.3.7.tgz
   npm install ./skole-parser-0.3.7.tgz
   ```
2. **Prebuilt GitHub Tag (`#v0.3.7`):**
   ```bash
   npm install github:taskero-dk/skole-parser#v0.3.7
   ```

---

## Open CPU Model Weights (`SkoleGateV7`, MIT)

Alongside the deterministic parser, we publish the pre-trained FP16 weights for our compact **`26.49 MiB` (`27.78 MB`) Danish CPU sentence classifier (`SkoleGateV7`)** under the **MIT License** on GitHub Releases ([`skole-gate-v7`](https://github.com/taskero-dk/skole-parser/releases/tag/skole-gate-v7)):

- **Base Model:** `Maltehb/aelaectra-danish-electra-small-cased` (MIT)
- **Labels & Thresholds:** `["stoej", "pakke", "opgave", "aendring"]` · `maxLength: 96` · operating thresholds `noiseThreshold: 0.80` / `rescueThreshold: 0.99` (integrates directly with `applyOnnxGateToActions` and `extractOnnxRescueCandidates` in `skole-parser/core`)
- **Training Data:** 13,019 labeled Danish lines built from public Danish school documents, synthetic examples, and synthetic OCR noise with automated PII and holdout-overlap checks (never trained on users' live Aula data)
- **Artifacts, Size & Latency:** `skole-gate-v7-fp16.onnx` (`27,777,267` bytes = `26.49 MiB` / `27.78 MB` FP16; `~15 ms/sentence` warm average, `~115 ms` p50 for an 8-sentence batch on Pixel 8 Pro CPU via ONNX Runtime, or converted to Apple Core ML on iOS) - SHA-256 `3db5377f3caa9bf9ac68717efe2b14feb635b0a167ff8502be23057286cdc239`, bundled with `vocab.txt` and `model_meta.json`

---

## Verifiable Zero-Network & Zero-Dependency Guarantee

- `package.json` has zero runtime dependencies (omits any `dependencies` field).
- Static check:
  ```bash
  grep -rnE "fetch|XMLHttpRequest|WebSocket|http|node:" src/
  ```
  Returns only pure URL-matching regex patterns (zero HTTP clients, telemetry, file I/O, or Node built-ins).
- Enforced automatically on every test run in [`test/core-aula-ocr-compat.test.ts`](test/core-aula-ocr-compat.test.ts).

---

## License & Related Projects

- **`skole-parser` & `SkoleGateV7` (MIT):** Released under the [MIT License](LICENSE) (no Contributor License Agreement required) and versioned in [CHANGELOG.md](CHANGELOG.md). See [CONTRIBUTING.md](CONTRIBUTING.md) and [SECURITY.md](SECURITY.md).
- **Consumers:** Used by the 100 % free, open-source [Taskero](https://github.com/taskero-dk/taskero) mobile app (GNU AGPLv3; live on [Apple App Store](https://apps.apple.com/dk/app/taskero/id6840177449), 1-click Android APK at [taskero.dk/beta/apk](https://taskero.dk/beta/apk), Google Play review in progress) as well as self-hosted local smart-home engines (`aula-local-engine` / `aula-smart-ha`), family calendars, and automation pipelines.

*Taskero and `skole-parser` are independent parent tools and are not affiliated with KOMBIT A/S, Aula, or MitID.*
