# skole-parser

[English documentation (README.md)](README.md)

**Deterministisk, afhængighedsfri dansk skole- og forældretekst-parser under MIT-licens.**

`skole-parser` er motoren bag [Taskero](https://github.com/taskero-dk/taskero) (*"Skoletaske + Ro"*). Biblioteket udtrækker konkrete handlinger fra danske ugeplaner, Aula-tråde, beskeder og OCR-scannede *skole sedler* — **100 % lokalt** med **0 netværkskald** og **0 runtime-afhængigheder** (`Node >= 18`, React Native / Hermes og browsere).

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
    "id": "ecd7aad330902b93",
    "source": "prose",
    "date": "2026-11-27",
    "deadline": null,
    "type": "husk",
    "title": "Juleklip fredag 27/11 kl. 14:00-16:00 i festsalen",
    "timePlace": "kl. 14:00-16:00",
    "rsvpPhone": null,
    "mobilePayBox": null,
    "amountDkk": null,
    "url": null,
    "quote": "Emil (0. kl.): Juleklip fredag 27/11 kl. 14:00-16:00 i festsalen.",
    "prepLeadDays": 1,
    "smsRsvpHref": null,
    "child": "Emil"
  },
  {
    "id": "97541a31524bc6f1",
    "source": "prose",
    "date": "2026-11-27",
    "deadline": null,
    "type": "husk",
    "title": "Husk saks og lim",
    "timePlace": null,
    "rsvpPhone": null,
    "mobilePayBox": null,
    "amountDkk": null,
    "url": null,
    "quote": "Husk saks og lim.",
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

Kør `npm run bench` mod det 60-cases anonymiserede syntetiske korpus i `bench/` (EasyIQ, MinUddannelse, Meebook, Docendo, SystematicMomo, Aula og OCR-sedler) samt de 37 testfiler i `test/`:

| Category | Cases | Expected | Predicted | TP | FP | FN | Precision | Recall | F1 | Critical Recall | Noise Rejection |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| ugeplan | 30 | 50 | 47 | 46 | 1 | 4 | 97.9% | 92.0% | 94.8% | 91.7% | 100.0% |
| aula_message | 10 | 10 | 9 | 9 | 0 | 1 | 100.0% | 90.0% | 94.7% | 100.0% | 100.0% |
| ocr_slip | 10 | 10 | 10 | 9 | 1 | 1 | 90.0% | 90.0% | 90.0% | 100.0% | 100.0% |
| adversarial_noise | 10 | 1 | 1 | 1 | 0 | 0 | 100.0% | 100.0% | 100.0% | 100.0% | 100.0% |
| **Overall** | 60 | 71 | 67 | 65 | 2 | 6 | 97.0% | 91.5% | 94.2% | 95.0% | 100.0% |

- **Samlet resultat:** `60` cases, `71` forventede handlinger, `67` forudsagte (`65` TP, `2` FP, `6` FN) - **Precision `97.0%`**, **Recall `91.5%`**, **F1 `94.2%`**, **Critical-Deadline Recall `95.0%` (`38/40`)**, **Noise-Trap Rejection `100.0%` (`14/14`)**.

---

## Installation (`Node >= 18`), Nul-netværk & Licens

Release-tags indeholder prækompileret `dist/` (`.js` + `.d.ts`) til `Node >= 18`, React Native / Hermes og browsere (`"dependencies": {}`):

```bash
# 1) Verificérbar release-tarball (tjek SHA-256 mod release-noterne)
curl -fsSLO https://github.com/taskero-dk/skole-parser/releases/download/v0.3.1/skole-parser-0.3.1.tgz
sha256sum skole-parser-0.3.1.tgz
npm install ./skole-parser-0.3.1.tgz

# 2) Eller direkte via præbygget GitHub-tag
npm install github:taskero-dk/skole-parser#v0.3.1
```

- **Nul-netværksgaranti:** Kør `grep -rnE "fetch|XMLHttpRequest|WebSocket|http|node:" src/` og `npm test` (`test/core-aula-ocr-compat.test.ts`) for at verificere 0 netværks- og Node-afhængigheder i `src/`.
- **Licens & governance:** `skole-parser` er selvstændig **MIT** uden CLA (se [CHANGELOG.md](CHANGELOG.md), [CONTRIBUTING.md](CONTRIBUTING.md) og [SECURITY.md](SECURITY.md)). Mobilappen [Taskero](https://github.com/taskero-dk/taskero) er **AGPLv3**, og kommerciel distribution via [taskero.dk](https://taskero.dk) finansierer vedligeholdelsen.

*Taskero og `skole-parser` er uafhængige værktøjer og er ikke tilknyttet KOMBIT A/S, Aula eller MitID.*
