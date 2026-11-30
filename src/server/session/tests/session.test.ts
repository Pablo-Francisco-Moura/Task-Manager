import {
  POST,
  GET as nextApiGet,
  PUT as nextApiPut,
  PATCH as nextApiPatch,
  DELETE as nextApiDelete,
} from "@/app/api/[[...route]]/route";
import { prisma } from "@/lib/prisma";
import { createHash } from "node:crypto";
import { cleanDatabase } from "@/utils";
import { decryptGmailToken } from "@/server/integrations/gmailCrypto";
import { expect, test, describe, beforeEach, afterAll, vi } from "vitest";
import type {
  TypeAccountRegistrationResponse,
  TypeGmailOAuthStartResponse,
  TypeGmailRuleCreationResponse,
} from "@/types";

beforeEach(async () => {
  await cleanDatabase();
});

afterAll(async () => {
  await cleanDatabase();
});

function cookieFrom(response: Response): string {
  const cookie = response.headers.get("set-cookie");
  if (!cookie) throw new Error("Guest session cookie was not set");
  return cookie.split(";")[0];
}

function apiRequest(path: string, cookie?: string, init: RequestInit = {}) {
  return new Request(`http://localhost/api/${path}`, {
    ...init,
    headers: {
      ...(init.headers ?? {}),
      ...(cookie ? { Cookie: cookie } : {}),
    },
  });
}

