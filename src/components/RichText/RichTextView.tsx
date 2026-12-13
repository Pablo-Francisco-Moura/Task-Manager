"use client";

import type { ReactNode } from "react";
import {
  parseRichText,
  type TypeRichBlock,
  type TypeRichInline,
} from "@/utils/richText";
import styles from "./RichText.module.css";
import { MentionText } from "@/components/Mention/MentionText";

interface IProps {
  text: string;
  emptyText?: string;
  disabled?: boolean;
  onToggleCheck?: (line: number) => void;
}

function renderInlines(inlines: TypeRichInline[]): ReactNode[] {
  return inlines.map((inline, index) => {
    switch (inline.type) {
      case "bold":
        return <strong key={index}>{renderInlines(inline.children)}</strong>;
      case "italic":
        return <em key={index}>{renderInlines(inline.children)}</em>;
      case "code":
        return (
          <code key={index} className={styles.code}>
            {inline.text}
          </code>
        );
      case "link":
        return (
          <a
            key={index}
            href={inline.href}
            target="_blank"
            rel="noopener noreferrer"
            className={styles.link}
            onClick={(event) => event.stopPropagation()}
          >
            {inline.text}
          </a>
        );
      default:
        return <MentionText key={index} text={inline.text} />;
    }
  });
}

type TypeListKind = "bullet" | "ordered" | "check";

function groupBlocks(blocks: TypeRichBlock[]) {
  const groups: Array<TypeRichBlock | { kind: TypeListKind; items: TypeRichBlock[] }> = [];
  for (const block of blocks) {
    const previous = groups[groups.length - 1];
    if (block.type === "bullet" || block.type === "ordered" || block.type === "check") {
      if (previous && "kind" in previous && previous.kind === block.type) previous.items.push(block);
      else groups.push({ kind: block.type, items: [block] });
    } else {
      groups.push(block);
    }
  }

  return groups;
}

export function RichTextView({ text, emptyText, disabled, onToggleCheck }: IProps) {
  if (text.trim() === "") {
    return <p className={styles.empty}>{emptyText}</p>;
  }

  return (
    <div className={styles.view}>
      {groupBlocks(parseRichText(text)).map((group) => {
        if ("kind" in group) {
          const key = `list-${group.items[0].line}`;
          if (group.kind === "ordered") {
            const first = group.items[0];

            return (
              <ol key={key} className={styles.list} start={first.type === "ordered" ? first.number : 1}>
                {group.items.map((item) => (
                  <li key={item.line}>{"inlines" in item ? renderInlines(item.inlines) : null}</li>
                ))}
              </ol>
            );
          }
          if (group.kind === "bullet") {
            return (
              <ul key={key} className={styles.list}>
                {group.items.map((item) => (
                  <li key={item.line}>{"inlines" in item ? renderInlines(item.inlines) : null}</li>
                ))}
              </ul>
            );
          }

          return (
            <ul key={key} className={styles.checklist}>
              {group.items.map((item) =>
                item.type === "check" ? (
                  <li key={item.line} data-checked={item.checked}>
                    <label className={styles.checkItem}>
                      <input
                        type="checkbox"
                        checked={item.checked}
                        disabled={disabled || !onToggleCheck}
                        onChange={() => onToggleCheck?.(item.line)}
                      />
                      <span>{renderInlines(item.inlines)}</span>
                    </label>
                  </li>
                ) : null,
              )}
            </ul>
          );
        }
        switch (group.type) {
          case "blank":
            return <div key={group.line} className={styles.spacer} />;
          case "heading": {
            const Tag = group.level === 1 ? "h3" : group.level === 2 ? "h4" : "h5";

            return (
              <Tag key={group.line} className={styles.heading} data-level={group.level}>
                {renderInlines(group.inlines)}
              </Tag>
            );
          }
          case "paragraph":
            return (
              <p key={group.line} className={styles.paragraph}>
                {renderInlines(group.inlines)}
              </p>
            );
          default:
            return null;
        }
      })}
    </div>
  );
}
