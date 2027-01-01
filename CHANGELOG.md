# Changelog

All notable changes to `skole-parser` are documented in this file.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.3.10] - 2027-01-01

### Added
- **ISO-week deadline resolution (`src/danish-date.ts`):** `extractDeadlineFromText()` resolves week-only deadlines (such as `"senest i uge 3"` or `"inden uge 48"`) to the Friday of that ISO week, including Aug–Dec to Jan–Jun school-year rollover.
- **Optional Layer-1 grounding block in LLM prompts (`src/prompts.ts`):** `buildTextExtractionPrompt()` and `buildCompactExtractionPrompt()` accept an optional `groundingHint` inserted before `TEKST:` so Layer-3 local LLMs can anchor on deterministic dates, deadlines, DKK amounts, and MobilePay boxes without changing default prompt output.
- **Subset evaluation support (`bench/run-bench.ts`):** `evaluatePublicCorpus(cases?)` accepts an optional slice of benchmark cases for targeted regression tests while defaulting to the full 100-case corpus.

### Fixed
- **Cake-sale and café proceeds totals (`src/noise-recap-guards.ts`):** `isProceedsToClassFundOnly()` strips reported proceeds totals (`"gav 1.450 kr."`, `"indbragte 800 kr."`) before checking for parent payment demands.
- **Past-payment thank-you recaps (`src/noise-recap-guards.ts`):** `isPastRecapNoise()` filters `"tak for indbetalingen"` recaps when no active MobilePay box, deadline, or payment imperative is present.
- **External sports-club free-trial flyers (`src/hard-eval-guards.ts`):** `isExtraHardEvalNoise()` suppresses external club recruitment flyers (`"gratis prøvetræning"`, `"tilmelding sker direkte på klubbens/foreningens hjemmeside"`) unless paired with a school payment cue.
- **Danish OCR slash-dates and ASCII-folded school terms (`src/ocr-danish-repair.ts`):** Repairs `d. 6/l -> d. 6/1` and ASCII-folded terms (`svoemning`, `idraet`, `toej`, `gummistoevler`, `boernene`, `foraeldre`, `moedes`, `af1ever*`), and guards capture-less `asciiWordRule` patterns against numeric `.replace()` match offsets.

## [0.3.9] - 2026-12-29

### Fixed
- **Shared MobilePay box deadlines (`SP-01`, `src/payment-correction.ts`):** Independent payment deadlines collected into the same MobilePay box remain separate when neither item signals a correction or question reply.
- **Child-scoped trip packing dates (`SP-02`, `src/payment-correction.ts`):** Inferred packing reminder dates now require a child-compatible `tur` action instead of borrowing a sibling's excursion date.
- **Fixed timetable date cutoff (`SP-03`, `src/reconcile-plan.ts`):** Past fixed timetable lessons no longer generate stale fallback gear reminders.
- **Calendar closures in missing-PE alerts (`SP-04`, `src/reconcile-plan.ts`):** Passed the combined `allOffDates` list into the missing-PE alert check so child-scoped closures suppress false alerts.
- **Adjacent cancelled/active periods (`SP-05`, `src/aula-schedule-utils.ts`):** `consolidateTimetableLessons()` now merges adjacent lessons only when trimmed notes match, preventing a cancelled first period from hiding an active second period.
- **Photo RSVP merge guard (`SP-06`, `src/dedupe.ts`):** `mergePhotoEventAndRsvp()` checks child compatibility and chronology before folding a reply deadline into a dated event.
- **Explicit UTC offsets in ICS `DTSTAMP` (`SP-07`, `src/ics.ts`):** Offsets such as `+01:00` or `-03:00` are converted to UTC before appending `Z`.

### CI
- **Public distribution drift guard (`SP-08`):** The standalone CI template imports all three entry points (`index`, `core`, `aula`) before building and verifies `git diff --exit-code -- dist` after compilation.

## [0.3.8] - 2026-12-19

### Added
- Lost-and-found emptying deadline extraction (`src/action-cues.ts`, `src/item-classifier.ts`, `src/calendar-noise.ts`) for dated clearing notices (e.g. `"glemt tøj ... vi tømmer det torsdag den 17/12"`).
- Evening SFO opening notice extraction (e.g. `"14/12: Aftenåbning i SFO"`).

