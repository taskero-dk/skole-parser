/** De-interleaves contiguous >=2-line `pdftotext -layout` 2-column blocks. */
export declare function decolumnizePdfLayout(rawText: string, depth?: number): string;
export declare const BULLET_RE: RegExp;
export declare const CAP_WDAY_RE: RegExp;
export declare const PACKING_COLON_HEADER_RE: RegExp;
export declare const isProseBreakOrHeader: (line: string) => boolean;
/** Joins soft single-`\n` line wraps in non-photo prose while keeping headings, bullets, and banners split. */
export declare function joinSoftProseLineWraps(text: string): string;
