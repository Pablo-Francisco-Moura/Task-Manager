"use client";

import { Box } from "@mui/material";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import UnfoldMoreRoundedIcon from "@mui/icons-material/UnfoldMoreRounded";
import { diffText, type TypeDiffSegment } from "@/utils/textDiff";

const ADDED = "rgba(46, 160, 67, 0.16)";
const ADDED_STRONG = "rgba(46, 160, 67, 0.42)";
const REMOVED = "rgba(248, 81, 73, 0.16)";
const REMOVED_STRONG = "rgba(248, 81, 73, 0.42)";

const rowSx = {
  display: "grid",
  gridTemplateColumns: "2.1rem 1rem minmax(0, 1fr)",
  alignItems: "start",
  minHeight: "1.45rem",
} as const;

const gutterSx = {
  px: 0.5,
  color: "text.secondary",
  opacity: 0.6,
  textAlign: "right",
  userSelect: "none",
  fontVariantNumeric: "tabular-nums",
} as const;

function Segments({ segments, strong }: { segments: TypeDiffSegment[]; strong: string }) {
  return segments.map((segment, index) =>
    segment.changed ? (
      <Box key={index} component="mark" sx={{ bgcolor: strong, color: "inherit", borderRadius: "3px", px: "1px" }}>
        {segment.text}
      </Box>
    ) : (
      segment.text
    ),
  );
}

export function ActivityTextDiff({ before, after }: { before: string; after: string }) {
  const { t } = useTranslation();
  const diff = useMemo(() => diffText(before, after), [before, after]);

  return (
    <Box sx={{ mt: 0.5 }}>
      <Box sx={{ display: "flex", gap: 1, mb: 0.5, fontSize: "0.75rem", fontWeight: 700 }}>
        <Box component="span" sx={{ color: "success.main" }}>
          +{diff.added}
        </Box>
        <Box component="span" sx={{ color: "error.main" }}>
          -{diff.removed}
        </Box>
      </Box>
      <Box
        role="table"
        aria-label={t("activity.changes")}
        sx={{
          overflow: "hidden",
          border: 1,
          borderColor: "divider",
          borderRadius: 1,
          fontSize: "0.8rem",
          lineHeight: 1.45,
          bgcolor: "var(--surface-level-2, transparent)",
        }}
      >
        {diff.rows.map((row, index) => {
          if (row.kind === "skip") {
            return (
              <Box
                key={index}
                role="row"
                sx={{
                  display: "flex",
                  alignItems: "center",
                  gap: 0.5,
                  px: 1,
                  py: 0.25,
                  color: "text.secondary",
                  fontSize: "0.72rem",
                  bgcolor: "action.hover",
                }}
              >
                <UnfoldMoreRoundedIcon sx={{ fontSize: "0.9rem" }} aria-hidden="true" />
                {t("activity.unchangedLines", { count: row.count })}
              </Box>
            );
          }

          const isAdded = row.kind === "added";
          const isRemoved = row.kind === "removed";

          return (
            <Box
              key={index}
              role="row"
              sx={{ ...rowSx, bgcolor: isAdded ? ADDED : isRemoved ? REMOVED : "transparent" }}
            >
              <Box component="span" sx={gutterSx}>
                {row.kind === "removed" ? "" : row.newNumber}
              </Box>
              <Box
                component="span"
                aria-hidden="true"
                sx={{
                  fontWeight: 700,
                  textAlign: "center",
                  userSelect: "none",
                  color: isAdded ? "success.main" : isRemoved ? "error.main" : "transparent",
                }}
              >
                {isAdded ? "+" : isRemoved ? "-" : " "}
              </Box>
              <Box
                component="span"
                sx={{
                  pr: 1,
                  whiteSpace: "pre-wrap",
                  overflowWrap: "anywhere",
                  color: row.kind === "same" ? "text.secondary" : "text.primary",
                }}
              >
                {row.kind === "same" ? (
                  row.text || " "
                ) : (
                  <Segments
                    segments={row.segments.length && row.segments.some(({ text }) => text) ? row.segments : [{ text: " ", changed: false }]}
                    strong={isAdded ? ADDED_STRONG : REMOVED_STRONG}
                  />
                )}
              </Box>
            </Box>
          );
        })}
      </Box>
    </Box>
  );
}
