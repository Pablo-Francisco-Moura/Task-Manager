import { Hono } from "hono";
import {
  testPrisma as prisma,
  createAuthenticatedTestApp,
} from "@/server/tests/testDatabase";
import { taskRoutes } from "../task.routes";
import { cleanDatabase } from "@/utils";
import { MAX_DESCRIPTION_LENGTH } from "@/constants";
import { TEST_GUEST_IDENTITY } from "@/constants/testGuest";
import type { TypeSessionEnv } from "@/server/session";
import { expect, test, describe, afterAll, beforeEach } from "vitest";

const app = createAuthenticatedTestApp("/tasks", taskRoutes);
const MEMBER_ID = "00000000-0000-4000-8000-0000000000aa";

function appAs(userId: string) {
  const memberApp = new Hono<TypeSessionEnv>();
  memberApp.use("*", async (context, next) => {
    context.set("userId", userId);
    context.set("workspaceId", TEST_GUEST_IDENTITY.workspaceId);
    await next();
  });
  memberApp.route("/tasks", taskRoutes);

  return memberApp;
}

const json = (body: unknown, method = "POST") => ({
  method,
  body: JSON.stringify(body),
  headers: { "Content-Type": "application/json" },
});

async function createTask(name = "Task with notes") {
  const project = await prisma.project.create({ data: { name: "Notes project" } });
  const task = await prisma.task.create({
    data: { name, projectId: project.id, position: 0, description: "Global" },
  });

  return { project, task };
}

async function createMember(projectId: number) {
  await prisma.user.create({
    data: { id: MEMBER_ID, displayName: "Member", kind: "account" },
  });
  await prisma.workspaceMember.create({
    data: { workspaceId: TEST_GUEST_IDENTITY.workspaceId, userId: MEMBER_ID, role: "member" },
  });
  await prisma.projectMember.create({ data: { projectId, userId: MEMBER_ID } });
}

beforeEach(async () => {
  await cleanDatabase();
});

afterAll(async () => {
  await cleanDatabase();
});

