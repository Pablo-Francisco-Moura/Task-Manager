import {
  getWorkspaceRole,
  projectAccessWhere,
} from "@/server/session/projectAccess";
import { readJsonObject, parsePositiveIntegerString } from "@/server/validation";
import { Hono, type Context } from "hono";
import { prisma } from "@/lib/prisma";
import { describeRoute } from "hono-openapi";
import { MAX_DESCRIPTION_LENGTH } from "@/constants";
import { createProjectActivity } from "./taskActivity";
import { getWorkspaceMemberColorIndices } from "@/utils/workspaceMemberColors";
import type { TypeSessionEnv } from "@/server/session";

// Anotações: entradas dentro da descrição da tarefa. A regra de permissão segue a dos
// comentários do projeto: qualquer membro com acesso ao projeto lê e cria, só o autor
// edita, e o autor ou o dono do workspace exclui. Cada criação, edição e exclusão entra
// no chat do projeto (atividade note_*), com o texto antes e depois em details.changes.note.
const routes = new Hono<TypeSessionEnv>();

const noteSelect = {
  id: true,
  taskId: true,
  content: true,
  authorId: true,
  createdAt: true,
  updatedAt: true,
  author: { select: { displayName: true, username: true } },
} as const;

type TypeNoteRow = {
  id: number;
  taskId: number;
  content: string;
  authorId: string;
  createdAt: Date;
  updatedAt: Date;
  author: { displayName: string; username: string | null };
};

type TypeColorIndices = ReturnType<typeof getWorkspaceMemberColorIndices>;

// Mesma cor do membro usada no chat do projeto, para o nome do autor da anotação.
async function memberColorIndices(workspaceId: string) {
  const members = await prisma.workspaceMember.findMany({
    where: { workspaceId },
    select: { userId: true, role: true, joinedAt: true, colorIndex: true },
  });

  return getWorkspaceMemberColorIndices(members);
}

function serializeNote(note: TypeNoteRow, userId: string, role: string, colors: TypeColorIndices) {
  return {
    id: note.id,
    taskId: note.taskId,
    content: note.content,
    authorId: note.authorId,
    authorName: note.author.displayName || note.author.username || "",
    authorColorIndex: colors.get(note.authorId) ?? null,
    createdAt: note.createdAt.toISOString(),
    updatedAt: note.updatedAt.toISOString(),
    canEdit: note.authorId === userId,
    canDelete: note.authorId === userId || role === "owner",
  };
}

function parseContent(body: Record<string, unknown> | null): string | null {
  const content = typeof body?.content === "string" ? body.content.trim() : "";
  if (!content || content.length > MAX_DESCRIPTION_LENGTH) return null;

  return content;
}

type TypeNoteActivity = "note_created" | "note_updated" | "note_deleted";

function noteActivity(
  task: { id: number; name: string; projectId: number },
  userId: string,
  type: TypeNoteActivity,
  noteId: number,
  from: string,
  to: string,
) {
  return {
    projectId: task.projectId,
    taskId: task.id,
    taskName: task.name,
    actorId: userId,
    type,
    details: { noteId, changes: { note: { from, to } } },
  };
}

async function resolveAccess(c: Context<TypeSessionEnv>) {
  const taskId = parsePositiveIntegerString(c.req.param("id"));
  if (!taskId) {
    return { error: c.json({ error: "id must be a positive integer" }, 400) };
  }
  const workspaceId = c.get("workspaceId");
  const userId = c.get("userId");
  const role = await getWorkspaceRole(prisma, workspaceId, userId);
  if (!role) {
    return { error: c.json({ error: "Workspace membership required" }, 403) };
  }
  const task = await prisma.task.findFirst({
    where: { id: taskId, project: projectAccessWhere(workspaceId, userId, role) },
    select: { id: true, name: true, projectId: true },
  });
  if (!task) {
    return { error: c.json({ error: "Task not found" }, 404) };
  }

  const colors = await memberColorIndices(workspaceId);

  return { taskId, userId, role, task, colors };
}

