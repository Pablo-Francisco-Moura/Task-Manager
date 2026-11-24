import { Hono } from "hono";
import { prisma } from "@/lib/prisma";
import { getCookie } from "hono/cookie";
import { createProjectActivity } from "@/server/task/taskActivity";
import { ACCOUNT_SESSION_COOKIE_NAME } from "@/constants/session";
import { getWorkspaceMemberColorIndices } from "@/utils/workspaceMemberColors";
import { getAccountSessionByToken } from "./session.helpers";
import type { TypeSessionEnv } from "@/types/session";

const routes = new Hono<TypeSessionEnv>();

function parseUniqueProjectIds(value: unknown): number[] | null {
  if (!Array.isArray(value)) return null;

  const projectIds = value.map((item) => {
    if (typeof item === "number" && Number.isInteger(item) && item > 0) {
      return item;
    }
    if (typeof item === "string" && /^\d+$/.test(item.trim())) {
      const parsed = Number(item);
      return Number.isInteger(parsed) && parsed > 0 ? parsed : null;
    }
    return null;
  });

  if (projectIds.some((projectId) => projectId === null)) return null;
  const normalized = projectIds as number[];
  return normalized.length === new Set(normalized).size ? normalized : null;
}

routes.get("/workspace/:workspaceId/members", async (context) => {
  const providedToken = getCookie(context, ACCOUNT_SESSION_COOKIE_NAME);
  if (!providedToken) {
    return context.json({ error: "Account session required" }, 401);
  }

  const workspaceId = context.req.param("workspaceId");
  if (
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
      workspaceId,
    )
  ) {
    return context.json({ error: "Invalid workspace id" }, 400);
  }

  const accountSession = await getAccountSessionByToken(providedToken);
  if (!accountSession || accountSession.user.kind !== "account") {
    return context.json({ error: "Account session expired" }, 401);
  }

  const membership = await prisma.workspaceMember.findUnique({
    where: {
      workspaceId_userId: { workspaceId, userId: accountSession.userId },
    },
  });
  if (!membership) {
    return context.json({ error: "Workspace is not available" }, 404);
  }

  const [memberships, projects, automations] = await Promise.all([
    prisma.workspaceMember.findMany({
      where: { workspaceId },
      include: {
        user: {
          select: { id: true, displayName: true, username: true },
        },
      },
      orderBy: [{ role: "asc" }, { joinedAt: "asc" }],
    }),
    prisma.project.findMany({
      where: { workspaceId },
      select: {
        id: true,
        name: true,
        projectMembers: { select: { userId: true } },
      },
      orderBy: { name: "asc" },
    }),
    prisma.workspaceAutomation.findMany({
      where: { workspaceId },
      include: {
        emailIntegration: {
          select: {
            id: true,
            emailAddress: true,
            status: true,
            disconnectedAt: true,
          },
        },
        projectMembers: {
          where: { project: { workspaceId } },
          select: {
            projectId: true,
            project: { select: { id: true, name: true } },
          },
        },
      },
      orderBy: { createdAt: "asc" },
    }),
  ]);

  const accessibleProjects =
    membership.role === "owner"
      ? projects
      : projects.filter(({ projectMembers }) =>
          projectMembers.some(({ userId }) => userId === accountSession.userId),
        );
  const accessibleProjectIds = new Set(accessibleProjects.map(({ id }) => id));
  const visibleMemberships =
    membership.role === "owner"
      ? memberships
      : accessibleProjects.length === 0
        ? []
        : memberships.filter(
            ({ role, user }) =>
              role === "owner" ||
              projects.some(
                ({ id, projectMembers }) =>
                  accessibleProjectIds.has(id) &&
                  projectMembers.some(({ userId }) => userId === user.id),
              ),
          );
  const colorIndices = getWorkspaceMemberColorIndices(
    memberships.map(({ user, role, joinedAt, colorIndex }) => ({
      userId: user.id,
      role,
      joinedAt,
      colorIndex,
    })),
  );
  const visibleAutomations =
    membership.role === "owner"
      ? automations
      : automations.filter(({ projectMembers }) =>
          projectMembers.some(({ projectId }) =>
            accessibleProjectIds.has(projectId),
          ),
        );

  return context.json({
    projects: accessibleProjects.map(({ id, name }) => ({ id, name })),
    members: [
      ...visibleMemberships.map(({ user, role, joinedAt }) => ({
        kind: "user" as const,
        userId: user.id,
        colorIndex: colorIndices.get(user.id) ?? 0,
        isCurrentUser: user.id === accountSession.userId,
        displayName: user.displayName,
        username: user.username,
        role,
        joinedAt,
        projects: accessibleProjects
          .filter(
            ({ projectMembers }) =>
              role === "owner" ||
              projectMembers.some(({ userId }) => userId === user.id),
          )
          .map(({ id, name }) => ({ id, name })),
      })),
      ...visibleAutomations.map(({ id, displayName, createdAt, projectMembers, emailIntegration }) => ({
        kind: "automation" as const,
        automationId: id,
        colorIndex: 0 as const,
        isCurrentUser: false as const,
        displayName,
        role: "automation" as const,
        createdAt,
        gmailIntegration: emailIntegration,
        projects: projectMembers
          .filter(({ projectId }) => accessibleProjectIds.has(projectId))
          .map(({ project }) => project),
      })),
    ],
  });
});