### Fixed
- Half-day excursion guard (`src/excursion-guards.ts`, `src/skema-suppression.ts`) preserves morning PE (`Idræt`) when an excursion only covers part of the school day, with regression coverage in `test/edge-cases-hardening.test.ts`.
- Additional minor guards in `src/danish-date.ts`, `src/pre-layer.ts`, and `src/standing-rule-guard.ts`.

## [0.3.7] - 2026-12-17

### Added
- Timed and dated Danish school theme/special-event day extraction (`src/themeday-and-prep-rules.ts`: `SCHOOL_THEME_DAY_RE`, `hasTimedOrDatedThemeDayCue`, `buildThemeDayTitle`) covering compound school event days (such as `malerdag`, `temadag`, `emnedag`, `projektdag`, `idrætsdag`, `motionsdag`, `skovdag`, `udedag`, `klippedag`, `bagedag`, `teaterdag`, `musikdag`, `læsedag`, `legedag`, `fastelavnsdag`, `båldag`, `svømmedag`, `skøjtedag`, `spildag`, `kunst-dag`, `science-dag`, and more), with concise titles that preserve the theme day and clothing prep.
- Practical and outdoor clothing prep extraction (`SOFT_CLOTHING_PREP_RE`, `hasAnchoredSoftClothingPrepCue`, `isSoftClothingPrepContinuation`) for soft parent-facing clothing cues (`praktisk tøj`, `gammelt tøj`, `udendørstøj`, `tøj til udendørs ...`, `klædt på efter vejret`, `malertøj`, `arbejdstøj`) when anchored to a concrete date, weekday, or preceding dated event, classified as `"pakket"` in `resolveActionCompletionKind` (`src/skema-rules.ts`).
- `SkoleGateV7` ONNX hard-anchor protection (`isHardAnchoredThemeDayOrPrep` in `isHardAnchoredOnnxAction`, `src/governance-and-ocr-guards.ts`) so dated school theme days and practical clothing prep remain protected from ONNX noise suppression.

### Fixed
- Preserved timed/dated theme days and anchored clothing prep through timetable boilerplate stripping (`src/pre-layer.ts`), calendar entry filtering (`src/calendar-noise.ts`), continuation merging (`src/heuristic-segment-flow.ts`), and prose/LLM noise filters (`src/noise-filters.ts`, `src/heuristic-extractor.ts`).
- Strengthened habitual and standing-rule guards (`src/standing-rule-guard.ts` and `src/themeday-and-prep-rules.ts`) so recurring weekly habits (`hver mandag`, `om fredagen`, `plejer at`, `husk generelt`) and past-tense theme-day recaps do not produce false reminders.

## [0.3.6] - 2026-12-17

### Added
- Standalone Danish `aflevere` / `afleveres` / `aflevering af` deliverable hand-in extraction (`hasAssignmentHandinCue` in `src/action-cues.ts`), covering active and passive hand-in phrasing across compound school deliverables (assignments, reports, essays, books, permission slips, folders, iPads/Chromebooks, chargers) and `månedesopgave` spelling variants.
- `SkoleGateV7` ONNX hard-anchor protection in `isHardAnchoredOnnxAction` (`src/governance-and-ocr-guards.ts`) so dated school deliverable hand-ins are immune to ONNX noise suppression.

### Fixed
- Preserved deliverable hand-in lines through timetable boilerplate stripping (`src/pre-layer.ts`), calendar noise and `"mere info følger"` filters (`src/calendar-noise.ts`), PDF table-heading guards (`src/pdf-table-guards.ts`), and `skema-rules.ts` homework/packing classifiers.
- Added drop-off and past-tense recap noise guards (`src/noise-filters.ts`, `src/noise-recap-guards.ts`) so child drop-off notices and completed hand-in recaps (e.g. `"alle har afleveret"`, `"tak for at I har afleveret"`) do not produce false tasks.

## [0.3.5] - 2026-12-16

### Added
- Built-in Danish school holiday calendar (`src/danish-holidays.ts`: `computeGregorianEasterIso`, `getDanishSchoolHolidayName`, `isDanishSchoolHoliday`, `expandIsoDateRange`, `expandCalendarSpanIsoDates`) covering New Year's Day, Maundy Thursday, Good Friday, Easter Sunday/Monday, Ascension Day, Whit Sunday/Monday, Constitution Day (5 June), Christmas Eve, Christmas Day, Boxing Day, and New Year's Eve (excluding abolished Store Bededag).
- `calendarOffDates` option on `reconcileFamilyAulaPlan` so multi-day holiday and closure spans from Aula calendar and weekly-plan providers suppress routine gear across every day in the break.
- Multi-day holiday range, weekday-list, and contrast-clause handling in `resolveDayOffDatesForSegment` (e.g. `"Fredag 18/12 sidste skoledag, derefter juleferie fra 21/12 til 3/1"` keeps `18/12` active while suppressing `21/12..3/1`).

