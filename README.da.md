# skole-parser

[English documentation (README.md)](README.md)

**Deterministisk, afhængighedsfri dansk skole- og forældretekst-parser under MIT-licens.**

`skole-parser` er den fælles, 100 % lokale danske skoleparser bag den gratis open source-mobilapp [Taskero](https://github.com/taskero-dk/taskero) (*"Skoletaske + Ro"*, GNU AGPLv3) samt selvhostede smart-home-motorer (`aula-local-engine` / `aula-smart-ha`), familiekalendere og lokale automatiseringer. Biblioteket udtrækker konkrete handlinger fra danske ugeplaner, Aula-tråde, beskeder og OCR-scannede *skole sedler* - **100 % lokalt** med **0 netværkskald** og **0 runtime-afhængigheder** (`Node >= 18`, React Native / Hermes og browsere).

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

## Arkitektur: `./core` vs. `./aula` & OCR-kontrakt

- **`skole-parser/core`:** Ren dansk tekst- og datoparser (`extractHeuristicActions`, `normalizeOcrText`, `prepareTextChunks`, `parseDanishDate`, `buildTextExtractionPrompt`, `buildCompactExtractionPrompt`, `buildImageExtractionPrompt`, `normalizeLlmOutput`, `dedupeActions`, `buildIcsCalendar`) helt uden SFO-tilstande eller app-specifikke hjælpere.
- **`skole-parser/aula`:** Valgfri hjælpere til Aula og familie-apps (`shouldFlipToTomorrow` med konfigurerbare `checkedOutStates` / `noisyPresenceStates`, `deriveTimetableGearFallbacks` med konfigurerbare `gearRules`, `extractUgeplanTimetableLessons`, `resolveDefaultPlanWeek`, `classifyAudienceStream` og `resolveActionCompletionKind`). Roden `"skole-parser"` re-eksporterer alt bagudkompatibelt.
- **OCR-kontrakt (`normalizeOcrText`):** Samler bindestreger over linjeskift (`fødsels-\ndag` -> `fødselsdag`), retter `O`/`l`-fejl i eksplicitte danske datoer og klokkeslæt (`kl. l4:OO` -> `kl. 14:00`, `d. l5/l2` -> `d. 15/12`) og fjerner støjstreger fra `PdfBox-Android`, ML Kit, Apple Vision, PdfRenderer og PDFKit. Kører automatisk ved `source: "photo"` eller `normalizeOcr: true`.
- **Begrænsninger & kritiske frister:** Deterministiske regler har en naturlig lang hale på utraditionelt formuleret prosa og meget støjet OCR. Ved betalinger, ture og SU-frister bør `./core` kombineres med Lag 2 lokal LLM (`prompts.ts` + `normalizeLlmOutput`) og manuel bekræftelse før lagring.

---

## Evalueringsbenchmark (`npm run bench`)

Kør `npm run bench` mod det 100-cases anonymiserede syntetiske korpus i `bench/` (EasyIQ inkl. `0128` udskoling, MinUddannelse, Meebook, Docendo, SystematicMomo, Aula, dagtilbud, flerspaltede PDF'er, krøllede OCR-sedler, samtykke/betaling og idrætsaflysninger) samt de 41 testfiler i `test/`:

| Category | Cases | Expected | Predicted | TP | FP | FN | Precision | Recall | F1 | Critical Recall | Noise Rejection |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| ugeplan | 50 | 83 | 80 | 79 | 1 | 4 | 98.8% | 95.2% | 96.9% | 95.9% | 100.0% |
| aula_message | 18 | 20 | 19 | 19 | 0 | 1 | 100.0% | 95.0% | 97.4% | 100.0% | 100.0% |
| ocr_slip | 16 | 17 | 17 | 16 | 1 | 1 | 94.1% | 94.1% | 94.1% | 100.0% | 100.0% |
| adversarial_noise | 16 | 2 | 2 | 2 | 0 | 0 | 100.0% | 100.0% | 100.0% | 100.0% | 100.0% |
| **Overall** | 100 | 122 | 118 | 116 | 2 | 6 | 98.3% | 95.1% | 96.7% | 97.5% | 100.0% |

- **Samlet resultat:** `100` cases, `122` forventede handlinger, `118` forudsagte (`116` TP, `2` FP, `6` FN) - **Precision `98.3%`**, **Recall `95.1%`**, **F1 `96.7%`**, **Critical-Deadline Recall `97.5%` (`79/81`)**, **Noise-Trap Rejection `100.0%` (`20/20`)**.

---

## Åbne CPU-modelvægte (`SkoleGateV7`, MIT)

Ud over den deterministiske parser udgiver vi vægtene til vores kompakte **26 MB danske CPU-klassifikator (`SkoleGateV7`)** under **MIT-licens** i GitHub Releases ([`skole-gate-v7`](https://github.com/taskero-dk/skole-parser/releases/tag/skole-gate-v7)):

- **Basemodel:** `Maltehb/aelaectra-danish-electra-small-cased` (MIT)
- **Klasser & tærskler:** `["stoej", "pakke", "opgave", "aendring"]` · `maxLength: 96` · anbefalede driftstærskler `noiseThreshold: 0.80` / `rescueThreshold: 0.99` (passer direkte til `applyOnnxGateToActions` / `extractOnnxRescueCandidates` i `skole-parser/core`)
- **Træningsdata:** 13.019 mærkede danske sætninger bygget udelukkende på offentlige danske skoledokumenter, syntetiske eksempler og syntetisk OCR-støj med automatisk anti-ekko- og PII-kontrol (aldrig på brugeres live Aula-data)
- **Fil & SHA-256:** `skole-gate-v7-fp16.onnx` (`27.777.267` bytes, ~15-25 ms pr. linje på CPU via ONNX Runtime på Android/desktop eller Core ML på iOS) - SHA-256 `3db5377f3caa9bf9ac68717efe2b14feb635b0a167ff8502be23057286cdc239` (sammen med `vocab.txt` og `model_meta.json`)

---

## Installation (`Node >= 18`), Nul-netværk & Licens

Release-tags indeholder prækompileret `dist/` (`.js` + `.d.ts`) til `Node >= 18`, React Native / Hermes og browsere (ingen runtime-afhængigheder):

```bash
# 1) Verificérbar release-tarball (tjek SHA-256 mod release-noterne)
curl -fsSLO https://github.com/taskero-dk/skole-parser/releases/download/v0.3.3/skole-parser-0.3.3.tgz
sha256sum skole-parser-0.3.3.tgz
npm install ./skole-parser-0.3.3.tgz

# 2) Eller direkte via præbygget GitHub-tag
npm install github:taskero-dk/skole-parser#v0.3.3
```

- **Nul-netværksgaranti:** Kør `grep -rnE "fetch|XMLHttpRequest|WebSocket|http|node:" src/` og `npm test` (`test/core-aula-ocr-compat.test.ts`) for at verificere 0 netværks- og Node-afhængigheder i `src/`.
- **Licens & governance:** `skole-parser` og CPU-vægtene (`SkoleGateV7`) udgives under **MIT-licens** uden CLA (se [CHANGELOG.md](CHANGELOG.md), [CONTRIBUTING.md](CONTRIBUTING.md) og [SECURITY.md](SECURITY.md)), bygget til genbrug i mobilapps, lokale smart-home-motorer (`aula-local-engine` / `aula-smart-ha`) og automatiseringer. Mobilappen [Taskero](https://github.com/taskero-dk/taskero) er **100 % gratis, reklamefri og open source (AGPLv3)** med Aula, Holdsport, `+Husk` og lokal OCR - hentes direkte uden konto via [Apple App Store](https://apps.apple.com/dk/app/taskero/id6840177449), 1-kliks Android APK på [taskero.dk/beta/apk](https://taskero.dk/beta/apk) og Google Play.

*Taskero og `skole-parser` er uafhængige værktøjer og er ikke tilknyttet KOMBIT A/S, Aula eller MitID.*
