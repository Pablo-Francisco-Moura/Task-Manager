import {
  Tab,
  Tabs,
  Button,
  Drawer,
  Tooltip,
  TextField,
  InputAdornment,
  IconButton,
  ButtonBase,
  DialogTitle,
  DialogActions,
  DialogContent,
  CircularProgress,
} from "@mui/material";
import RefreshRoundedIcon from "@mui/icons-material/RefreshRounded";
import DescriptionOutlinedIcon from "@mui/icons-material/DescriptionOutlined";
import EventOutlinedIcon from "@mui/icons-material/EventOutlined";
import FlagOutlinedIcon from "@mui/icons-material/FlagOutlined";
import TaskAltOutlinedIcon from "@mui/icons-material/TaskAltOutlined";
import EditOutlinedIcon from "@mui/icons-material/EditOutlined";
import CheckOutlinedIcon from "@mui/icons-material/CheckOutlined";
import {
  FormSelectField,
  FormDueDateFields,
} from "@/components/Form/FormFields";
import {
  taskStatuses,
  statusLabelKeys,
  MAX_DESCRIPTION_LENGTH,
} from "@/constants";
import {
  toTaskDueDateInputValue,
  toTaskDueTimeInputValue,
} from "@/utils/taskDueDate";
import { Controller, useForm } from "react-hook-form";
import { RichTextEditor } from "@/components/RichText/RichTextEditor";
import { TaskNotes, type ITaskNotesHandle } from "./TaskNotes";
import { useTranslation } from "react-i18next";
import { useEffect, useRef, useState } from "react";
import { normalizeTaskPriority } from "@/utils/taskPriority";
import type { TypeLocalTask, TypeLocalTaskStatus } from "@/types/localData";
import styles from "./TaskEditDialog.module.css";
import CloseIcon from "@mui/icons-material/Close";
import formStyles from "@/components/Form/Form.module.css";

export interface TypeTaskEditFormValues {
  name: string;
  status: TypeLocalTaskStatus;
  dueDate: string;
  dueTime: string;
  priority: TypeLocalTask["priority"];
  description: string;
}

type TypeTaskEditTab = "description" | "dueDate" | "status" | "priority";

interface IProps {
  task: TypeLocalTask | null;
  open: boolean;
  hasError: boolean;
  isSubmitting: boolean;
  onClose: () => void;
  onReload?: () => Promise<void>;
  onSubmit: (values: TypeTaskEditFormValues) => Promise<void>;
}

const fieldSx = {
  "& .MuiInputBase-root": {
    backgroundColor: "var(--field-surface, var(--surface-level-3))",
    color: "var(--foreground)",
  },
  "& .MuiInputLabel-root": { color: "var(--muted)" },
  "& .MuiInputLabel-root.Mui-focused": { color: "var(--accent)" },
  "& .MuiOutlinedInput-notchedOutline": { borderColor: "var(--line)" },
  "& .MuiOutlinedInput-root:hover .MuiOutlinedInput-notchedOutline": {
    borderColor: "var(--accent)",
  },
  "& .MuiOutlinedInput-root.Mui-focused .MuiOutlinedInput-notchedOutline": {
    borderColor: "var(--accent)",
    borderWidth: 2,
  },
};

