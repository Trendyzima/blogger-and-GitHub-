export type MuteContext = "home" | "public" | "search" | "notifications" | "threads" | "profiles" | "media" | "conversations";
export type KeywordMuteRule = {
  keyword: string;
  contexts: MuteContext[];
  wholeWord: boolean;
  expiresAt: string | null;
  createdAt?: string;
};
export declare const MUTE_CONTEXTS: readonly { readonly id: MuteContext; readonly label: string }[];
export declare const DEFAULT_MUTE_CONTEXTS: MuteContext[];
export declare function normalizeKeywordMuteRule(value: unknown): KeywordMuteRule;
export declare function isKeywordMuted(text: string, rules: KeywordMuteRule[], context: MuteContext, now?: number): boolean;
export declare function mutedTermsForContext(rules: KeywordMuteRule[], context: MuteContext, now?: number): string[];
