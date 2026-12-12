"use client";

import { useImperativeHandle, useState, type Ref } from "react";
import { Alert, Box, Button, CircularProgress, IconButton, Tooltip } from "@mui/material";
import UndoIcon from "@mui/icons-material/Undo";
import AddIcon from "@mui/icons-material/Add";
import EditOutlinedIcon from "@mui/icons-material/EditOutlined";
import DeleteOutlineIcon from "@mui/icons-material/DeleteOutline";
import { useTranslation } from "react-i18next";
import { RichTextEditor } from "@/components/RichText/RichTextEditor";
import { RichTextView } from "@/components/RichText/RichTextView";
import { MAX_DESCRIPTION_LENGTH } from "@/constants";
import { useTaskNotes, type TypeTaskNote } from "@/hooks/useTaskNotes";
import { hasStoredAccountSession } from "@/lib/accountWorkspaceApi";
import { toggleCheckLine } from "@/utils/richText";
import { getWorkspaceMemberColor } from "@/utils/workspaceMemberColors";
import styles from "./TaskNotes.module.css";

export interface ITaskNotesHandle {
  // Grava as alterações pendentes (nova anotação, edições, checklist, exclusões) junto com
  // o Salvar da tarefa.
  saveChanges: () => Promise<void>;
}

interface IProps {
  taskId?: number;
  disabled?: boolean;
  ref?: Ref<ITaskNotesHandle>;
}

