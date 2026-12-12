import {
  getWorkspaceRole,
  projectAccessWhere,
} from "@/server/session/projectAccess";
import { readJsonObject, parsePositiveIntegerString } from "@/server/validation";
import { Hono, type Context } from "hono";
import { prisma } from "@/lib/prisma";
import { describeRoute } from "hono-openapi";
import { MAX_DESCRIPTION_LENGTH } from "@/constants";
import type { TypeSessionEnv } from "@/server/session";

// Anotações: entradas dentro da descrição da tarefa. A regra de permissão segue a dos
// comentários do projeto: qualquer membro com acesso ao projeto lê e cria, só o autor
// edita, e o autor ou o dono do workspace exclui.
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

function serializeNote(note: TypeNoteRow, userId: string, role: string) {
  return {
    id: note.id,
    taskId: note.taskId,
    content: note.content,
    authorId: note.authorId,
    authorName: note.author.displayName || note.author.username || "",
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
    select: { id: true },
  });
  if (!task) {
    return { error: c.json({ error: "Task not found" }, 404) };
  }

  return { taskId, userId, role };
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

    return c.json(notes.map((note) => serializeNote(note, access.userId, access.role)));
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
    const note = await prisma.taskNote.create({
      data: { taskId: access.taskId, authorId: access.userId, content },
      select: noteSelect,
    });

    return c.json(serializeNote(note, access.userId, access.role), 201);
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
      select: { authorId: true },
    });
    if (!note) {
      return c.json({ error: "Note not found" }, 404);
    }
    if (note.authorId !== access.userId) {
      return c.json({ error: "Only the note author can edit it" }, 403);
    }
    const updated = await prisma.taskNote.update({
      where: { id: noteId },
      data: { content },
      select: noteSelect,
    });

    return c.json(serializeNote(updated, access.userId, access.role));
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
      select: { authorId: true },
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
    await prisma.taskNote.delete({ where: { id: noteId } });

    return c.body(null, 204);
  },
);

export { routes as taskNoteRoutes };
