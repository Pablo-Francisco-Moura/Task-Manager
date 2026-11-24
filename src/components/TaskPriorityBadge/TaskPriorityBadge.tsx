import { useTranslation } from "react-i18next";
import { normalizeTaskPriority } from "@/utils/taskPriority";
import type { TypeLocalTaskPriority } from "@/types/localData";
import styles from "./TaskPriorityBadge.module.css";
import { TASK_PRIORITY_ICONS } from "@/constants";

interface IProps {
  priority?: TypeLocalTaskPriority | null;
}

export function TaskPriorityBadge({ priority }: IProps) {
  const { t } = useTranslation();
  const normalizedPriority = normalizeTaskPriority(priority);
  const PriorityIcon = TASK_PRIORITY_ICONS[normalizedPriority];

  return (
    <span className={styles.badge} data-priority={normalizedPriority}>
      <PriorityIcon aria-hidden="true" fontSize="inherit" />
      {t(`task.priority.${normalizedPriority}`)}
    </span>
  );
}