// Anotações ficam dentro da aba Descrição: a descrição é o texto global da tarefa e cada
// anotação é uma entrada datada, com autor. Como na descrição, nada é gravado na hora: tudo
// fica pendente até o Salvar da tarefa, e o Cancelar descarta (o painel desmonta ao fechar).
export function TaskNotes({ taskId, disabled, ref }: IProps) {
  const { t, i18n } = useTranslation();
  const isAccount = hasStoredAccountSession();
  const { notes, isLoading, isError, create, update, remove } = useTaskNotes(taskId, isAccount);
  const [newNotes, setNewNotes] = useState<Array<{ key: number; content: string }>>([]);
  const [nextKey, setNextKey] = useState(1);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [edits, setEdits] = useState<Record<number, string>>({});
  const [deleted, setDeleted] = useState<number[]>([]);
  const [actionError, setActionError] = useState<string | null>(null);

  const busy = disabled || create.isPending || update.isPending || remove.isPending;
  const dateFormat = new Intl.DateTimeFormat(i18n.language, { dateStyle: "short", timeStyle: "short" });
  const contentOf = (note: TypeTaskNote) => edits[note.id] ?? note.content;
  const setEdit = (noteId: number, content: string) => setEdits((current) => ({ ...current, [noteId]: content }));
  const hasPending =
    newNotes.some((draft) => draft.content.trim() !== "") ||
    deleted.length > 0 ||
    notes.some((note) => note.id in edits && edits[note.id].trim() !== note.content);

  const saveChanges = async () => {
    setActionError(null);
    try {
      for (const noteId of deleted) {
        await remove.mutateAsync(noteId);
        setDeleted((current) => current.filter((id) => id !== noteId));
      }
      for (const note of notes) {
        if (deleted.includes(note.id) || !(note.id in edits)) continue;
        const content = edits[note.id].trim();
        if (content && content !== note.content) await update.mutateAsync({ id: note.id, content });
        setEdits((current) => {
          const next = { ...current };
          delete next[note.id];

          return next;
        });
      }
      for (const draft of [...newNotes].reverse()) {
        const content = draft.content.trim();
        if (content) await create.mutateAsync(content);
        setNewNotes((current) => current.filter((item) => item.key !== draft.key));
      }
      setEditingId(null);
    } catch (error) {
      setActionError(t("task.notes.saveError"));
      throw error;
    }
  };

  useImperativeHandle(ref, () => ({ saveChanges }));

  const renderEditor = (id: string, value: string, onChange: (content: string) => void) => (
    <RichTextEditor
      id={id}
      label={t("task.notes.label")}
      placeholder={t("task.notes.placeholder")}
      value={value}
      maxLength={MAX_DESCRIPTION_LENGTH}
      disabled={busy}
      defaultMode="edit"
      minRows={4}
      onChange={onChange}
    />
  );

  return (
    <section className={styles.notes} aria-labelledby="task-notes-title">
      <header className={styles.header}>
        <h3 id="task-notes-title" className={styles.title}>
          {t("task.notes.title")}
          {notes.length > 0 ? <span className={styles.count}>{notes.length}</span> : null}
        </h3>
        {isAccount && taskId ? (
          <Button
            size="small"
            startIcon={<AddIcon />}
            onClick={() => {
              setNewNotes((current) => [{ key: nextKey, content: "" }, ...current]);
              setNextKey((key) => key + 1);
            }}
            disabled={busy}
          >
            {t("task.notes.add")}
          </Button>
        ) : null}
      </header>

      {!isAccount ? <p className={styles.hint}>{t("task.notes.guestHint")}</p> : null}
      {actionError ? <Alert severity="error">{actionError}</Alert> : null}
      {isAccount && isError ? <Alert severity="error">{t("task.notes.loadError")}</Alert> : null}
      {isAccount && isLoading ? <CircularProgress size={20} className={styles.loading} /> : null}

      {newNotes.length > 0 ? (
        <ol className={styles.list}>
          {newNotes.map((draft) => (
            <li key={draft.key} className={styles.note}>
              <div className={styles.meta}>
                <span className={styles.author}>{t("task.notes.add")}</span>
                <span className={styles.actions}>
                  <Tooltip arrow title={t("task.notes.discard")}>
                    <span>
                      <IconButton
                        size="small"
                        aria-label={t("task.notes.discard")}
                        disabled={busy}
                        onClick={() => setNewNotes((current) => current.filter((item) => item.key !== draft.key))}
                      >
                        <DeleteOutlineIcon fontSize="small" />
                      </IconButton>
                    </span>
                  </Tooltip>
                </span>
              </div>
              {renderEditor(`task-note-new-${taskId}-${draft.key}`, draft.content, (content) =>
                setNewNotes((current) => current.map((item) => (item.key === draft.key ? { ...item, content } : item))),
              )}
            </li>
          ))}
        </ol>
      ) : null}
      {hasPending ? <p className={styles.hint}>{t("task.notes.draftHint")}</p> : null}

      {isAccount && !isLoading && !isError && notes.length === 0 && newNotes.length === 0 ? (
        <p className={styles.hint}>{t("task.notes.empty")}</p>
      ) : null}

      <ol className={styles.list}>
        {notes.map((note) => {
          const edited = Date.parse(note.updatedAt) - Date.parse(note.createdAt) > 1000;
          const isDeleted = deleted.includes(note.id);
          const content = contentOf(note);

          return (
            <li key={note.id} className={styles.note} data-deleted={isDeleted || undefined}>
              <div className={styles.meta}>
                <Box
                  component="span"
                  className={styles.author}
                  sx={{ color: getWorkspaceMemberColor(note.authorColorIndex) }}
                >
                  {note.authorName}
                </Box>
                <time dateTime={note.createdAt}>{dateFormat.format(new Date(note.createdAt))}</time>
                {edited ? <span className={styles.edited}>{t("task.notes.edited")}</span> : null}
                {isDeleted ? <span className={styles.removed}>{t("task.notes.willDelete")}</span> : null}
                <span className={styles.actions}>
                  {note.canEdit && !isDeleted ? (
                    <Tooltip arrow title={t("task.notes.edit")}>
                      <span>
                        <IconButton
                          size="small"
                          aria-label={t("task.notes.edit")}
                          disabled={busy || editingId === note.id}
                          onClick={() => setEditingId(note.id)}
                        >
                          <EditOutlinedIcon fontSize="small" />
                        </IconButton>
                      </span>
                    </Tooltip>
                  ) : null}
                  {note.canDelete ? (
                    <Tooltip arrow title={t(isDeleted ? "task.notes.undoDelete" : "task.notes.delete")}>
                      <span>
                        <IconButton
                          size="small"
                          aria-label={t(isDeleted ? "task.notes.undoDelete" : "task.notes.delete")}
                          disabled={busy}
                          onClick={() =>
                            setDeleted((current) =>
                              isDeleted ? current.filter((id) => id !== note.id) : [...current, note.id],
                            )
                          }
                        >
                          {isDeleted ? <UndoIcon fontSize="small" /> : <DeleteOutlineIcon fontSize="small" />}
                        </IconButton>
                      </span>
                    </Tooltip>
                  ) : null}
                </span>
              </div>
              {editingId === note.id && !isDeleted ? (
                renderEditor(`task-note-${note.id}`, content, (value) => setEdit(note.id, value))
              ) : (
                <RichTextView
                  text={content}
                  disabled={busy || isDeleted}
                  onToggleCheck={note.canEdit ? (line) => setEdit(note.id, toggleCheckLine(content, line)) : undefined}
                />
              )}
            </li>
          );
        })}
      </ol>
    </section>
  );
}