### Fixed
- Suppressed routine weekly-plan and timetable gear reminders (such as gym clothes and library books) as well as passive timetable lessons on Danish public holidays and detected school-break days.
- Fixed dead-code cancellation check in `skema-suppression.ts` where timetable entries titled `Fridag`, `Ferie`, or `Lukket` were previously skipped before recording the off-day.
- Prevented holiday farewells (`Rigtig god juleferie!`, `Glædelig jul og god ferie`) and holiday registration notices from triggering false off-day suppression in the preceding school week.

## [0.3.4] - 2026-12-14

### Added
- Church and holiday service trips (`Julegudstjeneste`, `Vi skal i kirke ...`) now extract and classify as `type: "tur"` across calendar entries, prose, and excursion rules.
- Formal assignment hand-in lines (`Aflevere månedsopgave i matematik.`) under weekday headings extract as dated hand-in actions cleanly.
- Soft parent sign-up wording without `HUSK` (`tilmelde sig`, `skrive jer på`, `mangler kun at blive udfyldt`) extracts as `type: "svarfrist"` in the `parent_task` stream.
- Short contextless imperatives (e.g. `HUSK at skrive jer på.`) carry the event topic noun from the preceding sentence (`src/context-carry.ts`) so titles stay self-explanatory.
- Childless shared-post deduplication in `reconcileFamilyAulaPlan` (`foldChildlessSharedDuplicates`) folds redundant `child: ""` duplicates when a matching child-specific `(date, normalized title)` item exists, while preserving unique shared items.
- Tightly scoped ONNX hard-anchor protection in `isHardAnchoredOnnxAction` for dated school events and sign-ups (`Lucia`, `Julegudstjeneste`, `Biblioteket`, `Fælles morgenmad`, `Skrive jer på`) while continuing to reject social chatter, recaps, and boilerplate noise.
- Out-of-office, personal vacation, and auto-reply noise guard (`isVacationOrAutoReplyNoise`) in ONNX rescue (`src/onnx-rescue-guards.ts` and `src/onnx-gate-candidates.ts`) to prevent false `svarfrist` rescues on uncalibrated `opgave` scores.

### Fixed
- Sunday rollover on `"i morgen mandag"` (`resolveTomorrowWithOptionalWeekday` and `groundDate`) now honors `"i morgen"` (`today + 1`) instead of resolving `"mandag"` to the past Monday of the same ISO week.

## [0.3.3] - 2026-12-11

### Added
- Expanded the public synthetic multi-platform benchmark (`bench/`) from 60 to 100 anonymized cases (`corpus-extended-ugeplaner.ts` and `corpus-extended-messages-ocr.ts`), adding coverage for multi-column PDF layouts, EasyIQ `0128` udskoling assignments vs. routine homework, Meebook, MinUddannelse, Docendo, crumpled OCR flyers (`æ/ø/å` kerning and `O`/`l` digit noise), explicit `samtykke` and payment grouping, PE omission vs. explicit cancellation, and daycare (`dagtilbud`) notices.
- Added optional `normalizeOcr` support on `BenchmarkCase` in `bench/types.ts` and `bench/run-bench.ts` so multi-column PDF text-layer cases run through `normalizeOcrText` cleanly.

### Changed
- Updated `test/public-benchmark.test.ts` to assert 100 unique zero-PII synthetic regression cases and regression floors (`>= 95%` Precision, `>= 92%` Recall, `>= 95%` Critical Recall and Noise Rejection; observed `98.3%` P / `95.1%` R / `96.7%` F1 across 44 Vitest suites).
- Updated `README.md`, `README.da.md`, and `CONTRIBUTING.md` for `v0.3.3` release readiness.

## [0.3.2] - 2026-12-06

### Fixed
- Updated `README.md` and `README.da.md` Quick Start `extractHeuristicActions` output to match the actual `v0.3.x` runtime output (2 merged items).
- Fixed `CONTRIBUTING.md` Vitest suite count (`12` -> `37`), removed `"dependencies": {}` ambiguity in README, and aligned `CHANGELOG.md` entries accurately to GitHub tags.

