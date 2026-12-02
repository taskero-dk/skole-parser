/** Returns true when an LLM-emitted field echoes prompt schema placeholder instructions. */
export declare function isPromptSchemaEcho(text: string): boolean;
/** Normalizes shout-case lines and standalone ALL-CAPS poster words (preserving SFO/SU). */
export declare function normalizePosterCase(text: string): string;
/** True when a line has >=4 letters and >=85% uppercase Danish characters. */
export declare function isAllCapsHeading(line: string): boolean;
/** Extracts a labeled, street, prepositional, or named venue/room place from text. */
export declare function extractPlaceFromText(text: string): string | null;
/** Finds a valid clock time or dot-separated time range using `isPlausibleDotTimeRange`. */
export declare function findTimeExpressionWithGuard(text: string, dotGuard: (h1: string, m1: string, h2: string, m2: string, before: string, after: string) => boolean): string | null;
/** Drops LLM time_place values that are purely payment, deadline, RSVP, date, or prompt-echo phrases. */
export declare function sanitizeLlmTimePlaceWithGuard(raw: string | null, hasExplicitDate: boolean, timeFinder: (t: string) => string | null): string | null;
