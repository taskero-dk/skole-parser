import { buildInvitationPosterTitle, extractAllCapsPosterMedbringTitle, extractBirthdaySender, INVITATION_FLYER_CUE_RE, joinSoftPosterLineWraps, LEADING_DECORATIVE_EMOJI_RE, stripLeadingEmojiAndInviteBoilerplate } from "./flyer-poster-title.ts";
export { buildInvitationPosterTitle, extractAllCapsPosterMedbringTitle, extractBirthdaySender, INVITATION_FLYER_CUE_RE, joinSoftPosterLineWraps, LEADING_DECORATIVE_EMOJI_RE, stripLeadingEmojiAndInviteBoilerplate, };
export declare const SIGN_OFF_PARA_RE: RegExp;
/** Collects distinct explicit non-deadline event ISO dates from a flyer/slip. */
export declare function extractNonDeadlineEventDates(text: string, todayIso: string): string[];
/** Returns true when a photo slip is a single cohesive invitation/poster (<= 1 event date, no klassekasse split). */
export declare function isSingleCohesiveInvitationFlyer(text: string, todayIso?: string): boolean;
/** Coalesces trailing sign-offs, slot lists, and excursion times onto parent paragraphs. */
export declare function coalesceParagraphs(rawParas: string[], isPhoto: boolean): string[];
/** Splits prose into Danish sentences while preserving abbreviations like d., kl., su., kr. and ordinals. */
export declare function splitSentencesPreservingDanish(text: string): string[];
/** Returns true when a photo line is a direct follow-up (deadline, purpose, negated packing, payment detail, or short bring item). */
export declare function isPhotoBlockFollowUp(cleanLine: string, curJoined: string, curEventDates: string[], lineEventDates: string[]): boolean;