describe("Task notes API", () => {
  test("creates and lists notes oldest first, keeping the task description", async () => {
    const { task } = await createTask();

    const first = await app.request(`/tasks/${task.id}/notes`, json({ content: "  ## Primeira  " }));
    expect(first.status).toBe(201);
    expect(await first.json()).toMatchObject({
      taskId: task.id,
      content: "## Primeira",
      authorId: TEST_GUEST_IDENTITY.userId,
      authorName: "Test Guest",
      authorColorIndex: 0,
      canEdit: true,
      canDelete: true,
    });
    await app.request(`/tasks/${task.id}/notes`, json({ content: "Segunda" }));

    const list = await app.request(`/tasks/${task.id}/notes`);
    expect(list.status).toBe(200);
    const notes = await list.json();
    expect(notes.map((note: { content: string }) => note.content)).toEqual(["## Primeira", "Segunda"]);
    const stored = await prisma.task.findUniqueOrThrow({ where: { id: task.id } });
    expect(stored.description).toBe("Global");
  });

  test.each([
    [{ content: "" }],
    [{ content: "   " }],
    [{ content: 42 }],
    [{}],
    [{ content: "x".repeat(MAX_DESCRIPTION_LENGTH + 1) }],
  ])("rejects invalid note content %#", async (body) => {
    const { task } = await createTask();
    const response = await app.request(`/tasks/${task.id}/notes`, json(body));

    expect(response.status).toBe(400);
    expect(await prisma.taskNote.count()).toBe(0);
  });

  test("accepts a note at the maximum length", async () => {
    const { task } = await createTask();
    const response = await app.request(
      `/tasks/${task.id}/notes`,
      json({ content: "x".repeat(MAX_DESCRIPTION_LENGTH) }),
    );

    expect(response.status).toBe(201);
  });

  test("returns 404 for a missing task and 400 for an invalid id", async () => {
    expect((await app.request("/tasks/999/notes")).status).toBe(404);
    expect((await app.request("/tasks/abc/notes")).status).toBe(400);
  });

  test("hides notes of tasks in projects the member cannot access", async () => {
    const { task } = await createTask();
    await prisma.user.create({ data: { id: MEMBER_ID, displayName: "Member", kind: "account" } });
    await prisma.workspaceMember.create({
      data: { workspaceId: TEST_GUEST_IDENTITY.workspaceId, userId: MEMBER_ID, role: "member" },
    });

    const response = await appAs(MEMBER_ID).request(`/tasks/${task.id}/notes`);
    expect(response.status).toBe(404);
  });

  test("lets only the author edit a note", async () => {
    const { project, task } = await createTask();
    await createMember(project.id);
    const created = await (
      await appAs(MEMBER_ID).request(`/tasks/${task.id}/notes`, json({ content: "Do membro" }))
    ).json();

    const byOwner = await app.request(
      `/tasks/${task.id}/notes/${created.id}`,
      json({ content: "Alterada pelo dono" }, "PATCH"),
    );
    expect(byOwner.status).toBe(403);

    const byAuthor = await appAs(MEMBER_ID).request(
      `/tasks/${task.id}/notes/${created.id}`,
      json({ content: "[x] Alterada" }, "PATCH"),
    );
    expect(byAuthor.status).toBe(200);
    expect(await byAuthor.json()).toMatchObject({ content: "[x] Alterada", canEdit: true, canDelete: true });

    const listedByOwner = await (await app.request(`/tasks/${task.id}/notes`)).json();
    expect(listedByOwner[0]).toMatchObject({ authorName: "Member", canEdit: false, canDelete: true });
  });

  test("lets the author or the workspace owner delete, but not another member", async () => {
    const { project, task } = await createTask();
    await createMember(project.id);
    const ownerNote = await (await app.request(`/tasks/${task.id}/notes`, json({ content: "Do dono" }))).json();
    const memberNote = await (
      await appAs(MEMBER_ID).request(`/tasks/${task.id}/notes`, json({ content: "Do membro" }))
    ).json();

    const memberDeletesOwner = await appAs(MEMBER_ID).request(`/tasks/${task.id}/notes/${ownerNote.id}`, {
      method: "DELETE",
    });
    expect(memberDeletesOwner.status).toBe(403);

    const ownerDeletesMember = await app.request(`/tasks/${task.id}/notes/${memberNote.id}`, {
      method: "DELETE",
    });
    expect(ownerDeletesMember.status).toBe(204);
    expect(await prisma.taskNote.findMany({ select: { id: true } })).toEqual([{ id: ownerNote.id }]);

    const again = await app.request(`/tasks/${task.id}/notes/${memberNote.id}`, { method: "DELETE" });
    expect(again.status).toBe(404);
  });

  test("does not touch a note through another task id", async () => {
    const { task } = await createTask("A");
    const other = await prisma.task.create({ data: { name: "B", projectId: task.projectId, position: 1 } });
    const note = await (await app.request(`/tasks/${task.id}/notes`, json({ content: "Nota de A" }))).json();

    const response = await app.request(`/tasks/${other.id}/notes/${note.id}`, json({ content: "x" }, "PATCH"));
    expect(response.status).toBe(404);
  });

  test("logs each note change in the project chat with the text before and after", async () => {
    const { project, task } = await createTask();
    const created = await (await app.request(`/tasks/${task.id}/notes`, json({ content: "Primeira" }))).json();
    await app.request(`/tasks/${task.id}/notes/${created.id}`, json({ content: "Primeira" }, "PATCH"));
    await app.request(`/tasks/${task.id}/notes/${created.id}`, json({ content: "Revisada" }, "PATCH"));
    await app.request(`/tasks/${task.id}/notes/${created.id}`, { method: "DELETE" });

    const activities = await prisma.projectActivity.findMany({
      where: { projectId: project.id, type: { in: ["note_created", "note_updated", "note_deleted"] } },
      orderBy: { id: "asc" },
    });
    expect(
      activities.map(({ type, taskId, taskName, actorId, details }) => ({ type, taskId, taskName, actorId, details })),
    ).toEqual([
      {
        type: "note_created",
        taskId: task.id,
        taskName: task.name,
        actorId: TEST_GUEST_IDENTITY.userId,
        details: { noteId: created.id, changes: { note: { from: "", to: "Primeira" } } },
      },
      {
        type: "note_updated",
        taskId: task.id,
        taskName: task.name,
        actorId: TEST_GUEST_IDENTITY.userId,
        details: { noteId: created.id, changes: { note: { from: "Primeira", to: "Revisada" } } },
      },
      {
        type: "note_deleted",
        taskId: task.id,
        taskName: task.name,
        actorId: TEST_GUEST_IDENTITY.userId,
        details: { noteId: created.id, changes: { note: { from: "Revisada", to: "" } } },
      },
    ]);
  });

  test("does not log anything when a note request is rejected", async () => {
    const { project, task } = await createTask();
    await app.request(`/tasks/${task.id}/notes`, json({ content: "" }));
    await app.request(`/tasks/${task.id}/notes/999`, { method: "DELETE" });

    expect(await prisma.projectActivity.count({ where: { projectId: project.id } })).toBe(0);
  });

  test("deletes the notes together with their task", async () => {
    const { task } = await createTask();
    await app.request(`/tasks/${task.id}/notes`, json({ content: "Some com a tarefa" }));

    await prisma.task.delete({ where: { id: task.id } });
    expect(await prisma.taskNote.count()).toBe(0);
  });
});
