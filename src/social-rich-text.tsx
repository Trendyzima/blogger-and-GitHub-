import React from "react";

export type SocialTextToken =
  | { type: "text"; value: string }
  | { type: "hashtag"; value: string }
  | { type: "mention"; value: string };

export function tokenizeSocialText(value: string): SocialTextToken[] {
  const parts = value.split(/((?<![\p{L}\p{N}_])#[\p{L}\p{N}\p{M}_]{1,64}|(?<![\p{L}\p{N}._%+-])@[A-Za-z0-9_.-]{1,100}(?:@[A-Za-z0-9.-]{1,253})?)/gu).filter(Boolean);
  return parts.map(part => part.startsWith("#")
    ? { type: "hashtag", value: part }
    : part.startsWith("@")
      ? { type: "mention", value: part }
      : { type: "text", value: part });
}

type Props = { value: string; onHashtag: (tag: string) => void; onMention: (handle: string) => void };

export function RichText({ value, onHashtag, onMention }: Props) {
  return <>{tokenizeSocialText(value).map((part, index) => {
    if (part.type === "hashtag") return <button type="button" className="inline-topic-link" data-social-entity="hashtag" key={index} onClick={() => onHashtag(part.value.slice(1))} aria-label={"Explore hashtag " + part.value}>{part.value}</button>;
    if (part.type === "mention") return <button type="button" className="inline-mention-link" data-social-entity="mention" key={index} onClick={() => onMention(part.value.slice(1))} aria-label={"Open profile " + part.value}>{part.value}</button>;
    return <React.Fragment key={index}>{part.value}</React.Fragment>;
  })}</>;
}
