export {
  classifyAudienceStream,
  deriveTimetableGearFallbacks,
  extractUgeplanTimetableLessons,
  type GearRule,
  type GearRuleId,
  resolveActionCompletionKind,
  resolveDefaultPlanWeek,
  type ShouldFlipToTomorrowInput,
  type ShouldFlipToTomorrowResult,
  shouldFlipToTomorrow,
  TIMETABLE_GEAR_RULES,
} from "./daily-driver.ts";
export type { TimetableFallbackOptions } from "./skema-rules.ts";
export type {
  ActionCompletionKind,
  AudienceStream,
  TimetableLesson,
} from "./types.ts";
