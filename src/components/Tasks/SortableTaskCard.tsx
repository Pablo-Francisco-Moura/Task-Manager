import { CSS } from "@dnd-kit/utilities";
import { useSortable } from "@dnd-kit/sortable";
import { useTranslation } from "react-i18next";
import { TaskPriorityBadge } from "@/components/TaskPriorityBadge";
import { IconButton, Tooltip } from "@mui/material";
import { formatTaskDueDate, isTaskDueDateOverdue } from "@/utils/taskDueDate";
import type { TypeLocalTask } from "@/types/localData";
import styles from "./TaskBoard.module.css";
import DeleteIcon from "@mui/icons-material/Delete";
import EventOutlinedIcon from "@mui/icons-material/EventOutlined";
import ChecklistIcon from "@mui/icons-material/Checklist";
import { checklistProgress, richTextToPlain } from "@/utils/richText";

interface IProps {
  task: TypeLocalTask;
  isSaving: boolean;
  onEditClick: (task: TypeLocalTask) => void;
  onDeleteClick: (task: TypeLocalTask) => void;
}

export function SortableTaskCard({
  task,
  isSaving,
  onEditClick,
  onDeleteClick,
}: IProps) {
  const { t, i18n } = useTranslation();
  const dueValue = task.dueAt ?? task.dueDate;
  const hasDueTime = task.dueAt !== null;
  const isOverdue =
    task.status !== "done" &&
    dueValue !== null &&
    isTaskDueDateOverdue(dueValue, new Date(), hasDueTime);
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: task.id, disabled: isSaving });

  return (
    <li
      ref={setNodeRef}
      className={styles.cardShell}
      style={{
        transform: CSS.Transform.toString(transform),
        transition,
        opacity: isDragging ? 0.45 : 1,
      }}
    >
      <article
        {...attributes}
        {...listeners}
        className={styles.card}
        role="group"
        aria-label={t("task.open", { name: task.name })}
        onClick={() => onEditClick(task)}
        onKeyDown={(event) => {
          listeners?.onKeyDown?.(event);
          if (event.key === "Enter") {
            event.preventDefault();
            onEditClick(task);
          }
        }}
      >
        <div className={styles.cardCopy}>
          <h4 className={styles.cardTitle} title={task.name}>
            {task.name}
          </h4>
          <TaskPriorityBadge priority={task.priority} />
          <TaskCardDescription description={task.description} />
          {dueValue && (
            <p className={styles.cardDueDate} data-overdue={isOverdue}>
              <EventOutlinedIcon fontSize="inherit" aria-hidden="true" />
              <span>
                {t(
                  isOverdue ? "task.dueDate.overdue" : "task.dueDate.label",
                )}
                :
              </span>
              <span className={styles.cardDueDateValue}>
                {formatTaskDueDate(dueValue, i18n.language, hasDueTime)}
              </span>
            </p>
          )}
        </div>
        <div className={styles.cardActions}>
          <Tooltip arrow title={`${t("task.delete.label")} ${task.name}`}>
            <IconButton
              aria-label={`${t("task.delete.label")} ${task.name}`}
              onPointerDown={(event) => event.stopPropagation()}
              onKeyDown={(event) => event.stopPropagation()}
              onClick={(event) => {
                event.stopPropagation();
                onDeleteClick(task);
              }}
              size="small"
            >
              <DeleteIcon fontSize="small" />
            </IconButton>
          </Tooltip>
        </div>
      </article>
    </li>
  );
}

export function TaskCardPreview({ task }: { task: TypeLocalTask }) {
  const { t, i18n } = useTranslation();
  const dueValue = task.dueAt ?? task.dueDate;
  const hasDueTime = task.dueAt !== null;
  const isOverdue =
    task.status !== "done" &&
    dueValue !== null &&
    isTaskDueDateOverdue(dueValue, new Date(), hasDueTime);

  return (
    <article className={`${styles.card} ${styles.dragPreview}`}>
      <div className={styles.cardCopy}>
        <h4 className={styles.cardTitle}>{task.name}</h4>
        <TaskPriorityBadge priority={task.priority} />
        <TaskCardDescription description={task.description} />
        {dueValue && (
          <p className={styles.cardDueDate} data-overdue={isOverdue}>
            <EventOutlinedIcon fontSize="inherit" aria-hidden="true" />
            <span>
              {t(isOverdue ? "task.dueDate.overdue" : "task.dueDate.label")}:
            </span>
            <span className={styles.cardDueDateValue}>
              {formatTaskDueDate(dueValue, i18n.language, hasDueTime)}
            </span>
          </p>
        )}
      </div>
    </article>
  );
}

function TaskCardDescription({ description }: { description: string | null }) {
  const { t } = useTranslation();
  if (!description) return null;
  const plain = richTextToPlain(description);
  const { done, total } = checklistProgress(description);

  return (
    <>
      {plain ? (
        <p className={styles.cardDescription} title={plain}>
          {plain}
        </p>
      ) : null}
      {total > 0 ? (
        <p
          className={styles.cardChecklist}
          data-complete={done === total}
          aria-label={t("task.format.progress", { done, total })}
        >
          <ChecklistIcon fontSize="inherit" aria-hidden="true" />
          <span>
            {done}/{total}
          </span>
        </p>
      ) : null}
    </>
  );
}
