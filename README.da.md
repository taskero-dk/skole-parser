# skole-parser

[English documentation (README.md)](README.md)

**Deterministisk, afhængighedsfri dansk skole- og forældretekst-parser under MIT-licens.**

`skole-parser` udtrækker datoer, frister, husketing, skemaændringer og forældreopgaver fra danske ugeplaner, Aula-tråde, beskeder og OCR-scannede skolesedler - **100 % lokalt** med **0 netværkskald** og **0 runtime-afhængigheder** (`Node >= 18`, React Native / Hermes og browsere). Biblioteket bruges i den gratis open source-mobilapp [Taskero](https://github.com/taskero-dk/taskero) (GNU AGPLv3) samt i selvhostede lokale smart-home-motorer (`aula-local-engine` / `aula-smart-ha`), familiekalendere og lokale automatiseringer.

> **Bemærk om installation:** `skole-parser` er endnu ikke publiceret på npm. Pakken installeres direkte fra [GitHub Release-tarball eller tag (`v0.3.5`)](#installation-node--18-nul-netværk--licens) nedenfor.

---

## Hurtigt eksempel (`skole-parser/core` & `skole-parser/aula`)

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

Præcist JSON-output fra `extractHeuristicActions(...)`:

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

## Arkitektur: `./core` vs. `./aula`, intern 3-trins pipeline & OCR-kontrakt

- **`skole-parser/core`:** Ren dansk tekst- og datoparser (`extractHeuristicActions`, `normalizeOcrText`, `prepareTextChunks`, `parseDanishDate`, `applyOnnxGateToActions`, `extractOnnxRescueCandidates`, `buildTextExtractionPrompt`, `buildCompactExtractionPrompt`, `buildImageExtractionPrompt`, `normalizeLlmOutput`, `dedupeActions`, `buildIcsCalendar`) helt uden SFO-tilstande eller app-specifikke hjælpere.
- **`skole-parser/aula`:** Valgfri hjælpere til Aula og familie-apps (`shouldFlipToTomorrow` med konfigurerbare `checkedOutStates` / `noisyPresenceStates`, `deriveTimetableGearFallbacks` med konfigurerbare `gearRules`, `extractUgeplanTimetableLessons`, `resolveDefaultPlanWeek`, `classifyAudienceStream`, `resolveActionCompletionKind` og `reconcileFamilyAulaPlan`). Roden `"skole-parser"` re-eksporterer alt bagudkompatibelt samt sikkerhedsvagter (`isHardAnchoredOnnxAction`, `isUsablePhotoOcrText`).
- **Intern 3-trins pipeline (Mobil Lag 1):** Biblioteket arbejder i tre deterministiske trin: **Trin 1** forbehandling, 2-spaltet PDF-opretning og OCR-oprydning (`pre-layer.ts`, `ocr-clean.ts`, `pdf-layout-normalize.ts`) -> **Trin 2** heuristisk udtræk og valgfri lokal AI-kobling (`heuristic-extractor.ts`, `onnx-gate-candidates.ts`, `prompts.ts`, `llm-json.ts`) -> **Trin 3** dansk datogrunding, deduplisering og `.ics`-eksport (`post-layer.ts`, `danish-date.ts`, `dedupe.ts`, `reconcile-plan.ts`, `ics.ts`). I Taskero-mobilappen udgør hele `skole-parser` **Lag 1**, efterfulgt af **Lag 2** (`SkoleGateV7` ONNX/Core ML, slået til som standard) og valgfrit **Lag 3** (tilvalg af lokal LLM, slået fra som standard ved Aula- og ugeplansynk).
- **OCR-kontrakt (`normalizeOcrText`):** Samler bindestreger over linjeskift (`fødsels-\ndag` -> `fødselsdag`), retter `O`/`l`-fejl i eksplicitte danske datoer og klokkeslæt (`kl. l4:OO` -> `kl. 14:00`, `d. l5/l2` -> `d. 15/12`) og fjerner støjstreger fra `PdfBox-Android`, ML Kit, Apple Vision, PdfRenderer, PDFKit og Tesseract. Kører automatisk ved `source: "photo"` eller `normalizeOcr: true`.
- **Begrænsninger & vigtige frister:** Deterministiske regler har en naturlig lang hale på utraditionelt formuleret prosa og meget støjet OCR. Ved betalinger, ture og SU-frister bør `./core` kombineres med **`SkoleGateV7`** (`applyOnnxGateToActions` / `extractOnnxRescueCandidates`) og/eller en valgfri lokal LLM (`prompts.ts` + `normalizeLlmOutput`) samt manuel bekræftelse før lagring.

---

## Syntetisk regressions-benchmark (`npm run bench`)

Kør `npm run bench` for at tjekke **ren deterministisk `skole-parser` (uden ONNX / `SkoleGateV7`)** mod det 100-cases anonymiserede syntetiske regressionskorpus i `bench/` (EasyIQ inkl. `0128` udskoling, MinUddannelse, Meebook, Docendo, SystematicMomo, Aula, dagtilbud, flerspaltede PDF'er, krøllede OCR-sedler, samtykke/betaling og idrætsaflysninger) samt de 44 testfiler i `test/`.

> **Bemærk om benchmarkets afgrænsning:** `bench/` er et internt **syntetisk regressions-benchmark**, ikke et uafhængigt/unseen holdout-sæt. Flere cases overlapper mønstre fra unit-tests i `test/`, så tallene måler regressionssikring - ikke generalisering til ukendte skoler.

| Category | Cases | Expected | Predicted | TP | FP | FN | Precision | Recall | F1 | Critical Recall | Noise Rejection |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| ugeplan | 50 | 83 | 80 | 79 | 1 | 4 | 98.8% | 95.2% | 96.9% | 95.9% | 100.0% |
| aula_message | 18 | 20 | 19 | 19 | 0 | 1 | 100.0% | 95.0% | 97.4% | 100.0% | 100.0% |
| ocr_slip | 16 | 17 | 17 | 16 | 1 | 1 | 94.1% | 94.1% | 94.1% | 100.0% | 100.0% |
| adversarial_noise | 16 | 2 | 2 | 2 | 0 | 0 | 100.0% | 100.0% | 100.0% | 100.0% | 100.0% |
| **Overall** | 100 | 122 | 118 | 116 | 2 | 6 | 98.3% | 95.1% | 96.7% | 97.5% | 100.0% |

- **Samlet resultat (kun deterministisk `skole-parser`, uden ONNX):** `100` cases, `122` forventede handlinger, `118` forudsagte (`116` TP, `2` FP, `6` FN) - **Precision `98.3%`**, **Recall `95.1%`**, **F1 `96.7%`**, **Critical-Deadline Recall `97.5%` (`79/81`)**, **Noise-Trap Rejection `100.0%` (`20/20`)**, `~3 ms/case`.

---

## Åbne CPU-modelvægte (`SkoleGateV7`, MIT)

Ud over den deterministiske parser udgiver vi FP16-vægtene til en kompakt **`26,49 MiB` (`27,78 MB`) dansk CPU-klassifikator (`SkoleGateV7`)** under **MIT-licens** i GitHub Releases ([`skole-gate-v7`](https://github.com/taskero-dk/skole-parser/releases/tag/skole-gate-v7)):

- **Basemodel:** `Maltehb/aelaectra-danish-electra-small-cased` (MIT)
- **Klasser & tærskler:** `["stoej", "pakke", "opgave", "aendring"]` · `maxLength: 96` · driftstærskler `noiseThreshold: 0.80` / `rescueThreshold: 0.99` (passer direkte til `applyOnnxGateToActions` / `extractOnnxRescueCandidates` i `skole-parser/core`)
- **Træningsdata:** 13.019 mærkede danske sætninger bygget på offentlige danske skoledokumenter, syntetiske eksempler og syntetisk OCR-støj med automatisk PII- og overlap-kontrol mod holdout-sæt (aldrig på brugeres live Aula-data)
- **Fil, størrelse & latenstid:** `skole-gate-v7-fp16.onnx` (`27.777.267` bytes = `26,49 MiB` / `27,78 MB` FP16; `~15 ms/sætning` varmt snit, `~115 ms` p50 for en 8-sætningers batch på Pixel 8 Pro CPU via ONNX Runtime, eller konverteret til Apple Core ML på iOS) - SHA-256 `3db5377f3caa9bf9ac68717efe2b14feb635b0a167ff8502be23057286cdc239` (sammen med `vocab.txt` og `model_meta.json`)

---

## Installation (`Node >= 18`), Nul-netværk & Licens

Release-tags indeholder prækompileret `dist/` (`.js` + `.d.ts`) til `Node >= 18`, React Native / Hermes og browsere (ingen runtime-afhængigheder):

```bash
# 1) Release-tarball (tjek SHA-256 mod release-noterne)
curl -fsSLO https://github.com/taskero-dk/skole-parser/releases/download/v0.3.5/skole-parser-0.3.5.tgz
sha256sum skole-parser-0.3.5.tgz
npm install ./skole-parser-0.3.5.tgz

# 2) Eller direkte via præbygget GitHub-tag
npm install github:taskero-dk/skole-parser#v0.3.5
```

- **Nul-netværksgaranti:** Kør `grep -rnE "fetch|XMLHttpRequest|WebSocket|http|node:" src/` og `npm test` (`test/core-aula-ocr-compat.test.ts`) for at verificere 0 netværks- og Node-afhængigheder i `src/`.
- **Licens & projekter:** `skole-parser` og CPU-vægtene (`SkoleGateV7`, `26,49 MiB` / `27,78 MB`) udgives under [MIT-licens](LICENSE) uden CLA (se [CHANGELOG.md](CHANGELOG.md), [CONTRIBUTING.md](CONTRIBUTING.md) og [SECURITY.md](SECURITY.md)). Bruges af den gratis open source-mobilapp [Taskero](https://github.com/taskero-dk/taskero) (GNU AGPLv3; live i [Apple App Store](https://apps.apple.com/dk/app/taskero/id6840177449), 1-kliks Android APK på [taskero.dk/beta/apk](https://taskero.dk/beta/apk), Google Play-godkendelse afventer) samt selvhostede lokale smart-home-motorer (`aula-local-engine` / `aula-smart-ha`).

*Taskero og `skole-parser` er uafhængige værktøjer og er ikke tilknyttet KOMBIT A/S, Aula eller MitID.*