routes.put(
  "/workspace/:workspaceId/members/:userId/color",
  async (context) => {
    const providedToken = getCookie(context, ACCOUNT_SESSION_COOKIE_NAME);
    if (!providedToken) {
      return context.json({ error: "Account session required" }, 401);
    }

    const workspaceId = context.req.param("workspaceId");
    const targetUserId = context.req.param("userId");
    const uuidPattern =
      /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
    if (!uuidPattern.test(workspaceId) || !uuidPattern.test(targetUserId)) {
      return context.json({ error: "Invalid workspace or user id" }, 400);
    }

    const body: unknown = await context.req.json().catch(() => ({}));
    const colorIndex =
      typeof body === "object" && body !== null && "colorIndex" in body
        ? body.colorIndex
        : null;
    if (
      typeof colorIndex !== "number" ||
      !Number.isInteger(colorIndex) ||
      colorIndex < 1 ||
      colorIndex > 9
    ) {
      return context.json({ error: "colorIndex must be between 1 and 9" }, 400);
    }

    const accountSession = await getAccountSessionByToken(providedToken);
    if (!accountSession || accountSession.user.kind !== "account") {
      return context.json({ error: "Account session expired" }, 401);
    }

    const ownerMembership = await prisma.workspaceMember.findUnique({
      where: {
        workspaceId_userId: {
          workspaceId,
          userId: accountSession.userId,
        },
      },
    });
    if (!ownerMembership || ownerMembership.role !== "owner") {
      return context.json({ error: "Workspace owner required" }, 403);
    }

    const targetMembership = await prisma.workspaceMember.findUnique({
      where: {
        workspaceId_userId: { workspaceId, userId: targetUserId },
      },
    });
    if (!targetMembership) {
      return context.json({ error: "Workspace member not found" }, 404);
    }
    if (targetMembership.role !== "member") {
      return context.json({ error: "Cannot change owner color" }, 409);
    }

    const updatedMembership = await prisma.workspaceMember.update({
      where: {
        workspaceId_userId: { workspaceId, userId: targetUserId },
      },
      data: { colorIndex },
      select: { colorIndex: true },
    });
    return context.json({
      userId: targetUserId,
      colorIndex: updatedMembership.colorIndex,
    });
  },
);

routes.put(
  "/workspace/:workspaceId/members/:userId/projects",
  async (context) => {
    const providedToken = getCookie(context, ACCOUNT_SESSION_COOKIE_NAME);
    if (!providedToken) {
      return context.json({ error: "Account session required" }, 401);
    }

    const workspaceId = context.req.param("workspaceId");
    const targetUserId = context.req.param("userId");
    const uuidPattern =
      /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
    if (!uuidPattern.test(workspaceId) || !uuidPattern.test(targetUserId)) {
      return context.json({ error: "Invalid workspace or user id" }, 400);
    }

    const body = await context.req.json().catch(() => ({}));
    if (!Array.isArray(body.projectIds)) {
      return context.json({ error: "projectIds must be an array" }, 400);
    }
    const projectIds = parseUniqueProjectIds(body.projectIds);
    if (projectIds === null) {
      return context.json({ error: "Invalid project ids" }, 400);
    }

    const accountSession = await getAccountSessionByToken(providedToken);
    if (!accountSession || accountSession.user.kind !== "account") {
      return context.json({ error: "Account session expired" }, 401);
    }

    const ownerMembership = await prisma.workspaceMember.findUnique({
      where: {
        workspaceId_userId: {
          workspaceId,
          userId: accountSession.userId,
        },
      },
    });
    if (!ownerMembership || ownerMembership.role !== "owner") {
      return context.json({ error: "Workspace owner required" }, 403);
    }

    const targetMembership = await prisma.workspaceMember.findUnique({
      where: { workspaceId_userId: { workspaceId, userId: targetUserId } },
    });
    if (!targetMembership) {
      return context.json({ error: "Workspace member not found" }, 404);
    }
    if (targetMembership.role !== "member") {
      return context.json({ error: "Cannot change owner project access" }, 409);
    }

    const validProjects = projectIds.length
      ? await prisma.project.findMany({
          where: { id: { in: projectIds }, workspaceId },
          select: { id: true, name: true },
        })
      : [];
    if (validProjects.length !== projectIds.length) {
      return context.json(
        { error: "One or more project ids are invalid" },
        400,
      );
    }

    const targetUser = await prisma.user.findUnique({
      where: { id: targetUserId },
      select: { displayName: true },
    });
    await prisma.$transaction(async (transaction) => {
      const existingAssignments = await transaction.projectMember.findMany({
        where: { userId: targetUserId, project: { workspaceId } },
        select: { projectId: true, project: { select: { name: true } } },
      });
      const existingProjectIds = new Set(
        existingAssignments.map(({ projectId }) => projectId),
      );
      const requestedProjectIds = new Set(projectIds);
      const removedAssignments = existingAssignments.filter(
        ({ projectId }) => !requestedProjectIds.has(projectId),
      );
      const newProjectIds = projectIds.filter(
        (projectId) => !existingProjectIds.has(projectId),
      );
      if (removedAssignments.length) {
        await transaction.projectMember.deleteMany({
          where: {
            userId: targetUserId,
            projectId: {
              in: removedAssignments.map(({ projectId }) => projectId),
            },
          },
        });
        await transaction.projectActivityReadState.deleteMany({
          where: {
            userId: targetUserId,
            projectId: {
              in: removedAssignments.map(({ projectId }) => projectId),
            },
          },
        });
      }
      if (newProjectIds.length) {
        await transaction.projectMember.createMany({
          data: newProjectIds.map((projectId) => ({
            projectId,
            userId: targetUserId,
            role: "member" as const,
          })),
        });
      }
      for (const project of validProjects) {
        if (!newProjectIds.includes(project.id)) continue;
        const activity = await createProjectActivity(transaction, {
          projectId: project.id,
          actorId: accountSession.userId,
          type: "member_added",
          details: {
            memberName: targetUser?.displayName ?? targetUserId,
            memberId: targetUserId,
          },
        });
        await transaction.projectActivityReadState.upsert({
          where: {
            projectId_userId: {
              projectId: project.id,
              userId: targetUserId,
            },
          },
          create: {
            projectId: project.id,
            userId: targetUserId,
            lastSeenActivityId: activity.id,
          },
          update: { lastSeenActivityId: activity.id },
        });
      }
      for (const assignment of removedAssignments) {
        await createProjectActivity(transaction, {
          projectId: assignment.projectId,
          actorId: accountSession.userId,
          type: "member_removed",
          details: {
            memberName: targetUser?.displayName ?? targetUserId,
            memberId: targetUserId,
          },
        });
      }
    });

    return context.json({ userId: targetUserId, projectIds });
  },
);

