import type { TypeTaskPriorityValue } from "@/types/taskPriority";

export function normalizeTaskPriority(
  value?: string | null,
): TypeTaskPriorityValue {
  return value === "low" || value === "normal" || value === "high"
    ? value
    : "normal";
}

export function getTaskPriorityTranslationKey(value?: string | null): string {
  return `task.priority.${normalizeTaskPriority(value)}`;
}