export function TaskEditDialog({
  task,
  open,
  hasError,
  isSubmitting,
  onClose,
  onReload,
  onSubmit,
}: IProps) {
  const { t } = useTranslation();
  const [activeTab, setActiveTab] = useState<TypeTaskEditTab>("description");
  const [isEditingTitle, setIsEditingTitle] = useState(false);
  const [isReloading, setIsReloading] = useState(false);
  const {
    watch,
    reset,
    control,
    trigger,
    register,
    setValue,
    resetField,
    handleSubmit,
    formState: { isSubmitting: isFormSubmitting, isValid, isDirty, errors },
  } = useForm<TypeTaskEditFormValues>({
    mode: "onChange",
    defaultValues: {
      name: "",
      status: "todo",
      dueDate: "",
      dueTime: "",
      priority: "normal",
      description: "",
    },
  });
  const currentStatus = watch("status");
  const taskName = watch("name");
  const currentStatusIndex = taskStatuses.indexOf(currentStatus);
  const submitting = isSubmitting || isFormSubmitting;
  const notesRef = useRef<ITaskNotesHandle>(null);
  const submit = handleSubmit(async (values) => {
    try {
      await notesRef.current?.saveChanges();
    } catch {
      // O erro já aparece na seção Anotações; a tarefa não fecha para não perder o texto.
      return;
    }
    await onSubmit(values);
  });
  const tabId = (tab: TypeTaskEditTab) =>
    `task-edit-${tab}-${task?.id ?? "pending"}`;
  const { ref: nameInputRef, ...nameInputProps } = register("name", {
    required: t("common.nameRequired"),
    validate: (value) => value.trim().length > 0 || t("common.nameRequired"),
    maxLength: {
      value: 200,
      message: t("common.nameTooLong"),
    },
  });

  useEffect(() => {
    if (!task) return;
    reset({
      name: task.name,
      status: task.status,
      dueDate: toTaskDueDateInputValue(
        task.dueAt ?? task.dueDate,
        task.dueAt !== null,
      ),
      dueTime: toTaskDueTimeInputValue(task.dueAt),
      priority: normalizeTaskPriority(task.priority),
      description: task.description ?? "",
    });
    setIsEditingTitle(false);
    setActiveTab("description");
    void trigger(["dueDate", "dueTime"]);
  }, [reset, task, trigger]);

  const changeStatus = (status: TypeLocalTaskStatus) => {
    setValue("status", status, { shouldDirty: true, shouldValidate: true });
  };

  const reload = async () => {
    if (!onReload || isReloading) return;
    setIsReloading(true);
    try {
      await onReload();
    } catch {
      // Falha de rede: os dados atuais continuam na tela.
    } finally {
      setIsReloading(false);
    }
  };

  const undoTitleEdit = () => {
    resetField("name");
    setIsEditingTitle(false);
  };

  return (
    <Drawer
      anchor="right"
      open={open}
      onClose={onClose}
      slotProps={{
        paper: {
          className: styles.drawerPaper,
          role: "dialog",
          "aria-modal": true,
          "aria-labelledby": `task-edit-label-${task?.id ?? "pending"}`,
        },
      }}
    >
      <form
        className={styles.form}
        onSubmit={submit}
        noValidate
      >
        <DialogTitle component="div" className={styles.header}>
          <Tooltip arrow title={t("common.close")}>
            <span className={styles.closeButton}>
              <IconButton
                type="button"
                onClick={onClose}
                aria-label={t("common.close")}
                disabled={submitting}
                size="small"
              >
                <CloseIcon fontSize="small" />
              </IconButton>
            </span>
          </Tooltip>
          <div className={styles.titleGroup}>
            <span
              id={`task-edit-label-${task?.id ?? "pending"}`}
              className={styles.eyebrow}
            >
              {t("task.update.label")}
            </span>
            {isEditingTitle ? (
              <TextField
                {...nameInputProps}
                inputRef={nameInputRef}
                variant="standard"
                fullWidth
                autoFocus
                placeholder={t("task.name")}
                disabled={submitting}
                error={Boolean(errors.name)}
                helperText={errors.name?.message}
                inputProps={{
                  "aria-label": t("task.name"),
                  maxLength: 200,
                }}
                InputProps={{
                  endAdornment: (
                    <InputAdornment position="end">
                      <span className={styles.titleActions}>
                        <Tooltip arrow title={t("common.save")}>
                          <span>
                            <IconButton
                              type="submit"
                              aria-label={t("common.save")}
                              disabled={submitting || !isValid || !isDirty}
                              size="small"
                              className={styles.titleSave}
                            >
                              <CheckOutlinedIcon fontSize="small" />
                            </IconButton>
                          </span>
                        </Tooltip>
                        <Tooltip arrow title={t("common.undo")}>
                          <span>
                            <IconButton
                              type="button"
                              onClick={undoTitleEdit}
                              aria-label={t("common.undo")}
                              disabled={submitting}
                              size="small"
                              className={styles.titleUndo}
                            >
                              <CloseIcon fontSize="small" />
                            </IconButton>
                          </span>
                        </Tooltip>
                      </span>
                    </InputAdornment>
                  ),
                }}
                className={styles.titleInput}
                sx={{
                  "& .MuiInputBase-root": {
                    backgroundColor: "var(--surface-level-3)",
                    color: "var(--foreground)",
                    fontSize: { xs: "1.25rem", sm: "1.6rem" },
                    fontWeight: 700,
                  },
                  "& .MuiInput-underline:before, & .MuiInput-underline:after": {
                    display: "none",
                  },
                }}
              />
            ) : (
              <ButtonBase
                className={styles.titleDisplay}
                onClick={() => setIsEditingTitle(true)}
                disabled={submitting}
                aria-label={`${t("task.name")}: ${taskName}`}
              >
                <span className={styles.titleText}>
                  {taskName || t("task.name")}
                </span>
                <span className={styles.titleEdit}>
                  <EditOutlinedIcon fontSize="small" />
                </span>
              </ButtonBase>
            )}
          </div>
          {onReload && (
            <Tooltip arrow title={t("common.reload")}>
              <span className={styles.reloadButton}>
                <IconButton
                  type="button"
                  onClick={() => void reload()}
                  aria-label={t("common.reload")}
                  aria-busy={isReloading}
                  disabled={submitting || isReloading}
                  size="small"
                >
                  {isReloading ? (
                    <CircularProgress size={18} color="inherit" />
                  ) : (
                    <RefreshRoundedIcon fontSize="small" />
                  )}
                </IconButton>
              </span>
            </Tooltip>
          )}
        </DialogTitle>

        <div
          className={styles.progress}
          data-current-status={currentStatus}
          role="group"
          aria-label={t("task.progress")}
        >
          {taskStatuses.map((status, index) => (
            <button
              key={status}
              type="button"
              className={styles.progressStep}
              data-complete={index <= currentStatusIndex}
              data-current={index === currentStatusIndex}
              onClick={() => changeStatus(status)}
              disabled={submitting}
              aria-current={index === currentStatusIndex ? "step" : undefined}
            >
              <span className={styles.progressLabel}>
                {t(statusLabelKeys[status])}
              </span>
            </button>
          ))}
        </div>

        <Tabs
          value={activeTab}
          onChange={(_event, value: TypeTaskEditTab) => setActiveTab(value)}
          className={styles.tabs}
          variant="scrollable"
          scrollButtons="auto"
          aria-label={t("task.details.title")}
        >
          <Tab
            id={tabId("description")}
            aria-controls={`${tabId("description")}-panel`}
            value="description"
            label={t("task.details.description")}
            icon={<DescriptionOutlinedIcon />}
            iconPosition="start"
            disabled={submitting}
          />
          <Tab
            id={tabId("dueDate")}
            aria-controls={`${tabId("dueDate")}-panel`}
            value="dueDate"
            label={t("task.dueDate.label")}
            icon={<EventOutlinedIcon />}
            iconPosition="start"
            disabled={submitting}
          />
          <Tab
            id={tabId("status")}
            aria-controls={`${tabId("status")}-panel`}
            value="status"
            label={t("task.details.status")}
            icon={<TaskAltOutlinedIcon />}
            iconPosition="start"
            disabled={submitting}
          />
          <Tab
            id={tabId("priority")}
            aria-controls={`${tabId("priority")}-panel`}
            value="priority"
            label={t("task.priority.label")}
            icon={<FlagOutlinedIcon />}
            iconPosition="start"
            disabled={submitting}
          />
        </Tabs>

        <DialogContent className={styles.content}>
          <section
            id={`${tabId("description")}-panel`}
            role="tabpanel"
            aria-labelledby={tabId("description")}
            hidden={activeTab !== "description"}
            className={styles.panel}
          >
            <Controller
              name="description"
              control={control}
              rules={{
                maxLength: {
                  value: MAX_DESCRIPTION_LENGTH,
                  message: t("common.descriptionTooLong", {
                    count: MAX_DESCRIPTION_LENGTH,
                  }),
                },
              }}
              render={({ field }) => (
                <RichTextEditor
                  key={task?.id ?? "pending"}
                  id={`task-edit-description-${task?.id ?? "pending"}`}
                  label={t("task.details.description")}
                  placeholder={t("task.enterDescription")}
                  value={field.value}
                  maxLength={MAX_DESCRIPTION_LENGTH}
                  disabled={submitting}
                  error={Boolean(errors.description)}
                  helperText={errors.description?.message}
                  inputRef={field.ref}
                  onBlur={field.onBlur}
                  onChange={field.onChange}
                  sx={fieldSx}
                />
              )}
            />
            <TaskNotes ref={notesRef} taskId={task?.id} disabled={submitting} />
          </section>

          <section
            id={`${tabId("dueDate")}-panel`}
            role="tabpanel"
            aria-labelledby={tabId("dueDate")}
            hidden={activeTab !== "dueDate"}
            className={styles.panel}
          >
            <FormDueDateFields
              field={{
                label: t("task.dueDate.label"),
                dateLabel: t("task.dueDate.dateLabel"),
                inputId: `task-edit-due-date-${task?.id ?? "pending"}`,
                defaultValue: toTaskDueDateInputValue(
                  task?.dueAt ?? task?.dueDate ?? null,
                  task?.dueAt !== null && task?.dueAt !== undefined,
                ),
                timeLabel: t("task.dueDate.timeLabel"),
                timeInputId: `task-edit-due-time-${task?.id ?? "pending"}`,
                defaultTime: toTaskDueTimeInputValue(task?.dueAt ?? null),
                dateRequiredMessage: t("task.dueDate.dateRequired"),
                dateError: errors.dueDate?.message ?? errors.dueTime?.message,
              }}
              isSubmitting={submitting}
              register={register}
            />
          </section>

          <section
            id={`${tabId("status")}-panel`}
            role="tabpanel"
            aria-labelledby={tabId("status")}
            hidden={activeTab !== "status"}
            className={styles.panel}
          >
            <FormSelectField
              field={{
                label: t("task.status.label"),
                inputId: `task-edit-status-${task?.id ?? "pending"}`,
                defaultValue: task?.status ?? "todo",
                value: currentStatus,
                options: taskStatuses.map((status) => ({
                  value: status,
                  label: t(statusLabelKeys[status]),
                })),
              }}
              fieldName="status"
              className={formStyles.statusSelect}
              isSubmitting={submitting}
              register={register}
            />
          </section>

          <section
            id={`${tabId("priority")}-panel`}
            role="tabpanel"
            aria-labelledby={tabId("priority")}
            hidden={activeTab !== "priority"}
            className={styles.panel}
          >
            <FormSelectField
              field={{
                inputId: `task-edit-priority-${task?.id ?? "pending"}`,
                label: t("task.priority.label"),
                defaultValue: task?.priority ?? "normal",
                value: watch("priority"),
                options: [
                  {
                    value: "low",
                    label: t("task.priority.low"),
                  },
                  {
                    value: "normal",
                    label: t("task.priority.normal"),
                  },
                  {
                    value: "high",
                    label: t("task.priority.high"),
                  },
                ],
              }}
              fieldName="priority"
              className={formStyles.prioritySelect}
              isSubmitting={submitting}
              register={register}
            />
          </section>

          {hasError ? (
            <div className={styles.error} role="alert">
              {t("task.update.error")}
            </div>
          ) : null}
        </DialogContent>

        <DialogActions className={styles.actions}>
          <Button
            type="button"
            onClick={onClose}
            disabled={submitting}
            className={styles.cancel}
          >
            {t("common.cancel")}
          </Button>
          <Button
            type="submit"
            variant="contained"
            disabled={submitting || !isValid}
            className={styles.save}
          >
            {submitting ? t("common.saving") : t("common.save")}
          </Button>
        </DialogActions>
      </form>
    </Drawer>
  );
}
