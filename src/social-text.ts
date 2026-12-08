export type SocialTextToken =
  | { type: "text"; value: string }
  | { type: "hashtag"; value: string }
  | { type: "mention"; value: string };

/** Preserve text while recognizing public hashtags and local or Fediverse handles. */
export function tokenizeSocialText(value: string): SocialTextToken[] {
  const pattern = /((?<![\p{L}\p{N}_/])#[\p{L}\p{N}\p{M}_]{1,64}|(?<![\p{L}\p{N}._%+-])@[A-Za-z0-9_](?:[A-Za-z0-9_.-]{0,98}[A-Za-z0-9_])?(?:@[A-Za-z0-9](?:[A-Za-z0-9.-]{0,251}[A-Za-z0-9])?)?)/gu;
  return value.split(pattern).filter(Boolean).map<SocialTextToken>(part => part.startsWith("#")
    ? { type: "hashtag", value: part }
    : part.startsWith("@")
      ? { type: "mention", value: part }
      : { type: "text", value: part });
}