routes.get(
  ":id/notes",
  describeRoute({
    tags: ["Task"],
    summary: "List the notes of a task",
    responses: { 200: { description: "Notes, oldest first" } },
  }),
  async (c) => {
    const access = await resolveAccess(c);
    if ("error" in access) return access.error;
    const notes = await prisma.taskNote.findMany({
      where: { taskId: access.taskId },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      select: noteSelect,
    });

    return c.json(notes.map((note) => serializeNote(note, access.userId, access.role, access.colors)));
  },
);

routes.post(
  ":id/notes",
  describeRoute({
    tags: ["Task"],
    summary: "Add a note to a task",
    responses: { 201: { description: "Note created" } },
  }),
  async (c) => {
    const access = await resolveAccess(c);
    if ("error" in access) return access.error;
    const content = parseContent(await readJsonObject(c.req));
    if (!content) {
      return c.json(
        { error: `Note must contain 1 to ${MAX_DESCRIPTION_LENGTH} characters` },
        400,
      );
    }
    const note = await prisma.$transaction(async (transaction) => {
      const created = await transaction.taskNote.create({
        data: { taskId: access.taskId, authorId: access.userId, content },
        select: noteSelect,
      });
      await createProjectActivity(
        transaction,
        noteActivity(access.task, access.userId, "note_created", created.id, "", content),
      );

      return created;
    });

    return c.json(serializeNote(note, access.userId, access.role, access.colors), 201);
  },
);

routes.patch(
  ":id/notes/:noteId",
  describeRoute({
    tags: ["Task"],
    summary: "Edit a note of a task (author only)",
    responses: { 200: { description: "Note updated" } },
  }),
  async (c) => {
    const access = await resolveAccess(c);
    if ("error" in access) return access.error;
    const noteId = parsePositiveIntegerString(c.req.param("noteId"));
    if (!noteId) {
      return c.json({ error: "noteId must be a positive integer" }, 400);
    }
    const content = parseContent(await readJsonObject(c.req));
    if (!content) {
      return c.json(
        { error: `Note must contain 1 to ${MAX_DESCRIPTION_LENGTH} characters` },
        400,
      );
    }
    const note = await prisma.taskNote.findFirst({
      where: { id: noteId, taskId: access.taskId },
      select: { authorId: true, content: true },
    });
    if (!note) {
      return c.json({ error: "Note not found" }, 404);
    }
    if (note.authorId !== access.userId) {
      return c.json({ error: "Only the note author can edit it" }, 403);
    }
    const updated = await prisma.$transaction(async (transaction) => {
      const saved = await transaction.taskNote.update({
        where: { id: noteId },
        data: { content },
        select: noteSelect,
      });
      if (note.content !== content) {
        await createProjectActivity(
          transaction,
          noteActivity(access.task, access.userId, "note_updated", noteId, note.content, content),
        );
      }

      return saved;
    });

    return c.json(serializeNote(updated, access.userId, access.role, access.colors));
  },
);

routes.delete(
  ":id/notes/:noteId",
  describeRoute({
    tags: ["Task"],
    summary: "Delete a note of a task (author or workspace owner)",
    responses: { 204: { description: "Note deleted" } },
  }),
  async (c) => {
    const access = await resolveAccess(c);
    if ("error" in access) return access.error;
    const noteId = parsePositiveIntegerString(c.req.param("noteId"));
    if (!noteId) {
      return c.json({ error: "noteId must be a positive integer" }, 400);
    }
    const note = await prisma.taskNote.findFirst({
      where: { id: noteId, taskId: access.taskId },
      select: { authorId: true, content: true },
    });
    if (!note) {
      return c.json({ error: "Note not found" }, 404);
    }
    if (note.authorId !== access.userId && access.role !== "owner") {
      return c.json(
        { error: "Only the author or workspace owner can delete it" },
        403,
      );
    }
    await prisma.$transaction(async (transaction) => {
      await transaction.taskNote.delete({ where: { id: noteId } });
      await createProjectActivity(
        transaction,
        noteActivity(access.task, access.userId, "note_deleted", noteId, note.content, ""),
      );
    });

    return c.body(null, 204);
  },
);

export { routes as taskNoteRoutes };
