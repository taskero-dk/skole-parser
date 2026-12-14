# skole-parser

[Dansk dokumentation (README.da.md)](README.da.md)

**Zero-dependency, offline-first Danish school & Aula message parser under the MIT license.**

`skole-parser` extracts dates, deadlines, packing items, schedule changes, and parent tasks from Danish school weekly plans (*ugeplaner*), Aula threads, messages, and OCR-scanned flyers (*skolesedler*) with **0 network calls** and **0 runtime dependencies**. It is used in the free, open-source [Taskero](https://github.com/taskero-dk/taskero) mobile app (GNU AGPLv3) as well as local Home Assistant tools ([aula-local-engine](https://github.com/DKAnord/aula-local-engine) and [aula-smart-ha](https://github.com/DKAnord/aula-smart-ha)).

> **Installation note:** `skole-parser` is not yet published on the public npm registry. Install it directly from a [GitHub Release tarball or tag (`v0.3.4`)](#installation--runtime-compatibility-node--18-react-native--hermes-browsers) below.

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
| `"skole-parser/core"` | Pure Danish parsing, dates, OCR cleanup, ONNX gate fusion hooks, LLM prompt contracts, deduplication, `.ics` export (0 SFO/UI assumptions) | `extractHeuristicActions`, `normalizeOcrText`, `prepareTextChunks`, `stripTimetableBoilerplate`, `extractStructuredCalendar`, `parseDanishDate`, `groundDate`, `extractOnnxRescueCandidates`, `applyOnnxGateToActions`, `buildTextExtractionPrompt`, `buildCompactExtractionPrompt`, `buildImageExtractionPrompt`, `parseLlmResponse`, `normalizeLlmOutput`, `dedupeActions`, `buildIcsCalendar` |
| `"skole-parser/aula"` | Optional Aula / daily-prep companion helpers | `shouldFlipToTomorrow`, `deriveTimetableGearFallbacks`, `extractUgeplanTimetableLessons`, `resolveDefaultPlanWeek`, `classifyAudienceStream`, `resolveActionCompletionKind`, `TIMETABLE_GEAR_RULES` |
| `"skole-parser"` | Full backwards-compatible barrel | Re-exports everything from `./core` and `./aula` (`generateIcs` alias preserved) |

### Caller-Configurable Companions (`./aula`)

- `shouldFlipToTomorrow({ presenceState, isEveningWindow, checkedOutStates, noisyPresenceStates })` defaults to Danish SFO presence strings (such as `"Tjekket ud"`, `"Hentet"`, and `"Gået"`), and accepts caller-supplied `checkedOutStates` / `noisyPresenceStates` iterables to adapt to any institution or locale without modifying library code.
- `deriveTimetableGearFallbacks(lessons, existingActions, { gearRules, ... })` defaults to `TIMETABLE_GEAR_RULES` (`idraet`, `svoemning`, `udeskole`, `bibliotek`) and accepts custom `gearRules?: GearRule[]`, theme-week exclusions, cancellations, and excursion overrides.

### 3-Layer Pipeline

1. **Layer 1 - Deterministic Preprocessing & OCR Cleanup (`pre-layer.ts`, `ocr-clean.ts`, `pdf-layout-normalize.ts`):** Normalizes OCR glitches (`normalizeOcrText`), de-columnizes 2-column PDF text, strips hourly timetable rows and EasyIQ boilerplate (`stripTimetableBoilerplate`), extracts structured calendar lines (`extractStructuredCalendar`), and chunks prose (`<= 2.8 KB`) with FNV-1a hashes (`hashContent`).
2. **Layer 2 - Heuristic Extractor + Optional Local AI (`heuristic-extractor.ts`, `onnx-gate-candidates.ts`, `prompts.ts`, `llm-json.ts`):** Runs offline heuristics (`extractHeuristicActions`), optionally fused with a local CPU sentence classifier (`applyOnnxGateToActions` / `SkoleGateV7`) or an on-device LLM via `buildTextExtractionPrompt` / `buildCompactExtractionPrompt` / `buildImageExtractionPrompt` with JSON recovery (`parseLlmResponse`).
3. **Layer 3 - Danish Grounding, Deduplication & Export (`post-layer.ts`, `danish-date.ts`, `date-grounding.ts`, `dedupe.ts`, `reconcile-plan.ts`, `ics.ts`):** Resolves `DD/MM` dates across school-year rollovers (`resolveSchoolYearDate`, `groundDate`), extracts 8-digit RSVP phone links (`smsRsvpHref`), MobilePay boxes (`mobilePayBox`), and DKK amounts (`amountDkk`), merges/deduplicates reminders (`dedupeActions`), and exports RFC 5545 calendars (`buildIcsCalendar`).

---

## Synthetic Regression Benchmark (`npm run bench`)

Run `npm run bench` (source in [`bench/`](bench/)) to check deterministic rule extraction across a **100-case anonymized synthetic regression corpus** spanning EasyIQ (including `0128` udskoling assignments), MinUddannelse, Meebook, Docendo, SystematicMomo, Aula threads, daycare (`dagtilbud`) notes, multi-column PDFs, crumpled OCR flyers (`æ/ø/å` noise), explicit `samtykke`/payment grouping, PE omission vs. cancellation, and noise traps.

> **Note on benchmark scope:** `bench/` is an internal **synthetic regression benchmark**, not an independent unseen holdout evaluation. Many cases overlap patterns covered by unit tests in `test/`, so these scores guard against regressions rather than measuring generalization to unseen schools.

| Category | Cases | Expected | Predicted | TP | FP | FN | Precision | Recall | F1 | Critical Recall | Noise Rejection |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| ugeplan | 50 | 83 | 80 | 79 | 1 | 4 | 98.8% | 95.2% | 96.9% | 95.9% | 100.0% |
| aula_message | 18 | 20 | 19 | 19 | 0 | 1 | 100.0% | 95.0% | 97.4% | 100.0% | 100.0% |
| ocr_slip | 16 | 17 | 17 | 16 | 1 | 1 | 94.1% | 94.1% | 94.1% | 100.0% | 100.0% |
| adversarial_noise | 16 | 2 | 2 | 2 | 0 | 0 | 100.0% | 100.0% | 100.0% | 100.0% | 100.0% |
| **Overall** | 100 | 122 | 118 | 116 | 2 | 6 | 98.3% | 95.1% | 96.7% | 97.5% | 100.0% |

- **Benchmark files (`bench/`):** `bench/types.ts`, `bench/corpus-ugeplaner.ts` (30 baseline weekly-plan cases), `bench/corpus-extended-ugeplaner.ts` (20 extended weekly-plan, PDF, udskoling, PE, and daycare cases), `bench/corpus-messages-ocr.ts` (30 baseline message, OCR slip, and noise cases), `bench/corpus-extended-messages-ocr.ts` (20 extended samtykke, payment, daycare, crumpled OCR, and noise cases), and `bench/run-bench.ts`.

### Unit & Regression Suite (`test/` - 44 Files)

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

1. Pair `skole-parser/core` with the optional local CPU classifier (`SkoleGateV7` via `applyOnnxGateToActions`) or a local LLM (`prompts.ts` + `normalizeLlmOutput`).
2. Present a **human-in-the-loop confirmation step** before saving deadlines or notifications.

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
   curl -fsSLO https://github.com/taskero-dk/skole-parser/releases/download/v0.3.4/skole-parser-0.3.4.tgz
   sha256sum skole-parser-0.3.4.tgz
   npm install ./skole-parser-0.3.4.tgz
   ```
2. **Prebuilt GitHub Tag (`#v0.3.4`):**
   ```bash
   npm install github:taskero-dk/skole-parser#v0.3.4
   ```

---

## Open CPU Model Weights (`SkoleGateV7`, MIT)

Alongside the deterministic parser, we publish the weights for a compact **~26.5 MiB Danish CPU sentence classifier (`SkoleGateV7`)** under the **MIT License** on GitHub Releases ([`skole-gate-v7`](https://github.com/taskero-dk/skole-parser/releases/tag/skole-gate-v7)):

- **Base Model:** `Maltehb/aelaectra-danish-electra-small-cased` (MIT)
- **Labels & Thresholds:** `["stoej", "pakke", "opgave", "aendring"]` · `maxLength: 96` · operating thresholds `noiseThreshold: 0.80` / `rescueThreshold: 0.99` (integrates directly with `applyOnnxGateToActions` and `extractOnnxRescueCandidates` in `skole-parser/core`)
- **Training Data:** 13,019 labeled Danish lines built from public Danish school documents, synthetic examples, and synthetic OCR noise with automated PII and holdout-overlap checks (never trained on users' live Aula data)
- **Artifacts & SHA-256:** `skole-gate-v7-fp16.onnx` (`27,777,267` bytes, ~15-25 ms/line on desktop CPU via ONNX Runtime, or converted to Core ML on iOS) - SHA-256 `3db5377f3caa9bf9ac68717efe2b14feb635b0a167ff8502be23057286cdc239`, bundled with `vocab.txt` and `model_meta.json`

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

- **`skole-parser` & `SkoleGateV7` (MIT):** Released under the [MIT License](LICENSE) and versioned in [CHANGELOG.md](CHANGELOG.md). See [CONTRIBUTING.md](CONTRIBUTING.md) and [SECURITY.md](SECURITY.md).
- **Consumers:** Used by the free, open-source [Taskero](https://github.com/taskero-dk/taskero) mobile app (GNU AGPLv3; iOS App Store live, Android APK, Google Play coming soon) and the MIT Home Assistant projects [aula-local-engine](https://github.com/DKAnord/aula-local-engine) and [aula-smart-ha](https://github.com/DKAnord/aula-smart-ha).

*Taskero and `skole-parser` are independent parent tools and are not affiliated with KOMBIT A/S, Aula, or MitID.*