describe("Guest workspace session", () => {
  test("should create an account workspace and issue an account cookie", async () => {
    const response = await POST(
      apiRequest("session/account", undefined, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: "ana@example.com",
          username: "ana",
          password: "supersecret",
          displayName: "Ana",
          workspaceName: "Estudos",
        }),
      }),
    );

    expect(response.status).toBe(201);
    const body = await response.json();
    const cookie = cookieFrom(response);
    const token = cookie.slice("account_session=".length);
    const session = await prisma.session.findUniqueOrThrow({
      where: {
        tokenHash: (await import("../session")).hashSessionToken(token),
      },
      include: { user: true, workspace: { include: { members: true } } },
    });

    expect(body).toMatchObject({
      user: {
        id: session.userId,
        kind: "account",
        displayName: "Ana",
        username: "ana",
        email: "ana@example.com",
      },
      workspaceId: session.workspaceId,
      workspaceName: "Estudos",
    });
    expect(session.user.kind).toBe("account");
    expect(session.workspace.name).toBe("Estudos");
    expect(session.workspace.members).toEqual([
      expect.objectContaining({ userId: session.userId, role: "owner" }),
    ]);
    expect(response.headers.get("set-cookie")).toContain("account_session=");
    expect(response.headers.get("set-cookie")).toContain("HttpOnly");
    expect(response.headers.get("set-cookie")).toContain("SameSite=Lax");
  });

  test("should reject project and task APIs without a guest session", async () => {
    const [projectsResponse, tasksResponse] = await Promise.all([
      nextApiGet(apiRequest("project")),
      nextApiGet(apiRequest("task?projectId=1")),
    ]);

    expect(projectsResponse.status).toBe(401);
    expect(tasksResponse.status).toBe(401);
  });

  test("should create a guest, personal workspace, membership and opaque cookie", async () => {
    const response = await POST(
      apiRequest("session/guest", undefined, { method: "POST" }),
    );

    expect(response.status).toBe(201);
    const body = await response.json();
    const cookie = cookieFrom(response);
    const token = cookie.slice("guest_session=".length);
    const session = await prisma.session.findUniqueOrThrow({
      where: {
        tokenHash: (await import("../session")).hashSessionToken(token),
      },
      include: { user: true, workspace: { include: { members: true } } },
    });

    expect(body).toMatchObject({
      user: { id: session.userId, kind: "guest", displayName: "Visitante" },
      workspaceId: session.workspaceId,
    });
    expect(session.workspace.kind).toBe("personal");
    expect(session.workspace.members).toEqual([
      expect.objectContaining({ userId: session.userId, role: "owner" }),
    ]);
    expect(session.tokenHash).not.toBe(token);
    expect(response.headers.get("set-cookie")).toContain("HttpOnly");
    expect(response.headers.get("set-cookie")).toContain("SameSite=Lax");
  });

  test("should sign in with the saved account credentials", async () => {
    const signup = await POST(
      apiRequest("session/account", undefined, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          displayName: "Ana",
          username: "ana",
          email: "ana@example.com",
          password: "supersecret",
          workspaceName: "Estudos",
        }),
      }),
    );

    expect(signup.status).toBe(201);

    const signin = await POST(
      apiRequest("session/sign-in", undefined, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          identifier: "ana",
          password: "supersecret",
        }),
      }),
    );

    expect(signin.status).toBe(200);
    expect(await signin.json()).toMatchObject({
      user: {
        email: "ana@example.com",
        displayName: "Ana",
        kind: "account",
      },
      workspaceName: "Estudos",
    });
    const signinCookie = cookieFrom(signin);
    const authenticatedWorkspaces = await nextApiGet(
      apiRequest("session/workspace", signinCookie),
    );
    expect(authenticatedWorkspaces.status).toBe(200);

    const emailSignin = await POST(
      apiRequest("session/sign-in", undefined, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          identifier: "ana@example.com",
          password: "supersecret",
        }),
      }),
    );
    expect(emailSignin.status).toBe(200);
  });

  test("should migrate legacy SHA-256 password hashes after successful sign-in", async () => {
    const signup = await POST(
      apiRequest("session/account", undefined, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          displayName: "Legacy user",
          username: "legacy-user",
          password: "supersecret",
        }),
      }),
    );
    expect(signup.status).toBe(201);
    const userId = (await signup.json()).user.id as string;

    await prisma.user.update({
      where: { id: userId },
      data: {
        passwordHash: createHash("sha256").update("supersecret").digest("hex"),
      },
    });

    const signin = await POST(
      apiRequest("session/sign-in", undefined, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          identifier: "legacy-user",
          password: "supersecret",
        }),
      }),
    );

    expect(signin.status).toBe(200);
    const migratedUser = await prisma.user.findUniqueOrThrow({
      where: { id: userId },
      select: { passwordHash: true },
    });
    expect(migratedUser.passwordHash).toMatch(/^[a-f0-9]{32}:[a-f0-9]{128}$/);
  });

  test("should revoke the current account session when signing out", async () => {
    const signup = await POST(
      apiRequest("session/account", undefined, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          username: "ana",
          password: "supersecret",
          workspaceName: "Estudos",
        }),
      }),
    );
    const cookie = cookieFrom(signup);

    const signout = await POST(
      apiRequest("session/sign-out", cookie, { method: "POST" }),
    );

    expect(signout.status).toBe(200);
    expect(await signout.json()).toEqual({ signedOut: true });
    expect(signout.headers.get("set-cookie")).toContain("account_session=");
    expect(signout.headers.get("set-cookie")).toContain("guest_session=");

    const workspaceResponse = await nextApiGet(
      apiRequest("session/workspace", cookie),
    );
    expect(workspaceResponse.status).toBe(401);
  });

  test("should clear stale session cookies when signing out", async () => {
    const signout = await POST(
      apiRequest("session/sign-out", "account_session=stale-session-token", {
        method: "POST",
      }),
    );

    expect(signout.status).toBe(200);
    expect(await signout.json()).toEqual({ signedOut: true });
    expect(signout.headers.get("set-cookie")).toContain("account_session=");
    expect(signout.headers.get("set-cookie")).toContain("guest_session=");
  });

  test("should list and create additional workspaces for the account session", async () => {
    const accountResponse = await POST(
      apiRequest("session/account", undefined, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          displayName: "Ana",
          username: "ana",
          email: "ana@example.com",
          password: "supersecret",
          workspaceName: "Estudos",
        }),
      }),
    );

    expect(accountResponse.status).toBe(201);
    const cookie = cookieFrom(accountResponse);

    const listResponse = await nextApiGet(
      apiRequest("session/workspace", cookie),
    );
    expect(listResponse.status).toBe(200);
    expect(await listResponse.json()).toMatchObject({
      user: { displayName: "Ana" },
      activeWorkspaceId: expect.any(String),
      workspaces: [
        expect.objectContaining({
          name: "Estudos",
          role: "owner",
        }),
      ],
    });

    const createResponse = await POST(
      apiRequest("session/workspace", cookie, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: "Casa" }),
      }),
    );

    expect(createResponse.status).toBe(201);
    const createdBody = await createResponse.json();
    expect(createdBody).toMatchObject({
      workspace: expect.objectContaining({
        name: "Casa",
        role: "owner",
      }),
      activeWorkspaceId: expect.any(String),
    });

    const refreshedListResponse = await nextApiGet(
      apiRequest("session/workspace", cookie),
    );
    expect(refreshedListResponse.status).toBe(200);
    expect((await refreshedListResponse.json()).workspaces).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ name: "Estudos" }),
        expect.objectContaining({ name: "Casa" }),
      ]),
    );
  });

  test("should let workspace owners rename workspaces but not members", async () => {
    const ownerResponse = await POST(
      apiRequest("session/account", undefined, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          displayName: "Ana",
          username: "ana",
          password: "supersecret",
          workspaceName: "Estudos",
        }),
      }),
    );
    const ownerCookie = cookieFrom(ownerResponse);
    const workspaceId = (await ownerResponse.json()).workspaceId as string;

    const renameResponse = await nextApiPatch(
      apiRequest(`session/workspace/${workspaceId}`, ownerCookie, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: "Projetos pessoais" }),
      }),
    );
    expect(renameResponse.status).toBe(200);
    expect(await renameResponse.json()).toMatchObject({
      workspace: {
        id: workspaceId,
        name: "Projetos pessoais",
        role: "owner",
      },
    });

    const emptyNameResponse = await nextApiPatch(
      apiRequest(`session/workspace/${workspaceId}`, ownerCookie, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: "   " }),
      }),
    );
    expect(emptyNameResponse.status).toBe(400);

    const memberResponse = await POST(
      apiRequest("session/account", undefined, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          displayName: "Bia",
          username: "bia",
          password: "supersecret",
          workspaceName: "Bia",
        }),
      }),
    );
    const memberCookie = cookieFrom(memberResponse);
    const memberUserId = (await memberResponse.json()).user.id as string;
    await prisma.workspaceMember.create({
      data: { workspaceId, userId: memberUserId, role: "member" },
    });

    const forbiddenResponse = await nextApiPatch(
      apiRequest(`session/workspace/${workspaceId}`, memberCookie, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: "Tentativa" }),
      }),
    );
    expect(forbiddenResponse.status).toBe(403);
  });

  test("should include workspace automations only where a member has project access", async () => {
    const ownerResponse = await POST(
      apiRequest("session/account", undefined, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          displayName: "Ana",
          username: "ana",
          password: "supersecret",
          workspaceName: "Estudos",
        }),
      }),
    );
    const ownerCookie = cookieFrom(ownerResponse);
    const ownerData =
      (await ownerResponse.json()) as TypeAccountRegistrationResponse;
    const { workspaceId } = ownerData;
    const projectResponse = await POST(
      apiRequest("project", ownerCookie, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: "Projeto Gmail" }),
      }),
    );
    const projectId = (await projectResponse.json()).id as number;
    const privateProjectResponse = await POST(
      apiRequest("project", ownerCookie, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: "Projeto privado" }),
      }),
    );
    const privateProjectId = (await privateProjectResponse.json()).id as number;

    const automation = await prisma.workspaceAutomation.create({
      data: {
        workspaceId,
        kind: "gmail_assistant",
        displayName: "Assistente Gmail",
        projectMembers: {
          create: [
            {
              project: {
                connect: { id_workspaceId: { id: projectId, workspaceId } },
              },
            },
            {
              project: {
                connect: {
                  id_workspaceId: {
                    id: privateProjectId,
                    workspaceId,
                  },
                },
              },
            },
          ],
        },
      },
    });

    const memberResponse = await POST(
      apiRequest("session/account", undefined, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          displayName: "Bia",
          username: "bia",
          password: "supersecret",
          workspaceName: "Bia",
        }),
      }),
    );
    const memberCookie = cookieFrom(memberResponse);
    const memberAccount = await memberResponse.json();
    await prisma.workspaceMember.create({
      data: {
        workspaceId,
        userId: memberAccount.user.id,
        role: "member",
      },
    });
    await prisma.projectMember.create({
      data: { projectId, userId: memberAccount.user.id, role: "member" },
    });

    const ownerRosterResponse = await nextApiGet(
      apiRequest(`session/workspace/${workspaceId}/members`, ownerCookie),
    );
    expect(await ownerRosterResponse.json()).toMatchObject({
      members: expect.arrayContaining([
        expect.objectContaining({
          kind: "automation",
          automationId: automation.id,
          displayName: "Assistente Gmail",
          projects: expect.arrayContaining([
            { id: projectId, name: "Projeto Gmail" },
            { id: privateProjectId, name: "Projeto privado" },
          ]),
        }),
      ]),
    });

    const memberRosterResponse = await nextApiGet(
      apiRequest(`session/workspace/${workspaceId}/members`, memberCookie),
    );
    const memberRoster = await memberRosterResponse.json();
    expect(memberRoster).toMatchObject({
      members: expect.arrayContaining([
        expect.objectContaining({
          kind: "automation",
          automationId: automation.id,
          projects: [{ id: projectId, name: "Projeto Gmail" }],
        }),
      ]),
    });
    const visibleAutomation = memberRoster.members.find(
      (member: { kind: string; automationId?: string }) =>
        member.kind === "automation" && member.automationId === automation.id,
    );
    expect(visibleAutomation?.projects).toEqual([
      { id: projectId, name: "Projeto Gmail" },
    ]);

    const ownerUpdateAutomationResponse = await nextApiPut(
      apiRequest(
        `session/workspace/${workspaceId}/automations/${automation.id}/projects`,
        ownerCookie,
        {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ projectIds: [projectId] }),
        },
      ),
    );
    expect(ownerUpdateAutomationResponse.status).toBe(200);
    expect(await ownerUpdateAutomationResponse.json()).toMatchObject({
      automationId: automation.id,
      projectIds: [projectId],
    });
    expect(
      await prisma.projectAutomationMember.findMany({
        where: { automationId: automation.id, workspaceId },
        select: { projectId: true },
      }),
    ).toEqual([{ projectId }]);

    const memberUpdateAutomationResponse = await nextApiPut(
      apiRequest(
        `session/workspace/${workspaceId}/automations/${automation.id}/projects`,
        memberCookie,
        {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ projectIds: [] }),
        },
      ),
    );
    expect(memberUpdateAutomationResponse.status).toBe(403);

    const invalidProjectAutomationResponse = await nextApiPut(
      apiRequest(
        `session/workspace/${workspaceId}/automations/${automation.id}/projects`,
        ownerCookie,
        {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            projectIds: [privateProjectId, projectId, projectId],
          }),
        },
      ),
    );
    expect(invalidProjectAutomationResponse.status).toBe(400);
  });

  test("should protect the internal Gmail cron and skip inactive integrations", async () => {
    process.env.GMAIL_SYNC_CRON_SECRET = "test-cron-secret";

    const unauthorized = await POST(
      apiRequest("internal/gmail/sync", undefined, {
        method: "POST",
      }),
    );
    expect(unauthorized.status).toBe(401);

    const ownerResponse = await POST(
      apiRequest("session/account", undefined, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          displayName: "Ana",
          username: "ana",
          password: "supersecret",
          workspaceName: "Gmail Cron",
        }),
      }),
    );
    const ownerData =
      (await ownerResponse.json()) as TypeAccountRegistrationResponse;
    const automation = await prisma.workspaceAutomation.create({
      data: {
        workspaceId: ownerData.workspaceId,
        kind: "gmail_assistant",
        displayName: "Assistente Gmail",
      },
    });
    await prisma.emailIntegration.create({
      data: {
        workspaceId: ownerData.workspaceId,
        automationId: automation.id,
        connectedByUserId: ownerData.user.id,
        emailAddress: "paused@example.com",
        status: "paused",
        encryptedRefreshToken: "encrypted-placeholder",
        tokenKeyVersion: 1,
      },
    });

    const authorized = await POST(
      apiRequest("internal/gmail/sync", undefined, {
        method: "POST",
        headers: { "x-gmail-cron-secret": "test-cron-secret" },
      }),
    );
    expect(authorized.status).toBe(200);
    expect(await authorized.json()).toMatchObject({
      processed: 0,
      imported: 0,
      eligible: 0,
    });
  });

  test("should authorize Gmail once for an owner workspace automation", async () => {
    process.env.GOOGLE_GMAIL_CLIENT_ID = "test-client";
    process.env.GOOGLE_GMAIL_CLIENT_SECRET = "test-secret";
    process.env.GMAIL_OAUTH_REDIRECT_URI =
      "http://localhost:3000/api/integrations/gmail/oauth/callback";
    process.env.GMAIL_OAUTH_STATE_SECRET =
      "test-oauth-state-secret-that-is-long-enough";
    process.env.GMAIL_TOKEN_ENCRYPTION_KEY =
      "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";

    const ownerResponse = await POST(
      apiRequest("session/account", undefined, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          displayName: "Ana",
          username: "ana",
          password: "supersecret",
          workspaceName: "Gmail",
        }),
      }),
    );
    const ownerCookie = cookieFrom(ownerResponse);
    const ownerData =
      (await ownerResponse.json()) as TypeAccountRegistrationResponse;
    const { workspaceId } = ownerData;

    const automation = await prisma.workspaceAutomation.create({
      data: {
        workspaceId,
        kind: "gmail_assistant",
        displayName: "Assistente Gmail",
      },
    });

    const memberResponse = await POST(
      apiRequest("session/account", undefined, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          displayName: "Bia",
          username: "bia",
          password: "supersecret",
          workspaceName: "Bia",
        }),
      }),
    );
    const memberCookie = cookieFrom(memberResponse);
    const memberAccount = await memberResponse.json();
    await prisma.workspaceMember.create({
      data: {
        workspaceId,
        userId: memberAccount.user.id,
        role: "member",
      },
    });

    const memberStartResponse = await POST(
      apiRequest("integrations/gmail/oauth/start", memberCookie, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ workspaceId }),
      }),
    );
    expect(memberStartResponse.status).toBe(403);

    const ownerStartResponse = await POST(
      apiRequest("integrations/gmail/oauth/start", ownerCookie, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ workspaceId }),
      }),
    );
    expect(ownerStartResponse.status).toBe(200);
    const started =
      (await ownerStartResponse.json()) as TypeGmailOAuthStartResponse;
    const authorizationUrl = new URL(started.authorizationUrl);
    const state = authorizationUrl.searchParams.get("state");
    expect(state).toBeTruthy();
    expect(authorizationUrl.searchParams.get("scope")).toContain(
      "gmail.readonly",
    );
    expect(authorizationUrl.searchParams.get("access_type")).toBe("offline");

    const pendingState = await prisma.gmailOAuthState.findFirst({
      where: { workspaceId, automationId: automation.id, consumedAt: null },
    });
    expect(pendingState).not.toBeNull();

    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            refresh_token: "refresh-secret",
            access_token: "access-secret",
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ email: "Owner@Example.com" }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ access_token: "sync-access-secret" }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ historyId: "100" }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      )
      .mockResolvedValueOnce(new Response(null, { status: 200 }));

    try {
      const callbackResponse = await nextApiGet(
        apiRequest(
          `integrations/gmail/oauth/callback?state=${encodeURIComponent(state!)}&code=test-code`,
        ),
      );
      expect(callbackResponse.status).toBe(302);
      expect(callbackResponse.headers.get("location")).toBe(
        "/?gmail=connected",
      );

      const integration = await prisma.emailIntegration.findUnique({
        where: {
          automationId_workspaceId: {
            automationId: automation.id,
            workspaceId,
          },
        },
      });
      expect(integration).toMatchObject({
        emailAddress: "owner@example.com",
        status: "active",
        tokenKeyVersion: 1,
      });
      expect(decryptGmailToken(integration!.encryptedRefreshToken!)).toBe(
        "refresh-secret",
      );

      const replayResponse = await nextApiGet(
        apiRequest(
          `integrations/gmail/oauth/callback?state=${encodeURIComponent(state!)}&code=test-code`,
        ),
      );
      expect(replayResponse.headers.get("location")).toBe(
        "/?gmail=invalid_state",
      );

      const ruleProject = await prisma.project.create({
        data: {
          name: "Projetos Gmail",
          workspaceId,
          createdById: ownerData.user.id,
        },
      });
      const createRuleResponse = await POST(
        apiRequest(`integrations/gmail/${integration!.id}/rules`, ownerCookie, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            workspaceId,
            projectId: ruleProject.id,
            categoryName: "Financeiro",
            keywords: ["invoice", "fatura"],
            senderAddresses: ["billing@example.com"],
            senderDomains: ["example.com"],
            enabled: true,
            includeInbox: true,
            includeSpam: false,
          }),
        }),
      );
      expect(createRuleResponse.status).toBe(201);
      const createdRule =
        (await createRuleResponse.json()) as TypeGmailRuleCreationResponse;
      expect(createdRule.rule.id).toBeGreaterThan(0);
      expect(
        await prisma.projectAutomationMember.findUnique({
          where: {
            projectId_automationId: {
              projectId: ruleProject.id,
              automationId: automation.id,
            },
          },
        }),
      ).not.toBeNull();

      const createProjectRuleResponse = await POST(
        apiRequest(`integrations/gmail/${integration!.id}/rules`, ownerCookie, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            workspaceId,
            projectName: "Viagens",
            categoryName: "Viagens",
            keywords: ["viagem", "travel"],
          }),
        }),
      );
      expect(createProjectRuleResponse.status).toBe(201);
      const createdProjectRule = await createProjectRuleResponse.json();
      expect(createdProjectRule).toMatchObject({
        rule: {
          enabled: false,
          categoryName: "Viagens",
          project: { name: "Viagens" },
        },
      });
      const createdCategoryProject = await prisma.project.findFirst({
        where: { workspaceId, name: "Viagens" },
      });
      expect(createdCategoryProject).not.toBeNull();
      if (!createdCategoryProject) {
        throw new Error("Gmail category project was not created");
      }
      expect(
        await prisma.projectAutomationMember.findUnique({
          where: {
            projectId_automationId: {
              projectId: createdCategoryProject.id,
              automationId: automation.id,
            },
          },
        }),
      ).not.toBeNull();
      expect(
        await prisma.projectActivity.findFirst({
          where: {
            projectId: createdCategoryProject.id,
            type: "project_created",
          },
        }),
      ).not.toBeNull();

      const updateRuleResponse = await nextApiPatch(
        apiRequest(
          `integrations/gmail/${integration!.id}/rules/${createdRule.rule.id}`,
          ownerCookie,
          {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              workspaceId,
              enabled: false,
              keywords: ["pagamento"],
            }),
          },
        ),
      );
      expect(updateRuleResponse.status).toBe(200);
      expect(await updateRuleResponse.json()).toMatchObject({
        rule: {
          enabled: false,
          keywords: ["pagamento"],
        },
      });

      const listRulesResponse = await nextApiGet(
        apiRequest(
          `integrations/gmail/${integration!.id}/rules?workspaceId=${workspaceId}`,
          ownerCookie,
        ),
      );
      expect(listRulesResponse.status).toBe(200);
      expect(await listRulesResponse.json()).toMatchObject({
        rules: expect.arrayContaining([
          expect.objectContaining({
            id: createdRule.rule.id,
            categoryName: "Financeiro",
          }),
          expect.objectContaining({
            categoryName: "Viagens",
            enabled: false,
          }),
        ]),
      });

      const deleteRuleResponse = await nextApiDelete(
        apiRequest(
          `integrations/gmail/${integration!.id}/rules/${createdRule.rule.id}?workspaceId=${workspaceId}`,
          ownerCookie,
          { method: "DELETE" },
        ),
      );
      expect(deleteRuleResponse.status).toBe(200);

      const syncResponse = await POST(
        apiRequest(`integrations/gmail/${integration!.id}/sync`, ownerCookie, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ workspaceId }),
        }),
      );
      expect(syncResponse.status).toBe(200);
      expect(await syncResponse.json()).toMatchObject({
        importedCount: 0,
        reviewedCount: 0,
        initialSync: true,
        historyId: "100",
      });

      const reviewMessage = await prisma.gmailMessage.create({
        data: {
          integrationId: integration!.id,
          workspaceId,
          gmailMessageId: "gmail-review-message",
          gmailThreadId: "gmail-review-thread",
          subject: "Fatura pendente",
          fromEmail: "billing@example.com",
          status: "needs_review",
          projectId: ruleProject.id,
          projectWorkspaceId: workspaceId,
        },
      });
      const messageListResponse = await nextApiGet(
        apiRequest(
          `integrations/gmail/${integration!.id}/messages?workspaceId=${workspaceId}&status=needs_review`,
          ownerCookie,
        ),
      );
      expect(messageListResponse.status).toBe(200);
      expect(await messageListResponse.json()).toMatchObject({
        messages: [
          expect.objectContaining({
            id: reviewMessage.id,
            gmailMessageId: "gmail-review-message",
          }),
        ],
      });
      const discardResponses = await Promise.all(
        Array.from({ length: 2 }, () =>
          POST(
            apiRequest(
              `integrations/gmail/messages/${reviewMessage.id}/review`,
              ownerCookie,
              {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  workspaceId,
                  action: "discard",
                  note: "Nao exige acao",
                }),
              },
            ),
          ),
        ),
      );
      expect(discardResponses.map(({ status }) => status).sort()).toEqual([
        200, 409,
      ]);
      expect(
        await prisma.gmailMessage.findUnique({
          where: {
            id_integrationId: {
              id: reviewMessage.id,
              integrationId: integration!.id,
            },
          },
          select: { status: true },
        }),
      ).toEqual({ status: "discarded" });

      const threadRootMessage = await prisma.gmailMessage.create({
        data: {
          integrationId: integration!.id,
          workspaceId,
          gmailMessageId: "gmail-thread-root-message",
          gmailThreadId: "gmail-linked-thread",
          subject: "Entrevista agendada",
          fromEmail: "recruiter@example.com",
          status: "needs_review",
          projectId: ruleProject.id,
          projectWorkspaceId: workspaceId,
        },
      });
      const confirmRootRequests = await Promise.all(
        Array.from({ length: 2 }, () =>
          POST(
            apiRequest(
              `integrations/gmail/messages/${threadRootMessage.id}/review`,
              ownerCookie,
              {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  workspaceId,
                  action: "confirm",
                  projectId: ruleProject.id,
                  name: "Preparar entrevista",
                }),
              },
            ),
          ),
        ),
      );
      expect(confirmRootRequests.map(({ status }) => status).sort()).toEqual([
        200, 409,
      ]);
      expect(
        await prisma.task.count({
          where: { projectId: ruleProject.id, name: "Preparar entrevista" },
        }),
      ).toBe(1);
      expect(
        await prisma.projectActivity.count({
          where: {
            projectId: ruleProject.id,
            taskName: "Preparar entrevista",
            type: "task_created",
          },
        }),
      ).toBe(1);
      const threadActivityResponse = await nextApiGet(
        apiRequest(`project/${ruleProject.id}/activity`, ownerCookie),
      );
      expect(await threadActivityResponse.json()).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            type: "task_created",
            actorName: "Assistente Gmail",
            actorUsername: null,
            approvedById: ownerData.user.id,
          }),
        ]),
      );
      const threadLink = await prisma.gmailThreadTaskLink.findUnique({
        where: {
          integrationId_gmailThreadId: {
            integrationId: integration!.id,
            gmailThreadId: "gmail-linked-thread",
          },
        },
      });
      expect(threadLink).not.toBeNull();
      if (!threadLink) throw new Error("Gmail thread task link was not created");

      const rollbackMessage = await prisma.gmailMessage.create({
        data: {
          integrationId: integration!.id,
          workspaceId,
          gmailMessageId: "gmail-review-rollback-message",
          gmailThreadId: "gmail-linked-thread",
          subject: "Revisao com falha temporaria",
          fromEmail: "recruiter@example.com",
          status: "needs_review",
          projectId: ruleProject.id,
          projectWorkspaceId: workspaceId,
        },
      });
      const rollbackRequest = (taskId?: number) =>
        POST(
          apiRequest(
            `integrations/gmail/messages/${rollbackMessage.id}/review`,
            ownerCookie,
            {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                workspaceId,
                action: "confirm",
                projectId: ruleProject.id,
                name: "Tarefa que deve sofrer rollback",
                ...(taskId === undefined ? {} : { taskId }),
              }),
            },
          ),
        );
      const failedConfirmation = await rollbackRequest();
      expect(failedConfirmation.status).toBe(409);
      expect(
        await prisma.gmailMessage.findUnique({
          where: {
            id_integrationId: {
              id: rollbackMessage.id,
              integrationId: integration!.id,
            },
          },
          select: { status: true, taskId: true },
        }),
      ).toEqual({ status: "needs_review", taskId: null });
      expect(
        await prisma.task.count({
          where: {
            projectId: ruleProject.id,
            name: "Tarefa que deve sofrer rollback",
          },
        }),
      ).toBe(0);
      expect(
        await prisma.projectActivity.count({
          where: {
            projectId: ruleProject.id,
            taskName: "Tarefa que deve sofrer rollback",
            type: "task_created",
          },
        }),
      ).toBe(0);

      const retriedConfirmation = await rollbackRequest(threadLink.taskId);
      expect(retriedConfirmation.status).toBe(200);
      expect(
        await prisma.gmailMessage.findUnique({
          where: {
            id_integrationId: {
              id: rollbackMessage.id,
              integrationId: integration!.id,
            },
          },
          select: { status: true, taskId: true },
        }),
      ).toEqual({ status: "processed", taskId: threadLink.taskId });
      expect(
        await prisma.projectActivity.count({
          where: {
            projectId: ruleProject.id,
            taskId: threadLink.taskId,
            type: "task_updated",
            details: {
              path: ["gmailMessageId"],
              equals: rollbackMessage.gmailMessageId,
            },
          },
        }),
      ).toBe(1);

      const concurrentReviewMessage = await prisma.gmailMessage.create({
        data: {
          integrationId: integration!.id,
          workspaceId,
          gmailMessageId: "gmail-confirm-discard-race-message",
          gmailThreadId: "gmail-confirm-discard-race-thread",
          subject: "Revisao concorrente",
          fromEmail: "recruiter@example.com",
          status: "needs_review",
          projectId: ruleProject.id,
          projectWorkspaceId: workspaceId,
        },
      });
      const concurrentReviewResponses = await Promise.all([
        POST(
          apiRequest(
            `integrations/gmail/messages/${concurrentReviewMessage.id}/review`,
            ownerCookie,
            {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                workspaceId,
                action: "confirm",
                projectId: ruleProject.id,
                name: "Tarefa da corrida confirmar descarte",
              }),
            },
          ),
        ),
        POST(
          apiRequest(
            `integrations/gmail/messages/${concurrentReviewMessage.id}/review`,
            ownerCookie,
            {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                workspaceId,
                action: "discard",
                note: "Descartada na corrida",
              }),
            },
          ),
        ),
      ]);
      expect(
        concurrentReviewResponses.map(({ status }) => status).sort(),
      ).toEqual([200, 409]);
      const concurrentReviewResult = await prisma.gmailMessage.findUnique({
        where: {
          id_integrationId: {
            id: concurrentReviewMessage.id,
            integrationId: integration!.id,
          },
        },
        select: { status: true, taskId: true },
      });
      if (concurrentReviewResult?.status === "processed") {
        expect(concurrentReviewResult.taskId).not.toBeNull();
        expect(
          await prisma.task.count({
            where: {
              projectId: ruleProject.id,
              name: "Tarefa da corrida confirmar descarte",
            },
          }),
        ).toBe(1);
        expect(
          await prisma.projectActivity.count({
            where: {
              projectId: ruleProject.id,
              taskName: "Tarefa da corrida confirmar descarte",
              type: "task_created",
            },
          }),
        ).toBe(1);
      } else {
        expect(concurrentReviewResult).toEqual({
          status: "discarded",
          taskId: null,
        });
        expect(
          await prisma.task.count({
            where: {
              projectId: ruleProject.id,
              name: "Tarefa da corrida confirmar descarte",
            },
          }),
        ).toBe(0);
        expect(
          await prisma.projectActivity.count({
            where: {
              projectId: ruleProject.id,
              taskName: "Tarefa da corrida confirmar descarte",
              type: "task_created",
            },
          }),
        ).toBe(0);
      }

      fetchMock
        .mockReset()
        .mockResolvedValueOnce(
          new Response(JSON.stringify({ access_token: "sync-access-secret" }), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          }),
        )
        .mockResolvedValueOnce(
          new Response(JSON.stringify({ historyId: "101" }), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          }),
        )
        .mockResolvedValueOnce(
          new Response(
            JSON.stringify({
              history: [
                { messagesAdded: [{ message: { id: "gmail-thread-reply-message" } }] },
              ],
            }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          ),
        )
        .mockResolvedValueOnce(
          new Response(
            JSON.stringify({
              id: "gmail-thread-reply-message",
              threadId: "gmail-linked-thread",
              internalDate: "1764000000000",
              labelIds: ["INBOX"],
              payload: {
                headers: [
                  { name: "From", value: "Recruiter <recruiter@example.com>" },
                  { name: "Subject", value: "Re: Entrevista agendada" },
                ],
              },
            }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          ),
        );
      const threadSyncResponse = await POST(
        apiRequest(`integrations/gmail/${integration!.id}/sync`, ownerCookie, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ workspaceId }),
        }),
      );
      expect(threadSyncResponse.status).toBe(200);
      expect(await threadSyncResponse.json()).toMatchObject({
        importedCount: 1,
        reviewedCount: 1,
      });
      const threadReplyMessage = await prisma.gmailMessage.findUniqueOrThrow({
        where: {
          integrationId_gmailMessageId: {
            integrationId: integration!.id,
            gmailMessageId: "gmail-thread-reply-message",
          },
        },
      });
      expect(threadReplyMessage).toMatchObject({
        status: "needs_review",
        projectId: ruleProject.id,
        suggestedTaskId: threadLink.taskId,
        suggestedTaskProjectId: ruleProject.id,
      });
      const threadReplyList = await nextApiGet(
        apiRequest(
          `integrations/gmail/${integration!.id}/messages?workspaceId=${workspaceId}&status=needs_review`,
          ownerCookie,
        ),
      );
      expect(await threadReplyList.json()).toMatchObject({
        messages: expect.arrayContaining([
          expect.objectContaining({
            id: threadReplyMessage.id,
            suggestedTask: {
              id: threadLink.taskId,
              name: "Preparar entrevista",
            },
          }),
        ]),
      });
      const confirmReplyResponse = await POST(
        apiRequest(
          `integrations/gmail/messages/${threadReplyMessage.id}/review`,
          ownerCookie,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ workspaceId, action: "confirm" }),
          },
        ),
      );
      expect(confirmReplyResponse.status).toBe(200);
      expect(
        await prisma.gmailMessage.findUnique({
          where: {
            id_integrationId: {
              id: threadReplyMessage.id,
              integrationId: integration!.id,
            },
          },
          select: { taskId: true },
        }),
      ).toMatchObject({ taskId: threadLink.taskId });
      expect(
        await prisma.projectActivity.count({
          where: {
            projectId: ruleProject.id,
            taskId: threadLink.taskId,
            type: "task_updated",
          },
        }),
      ).toBe(2);

      process.env.GMAIL_SYNC_CRON_SECRET = "test-cron-secret";
      fetchMock
        .mockReset()
        .mockResolvedValueOnce(
          new Response(JSON.stringify({ access_token: "cron-access-secret" }), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          }),
        )
        .mockResolvedValueOnce(
          new Response(JSON.stringify({ historyId: "102" }), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          }),
        )
        .mockResolvedValueOnce(
          new Response(
            JSON.stringify({
              history: [
                {
                  messagesAdded: [
                    { message: { id: "gmail-thread-cron-reply-message" } },
                  ],
                },
              ],
              nextPageToken: "gmail-history-page-2",
            }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          ),
        )
        .mockResolvedValueOnce(
          new Response(JSON.stringify({ history: [] }), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          }),
        )
        .mockResolvedValueOnce(
          new Response(
            JSON.stringify({
              id: "gmail-thread-cron-reply-message",
              threadId: "gmail-linked-thread",
              internalDate: "1764000000000",
              labelIds: ["INBOX"],
              payload: {
                headers: [
                  { name: "From", value: "Recruiter <recruiter@example.com>" },
                  { name: "Subject", value: "Re: Entrevista agendada" },
                ],
              },
            }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          ),
        );
      const cronSyncResponse = await POST(
        apiRequest("internal/gmail/sync", undefined, {
          method: "POST",
          headers: { "x-gmail-cron-secret": "test-cron-secret" },
        }),
      );
      expect(cronSyncResponse.status).toBe(200);
      expect(await cronSyncResponse.json()).toMatchObject({
        processed: 1,
        imported: 1,
        eligible: 1,
      });
      expect(
        fetchMock.mock.calls.some(([input]) =>
          String(input).includes("pageToken=gmail-history-page-2"),
        ),
      ).toBe(true);
      expect(
        await prisma.gmailMessage.findUnique({
          where: {
            integrationId_gmailMessageId: {
              integrationId: integration!.id,
              gmailMessageId: "gmail-thread-cron-reply-message",
            },
          },
          select: {
            status: true,
            suggestedTaskId: true,
            suggestedTaskProjectId: true,
          },
        }),
      ).toMatchObject({
        status: "needs_review",
        suggestedTaskId: threadLink.taskId,
        suggestedTaskProjectId: ruleProject.id,
      });

      await prisma.emailIntegration.update({
        where: { id: integration!.id },
        data: { syncLeaseUntil: new Date(Date.now() + 60_000) },
      });
      const concurrentSyncResponse = await POST(
        apiRequest(`integrations/gmail/${integration!.id}/sync`, ownerCookie, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ workspaceId }),
        }),
      );
      expect(concurrentSyncResponse.status).toBe(409);
      await prisma.emailIntegration.update({
        where: { id: integration!.id },
        data: { syncLeaseUntil: null },
      });

      fetchMock
        .mockReset()
        .mockResolvedValueOnce(
          new Response(JSON.stringify({ access_token: "retry-access-secret" }), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          }),
        )
        .mockResolvedValueOnce(
          new Response(JSON.stringify({ historyId: "103" }), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          }),
        )
        .mockResolvedValueOnce(
          new Response(
            JSON.stringify({
              history: [
                {
                  messagesAdded: [
                    { message: { id: "gmail-retry-first-message" } },
                    { message: { id: "gmail-retry-second-message" } },
                  ],
                },
              ],
            }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          ),
        )
        .mockResolvedValueOnce(
          new Response(
            JSON.stringify({
              id: "gmail-retry-first-message",
              threadId: "gmail-retry-first-thread",
              labelIds: ["INBOX"],
              payload: {
                headers: [
                  { name: "From", value: "Sender <sender@example.com>" },
                  { name: "Subject", value: "First retry message" },
                ],
              },
            }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          ),
        )
        .mockResolvedValueOnce(new Response(null, { status: 503 }));
      const failedMessageSyncResponse = await POST(
        apiRequest(`integrations/gmail/${integration!.id}/sync`, ownerCookie, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ workspaceId }),
        }),
      );
      expect(failedMessageSyncResponse.status).toBe(502);
      expect(
        await prisma.emailIntegration.findUnique({
          where: { id: integration!.id },
          select: {
            committedHistoryId: true,
            status: true,
            syncLeaseUntil: true,
          },
        }),
      ).toMatchObject({
        committedHistoryId: "102",
        status: "error",
        syncLeaseUntil: null,
      });
      expect(
        await prisma.gmailMessage.findUnique({
          where: {
            integrationId_gmailMessageId: {
              integrationId: integration!.id,
              gmailMessageId: "gmail-retry-first-message",
            },
          },
        }),
      ).not.toBeNull();

      await prisma.emailIntegration.update({
        where: { id: integration!.id },
        data: { status: "active", lastErrorCode: null },
      });
      fetchMock
        .mockReset()
        .mockResolvedValueOnce(
          new Response(JSON.stringify({ access_token: "retry-access-secret" }), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          }),
        )
        .mockResolvedValueOnce(
          new Response(JSON.stringify({ historyId: "103" }), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          }),
        )
        .mockResolvedValueOnce(
          new Response(
            JSON.stringify({
              history: [
                {
                  messagesAdded: [
                    { message: { id: "gmail-retry-first-message" } },
                    { message: { id: "gmail-retry-second-message" } },
                  ],
                },
              ],
            }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          ),
        )
        .mockResolvedValueOnce(
          new Response(
            JSON.stringify({
              id: "gmail-retry-first-message",
              threadId: "gmail-retry-first-thread",
              labelIds: ["INBOX"],
              payload: {
                headers: [
                  { name: "From", value: "Sender <sender@example.com>" },
                  { name: "Subject", value: "First retry message" },
                ],
              },
            }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          ),
        )
        .mockResolvedValueOnce(
          new Response(
            JSON.stringify({
              id: "gmail-retry-second-message",
              threadId: "gmail-retry-second-thread",
              labelIds: ["INBOX"],
              payload: {
                headers: [
                  { name: "From", value: "Sender <sender@example.com>" },
                  { name: "Subject", value: "Second retry message" },
                ],
              },
            }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          ),
        );
      const retriedSyncResponse = await POST(
        apiRequest(`integrations/gmail/${integration!.id}/sync`, ownerCookie, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ workspaceId }),
        }),
      );
      expect(retriedSyncResponse.status).toBe(200);
      expect(await retriedSyncResponse.json()).toMatchObject({
        importedCount: 2,
        historyId: "103",
      });
      expect(
        await prisma.gmailMessage.count({
          where: {
            integrationId: integration!.id,
            gmailMessageId: {
              in: ["gmail-retry-first-message", "gmail-retry-second-message"],
            },
          },
        }),
      ).toBe(2);

      await prisma.emailIntegration.update({
        where: { id: integration!.id },
        data: { status: "active", lastErrorCode: null },
      });
      fetchMock
        .mockReset()
        .mockResolvedValueOnce(
          new Response(JSON.stringify({ access_token: "expired-access-secret" }), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          }),
        )
        .mockResolvedValueOnce(
          new Response(JSON.stringify({ historyId: "104" }), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          }),
        )
        .mockResolvedValueOnce(new Response(null, { status: 404 }));
      const expiredHistoryResponse = await POST(
        apiRequest(`integrations/gmail/${integration!.id}/sync`, ownerCookie, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ workspaceId }),
        }),
      );
      expect(expiredHistoryResponse.status).toBe(409);
      expect(await expiredHistoryResponse.json()).toMatchObject({
        error: "Gmail history expired; reconciliation required",
      });
      expect(
        await prisma.emailIntegration.findUnique({
          where: { id: integration!.id },
          select: {
            committedHistoryId: true,
            status: true,
            syncLeaseUntil: true,
          },
        }),
      ).toMatchObject({
        committedHistoryId: "103",
        status: "reconciliation_required",
        syncLeaseUntil: null,
      });

      fetchMock
        .mockReset()
        .mockResolvedValueOnce(
          new Response(JSON.stringify({ access_token: "reconcile-access-secret" }), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          }),
        )
        .mockResolvedValueOnce(
          new Response(JSON.stringify({ historyId: "105" }), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          }),
        )
        .mockResolvedValueOnce(
          new Response(
            JSON.stringify({
              messages: [{ id: "gmail-reconciled-message" }],
            }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          ),
        )
        .mockResolvedValueOnce(
          new Response(
            JSON.stringify({
              id: "gmail-reconciled-message",
              threadId: "gmail-reconciled-thread",
              internalDate: "1764000000000",
              labelIds: ["INBOX"],
              payload: {
                headers: [
                  { name: "From", value: "Sender <sender@example.com>" },
                  { name: "Subject", value: "Reconciled message" },
                ],
              },
            }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          ),
        );
      const reconciliationResponse = await POST(
        apiRequest(`integrations/gmail/${integration!.id}/sync`, ownerCookie, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ workspaceId, reconcile: true }),
        }),
      );
      expect(reconciliationResponse.status).toBe(200);
      expect(await reconciliationResponse.json()).toMatchObject({
        reconciled: true,
        historyId: "105",
      });
      expect(
        fetchMock.mock.calls.some(([input]) => {
          const requestUrl = new URL(String(input));
          return (
            requestUrl.pathname.endsWith("/messages") &&
            requestUrl.searchParams.get("includeSpamTrash") === "true"
          );
        }),
      ).toBe(true);
      expect(
        await prisma.emailIntegration.findUnique({
          where: { id: integration!.id },
          select: { committedHistoryId: true, status: true },
        }),
      ).toMatchObject({
        committedHistoryId: "105",
        status: "active",
      });
      expect(
        await prisma.gmailMessage.findUnique({
          where: {
            integrationId_gmailMessageId: {
              integrationId: integration!.id,
              gmailMessageId: "gmail-reconciled-message",
            },
          },
          select: { status: true },
        }),
      ).toMatchObject({ status: "unmatched" });

      const disconnectResponse = await nextApiDelete(
        apiRequest(
          `integrations/gmail/${integration!.id}?workspaceId=${workspaceId}`,
          ownerCookie,
          { method: "DELETE" },
        ),
      );
      expect(disconnectResponse.status).toBe(200);
      expect(await disconnectResponse.json()).toMatchObject({
        integrationId: integration!.id,
        status: "disconnected",
      });
      expect(
        await prisma.emailIntegration.findUnique({
          where: { id: integration!.id },
          select: {
            status: true,
            encryptedRefreshToken: true,
            tokenKeyVersion: true,
            disconnectedAt: true,
          },
        }),
      ).toMatchObject({
        status: "disconnected",
        encryptedRefreshToken: null,
        tokenKeyVersion: null,
        disconnectedAt: expect.any(Date),
      });
    } finally {
      fetchMock.mockRestore();
    }
  });

  test("should reject cross-workspace automation and Gmail references", async () => {
    const createWorkspace = async (name: string) => {
      const owner = await prisma.user.create({
        data: { displayName: name, kind: "account" },
      });
      const workspace = await prisma.workspace.create({
        data: {
          name,
          kind: "shared",
          members: { create: { userId: owner.id, role: "owner" } },
        },
      });
      return { owner, workspace };
    };
    const first = await createWorkspace("Workspace A");
    const second = await createWorkspace("Workspace B");
    const third = await createWorkspace("Workspace C");
    const fourth = await createWorkspace("Workspace D");
    const firstWorkspaceId = first.workspace.id;
    const secondWorkspaceId = second.workspace.id;
    const thirdWorkspaceId = third.workspace.id;
    const fourthWorkspaceId = fourth.workspace.id;
    const firstProject = await prisma.project.create({
      data: {
        name: "Projeto A",
        workspaceId: firstWorkspaceId,
        createdById: first.owner.id,
      },
    });
    const secondProject = await prisma.project.create({
      data: {
        name: "Projeto B",
        workspaceId: secondWorkspaceId,
        createdById: second.owner.id,
      },
    });
    const firstAutomation = await prisma.workspaceAutomation.create({
      data: {
        workspaceId: firstWorkspaceId,
        kind: "gmail_assistant",
        displayName: "Assistente A",
      },
    });
    const secondAutomation = await prisma.workspaceAutomation.create({
      data: {
        workspaceId: secondWorkspaceId,
        kind: "gmail_assistant",
        displayName: "Assistente B",
      },
    });
    const thirdAutomation = await prisma.workspaceAutomation.create({
      data: {
        workspaceId: thirdWorkspaceId,
        kind: "gmail_assistant",
        displayName: "Assistente C",
      },
    });

    const firstIntegration = await prisma.emailIntegration.create({
      data: {
        workspaceId: firstWorkspaceId,
        automationId: firstAutomation.id,
        connectedByUserId: first.owner.id,
        emailAddress: "a@example.com",
      },
    });
    const secondIntegration = await prisma.emailIntegration.create({
      data: {
        workspaceId: secondWorkspaceId,
        automationId: secondAutomation.id,
        connectedByUserId: second.owner.id,
        emailAddress: "b@example.com",
      },
    });
    const firstRule = await prisma.gmailMonitorRule.create({
      data: {
        integrationId: firstIntegration.id,
        projectId: firstProject.id,
        workspaceId: firstWorkspaceId,
        categoryName: "Financeiro",
      },
    });
    const secondRule = await prisma.gmailMonitorRule.create({
      data: {
        integrationId: secondIntegration.id,
        projectId: secondProject.id,
        workspaceId: secondWorkspaceId,
        categoryName: "Financeiro",
      },
    });
    const firstTask = await prisma.task.create({
      data: {
        name: "Tarefa A",
        projectId: firstProject.id,
        createdById: first.owner.id,
      },
    });
    const secondTask = await prisma.task.create({
      data: {
        name: "Tarefa B",
        projectId: secondProject.id,
        createdById: second.owner.id,
      },
    });
    await prisma.projectAutomationMember.create({
      data: {
        projectId: firstProject.id,
        automationId: firstAutomation.id,
        workspaceId: firstWorkspaceId,
      },
    });

    await expect(
      prisma.projectAutomationMember.create({
        data: {
          projectId: secondProject.id,
          automationId: firstAutomation.id,
          workspaceId: firstWorkspaceId,
        },
      }),
    ).rejects.toThrow();
    await expect(
      prisma.emailIntegration.create({
        data: {
          workspaceId: fourthWorkspaceId,
          automationId: thirdAutomation.id,
          connectedByUserId: fourth.owner.id,
          emailAddress: "wrong-workspace@example.com",
        },
      }),
    ).rejects.toThrow();
    await expect(
      prisma.gmailMonitorRule.create({
        data: {
          integrationId: firstIntegration.id,
          projectId: secondProject.id,
          workspaceId: firstWorkspaceId,
          categoryName: "Projeto indevido",
        },
      }),
    ).rejects.toThrow();
    await expect(
      prisma.gmailMessage.create({
        data: {
          integrationId: firstIntegration.id,
          workspaceId: firstWorkspaceId,
          gmailMessageId: "cross-project",
          gmailThreadId: "thread-cross-project",
          projectId: secondProject.id,
          projectWorkspaceId: secondWorkspaceId,
        },
      }),
    ).rejects.toThrow();
    await expect(
      prisma.gmailMessage.create({
        data: {
          integrationId: firstIntegration.id,
          workspaceId: firstWorkspaceId,
          gmailMessageId: "cross-project-missing-scope",
          gmailThreadId: "thread-cross-project-missing-scope",
          projectId: secondProject.id,
        },
      }),
    ).rejects.toThrow();
    await expect(
      prisma.gmailMessage.create({
        data: {
          integrationId: firstIntegration.id,
          workspaceId: firstWorkspaceId,
          gmailMessageId: "cross-rule",
          gmailThreadId: "thread-cross-rule",
          matchedRuleId: secondRule.id,
          matchedRuleIntegrationId: secondIntegration.id,
        },
      }),
    ).rejects.toThrow();
    await expect(
      prisma.gmailMessage.create({
        data: {
          integrationId: firstIntegration.id,
          workspaceId: firstWorkspaceId,
          gmailMessageId: "cross-rule-missing-scope",
          gmailThreadId: "thread-cross-rule-missing-scope",
          matchedRuleId: secondRule.id,
        },
      }),
    ).rejects.toThrow();
    await expect(
      prisma.gmailMessage.create({
        data: {
          integrationId: firstIntegration.id,
          workspaceId: firstWorkspaceId,
          gmailMessageId: "cross-task",
          gmailThreadId: "thread-cross-task",
          projectId: firstProject.id,
          projectWorkspaceId: firstWorkspaceId,
          taskId: secondTask.id,
          taskProjectId: firstProject.id,
        },
      }),
    ).rejects.toThrow();
    await expect(
      prisma.gmailMessage.create({
        data: {
          integrationId: firstIntegration.id,
          workspaceId: firstWorkspaceId,
          gmailMessageId: "cross-task-missing-scope",
          gmailThreadId: "thread-cross-task-missing-scope",
          projectId: firstProject.id,
          projectWorkspaceId: firstWorkspaceId,
          taskId: secondTask.id,
        },
      }),
    ).rejects.toThrow();
    await expect(
      prisma.gmailMessage.create({
        data: {
          integrationId: firstIntegration.id,
          workspaceId: firstWorkspaceId,
          gmailMessageId: "cross-suggestion-missing-scope",
          gmailThreadId: "thread-cross-suggestion-missing-scope",
          projectId: firstProject.id,
          projectWorkspaceId: firstWorkspaceId,
          suggestedTaskId: secondTask.id,
        },
      }),
    ).rejects.toThrow();
    await expect(
      prisma.gmailThreadTaskLink.create({
        data: {
          integrationId: firstIntegration.id,
          workspaceId: firstWorkspaceId,
          gmailThreadId: "cross-thread-task",
          projectId: secondProject.id,
          taskId: secondTask.id,
          linkedByUserId: first.owner.id,
        },
      }),
    ).rejects.toThrow();
    await expect(
      prisma.task.create({
        data: {
          name: "Tarefa com autor de outro projeto",
          projectId: secondProject.id,
          createdById: first.owner.id,
          createdByAutomationId: firstAutomation.id,
          createdByAutomationProjectId: secondProject.id,
        },
      }),
    ).rejects.toThrow();
    await expect(
      prisma.task.create({
        data: {
          name: "Tarefa com autor sem escopo",
          projectId: secondProject.id,
          createdById: first.owner.id,
          createdByAutomationId: firstAutomation.id,
        },
      }),
    ).rejects.toThrow();
    await expect(
      prisma.projectActivity.create({
        data: {
          projectId: secondProject.id,
          actorId: first.owner.id,
          actorName: "Ana",
          automationActorId: firstAutomation.id,
          automationActorProjectId: secondProject.id,
          type: "task_created",
        },
      }),
    ).rejects.toThrow();
    await expect(
      prisma.projectActivity.create({
        data: {
          projectId: secondProject.id,
          actorId: first.owner.id,
          actorName: "Ana",
          automationActorId: firstAutomation.id,
          type: "task_created",
        },
      }),
    ).rejects.toThrow();

    expect(firstRule.integrationId).toBe(firstIntegration.id);
    expect(firstTask.projectId).toBe(firstProject.id);

    const deletableProject = await prisma.project.create({
      data: {
        name: "Projeto para exclusão",
        workspaceId: firstWorkspaceId,
        createdById: first.owner.id,
      },
    });
    await prisma.projectAutomationMember.create({
      data: {
        projectId: deletableProject.id,
        automationId: firstAutomation.id,
        workspaceId: firstWorkspaceId,
      },
    });
    const automationTask = await prisma.task.create({
      data: {
        name: "Tarefa criada pela automação",
        projectId: deletableProject.id,
        createdById: first.owner.id,
        createdByAutomationId: firstAutomation.id,
        createdByAutomationProjectId: deletableProject.id,
      },
    });
    await prisma.projectActivity.create({
      data: {
        projectId: deletableProject.id,
        taskId: automationTask.id,
        actorId: first.owner.id,
        actorName: "Ana",
        automationActorId: firstAutomation.id,
        automationActorProjectId: deletableProject.id,
        type: "task_created",
      },
    });
    await expect(
      prisma.project.delete({ where: { id: deletableProject.id } }),
    ).resolves.toMatchObject({ id: deletableProject.id });
  });

  test("should switch only to a workspace the account belongs to", async () => {
    const accountResponse = await POST(
      apiRequest("session/account", undefined, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          displayName: "Ana",
          username: "ana",
          password: "supersecret",
          workspaceName: "Estudos",
        }),
      }),
    );
    const cookie = cookieFrom(accountResponse);
    const initialWorkspace = (await accountResponse.json())
      .workspaceId as string;
    const initialProject = await POST(
      apiRequest("project", cookie, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: "Estudos project" }),
      }),
    );
    expect(initialProject.status).toBe(201);

    const createdWorkspace = await POST(
      apiRequest("session/workspace", cookie, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: "Casa" }),
      }),
    );
    const otherWorkspaceId = (await createdWorkspace.json()).workspace
      .id as string;
    const otherProject = await POST(
      apiRequest("project", cookie, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: "Casa project" }),
      }),
    );
    expect(otherProject.status).toBe(201);

    const switchResponse = await nextApiPatch(
      apiRequest("session/workspace", cookie, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ workspaceId: initialWorkspace }),
      }),
    );

    expect(switchResponse.status).toBe(200);
    expect(await switchResponse.json()).toMatchObject({
      activeWorkspaceId: initialWorkspace,
      workspace: { id: initialWorkspace, name: "Estudos" },
    });
    const scopedProjects = await nextApiGet(apiRequest("project", cookie));
    expect(await scopedProjects.json()).toEqual([
      expect.objectContaining({ name: "Estudos project" }),
    ]);

    const outsiderResponse = await POST(
      apiRequest("session/account", undefined, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          displayName: "Bia",
          username: "bia",
          password: "supersecret",
          workspaceName: "Pessoal da Bia",
        }),
      }),
    );
    const outsiderWorkspaceId = (await outsiderResponse.json()).workspaceId;

    const forbiddenSwitch = await nextApiPatch(
      apiRequest("session/workspace", cookie, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ workspaceId: outsiderWorkspaceId }),
      }),
    );
    expect(forbiddenSwitch.status).toBe(403);

    const invalidSwitch = await nextApiPatch(
      apiRequest("session/workspace", cookie, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ workspaceId: "not-a-uuid" }),
      }),
    );
    expect(invalidSwitch.status).toBe(400);
    expect(otherWorkspaceId).not.toBe(initialWorkspace);
  });

  test("should delete a workspace and move its active session safely", async () => {
    const accountResponse = await POST(
      apiRequest("session/account", undefined, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          displayName: "Ana",
          username: "ana",
          password: "supersecret",
          workspaceName: "Estudos",
        }),
      }),
    );
    const cookie = cookieFrom(accountResponse);
    const initialWorkspaceId = (await accountResponse.json())
      .workspaceId as string;

    const createResponse = await POST(
      apiRequest("session/workspace", cookie, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: "Casa" }),
      }),
    );
    const activeWorkspaceId = (await createResponse.json()).workspace
      .id as string;

    const deleteResponse = await nextApiDelete(
      apiRequest(`session/workspace/${activeWorkspaceId}`, cookie, {
        method: "DELETE",
      }),
    );
    expect(deleteResponse.status).toBe(200);
    expect(await deleteResponse.json()).toMatchObject({
      deletedWorkspaceId: activeWorkspaceId,
      activeWorkspaceId: initialWorkspaceId,
      workspaceName: "Estudos",
    });
    const workspaceList = await nextApiGet(
      apiRequest("session/workspace", cookie),
    );
    expect(await workspaceList.json()).toMatchObject({
      activeWorkspaceId: initialWorkspaceId,
      workspaces: [expect.objectContaining({ name: "Estudos" })],
    });

    const memberAccount = await POST(
      apiRequest("session/account", undefined, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          displayName: "Bia",
          username: "bia",
          password: "supersecret",
          workspaceName: "Bia",
        }),
      }),
    );
    const memberCookie = cookieFrom(memberAccount);
    const memberUserId = (await memberAccount.json()).user.id as string;
    await prisma.workspaceMember.create({
      data: {
        workspaceId: initialWorkspaceId,
        userId: memberUserId,
        role: "member",
      },
    });
    const memberDelete = await nextApiDelete(
      apiRequest(`session/workspace/${initialWorkspaceId}`, memberCookie, {
        method: "DELETE",
      }),
    );
    expect(memberDelete.status).toBe(403);

    const lastWorkspaceDelete = await nextApiDelete(
      apiRequest(`session/workspace/${initialWorkspaceId}`, cookie, {
        method: "DELETE",
      }),
    );
    expect(lastWorkspaceDelete.status).toBe(409);
  });

  test("should create an account without email by upgrading the guest workspace", async () => {
    const guestResponse = await POST(
      apiRequest("session/guest", undefined, { method: "POST" }),
    );
    const guestCookie = cookieFrom(guestResponse);
    const guestSession = await guestResponse.json();

    const signup = await POST(
      apiRequest("session/account", guestCookie, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          username: "pablo.moura",
          password: "supersecret",
        }),
      }),
    );

    expect(signup.status).toBe(200);
    expect(await signup.json()).toMatchObject({
      user: {
        username: "pablo.moura",
        email: null,
        kind: "account",
      },
      workspaceId: guestSession.workspaceId,
    });
    expect(signup.headers.get("set-cookie")).toContain("account_session=");

    const signin = await POST(
      apiRequest("session/sign-in", undefined, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          identifier: "pablo.moura",
          password: "supersecret",
        }),
      }),
    );
    expect(signin.status).toBe(200);
  });

  test("should reuse and extend a valid guest session cookie", async () => {
    const first = await POST(
      apiRequest("session/guest", undefined, { method: "POST" }),
    );
    const firstCookie = cookieFrom(first);
    const firstBody = await first.json();
    const second = await POST(
      apiRequest("session/guest", firstCookie, { method: "POST" }),
    );
    const secondBody = await second.json();

    expect(second.status).toBe(200);
    expect(secondBody).toEqual(firstBody);
    expect(cookieFrom(second)).toBe(firstCookie);
  });

  test("should refresh the guest cookie expiration on authenticated requests", async () => {
    const sessionResponse = await POST(
      apiRequest("session/guest", undefined, { method: "POST" }),
    );
    const cookie = cookieFrom(sessionResponse);

    const projectsResponse = await nextApiGet(apiRequest("project", cookie));
    const refreshedCookie = projectsResponse.headers.get("set-cookie");

    expect(projectsResponse.status).toBe(200);
    expect(refreshedCookie).toContain("HttpOnly");
    expect(refreshedCookie).toContain("SameSite=Lax");
    expect(refreshedCookie).toContain("Max-Age=2592000");
    expect(refreshedCookie).toContain(cookie.split("=")[1]);
  });

  test("should isolate project reads and writes between guest workspaces", async () => {
    const firstSession = await POST(
      apiRequest("session/guest", undefined, { method: "POST" }),
    );
    const firstCookie = cookieFrom(firstSession);
    const firstBody = await firstSession.json();

    const createResponse = await POST(
      apiRequest("project", firstCookie, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: "Private guest project" }),
      }),
    );
    expect(createResponse.status).toBe(201);
    const project = await createResponse.json();
    expect(project.workspaceId).toBe(firstBody.workspaceId);

    const taskCreateResponse = await POST(
      apiRequest("task", firstCookie, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: "Private guest task",
          projectId: project.id,
        }),
      }),
    );
    expect(taskCreateResponse.status).toBe(201);
    const task = await taskCreateResponse.json();

    const secondSession = await POST(
      apiRequest("session/guest", undefined, { method: "POST" }),
    );
    const secondCookie = cookieFrom(secondSession);
    const secondBody = await secondSession.json();
    expect(secondBody.workspaceId).not.toBe(firstBody.workspaceId);

    const secondProjectsResponse = await nextApiGet(
      apiRequest("project", secondCookie),
    );
    expect(secondProjectsResponse.status).toBe(200);
    expect(await secondProjectsResponse.json()).toEqual([]);

    const foreignTasksResponse = await nextApiGet(
      apiRequest(`task?projectId=${project.id}`, secondCookie),
    );
    expect(foreignTasksResponse.status).toBe(404);

    const foreignTaskCreate = await POST(
      apiRequest("task", secondCookie, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: "Unauthorized task",
          projectId: project.id,
        }),
      }),
    );
    expect(foreignTaskCreate.status).toBe(404);

    const foreignTaskUpdate = await nextApiPatch(
      apiRequest(`task/${task.id}`, secondCookie, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: "Unauthorized update" }),
      }),
    );
    expect(foreignTaskUpdate.status).toBe(404);

    const foreignTaskDelete = await nextApiDelete(
      apiRequest(`task/${task.id}`, secondCookie, { method: "DELETE" }),
    );
    expect(foreignTaskDelete.status).toBe(404);
    expect(
      await prisma.task.findUnique({ where: { id: task.id } }),
    ).toMatchObject({
      name: "Private guest task",
      projectId: project.id,
    });

    const foreignProjectDelete = await nextApiDelete(
      apiRequest(`project/${project.id}`, secondCookie, { method: "DELETE" }),
    );
    expect(foreignProjectDelete.status).toBe(404);
    expect(
      await prisma.project.findUnique({ where: { id: project.id } }),
    ).not.toBeNull();
  });

  test("should allow workspace owners to invite a user by username and accept the invite", async () => {
    const ownerResponse = await POST(
      apiRequest("session/account", undefined, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          displayName: "Ana",
          username: "ana",
          password: "supersecret",
          workspaceName: "Estudos",
        }),
      }),
    );
    const ownerCookie = cookieFrom(ownerResponse);
    const workspaceId = (await ownerResponse.json()).workspaceId as string;

    const projectResponse = await POST(
      apiRequest("project", ownerCookie, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: "Pessoal" }),
      }),
    );
    const projectId = (await projectResponse.json()).id as number;

    const secondProjectResponse = await POST(
      apiRequest("project", ownerCookie, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: "Tarefas" }),
      }),
    );
    const secondProjectId = (await secondProjectResponse.json()).id as number;

    const memberResponse = await POST(
      apiRequest("session/account", undefined, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          displayName: "Bia",
          username: "bia",
          password: "supersecret",
          workspaceName: "Bia",
        }),
      }),
    );
    const memberCookie = cookieFrom(memberResponse);
    const memberUserId = (await memberResponse.json()).user.id as string;

    const targetLookupResponse = await nextApiGet(
      apiRequest(
        `session/workspace/${workspaceId}/invite-target?username=bia`,
        ownerCookie,
      ),
    );
    expect(targetLookupResponse.status).toBe(200);
    expect(await targetLookupResponse.json()).toMatchObject({
      id: memberUserId,
      displayName: "Bia",
      username: "bia",
      hasActiveInvite: false,
      activeInviteProjectIds: [],
    });

    const createInviteRequest = () =>
      POST(
        apiRequest(`session/workspace/${workspaceId}/invite`, ownerCookie, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ username: "bia", projectIds: [projectId] }),
        }),
      );
    const inviteResponses = await Promise.all([
      createInviteRequest(),
      createInviteRequest(),
    ]);
    expect(inviteResponses.map(({ status }) => status).sort()).toEqual([
      201, 409,
    ]);
    const inviteResponse = inviteResponses.find(
      ({ status }) => status === 201,
    )!;
    const concurrentDuplicateResponse = inviteResponses.find(
      ({ status }) => status === 409,
    )!;
    expect(await concurrentDuplicateResponse.json()).toMatchObject({
      code: "ACTIVE_INVITE_EXISTS",
    });
    expect(inviteResponse.status).toBe(201);
    const invite = await inviteResponse.json();
    expect(invite).toMatchObject({
      workspaceId,
      targetUserId: memberUserId,
      status: "pending",
      projectIds: [projectId],
    });
    expect(new Date(invite.expiresAt).getTime()).toBeGreaterThan(Date.now());

    const duplicateInviteResponse = await POST(
      apiRequest(`session/workspace/${workspaceId}/invite`, ownerCookie, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username: "bia", projectIds: [projectId] }),
      }),
    );
    expect(duplicateInviteResponse.status).toBe(409);
    expect(await duplicateInviteResponse.json()).toMatchObject({
      code: "ACTIVE_INVITE_EXISTS",
    });
    expect(
      await prisma.workspaceInvite.count({
        where: { workspaceId, targetUserId: memberUserId, status: "pending" },
      }),
    ).toBe(1);

    const addProjectInviteResponse = await POST(
      apiRequest(`session/workspace/${workspaceId}/invite`, ownerCookie, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          username: "bia",
          projectIds: [secondProjectId],
        }),
      }),
    );
    expect(addProjectInviteResponse.status).toBe(200);
    expect(await addProjectInviteResponse.json()).toMatchObject({
      id: invite.id,
      updatedExisting: true,
      projectIds: [projectId, secondProjectId],
    });

    const activeTargetLookup = await nextApiGet(
      apiRequest(
        `session/workspace/${workspaceId}/invite-target?username=bia`,
        ownerCookie,
      ),
    );
    expect(await activeTargetLookup.json()).toMatchObject({
      hasActiveInvite: true,
      activeInviteProjectIds: [projectId, secondProjectId],
    });

    const ownerProjectsResponse = await nextApiGet(
      apiRequest("project", ownerCookie),
    );
    expect(ownerProjectsResponse.status).toBe(200);
    expect(await ownerProjectsResponse.json()).toEqual([
      expect.objectContaining({ id: projectId, name: "Pessoal" }),
      expect.objectContaining({ id: secondProjectId, name: "Tarefas" }),
    ]);

    const sentInvitesResponse = await nextApiGet(
      apiRequest(`session/workspace/${workspaceId}/invites`, ownerCookie),
    );
    expect(sentInvitesResponse.status).toBe(200);
    expect((await sentInvitesResponse.json()).invites).toEqual([
      expect.objectContaining({
        id: invite.id,
        targetUserId: memberUserId,
        status: "pending",
        projectIds: [projectId, secondProjectId],
        projects: [
          { id: projectId, name: "Pessoal" },
          { id: secondProjectId, name: "Tarefas" },
        ],
        createdAt: expect.any(String),
      }),
    ]);

    const inboxResponse = await nextApiGet(
      apiRequest("session/workspace/invites", memberCookie),
    );
    expect(inboxResponse.status).toBe(200);
    expect((await inboxResponse.json()).invites).toEqual([
      expect.objectContaining({
        workspaceId,
        targetUserId: memberUserId,
        status: "pending",
        readAt: null,
        workspace: expect.objectContaining({
          id: workspaceId,
          name: "Estudos",
          kind: "personal",
          createdAt: expect.any(String),
        }),
        projects: [
          { id: projectId, name: "Pessoal" },
          { id: secondProjectId, name: "Tarefas" },
        ],
        createdBy: expect.objectContaining({
          displayName: "Ana",
          username: "ana",
        }),
      }),
    ]);

    const inviteId = invite.id as number;
    const readResponse = await nextApiPatch(
      apiRequest(`session/workspace/invites/${inviteId}/read`, memberCookie, {
        method: "PATCH",
      }),
    );
    expect(readResponse.status).toBe(200);
    expect(await readResponse.json()).toMatchObject({
      read: true,
      status: "pending",
    });
    expect(
      await prisma.workspaceInvite.findUnique({ where: { id: inviteId } }),
    ).toMatchObject({ status: "pending", readAt: expect.any(Date) });

    const acceptResponse = await POST(
      apiRequest(`session/workspace/invites/${inviteId}/accept`, memberCookie, {
        method: "POST",
      }),
    );
    expect(acceptResponse.status).toBe(200);
    expect(await acceptResponse.json()).toMatchObject({
      accepted: true,
      workspaceId,
      userId: memberUserId,
    });

    const membership = await prisma.workspaceMember.findUnique({
      where: { workspaceId_userId: { workspaceId, userId: memberUserId } },
    });
    expect(membership).toMatchObject({ role: "member" });
    expect(
      await prisma.projectMember.findMany({
        where: { userId: memberUserId },
      }),
    ).toHaveLength(2);
  });

  test("should let owners manage member project access and remove members", async () => {
    const ownerResponse = await POST(
      apiRequest("session/account", undefined, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          displayName: "Ana",
          username: "ana",
          password: "supersecret",
          workspaceName: "Estudos",
        }),
      }),
    );
    const ownerCookie = cookieFrom(ownerResponse);
    const owner = await ownerResponse.json();
    const workspaceId = owner.workspaceId as string;

    const firstProjectResponse = await POST(
      apiRequest("project", ownerCookie, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: "Projeto um" }),
      }),
    );
    const firstProjectId = (await firstProjectResponse.json()).id as number;
    const secondProjectResponse = await POST(
      apiRequest("project", ownerCookie, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: "Projeto dois" }),
      }),
    );
    const secondProjectId = (await secondProjectResponse.json()).id as number;

    const memberResponse = await POST(
      apiRequest("session/account", undefined, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          displayName: "Bia",
          username: "bia",
          password: "supersecret",
          workspaceName: "Pessoal da Bia",
        }),
      }),
    );
    const memberCookie = cookieFrom(memberResponse);
    const member = await memberResponse.json();
    const memberUserId = member.user.id as string;
    const memberWorkspaceId = member.workspaceId as string;
    await prisma.workspaceMember.create({
      data: { workspaceId, userId: memberUserId, role: "member" },
    });

    const isolatedMember = await prisma.user.create({
      data: { displayName: "Caio", username: "caio", kind: "account" },
    });
    await prisma.workspaceMember.create({
      data: { workspaceId, userId: isolatedMember.id, role: "member" },
    });
    await prisma.projectMember.create({
      data: { projectId: secondProjectId, userId: isolatedMember.id },
    });

    const rosterResponse = await nextApiGet(
      apiRequest(`session/workspace/${workspaceId}/members`, memberCookie),
    );
    expect(rosterResponse.status).toBe(200);
    expect(await rosterResponse.json()).toMatchObject({
      projects: [],
      members: [],
    });

    const colorResponse = await nextApiPut(
      apiRequest(
        `session/workspace/${workspaceId}/members/${memberUserId}/color`,
        ownerCookie,
        {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ colorIndex: 4 }),
        },
      ),
    );
    expect(colorResponse.status).toBe(200);
    expect(await colorResponse.json()).toMatchObject({
      userId: memberUserId,
      colorIndex: 4,
    });
    expect(
      await prisma.workspaceMember.findUnique({
        where: {
          workspaceId_userId: { workspaceId, userId: memberUserId },
        },
      }),
    ).toMatchObject({ colorIndex: 4 });

    const deniedColorUpdate = await nextApiPut(
      apiRequest(
        `session/workspace/${workspaceId}/members/${memberUserId}/color`,
        memberCookie,
        {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ colorIndex: 5 }),
        },
      ),
    );
    expect(deniedColorUpdate.status).toBe(403);

    const assignmentResponse = await nextApiPut(
      apiRequest(
        `session/workspace/${workspaceId}/members/${memberUserId}/projects`,
        ownerCookie,
        {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ projectIds: [firstProjectId] }),
        },
      ),
    );
    expect(assignmentResponse.status).toBe(200);
    expect(await assignmentResponse.json()).toMatchObject({
      userId: memberUserId,
      projectIds: [firstProjectId],
    });
    const ownerRosterColorResponse = await nextApiGet(
      apiRequest(`session/workspace/${workspaceId}/members`, ownerCookie),
    );
    expect(await ownerRosterColorResponse.json()).toMatchObject({
      members: expect.arrayContaining([
        expect.objectContaining({ userId: memberUserId, colorIndex: 4 }),
      ]),
    });
    expect(
      await prisma.projectActivity.findFirst({
        where: { projectId: firstProjectId, type: "member_added" },
      }),
    ).toMatchObject({
      actorName: "Ana",
      details: { memberName: "Bia", memberId: memberUserId },
    });

    const lastSeenAt = new Date(Date.now() - 60_000);
    await prisma.projectMember.update({
      where: {
        projectId_userId: {
          projectId: firstProjectId,
          userId: memberUserId,
        },
      },
      data: { lastSeenAt },
    });
    const unchangedAssignmentResponse = await nextApiPut(
      apiRequest(
        `session/workspace/${workspaceId}/members/${memberUserId}/projects`,
        ownerCookie,
        {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ projectIds: [firstProjectId] }),
        },
      ),
    );
    expect(unchangedAssignmentResponse.status).toBe(200);
    expect(
      await prisma.projectMember.findUnique({
        where: {
          projectId_userId: {
            projectId: firstProjectId,
            userId: memberUserId,
          },
        },
        select: { lastSeenAt: true },
      }),
    ).toEqual({ lastSeenAt });

    const memberRosterResponse = await nextApiGet(
      apiRequest(`session/workspace/${workspaceId}/members`, memberCookie),
    );
    const memberRoster = await memberRosterResponse.json();
    expect(memberRoster).toMatchObject({
      projects: [{ id: firstProjectId, name: "Projeto um" }],
      members: expect.arrayContaining([
        expect.objectContaining({
          userId: memberUserId,
          projects: [{ id: firstProjectId, name: "Projeto um" }],
        }),
        expect.objectContaining({ role: "owner" }),
      ]),
    });
    expect(
      memberRoster.members.find(
        (listedMember: { userId: string }) =>
          listedMember.userId === memberUserId,
      ),
    ).toMatchObject({ isCurrentUser: true });
    expect(memberRoster.members).not.toEqual(
      expect.arrayContaining([
        expect.objectContaining({ userId: isolatedMember.id }),
      ]),
    );
    expect(memberRoster.projects).not.toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: secondProjectId }),
      ]),
    );

    const ownerRosterResponse = await nextApiGet(
      apiRequest(`session/workspace/${workspaceId}/members`, ownerCookie),
    );
    expect(await ownerRosterResponse.json()).toMatchObject({
      projects: expect.arrayContaining([
        { id: firstProjectId, name: "Projeto um" },
        { id: secondProjectId, name: "Projeto dois" },
      ]),
      members: expect.arrayContaining([
        expect.objectContaining({ userId: isolatedMember.id }),
      ]),
    });

    const deniedAssignment = await nextApiPut(
      apiRequest(
        `session/workspace/${workspaceId}/members/${memberUserId}/projects`,
        memberCookie,
        {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ projectIds: [secondProjectId] }),
        },
      ),
    );
    expect(deniedAssignment.status).toBe(403);

    const deniedRemoval = await nextApiDelete(
      apiRequest(
        `session/workspace/${workspaceId}/members/${memberUserId}`,
        memberCookie,
        { method: "DELETE" },
      ),
    );
    expect(deniedRemoval.status).toBe(403);

    const removalResponse = await nextApiDelete(
      apiRequest(
        `session/workspace/${workspaceId}/members/${memberUserId}`,
        ownerCookie,
        { method: "DELETE" },
      ),
    );
    expect(removalResponse.status).toBe(200);
    expect(
      await prisma.workspaceMember.findUnique({
        where: { workspaceId_userId: { workspaceId, userId: memberUserId } },
      }),
    ).toBeNull();
    expect(
      await prisma.projectMember.findMany({ where: { userId: memberUserId } }),
    ).toHaveLength(0);
    expect(
      await prisma.session.findFirst({ where: { userId: memberUserId } }),
    ).toMatchObject({ workspaceId: memberWorkspaceId });
  });

  test("should expire an invitation before accepting it after its deadline", async () => {
    const ownerResponse = await POST(
      apiRequest("session/account", undefined, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          displayName: "Ana",
          username: "ana",
          password: "supersecret",
          workspaceName: "Estudos",
        }),
      }),
    );
    const ownerCookie = cookieFrom(ownerResponse);
    const workspaceId = (await ownerResponse.json()).workspaceId as string;

    const memberResponse = await POST(
      apiRequest("session/account", undefined, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          displayName: "Bia",
          username: "bia",
          password: "supersecret",
          workspaceName: "Bia",
        }),
      }),
    );
    const memberCookie = cookieFrom(memberResponse);
    const memberUserId = (await memberResponse.json()).user.id as string;

    const inviteResponse = await POST(
      apiRequest(`session/workspace/${workspaceId}/invite`, ownerCookie, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username: "bia" }),
      }),
    );
    const inviteId = (await inviteResponse.json()).id as number;
    await prisma.workspaceInvite.update({
      where: { id: inviteId },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });

    const acceptResponse = await POST(
      apiRequest(`session/workspace/invites/${inviteId}/accept`, memberCookie, {
        method: "POST",
      }),
    );

    expect(acceptResponse.status).toBe(409);
    expect(
      await prisma.workspaceInvite.findUnique({ where: { id: inviteId } }),
    ).toMatchObject({ status: "expired" });
    expect(
      await prisma.workspaceMember.findUnique({
        where: { workspaceId_userId: { workspaceId, userId: memberUserId } },
      }),
    ).toBeNull();
  });

  test("should keep an invited member in the workspace with no projects after project deletion", async () => {
    const ownerResponse = await POST(
      apiRequest("session/account", undefined, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          displayName: "Ana",
          username: "ana",
          password: "supersecret",
          workspaceName: "Estudos",
        }),
      }),
    );
    const ownerCookie = cookieFrom(ownerResponse);
    const ownerWorkspaceId = (await ownerResponse.json()).workspaceId as string;
    const projectResponse = await POST(
      apiRequest("project", ownerCookie, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: "Projeto que será removido" }),
      }),
    );
    const projectId = (await projectResponse.json()).id as number;

    const memberResponse = await POST(
      apiRequest("session/account", undefined, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          displayName: "Bia",
          username: "bia",
          password: "supersecret",
          workspaceName: "Bia",
        }),
      }),
    );
    const memberCookie = cookieFrom(memberResponse);
    const member = await memberResponse.json();
    const memberUserId = member.user.id as string;
    const memberWorkspaceId = member.workspaceId as string;

    const inviteResponse = await POST(
      apiRequest(`session/workspace/${ownerWorkspaceId}/invite`, ownerCookie, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username: "bia", projectIds: [] }),
      }),
    );
    const inviteId = (await inviteResponse.json()).id as number;
    const acceptResponse = await POST(
      apiRequest(`session/workspace/invites/${inviteId}/accept`, memberCookie, {
        method: "POST",
      }),
    );
    expect(acceptResponse.status).toBe(200);
    expect(
      await prisma.projectMember.findMany({ where: { userId: memberUserId } }),
    ).toHaveLength(0);

    const deleteProjectResponse = await nextApiDelete(
      apiRequest(`project/${projectId}`, ownerCookie, { method: "DELETE" }),
    );
    expect(deleteProjectResponse.status).toBe(200);
    expect(
      await prisma.workspaceMember.findUnique({
        where: {
          workspaceId_userId: {
            workspaceId: ownerWorkspaceId,
            userId: memberUserId,
          },
        },
      }),
    ).toMatchObject({ role: "member" });

    const switchToSharedWorkspace = await nextApiPatch(
      apiRequest("session/workspace", memberCookie, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ workspaceId: ownerWorkspaceId }),
      }),
    );
    expect(switchToSharedWorkspace.status).toBe(200);
    const sharedProjectsResponse = await nextApiGet(
      apiRequest("project", memberCookie),
    );
    expect(await sharedProjectsResponse.json()).toEqual([]);

    const deniedProjectCreate = await POST(
      apiRequest("project", memberCookie, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: "Não permitido" }),
      }),
    );
    expect(deniedProjectCreate.status).toBe(403);

    const switchToPersonalWorkspace = await nextApiPatch(
      apiRequest("session/workspace", memberCookie, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ workspaceId: memberWorkspaceId }),
      }),
    );
    expect(switchToPersonalWorkspace.status).toBe(200);
    const personalProjectResponse = await POST(
      apiRequest("project", memberCookie, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: "Projeto pessoal" }),
      }),
    );
    expect(personalProjectResponse.status).toBe(201);
    expect(await personalProjectResponse.json()).toMatchObject({
      workspaceId: memberWorkspaceId,
      name: "Projeto pessoal",
    });
  });

  test("should load task activity through the API for an account session", async () => {
    const signupResponse = await POST(
      apiRequest("session/account", undefined, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          displayName: "Ana",
          username: "ana",
          password: "supersecret",
          workspaceName: "Estudos",
        }),
      }),
    );
    const accountCookie = cookieFrom(signupResponse);
    const projectResponse = await POST(
      apiRequest("project", accountCookie, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: "Account project" }),
      }),
    );
    const projectId = (await projectResponse.json()).id as number;

    const taskResponse = await POST(
      apiRequest("task", accountCookie, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: "Account task", projectId }),
      }),
    );
    expect(taskResponse.status).toBe(201);

    const activityResponse = await nextApiGet(
      apiRequest(`project/${projectId}/activity`, accountCookie),
    );
    expect(activityResponse.status).toBe(200);
    expect(await activityResponse.json()).toEqual([
      expect.objectContaining({
        type: "project_created",
        actorName: "Ana",
        details: expect.objectContaining({
          projectName: "Account project",
        }),
      }),
      expect.objectContaining({
        type: "task_created",
        taskName: "Account task",
        actorName: "Ana",
      }),
    ]);
  });
});