routes.put(
  "/workspace/:workspaceId/automations/:automationId/projects",
  async (context) => {
    const providedToken = getCookie(context, ACCOUNT_SESSION_COOKIE_NAME);
    if (!providedToken) {
      return context.json({ error: "Account session required" }, 401);
    }

    const workspaceId = context.req.param("workspaceId");
    const automationId = context.req.param("automationId");
    const uuidPattern =
      /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
    if (!uuidPattern.test(workspaceId) || !uuidPattern.test(automationId)) {
      return context.json({ error: "Invalid workspace or automation id" }, 400);
    }

    const body = await context.req.json().catch(() => ({}));
    if (!Array.isArray(body.projectIds)) {
      return context.json({ error: "projectIds must be an array" }, 400);
    }
    const projectIds = parseUniqueProjectIds(body.projectIds);
    if (projectIds === null) {
      return context.json({ error: "Invalid project ids" }, 400);
    }

    const accountSession = await getAccountSessionByToken(providedToken);
    if (!accountSession || accountSession.user.kind !== "account") {
      return context.json({ error: "Account session expired" }, 401);
    }

    const ownerMembership = await prisma.workspaceMember.findUnique({
      where: {
        workspaceId_userId: {
          workspaceId,
          userId: accountSession.userId,
        },
      },
    });
    if (!ownerMembership || ownerMembership.role !== "owner") {
      return context.json({ error: "Workspace owner required" }, 403);
    }

    const automation = await prisma.workspaceAutomation.findUnique({
      where: {
        id_workspaceId: { id: automationId, workspaceId },
      },
      select: { id: true },
    });
    if (!automation) {
      return context.json({ error: "Workspace automation not found" }, 404);
    }

    const validProjects = projectIds.length
      ? await prisma.project.findMany({
          where: { id: { in: projectIds }, workspaceId },
          select: { id: true },
        })
      : [];
    if (validProjects.length !== projectIds.length) {
      return context.json(
        { error: "One or more project ids are invalid" },
        400,
      );
    }

    await prisma.$transaction(async (transaction) => {
      const existingAssignments = await transaction.projectAutomationMember.findMany({
        where: { automationId, workspaceId },
        select: { projectId: true },
      });
      const existingProjectIds = new Set(
        existingAssignments.map(({ projectId }) => projectId),
      );
      const requestedProjectIds = new Set(projectIds);

      await transaction.projectAutomationMember.deleteMany({
        where: {
          automationId,
          workspaceId,
          projectId: {
            in: existingAssignments
              .map(({ projectId }) => projectId)
              .filter((projectId) => !requestedProjectIds.has(projectId)),
          },
        },
      });

      const newProjectIds = projectIds.filter(
        (projectId) => !existingProjectIds.has(projectId),
      );
      if (newProjectIds.length) {
        await transaction.projectAutomationMember.createMany({
          data: newProjectIds.map((projectId) => ({
            projectId,
            automationId,
            workspaceId,
          })),
        });
      }
    });

    return context.json({ automationId, projectIds });
  },
);

export { routes as sessionRoutes };
