"use client";

import { useImperativeHandle, useState, type Ref } from "react";
import { Alert, Button, CircularProgress, IconButton, Tooltip } from "@mui/material";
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
import styles from "./TaskNotes.module.css";

export interface ITaskNotesHandle {
  // Salva o rascunho aberto (nova anotação ou edição) junto com o Salvar da tarefa.
  saveDraft: () => Promise<void>;
}

interface IProps {
  taskId?: number;
  disabled?: boolean;
  ref?: Ref<ITaskNotesHandle>;
}

type TypeDraft = { noteId: number | null; content: string };

// Anotações ficam dentro da aba Descrição: a descrição é o texto global da tarefa e cada
// anotação é uma entrada datada, com autor. O rascunho é salvo pelo Salvar da tarefa e
// descartado pelo Cancelar; marcar um item do checklist e excluir valem na hora.
export function TaskNotes({ taskId, disabled, ref }: IProps) {
  const { t, i18n } = useTranslation();
  const isAccount = hasStoredAccountSession();
  const { notes, isLoading, isError, create, update, remove } = useTaskNotes(taskId, isAccount);
  const [draft, setDraft] = useState<TypeDraft | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const busy = disabled || create.isPending || update.isPending || remove.isPending;
  const dateFormat = new Intl.DateTimeFormat(i18n.language, { dateStyle: "short", timeStyle: "short" });

  const saveDraft = async () => {
    if (!draft) return;
    const content = draft.content.trim();
    if (!content) return;
    setActionError(null);
    try {
      if (draft.noteId === null) await create.mutateAsync(content);
      else if (content !== notes.find((note) => note.id === draft.noteId)?.content) {
        await update.mutateAsync({ id: draft.noteId, content });
      }
      setDraft(null);
    } catch (error) {
      setActionError(t("task.notes.saveError"));
      throw error;
    }
  };

  useImperativeHandle(ref, () => ({ saveDraft }));

  const toggleCheck = async (note: TypeTaskNote, line: number) => {
    setActionError(null);
    try {
      await update.mutateAsync({ id: note.id, content: toggleCheckLine(note.content, line) });
    } catch {
      setActionError(t("task.notes.saveError"));
    }
  };

  const deleteNote = async (noteId: number) => {
    setActionError(null);
    try {
      await remove.mutateAsync(noteId);
      setConfirmDeleteId(null);
    } catch {
      setActionError(t("task.notes.deleteError"));
    }
  };

  const renderEditor = (id: string) =>
    draft ? (
      <div className={styles.draft}>
        <RichTextEditor
          id={id}
          label={t("task.notes.label")}
          placeholder={t("task.notes.placeholder")}
          value={draft.content}
          maxLength={MAX_DESCRIPTION_LENGTH}
          disabled={busy}
          defaultMode="edit"
          minRows={4}
          onChange={(content) => setDraft({ ...draft, content })}
        />
        <p className={styles.hint}>{t("task.notes.draftHint")}</p>
      </div>
    ) : null;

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
            onClick={() => setDraft({ noteId: null, content: "" })}
            disabled={busy || draft !== null}
          >
            {t("task.notes.add")}
          </Button>
        ) : null}
      </header>

      {!isAccount ? <p className={styles.hint}>{t("task.notes.guestHint")}</p> : null}
      {actionError ? <Alert severity="error">{actionError}</Alert> : null}
      {isAccount && isError ? <Alert severity="error">{t("task.notes.loadError")}</Alert> : null}
      {isAccount && isLoading ? <CircularProgress size={20} className={styles.loading} /> : null}

      {draft?.noteId === null ? renderEditor(`task-note-new-${taskId}`) : null}

      {isAccount && !isLoading && !isError && notes.length === 0 && !draft ? (
        <p className={styles.hint}>{t("task.notes.empty")}</p>
      ) : null}

      <ol className={styles.list}>
        {notes.map((note) => {
          const edited = Date.parse(note.updatedAt) - Date.parse(note.createdAt) > 1000;

          return (
            <li key={note.id} className={styles.note}>
              <div className={styles.meta}>
                <span className={styles.author}>{note.authorName}</span>
                <time dateTime={note.createdAt}>{dateFormat.format(new Date(note.createdAt))}</time>
                {edited ? <span className={styles.edited}>{t("task.notes.edited")}</span> : null}
                <span className={styles.actions}>
                  {confirmDeleteId === note.id ? (
                    <>
                      <span>{t("task.notes.confirmDelete")}</span>
                      <Button size="small" color="error" onClick={() => deleteNote(note.id)} disabled={busy}>
                        {t("task.notes.delete")}
                      </Button>
                      <Button size="small" onClick={() => setConfirmDeleteId(null)} disabled={busy}>
                        {t("task.notes.cancel")}
                      </Button>
                    </>
                  ) : (
                    <>
                      {note.canEdit ? (
                        <Tooltip arrow title={t("task.notes.edit")}>
                          <span>
                            <IconButton
                              size="small"
                              aria-label={t("task.notes.edit")}
                              disabled={busy || draft !== null}
                              onClick={() => setDraft({ noteId: note.id, content: note.content })}
                            >
                              <EditOutlinedIcon fontSize="small" />
                            </IconButton>
                          </span>
                        </Tooltip>
                      ) : null}
                      {note.canDelete ? (
                        <Tooltip arrow title={t("task.notes.delete")}>
                          <span>
                            <IconButton
                              size="small"
                              aria-label={t("task.notes.delete")}
                              disabled={busy}
                              onClick={() => setConfirmDeleteId(note.id)}
                            >
                              <DeleteOutlineIcon fontSize="small" />
                            </IconButton>
                          </span>
                        </Tooltip>
                      ) : null}
                    </>
                  )}
                </span>
              </div>
              {draft?.noteId === note.id ? (
                renderEditor(`task-note-${note.id}`)
              ) : (
                <RichTextView
                  text={note.content}
                  disabled={busy}
                  onToggleCheck={note.canEdit ? (line) => toggleCheck(note, line) : undefined}
                />
              )}
            </li>
          );
        })}
      </ol>
    </section>
  );
}
