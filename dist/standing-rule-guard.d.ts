export declare const COMPOUND_TUR_SOURCE: string;
export declare const COMPOUND_TUR_RE: RegExp;
export declare const EARLY_DISMISSAL_SOURCE: string;
export declare const EARLY_DISMISSAL_RE: RegExp;
export declare const SCHOOL_CLOSURE_DAY_SOURCE: string;
export declare const SCHOOL_CLOSURE_DAY_RE: RegExp;
export declare const CAMP_RETURN_CUE_SOURCE: string;
export declare const CAMP_RETURN_CUE_RE: RegExp;
export declare const CLOSING_EVENT_SOURCE: string;
export declare const CLOSING_EVENT_RE: RegExp;
export declare const PROSE_EVENT_CUE_SOURCE: string;
/** True when text anchors to an explicit date, single weekday, phone, MobilePay, or DKK amount. */
export declare function hasConcreteActionAnchor(text: string): boolean;
/** Suppresses undated evergreen school/SFO standing rules without concrete date/weekday/payment anchors. */
export declare function isStandingPolicyRule(text: string): boolean;
/** True for Danish compound `-tur` excursion words (excluding false friends like kultur/natur/retur). */
export declare function hasCompoundTurExcursion(text: string): boolean;
/** True for early dismissal, altered school hours, pedagogical days, and closure days. */
export declare function isEarlyDismissalOrClosure(text: string): boolean;
/** True for undated cancellation phrases ("Klassetur udgår") lacking any concrete date, weekday, or payment anchor. */
export declare function isUnanchoredTripCancellation(text: string): boolean;
/** True for compound `-tur` words, early dismissals, pedagogical/closure days, camp returns, or closing events. */
export declare function hasProseEventOrClosureCue(text: string): boolean;
