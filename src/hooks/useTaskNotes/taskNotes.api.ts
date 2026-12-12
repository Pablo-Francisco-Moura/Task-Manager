import { accountWorkspaceRequest } from "@/lib/accountWorkspaceApi";
import type { TypeWorkspaceMemberColorIndex } from "@/types";

// Anotações da tarefa: só existem na conta (o modo convidado não grava no servidor).
export type TypeTaskNote = {
  id: number;
  taskId: number;
  content: string;
  authorId: string;
  authorName: string;
  authorColorIndex: TypeWorkspaceMemberColorIndex | null;
  createdAt: string;
  updatedAt: string;
  canEdit: boolean;
  canDelete: boolean;
};

const notesPath = (taskId: number) => `/api/task/${taskId}/notes`;

export function getTaskNotes(taskId: number): Promise<TypeTaskNote[]> {
  return accountWorkspaceRequest<TypeTaskNote[]>(notesPath(taskId));
}

export function createTaskNote(taskId: number, content: string): Promise<TypeTaskNote> {
  return accountWorkspaceRequest<TypeTaskNote>(notesPath(taskId), {
    method: "POST",
    body: JSON.stringify({ content }),
  });
}

export function updateTaskNote(taskId: number, noteId: number, content: string): Promise<TypeTaskNote> {
  return accountWorkspaceRequest<TypeTaskNote>(`${notesPath(taskId)}/${noteId}`, {
    method: "PATCH",
    body: JSON.stringify({ content }),
  });
}

export async function deleteTaskNote(taskId: number, noteId: number): Promise<void> {
  await accountWorkspaceRequest<null>(`${notesPath(taskId)}/${noteId}`, { method: "DELETE" });
}
