import type { TypeLocalTaskStatus } from "@/types/localData";

export const TASK_STATUSES: TypeLocalTaskStatus[] = [
  "todo",
  "in_progress",
  "done",
];

export const STATUS_LABEL_KEYS: Record<TypeLocalTaskStatus, string> = {
  todo: "task.status.todo",
  in_progress: "task.status.inProgress",
  done: "task.status.done",
};
