"use client";

import { useRef, useState, type KeyboardEvent, type Ref } from "react";
import { IconButton, TextField, Tooltip } from "@mui/material";
import type { SxProps, Theme } from "@mui/material/styles";
import FormatBoldIcon from "@mui/icons-material/FormatBold";
import FormatItalicIcon from "@mui/icons-material/FormatItalic";
import TitleIcon from "@mui/icons-material/Title";
import FormatListBulletedIcon from "@mui/icons-material/FormatListBulleted";
import FormatListNumberedIcon from "@mui/icons-material/FormatListNumbered";
import ChecklistIcon from "@mui/icons-material/Checklist";
import CodeIcon from "@mui/icons-material/Code";
import EditOutlinedIcon from "@mui/icons-material/EditOutlined";
import VisibilityOutlinedIcon from "@mui/icons-material/VisibilityOutlined";
import { useTranslation } from "react-i18next";
import { applyRichTextFormat, toggleCheckLine, type TypeRichFormat } from "@/utils/richText";
import { RichTextView } from "./RichTextView";
import styles from "./RichText.module.css";

type TypeMode = "edit" | "preview";

interface IProps {
  id: string;
  label: string;
  value: string;
  placeholder?: string;
  maxLength: number;
  disabled?: boolean;
  error?: boolean;
  helperText?: string;
  sx?: SxProps<Theme>;
  defaultMode?: TypeMode;
  minRows?: number;
  inputRef?: Ref<HTMLTextAreaElement>;
  onBlur?: () => void;
  onChange: (value: string) => void;
}

const BUTTONS: Array<{ format: TypeRichFormat; icon: typeof FormatBoldIcon; shortcut?: string }> = [
  { format: "bold", icon: FormatBoldIcon, shortcut: "Ctrl+B" },
  { format: "italic", icon: FormatItalicIcon, shortcut: "Ctrl+I" },
  { format: "heading", icon: TitleIcon },
  { format: "bullet", icon: FormatListBulletedIcon },
  { format: "ordered", icon: FormatListNumberedIcon },
  { format: "check", icon: ChecklistIcon },
  { format: "code", icon: CodeIcon },
];

export function RichTextEditor({
  id,
  label,
  value,
  placeholder,
  maxLength,
  disabled,
  error,
  helperText,
  sx,
  defaultMode,
  minRows = 8,
  inputRef,
  onBlur,
  onChange,
}: IProps) {
  const { t } = useTranslation();
  const [mode, setMode] = useState<TypeMode>(
    defaultMode ?? (value.trim() ? "preview" : "edit"),
  );
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  const setRefs = (element: HTMLTextAreaElement | null) => {
    textareaRef.current = element;
    if (typeof inputRef === "function") inputRef(element);
    else if (inputRef) (inputRef as { current: HTMLTextAreaElement | null }).current = element;
  };

  const format = (kind: TypeRichFormat) => {
    const element = textareaRef.current;
    const start = element?.selectionStart ?? value.length;
    const end = element?.selectionEnd ?? value.length;
    const next = applyRichTextFormat(value, start, end, kind, t("task.format.placeholder"));
    if (next.value.length > maxLength) return;
    onChange(next.value);
    requestAnimationFrame(() => {
      const current = textareaRef.current;
      if (!current) return;
      current.focus();
      current.setSelectionRange(next.selectionStart, next.selectionEnd);
    });
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (!(event.ctrlKey || event.metaKey) || event.altKey) return;
    const key = event.key.toLowerCase();
    if (key === "b" || key === "i") {
      event.preventDefault();
      format(key === "b" ? "bold" : "italic");
    }
  };

  const counter = `${value.length}/${maxLength}`;

  return (
    <div className={styles.editor}>
      {mode === "edit" ? (
        <div className={styles.toolbar}>
          <div className={styles.buttons} role="toolbar" aria-label={t("task.format.toolbar")}>
            {BUTTONS.map(({ format: kind, icon: Icon, shortcut }) => {
              const title = t(`task.format.${kind}`) + (shortcut ? ` (${shortcut})` : "");

              return (
                <Tooltip key={kind} arrow title={title}>
                  <span>
                    <IconButton
                      type="button"
                      size="small"
                      aria-label={title}
                      disabled={disabled}
                      onMouseDown={(event) => event.preventDefault()}
                      onClick={() => format(kind)}
                    >
                      <Icon fontSize="small" />
                    </IconButton>
                  </span>
                </Tooltip>
              );
            })}
          </div>
          <Tooltip arrow title={t("task.format.preview")}>
            <span>
              <IconButton
                type="button"
                size="small"
                aria-label={t("task.format.preview")}
                disabled={disabled}
                className={styles.modeButton}
                onClick={() => setMode("preview")}
              >
                <VisibilityOutlinedIcon fontSize="small" />
              </IconButton>
            </span>
          </Tooltip>
        </div>
      ) : null}

      {mode === "edit" ? (
        <TextField
          id={id}
          label={label}
          value={value}
          placeholder={placeholder}
          multiline
          minRows={minRows}
          fullWidth
          autoFocus={value.trim() !== ""}
          disabled={disabled}
          error={error}
          helperText={helperText ?? counter}
          onBlur={onBlur}
          onKeyDown={onKeyDown}
          onChange={(event) => onChange(event.target.value)}
          inputRef={setRefs}
          inputProps={{ maxLength, spellCheck: true }}
          sx={sx}
        />
      ) : (
        <div className={styles.previewBox} data-error={error || undefined}>
          <span className={styles.previewLabel}>{label}</span>
          <Tooltip arrow title={t("task.format.edit")}>
            <span className={styles.editButton}>
              <IconButton
                type="button"
                size="small"
                aria-label={t("task.format.edit")}
                disabled={disabled}
                onClick={() => setMode("edit")}
              >
                <EditOutlinedIcon fontSize="small" />
              </IconButton>
            </span>
          </Tooltip>
          <RichTextView
            text={value}
            emptyText={placeholder}
            disabled={disabled}
            onToggleCheck={(line) => onChange(toggleCheckLine(value, line))}
          />
          <div className={styles.previewFooter}>
            <span>{helperText ?? t("task.format.checkHint")}</span>
            <span>{counter}</span>
          </div>
        </div>
      )}
    </div>
  );
}
