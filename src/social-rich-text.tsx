import React from "react";

import { tokenizeSocialText } from "./social-text";

type Props = { value: string; onHashtag: (tag: string) => void; onMention: (handle: string) => void };

export function RichText({ value, onHashtag, onMention }: Props) {
  return <>{tokenizeSocialText(value).map((part, index) => {
    if (part.type === "hashtag") return <button type="button" className="inline-topic-link" data-social-entity="hashtag" key={index} onClick={() => onHashtag(part.value.slice(1))} aria-label={"Explore hashtag " + part.value}>{part.value}</button>;
    if (part.type === "mention") return <button type="button" className="inline-mention-link" data-social-entity="mention" key={index} onClick={() => onMention(part.value.slice(1))} aria-label={"Open profile " + part.value}>{part.value}</button>;
    return <React.Fragment key={index}>{part.value}</React.Fragment>;
  })}</>;
}