## [0.3.1] - 2026-12-06

### Added
- Exported `resolveRecurringMonthlyWeekday`, `isUsablePhotoOcrText`, and `isHardAnchoredOnnxAction`, and expanded `test/` regression coverage to 37 test files.

### Fixed
- Bumped standalone release tag so `taskero-dk/taskero` resolves all v0.3.x exports cleanly.
- Updated `README.md` and `README.da.md` to match the live `bench/` results (`97.0%` Precision, `91.5%` Recall, `94.2%` F1, `95.0%` Critical Recall, `100.0%` Noise Rejection across `37` test files) and Android `PdfBox-Android` input documentation.

## [0.3.0] - 2026-12-02

### Added
- Expanded 24 Vitest regression suites, EasyIQ banner cleanup, and OCR / schedule parsing refinements.

## [0.2.0] - 2026-11-28

### Added
- Split package exports into `skole-parser/core` (pure Danish parsing, OCR cleanup, dates, LLM contracts, `.ics`) and `skole-parser/aula` (optional Aula/family companions), preserving the `.` root barrel.
- Added `src/ocr-clean.ts` (`normalizeOcrText` and `HeuristicOptions.normalizeOcr`) for hyphenation repair, pipe/bullet cleanup, and date/time `O`/`l` OCR digit recovery.
- Added `bench/` 60-case anonymized multi-platform synthetic evaluation suite (`npm run bench`) and `test/public-benchmark.test.ts`.
- Added `test/core-aula-ocr-compat.test.ts` enforcing subpath isolation, custom state/rule hooks, OCR normalization, and zero-network/zero-Node-builtin portability in `src/*.ts`.
- Added prebuilt `dist/` ES2022 `.js` + `.d.ts` artifacts (`Node >= 18`, React Native / Hermes, browsers), `README.md` (English), `README.da.md` (Danish), `CONTRIBUTING.md`, and `CHANGELOG.md`.

### Changed
- Made `shouldFlipToTomorrow` accept custom `checkedOutStates` and `noisyPresenceStates`, and made `deriveTimetableGearFallbacks` accept custom `gearRules?: GearRule[]`.
- Switched standalone package metadata to `engines.node >= 18`, `sideEffects: false`, `publishConfig` (`access: "public"`, `provenance: true`), and SHA-256 verified release tarballs.

## [0.1.6] - 2026-11-28

### Added
- Added `ActionCompletionKind` (`"pakket" | "udfoert" | "set"`) and `resolveActionCompletionKind` in `skema-rules.ts`, expanding physical packing cues while preserving `classifyAudienceStream` compatibility.

## [0.1.5] - 2026-11-28

### Added
- Added `calendar-noise.ts` (lookahead horizon cap and `"mere info følger"` save-the-date filtering) and `dedupe-helpers.ts` (undated reminder folding and concise body quote preference).
- Added `isBioExcursionText` for cinema excursions (`Biograf` / `Bio` blocks) without false positives on `Biologi`.
- Suppressed optional reassurance noise in `noise-filters.ts`.

## [0.1.4] - 2026-11-27

### Fixed
- Suppressed conditional reassurance phrases while preserving actionable conditional parent/packing instructions.

## [0.1.3] - 2026-11-27

### Added
- Added `skema-rules.ts` and `ugeplan-signals.ts` for theme-week detection, PE vs. movement-class guards, day-off/excursion suppression, and same-date priority sorting.
- Suppressed past-tense classroom recaps and bare photo-OCR headers; classified negated packing as `aendring`.

## [0.1.2] - 2026-11-27

### Added
- Anchored week-scoped weekday deadlines (`weekStartIso`), added compact single-line GGUF prompt (`buildCompactExtractionPrompt`), and filtered canteen/menu header noise.

## [0.1.1] - 2026-11-27

### Added
- Added `date-grounding.ts` for explicit Danish date grounding and LLM year snapping, cross-school generalization tests, timetable gear fallbacks, and initial MIT governance docs.

## [0.1.0] - 2026-11-26

### Added
- Initial zero-dependency 3-layer deterministic Danish school and parent-message parser (`pre-layer`, `prompts`, `llm-json`, `post-layer`, `danish-date`, `dedupe`, `ics`, `daily-driver`, `heuristic-extractor`, `noise-filters`, `segment-helpers`).
