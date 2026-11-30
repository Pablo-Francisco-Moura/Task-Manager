import {
  hashOAuthState,
  verifyOAuthState,
  decryptGmailToken,
  encryptGmailToken,
  validateSecretKey,
  verifyInternalSecret,
} from "./gmailCrypto";
import {
  GmailReviewConflictError,
  getGmailReviewFailureResponse,
} from "./gmailReviewErrors";
import { prisma } from "@/lib/prisma";
import { getCookie } from "hono/cookie";
import { randomBytes } from "node:crypto";
import { GMAIL_MESSAGE_WEB_URL } from "@/constants/gmail";
import { createProjectActivity } from "@/server/task/taskActivity";
import { getAccountSessionByToken } from "@/server/session/session.helpers";
import { ACCOUNT_SESSION_COOKIE_NAME } from "@/constants/session";
import { Hono, type Context } from "hono";
import type {
  TypeGmailHistoryResponse,
  TypeGmailMetadataMessage,
  TypeGmailProfileResponse,
  TypeGmailMessageListResponse,
  TypeGoogleOAuthTokenResponse,
  TypeGoogleOAuthProfileResponse,
} from "@/types";
import type { TypeSessionEnv } from "@/types/session";

const routes = new Hono<TypeSessionEnv>();

function isUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
    value,
  );
}

function oauthConfigurationStatus() {
  return {
    configured:
      Boolean(process.env.GOOGLE_GMAIL_CLIENT_ID) &&
      Boolean(process.env.GOOGLE_GMAIL_CLIENT_SECRET) &&
      Boolean(process.env.GMAIL_OAUTH_REDIRECT_URI) &&
      Boolean(process.env.GMAIL_OAUTH_STATE_SECRET) &&
      validateSecretKey("GMAIL_TOKEN_ENCRYPTION_KEY"),
  };
}

async function requireOwner(
  context: Context<TypeSessionEnv>,
  workspaceId: string,
) {
  const providedToken = getCookie(context, ACCOUNT_SESSION_COOKIE_NAME);
  if (!providedToken)
    return { error: "Account session required" as const, status: 401 as const };
  const accountSession = await getAccountSessionByToken(providedToken);
  if (!accountSession || accountSession.user.kind !== "account") {
    return { error: "Account session expired" as const, status: 401 as const };
  }
  const membership = await prisma.workspaceMember.findUnique({
    where: {
      workspaceId_userId: {
        workspaceId,
        userId: accountSession.userId,
      },
    },
  });
  if (!membership)
    return {
      error: "Workspace is not available" as const,
      status: 404 as const,
    };
  if (membership.role !== "owner") {
    return { error: "Workspace owner required" as const, status: 403 as const };
  }
  return { accountSession };
}

routes.get("/integrations/gmail", async (context) => {
  const workspaceId = context.req.query("workspaceId");
  if (!workspaceId || !isUuid(workspaceId)) {
    return context.json({ error: "Invalid workspace id" }, 400);
  }
  const authorization = await requireOwner(context, workspaceId);
  if ("error" in authorization) {
    return context.json({ error: authorization.error }, authorization.status);
  }

  const automation = await prisma.workspaceAutomation.findUnique({
    where: { workspaceId_kind: { workspaceId, kind: "gmail_assistant" } },
    include: {
      emailIntegration: {
        select: {
          id: true,
          emailAddress: true,
          status: true,
          includeSpam: true,
          lastSyncStartedAt: true,
          lastSyncSucceededAt: true,
          lastErrorCode: true,
          disconnectedAt: true,
          updatedAt: true,
        },
      },
    },
  });

  return context.json({
    automationId: automation?.id ?? null,
    integration: automation?.emailIntegration ?? null,
    configuration: oauthConfigurationStatus(),
  });
});

routes.post("/integrations/gmail/oauth/start", async (context) => {
  const body = await context.req.json().catch(() => ({}));
  const workspaceId =
    typeof body.workspaceId === "string" ? body.workspaceId : "";
  if (!isUuid(workspaceId)) {
    return context.json({ error: "Invalid workspace id" }, 400);
  }

  const authorization = await requireOwner(context, workspaceId);
  if ("error" in authorization) {
    return context.json({ error: authorization.error }, authorization.status);
  }
  if (!oauthConfigurationStatus().configured) {
    return context.json({ error: "Gmail OAuth is not configured" }, 503);
  }

  const automation = await prisma.workspaceAutomation.findUnique({
    where: { workspaceId_kind: { workspaceId, kind: "gmail_assistant" } },
  });
  if (!automation) {
    return context.json({ error: "Gmail automation not found" }, 404);
  }

  await prisma.gmailOAuthState.deleteMany({
    where: {
      workspaceId,
      initiatedByUserId: authorization.accountSession.userId,
      OR: [{ expiresAt: { lte: new Date() } }, { consumedAt: { not: null } }],
    },
  });

  const state = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + 10 * 60 * 1000);
  await prisma.gmailOAuthState.create({
    data: {
      workspaceId,
      automationId: automation.id,
      initiatedByUserId: authorization.accountSession.userId,
      stateHash: hashOAuthState(state),
      redirectUri: process.env.GMAIL_OAUTH_REDIRECT_URI!,
      expiresAt,
    },
  });

  const authorizationUrl = new URL(
    "https://accounts.google.com/o/oauth2/v2/auth",
  );
  authorizationUrl.searchParams.set(
    "client_id",
    process.env.GOOGLE_GMAIL_CLIENT_ID!,
  );
  authorizationUrl.searchParams.set(
    "redirect_uri",
    process.env.GMAIL_OAUTH_REDIRECT_URI!,
  );
  authorizationUrl.searchParams.set("response_type", "code");
  authorizationUrl.searchParams.set(
    "scope",
    "openid email https://www.googleapis.com/auth/gmail.readonly",
  );
  authorizationUrl.searchParams.set("access_type", "offline");
  authorizationUrl.searchParams.set("prompt", "consent");
  authorizationUrl.searchParams.set("include_granted_scopes", "true");
  authorizationUrl.searchParams.set("state", state);

  return context.json({
    authorizationUrl: authorizationUrl.toString(),
    expiresAt,
  });
});

routes.get("/integrations/gmail/oauth/callback", async (context) => {
  const state = context.req.query("state");
  const code = context.req.query("code");
  const oauthError = context.req.query("error");
  if (oauthError) {
    return context.redirect(`/?gmail=authorization_denied`);
  }
  if (!state || !code) {
    return context.redirect(`/?gmail=invalid_callback`);
  }

  let stateHash: string;
  try {
    stateHash = hashOAuthState(state);
  } catch {
    return context.redirect(`/?gmail=configuration_error`);
  }

  const pending = await prisma.gmailOAuthState.findFirst({
    where: {
      stateHash,
      consumedAt: null,
      expiresAt: { gt: new Date() },
    },
  });
  if (!pending || !verifyOAuthState(state, pending.stateHash)) {
    return context.redirect(`/?gmail=invalid_state`);
  }

  const providerState = await prisma.gmailOAuthState.update({
    where: { id: pending.id },
    data: { consumedAt: new Date() },
  });

  const tokenResponse = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: process.env.GOOGLE_GMAIL_CLIENT_ID ?? "",
      client_secret: process.env.GOOGLE_GMAIL_CLIENT_SECRET ?? "",
      redirect_uri: providerState.redirectUri,
      grant_type: "authorization_code",
    }),
  });
  if (!tokenResponse.ok) {
    await prisma.gmailOAuthState.delete({ where: { id: providerState.id } });
    return context.redirect(`/?gmail=token_exchange_failed`);
  }
  const tokens = (await tokenResponse.json()) as TypeGoogleOAuthTokenResponse;
  if (!tokens.refresh_token) {
    return context.redirect(`/?gmail=refresh_token_missing`);
  }

  const profileResponse = await fetch(
    "https://www.googleapis.com/oauth2/v2/userinfo",
    { headers: { Authorization: `Bearer ${tokens.access_token ?? ""}` } },
  );
  if (!profileResponse.ok) {
    return context.redirect(`/?gmail=profile_failed`);
  }
  const profile =
    (await profileResponse.json()) as TypeGoogleOAuthProfileResponse;
  const emailAddress = profile.email?.trim().toLowerCase();
  if (!emailAddress) {
    return context.redirect(`/?gmail=profile_failed`);
  }

  await prisma.emailIntegration.upsert({
    where: {
      automationId_workspaceId: {
        automationId: providerState.automationId,
        workspaceId: providerState.workspaceId,
      },
    },
    create: {
      workspaceId: providerState.workspaceId,
      automationId: providerState.automationId,
      connectedByUserId: providerState.initiatedByUserId,
      emailAddress,
      encryptedRefreshToken: encryptGmailToken(tokens.refresh_token),
      tokenKeyVersion: 1,
      status: "active",
      disconnectedAt: null,
      lastErrorCode: null,
    },
    update: {
      connectedByUserId: providerState.initiatedByUserId,
      emailAddress,
      encryptedRefreshToken: encryptGmailToken(tokens.refresh_token),
      tokenKeyVersion: 1,
      status: "active",
      disconnectedAt: null,
      lastErrorCode: null,
    },
  });

  return context.redirect(`/?gmail=connected`);
});

routes.delete("/integrations/gmail/:integrationId", async (context) => {
  const integrationId = Number(context.req.param("integrationId"));
  const workspaceId = context.req.query("workspaceId");
  if (
    !Number.isInteger(integrationId) ||
    integrationId <= 0 ||
    !workspaceId ||
    !isUuid(workspaceId)
  ) {
    return context.json({ error: "Invalid integration or workspace id" }, 400);
  }

  const authorization = await requireOwner(context, workspaceId);
  if ("error" in authorization) {
    return context.json({ error: authorization.error }, authorization.status);
  }

  const integration = await prisma.emailIntegration.findUnique({
    where: { id_workspaceId: { id: integrationId, workspaceId } },
  });
  if (!integration) {
    return context.json({ error: "Gmail integration not found" }, 404);
  }

  if (integration.encryptedRefreshToken) {
    try {
      const refreshToken = decryptGmailToken(integration.encryptedRefreshToken);
      await fetch("https://oauth2.googleapis.com/revoke", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ token: refreshToken }),
      });
    } catch {
      // Credentials are always cleared locally even if Google is unavailable.
    }
  }

  await prisma.emailIntegration.update({
    where: {
      id_workspaceId: { id: integration.id, workspaceId },
    },
    data: {
      encryptedRefreshToken: null,
      tokenKeyVersion: null,
      status: "disconnected",
      disconnectedAt: new Date(),
      syncLeaseUntil: null,
      lastErrorCode: null,
    },
  });

  return context.json({
    integrationId: integration.id,
    status: "disconnected",
  });
});

function parseRuleText(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const normalized = value.trim();
  return normalized && normalized.length <= 200 ? normalized : null;
}

function parseRuleStringArray(value: unknown): string[] | null {
  if (!Array.isArray(value)) return null;
  if (
    value.length > 50 ||
    value.some(
      (item) =>
        typeof item !== "string" || !item.trim() || item.trim().length > 200,
    )
  ) {
    return null;
  }
  return [...new Set(value.map((item) => item.trim().toLowerCase()))];
}

async function getOwnedIntegration(
  context: Context<TypeSessionEnv>,
  workspaceId: string,
  integrationId: number,
) {
  if (
    !isUuid(workspaceId) ||
    !Number.isInteger(integrationId) ||
    integrationId <= 0
  ) {
    return {
      status: 400 as const,
      error: "Invalid integration or workspace id",
    };
  }
  const authorization = await requireOwner(context, workspaceId);
  if (!("accountSession" in authorization)) return authorization;
  const integration = await prisma.emailIntegration.findUnique({
    where: { id_workspaceId: { id: integrationId, workspaceId } },
  });
  if (!integration)
    return { status: 404 as const, error: "Gmail integration not found" };
  return { integration, accountSession: authorization.accountSession };
}

routes.get("/integrations/gmail/:integrationId/rules", async (context) => {
  const integrationId = Number(context.req.param("integrationId"));
  const workspaceId = context.req.query("workspaceId");
  if (!workspaceId) {
    return context.json({ error: "Invalid workspace id" }, 400);
  }
  const result = await getOwnedIntegration(context, workspaceId, integrationId);
  if (!("integration" in result)) {
    return context.json({ error: result.error }, result.status);
  }
  const rules = await prisma.gmailMonitorRule.findMany({
    where: { integrationId, workspaceId },
    include: { project: { select: { id: true, name: true } } },
    orderBy: { createdAt: "asc" },
  });
  return context.json({ rules });
});

routes.post("/integrations/gmail/:integrationId/rules", async (context) => {
  const integrationId = Number(context.req.param("integrationId"));
  const body = await context.req.json().catch(() => ({}));
  const bodyWorkspaceId =
    typeof body.workspaceId === "string" ? body.workspaceId : "";
  const resolvedWorkspaceId = bodyWorkspaceId;
  if (!resolvedWorkspaceId) {
    return context.json({ error: "Invalid workspace id" }, 400);
  }
  const result = await getOwnedIntegration(
    context,
    resolvedWorkspaceId,
    integrationId,
  );
  if (!("integration" in result)) {
    return context.json({ error: result.error }, result.status);
  }
  const { accountSession, integration } = result;
  if (!accountSession || !integration) {
    return context.json(
      { error: "Gmail integration authorization failed" },
      500,
    );
  }
  const categoryName = parseRuleText(body.categoryName);
  const requestedProjectId =
    typeof body.projectId === "number" &&
    Number.isInteger(body.projectId) &&
    body.projectId > 0
      ? body.projectId
      : null;
  const requestedProjectName =
    body.projectName === undefined ? null : parseRuleText(body.projectName);
  const projectIdProvided = body.projectId !== undefined;
  const projectNameProvided = body.projectName !== undefined;
  const keywords = parseRuleStringArray(body.keywords ?? []);
  const senderAddresses = parseRuleStringArray(body.senderAddresses ?? []);
  const senderDomains = parseRuleStringArray(body.senderDomains ?? []);
  if (
    !categoryName ||
    projectIdProvided === projectNameProvided ||
    (projectIdProvided && requestedProjectId === null) ||
    (projectNameProvided && requestedProjectName === null) ||
    !keywords ||
    !senderAddresses ||
    !senderDomains
  ) {
    return context.json({ error: "Invalid Gmail rule" }, 400);
  }
  const existingProject = requestedProjectId
    ? await prisma.project.findUnique({
        where: {
          id_workspaceId: {
            id: requestedProjectId,
            workspaceId: resolvedWorkspaceId,
          },
        },
      })
    : null;
  if (requestedProjectId && !existingProject) {
    return context.json({ error: "Project not found" }, 404);
  }
  try {
    const rule = await prisma.$transaction(async (transaction) => {
      const project =
        requestedProjectName !== null
          ? await transaction.project.create({
              data: {
                name: requestedProjectName,
                workspaceId: resolvedWorkspaceId,
                createdById: accountSession.userId,
              },
            })
          : existingProject;
      if (!project) {
        throw new Error("Gmail rule project not found");
      }

      if (requestedProjectName !== null) {
        const activity = await createProjectActivity(transaction, {
          projectId: project.id,
          actorId: accountSession.userId,
          type: "project_created",
          details: {
            projectName: project.name,
            projectDescription: project.description,
          },
        });
        const workspaceOwners = await transaction.workspaceMember.findMany({
          where: { workspaceId: resolvedWorkspaceId, role: "owner" },
          select: { userId: true },
        });
        if (workspaceOwners.length) {
          await transaction.projectActivityReadState.createMany({
            data: workspaceOwners.map(({ userId }) => ({
              projectId: project.id,
              userId,
              lastSeenActivityId: activity.id,
            })),
            skipDuplicates: true,
          });
        }
      }

      await transaction.projectAutomationMember.upsert({
        where: {
          projectId_automationId: {
            projectId: project.id,
            automationId: integration.automationId,
          },
        },
        create: {
          projectId: project.id,
          automationId: integration.automationId,
          workspaceId: resolvedWorkspaceId,
        },
        update: {},
      });

      return transaction.gmailMonitorRule.create({
        data: {
          integrationId,
          projectId: project.id,
          workspaceId: resolvedWorkspaceId,
          categoryName,
          keywords,
          senderAddresses,
          senderDomains,
          enabled: body.enabled === true,
          includeInbox: body.includeInbox !== false,
          includeSpam: body.includeSpam !== false,
        },
        include: { project: { select: { id: true, name: true } } },
      });
    });
    return context.json({ rule }, 201);
  } catch (error) {
    if (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      error.code === "P2002"
    ) {
      return context.json({ error: "Gmail rule already exists" }, 409);
    }
    throw error;
  }
});

routes.patch(
  "/integrations/gmail/:integrationId/rules/:ruleId",
  async (context) => {
    const integrationId = Number(context.req.param("integrationId"));
    const ruleId = Number(context.req.param("ruleId"));
    const body = await context.req.json().catch(() => ({}));
    const workspaceId =
      typeof body.workspaceId === "string" ? body.workspaceId : "";
    if (!workspaceId) {
      return context.json({ error: "Invalid workspace id" }, 400);
    }
    const result = await getOwnedIntegration(
      context,
      workspaceId,
      integrationId,
    );
    if (!("integration" in result)) {
      return context.json({ error: result.error }, result.status);
    }
    const existing = await prisma.gmailMonitorRule.findUnique({
      where: { id_integrationId: { id: ruleId, integrationId } },
    });
    if (!existing || existing.workspaceId !== workspaceId) {
      return context.json({ error: "Gmail rule not found" }, 404);
    }
    const data: {
      categoryName?: string;
      projectId?: number;
      keywords?: string[];
      senderAddresses?: string[];
      senderDomains?: string[];
      enabled?: boolean;
      includeInbox?: boolean;
      includeSpam?: boolean;
    } = {};
    if ("categoryName" in body) {
      const categoryName = parseRuleText(body.categoryName);
      if (!categoryName)
        return context.json({ error: "Invalid Gmail rule" }, 400);
      data.categoryName = categoryName;
    }
    if ("projectId" in body) {
      if (
        typeof body.projectId !== "number" ||
        !Number.isInteger(body.projectId) ||
        body.projectId <= 0
      ) {
        return context.json({ error: "Invalid Gmail rule" }, 400);
      }
      const project = await prisma.project.findUnique({
        where: {
          id_workspaceId: { id: body.projectId, workspaceId },
        },
      });
      if (!project) return context.json({ error: "Project not found" }, 404);
      data.projectId = body.projectId;
    }
    for (const [field, parser] of [
      ["keywords", parseRuleStringArray],
      ["senderAddresses", parseRuleStringArray],
      ["senderDomains", parseRuleStringArray],
    ] as const) {
      if (field in body) {
        const value = parser(body[field]);
        if (!value) return context.json({ error: "Invalid Gmail rule" }, 400);
        data[field] = value;
      }
    }
    if ("enabled" in body && typeof body.enabled === "boolean")
      data.enabled = body.enabled;
    if ("includeInbox" in body && typeof body.includeInbox === "boolean")
      data.includeInbox = body.includeInbox;
    if ("includeSpam" in body && typeof body.includeSpam === "boolean")
      data.includeSpam = body.includeSpam;
    const rule = await prisma.gmailMonitorRule.update({
      where: { id_integrationId: { id: ruleId, integrationId } },
      data,
      include: { project: { select: { id: true, name: true } } },
    });
    return context.json({ rule });
  },
);

routes.delete(
  "/integrations/gmail/:integrationId/rules/:ruleId",
  async (context) => {
    const integrationId = Number(context.req.param("integrationId"));
    const ruleId = Number(context.req.param("ruleId"));
    const workspaceId = context.req.query("workspaceId");
    if (!workspaceId) {
      return context.json({ error: "Invalid workspace id" }, 400);
    }
    const result = await getOwnedIntegration(
      context,
      workspaceId,
      integrationId,
    );
    if ("error" in result) {
      return context.json({ error: result.error }, result.status);
    }
    const existing = await prisma.gmailMonitorRule.findUnique({
      where: { id_integrationId: { id: ruleId, integrationId } },
    });
    if (!existing || existing.workspaceId !== workspaceId) {
      return context.json({ error: "Gmail rule not found" }, 404);
    }
    await prisma.gmailMonitorRule.delete({
      where: { id_integrationId: { id: ruleId, integrationId } },
    });
    return context.json({ ruleId, deleted: true });
  },
);

async function refreshGmailAccessToken(refreshToken: string): Promise<string> {
  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: process.env.GOOGLE_GMAIL_CLIENT_ID ?? "",
      client_secret: process.env.GOOGLE_GMAIL_CLIENT_SECRET ?? "",
      refresh_token: refreshToken,
      grant_type: "refresh_token",
    }),
  });
  if (!response.ok) throw new Error("Gmail refresh token rejected");
  const body = (await response.json()) as TypeGoogleOAuthTokenResponse;
  if (!body.access_token) throw new Error("Gmail access token missing");
  return body.access_token;
}

function parseHeader(
  headers: Array<{ name?: string; value?: string }> | undefined,
  name: string,
): string | undefined {
  const header = headers?.find(
    (item) => item.name?.toLowerCase() === name.toLowerCase(),
  );
  return header?.value?.trim() || undefined;
}

function extractFromEmail(from: string | undefined): string | undefined {
  if (!from) return undefined;
  const angleMatch = from.match(/<([^>]+)>/);
  const candidate = (angleMatch?.[1] ?? from).trim().toLowerCase();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(candidate) ? candidate : undefined;
}

class GmailHistoryExpiredError extends Error {}

async function getGmailHistoryMessageIds(
  headers: { Authorization: string },
  startHistoryId: string,
): Promise<Set<string>> {
  const messageIds = new Set<string>();
  let pageToken: string | undefined;
  do {
    const historyUrl = new URL(
      "https://gmail.googleapis.com/gmail/v1/users/me/history",
    );
    historyUrl.searchParams.set("startHistoryId", startHistoryId);
    historyUrl.searchParams.set("historyTypes", "messageAdded");
    if (pageToken) historyUrl.searchParams.set("pageToken", pageToken);
    const historyResponse = await fetch(historyUrl, { headers });
    if (historyResponse.status === 404) throw new GmailHistoryExpiredError();
    if (!historyResponse.ok) throw new Error("Gmail history unavailable");
    const history = (await historyResponse.json()) as TypeGmailHistoryResponse;
    for (const record of history.history ?? []) {
      for (const added of record.messagesAdded ?? []) {
        if (added.message?.id) messageIds.add(added.message.id);
      }
    }
    pageToken = history.nextPageToken;
  } while (pageToken);
  return messageIds;
}

async function getGmailReconciliationMessageIds(
  headers: { Authorization: string },
  since: Date,
): Promise<Set<string>> {
  const messageIds = new Set<string>();
  let pageToken: string | undefined;
  do {
    const messagesUrl = new URL(
      "https://gmail.googleapis.com/gmail/v1/users/me/messages",
    );
    messagesUrl.searchParams.set(
      "q",
      `after:${Math.floor(since.getTime() / 1000)} {in:inbox in:spam} -in:sent`,
    );
    messagesUrl.searchParams.set("includeSpamTrash", "true");
    messagesUrl.searchParams.set("maxResults", "500");
    if (pageToken) messagesUrl.searchParams.set("pageToken", pageToken);
    const messagesResponse = await fetch(messagesUrl, { headers });
    if (!messagesResponse.ok) {
      throw new Error("Gmail reconciliation messages unavailable");
    }
    const messages =
      (await messagesResponse.json()) as TypeGmailMessageListResponse;
    for (const message of messages.messages ?? []) {
      if (message.id) messageIds.add(message.id);
    }
    pageToken = messages.nextPageToken;
  } while (pageToken);
  return messageIds;
}

async function getGmailMetadataMessage(
  headers: { Authorization: string },
  gmailMessageId: string,
): Promise<TypeGmailMetadataMessage | null> {
  const messageResponse = await fetch(
    `https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(gmailMessageId)}?format=metadata&metadataHeaders=From&metadataHeaders=Subject`,
    { headers },
  );
  if (messageResponse.status === 404) return null;
  if (!messageResponse.ok) throw new Error("Gmail message unavailable");
  return (await messageResponse.json()) as TypeGmailMetadataMessage;
}

routes.post("/integrations/gmail/:integrationId/sync", async (context) => {
  const integrationId = Number(context.req.param("integrationId"));
  const body = await context.req.json().catch(() => ({}));
  const workspaceId =
    typeof body.workspaceId === "string" ? body.workspaceId : "";
  if (!workspaceId) {
    return context.json({ error: "Invalid workspace id" }, 400);
  }
  const result = await getOwnedIntegration(context, workspaceId, integrationId);
  if (!("integration" in result)) {
    return context.json({ error: result.error }, result.status);
  }
  const integration = "integration" in result ? result.integration : null;
  if (!integration) {
    return context.json({ error: "Gmail integration not found" }, 404);
  }
  const isReconciliation =
    integration.status === "reconciliation_required" && body.reconcile === true;
  if (
    (integration.status !== "active" && !isReconciliation) ||
    !integration.encryptedRefreshToken
  ) {
    return context.json({ error: "Gmail integration is not active" }, 409);
  }
  const now = new Date();
  const leaseUntil = new Date(now.getTime() + 5 * 60 * 1000);
  const lease = await prisma.emailIntegration.updateMany({
    where: {
      id: integrationId,
      workspaceId,
      status: integration.status,
      OR: [{ syncLeaseUntil: null }, { syncLeaseUntil: { lte: now } }],
    },
    data: {
      lastSyncStartedAt: now,
      syncLeaseUntil: leaseUntil,
      lastErrorCode: null,
    },
  });
  if (lease.count !== 1) {
    return context.json({ error: "Gmail sync already in progress" }, 409);
  }

  try {
    const refreshToken = decryptGmailToken(integration.encryptedRefreshToken);
    const accessToken = await refreshGmailAccessToken(refreshToken);
    const headers = { Authorization: `Bearer ${accessToken}` };
    const profileResponse = await fetch(
      "https://gmail.googleapis.com/gmail/v1/users/me/profile",
      { headers },
    );
    if (!profileResponse.ok) throw new Error("Gmail profile unavailable");
    const profile = (await profileResponse.json()) as TypeGmailProfileResponse;
    if (!profile.historyId) throw new Error("Gmail history cursor missing");

    if (!integration.committedHistoryId) {
      if (isReconciliation) {
        throw new Error("Gmail reconciliation cursor missing");
      }
      const committed = await prisma.emailIntegration.updateMany({
        where: {
          id: integrationId,
          workspaceId,
          syncLeaseUntil: leaseUntil,
        },
        data: {
          committedHistoryId: profile.historyId,
          status: "active",
          lastSyncSucceededAt: new Date(),
          syncLeaseUntil: null,
          lastErrorCode: null,
        },
      });
      if (committed.count !== 1) {
        return context.json({ error: "Gmail sync lease was lost" }, 409);
      }
      return context.json({
        importedCount: 0,
        reviewedCount: 0,
        initialSync: true,
        historyId: profile.historyId,
      });
    }

    const historyMessageIds = isReconciliation
      ? await getGmailReconciliationMessageIds(
          headers,
          integration.lastSyncSucceededAt ?? integration.createdAt,
        )
      : await getGmailHistoryMessageIds(
          headers,
          integration.committedHistoryId,
        );

    const rules = await prisma.gmailMonitorRule.findMany({
      where: { integrationId, workspaceId, enabled: true },
      include: { project: { select: { id: true } } },
    });
    let importedCount = 0;
    let reviewedCount = 0;

    for (const gmailMessageId of historyMessageIds) {
      const message = await getGmailMetadataMessage(headers, gmailMessageId);
      if (!message) continue;
      if (!message.threadId) continue;
      if (
        message.labelIds?.includes("SENT") ||
        (!message.labelIds?.includes("INBOX") &&
          !message.labelIds?.includes("SPAM"))
      ) {
        continue;
      }

      const from = parseHeader(message.payload?.headers, "From");
      const subject = parseHeader(message.payload?.headers, "Subject");
      const fromEmail = extractFromEmail(from);
      const fromDomain = fromEmail?.split("@")[1];
      let matchedRule =
        rules.find((rule) => {
          const matchesAddress =
            !rule.senderAddresses.length ||
            (fromEmail ? rule.senderAddresses.includes(fromEmail) : false);
          const matchesDomain =
            !rule.senderDomains.length ||
            (fromDomain ? rule.senderDomains.includes(fromDomain) : false);
          const matchesKeyword =
            !rule.keywords.length ||
            rule.keywords.some((keyword) =>
              subject?.toLowerCase().includes(keyword.toLowerCase()),
            );
          return matchesAddress && matchesDomain && matchesKeyword;
        }) ?? null;
      if (
        matchedRule &&
        !(
          (matchedRule.includeInbox && message.labelIds?.includes("INBOX")) ||
          (matchedRule.includeSpam && message.labelIds?.includes("SPAM"))
        )
      ) {
        matchedRule = null;
      }

      const threadLink = await prisma.gmailThreadTaskLink.findUnique({
        where: {
          integrationId_gmailThreadId: {
            integrationId,
            gmailThreadId: message.threadId,
          },
        },
      });
      const projectId = threadLink?.projectId ?? matchedRule?.projectId ?? null;
      const upserted = await prisma.gmailMessage.upsert({
        where: {
          integrationId_gmailMessageId: {
            integrationId,
            gmailMessageId,
          },
        },
        create: {
          integrationId,
          workspaceId,
          gmailMessageId,
          gmailThreadId: message.threadId,
          internalDate: message.internalDate
            ? new Date(Number(message.internalDate))
            : null,
          fromEmail,
          subject,
          labelIds: message.labelIds ?? [],
          status: threadLink || matchedRule ? "needs_review" : "unmatched",
          matchedRuleId: matchedRule?.id ?? null,
          matchedRuleIntegrationId: matchedRule ? integrationId : null,
          projectId,
          projectWorkspaceId: projectId ? workspaceId : null,
          suggestedTaskId: threadLink?.taskId ?? null,
          suggestedTaskProjectId: threadLink?.taskId
            ? threadLink.projectId
            : null,
        },
        update: {},
      });
      importedCount++;
      if (upserted.status === "needs_review") reviewedCount++;
    }

    const committed = await prisma.emailIntegration.updateMany({
      where: {
        id: integrationId,
        workspaceId,
        syncLeaseUntil: leaseUntil,
      },
      data: {
        committedHistoryId: profile.historyId,
        status: "active",
        lastSyncSucceededAt: new Date(),
        syncLeaseUntil: null,
        lastErrorCode: null,
      },
    });
    if (committed.count !== 1) {
      return context.json({ error: "Gmail sync lease was lost" }, 409);
    }
    return context.json({
      importedCount,
      reviewedCount,
      initialSync: false,
      reconciled: isReconciliation,
      historyId: profile.historyId,
    });
  } catch (error) {
    const isHistoryExpired = error instanceof GmailHistoryExpiredError;
    const requiresReconciliation = isHistoryExpired || isReconciliation;
    const released = await prisma.emailIntegration.updateMany({
      where: {
        id: integrationId,
        workspaceId,
        syncLeaseUntil: leaseUntil,
      },
      data: {
        status: requiresReconciliation ? "reconciliation_required" : "error",
        syncLeaseUntil: null,
        lastErrorCode: requiresReconciliation
          ? isHistoryExpired
            ? "Gmail history expired; reconciliation required"
            : "Gmail reconciliation failed"
          : error instanceof Error
            ? error.message
            : "Gmail sync failed",
      },
    });
    if (released.count !== 1) {
      return context.json({ error: "Gmail sync lease was lost" }, 409);
    }
    return context.json(
      {
        error: requiresReconciliation
          ? isHistoryExpired
            ? "Gmail history expired; reconciliation required"
            : "Gmail reconciliation failed"
          : "Gmail sync failed",
      },
      requiresReconciliation ? 409 : 502,
    );
  }
});

routes.post("/internal/gmail/sync", async (context) => {
  const cronSecret = context.req.header("x-gmail-cron-secret");
  const bearer = context.req
    .header("authorization")
    ?.replace(/^Bearer\s+/i, "");
  if (!verifyInternalSecret(cronSecret) && !verifyInternalSecret(bearer)) {
    return context.json({ error: "Unauthorized Gmail sync" }, 401);
  }

  const now = new Date();
  const integrations = await prisma.emailIntegration.findMany({
    where: {
      status: "active",
      encryptedRefreshToken: { not: null },
      OR: [{ syncLeaseUntil: null }, { syncLeaseUntil: { lte: now } }],
    },
    take: 10,
  });
  let processed = 0;
  let imported = 0;

  for (const integration of integrations) {
    const leaseUntil = new Date(Date.now() + 5 * 60 * 1000);
    const leased = await prisma.emailIntegration.updateMany({
      where: {
        id: integration.id,
        workspaceId: integration.workspaceId,
        status: "active",
        OR: [{ syncLeaseUntil: null }, { syncLeaseUntil: { lte: now } }],
      },
      data: {
        syncLeaseUntil: leaseUntil,
        lastSyncStartedAt: now,
      },
    });
    if (leased.count !== 1) continue;

    try {
      const refreshToken = decryptGmailToken(
        integration.encryptedRefreshToken!,
      );
      const accessToken = await refreshGmailAccessToken(refreshToken);
      const headers = { Authorization: `Bearer ${accessToken}` };
      const profileResponse = await fetch(
        "https://gmail.googleapis.com/gmail/v1/users/me/profile",
        { headers },
      );
      if (!profileResponse.ok) throw new Error("Gmail profile unavailable");
      const profile =
        (await profileResponse.json()) as TypeGmailProfileResponse;
      if (!profile.historyId) throw new Error("Gmail history cursor missing");

      if (!integration.committedHistoryId) {
        const committed = await prisma.emailIntegration.updateMany({
          where: {
            id: integration.id,
            workspaceId: integration.workspaceId,
            syncLeaseUntil: leaseUntil,
          },
          data: {
            committedHistoryId: profile.historyId,
            lastSyncSucceededAt: new Date(),
            syncLeaseUntil: null,
            lastErrorCode: null,
          },
        });
        if (committed.count !== 1) continue;
        processed++;
        continue;
      }

      const messageIds = await getGmailHistoryMessageIds(
        headers,
        integration.committedHistoryId,
      );

      const rules = await prisma.gmailMonitorRule.findMany({
        where: {
          integrationId: integration.id,
          workspaceId: integration.workspaceId,
          enabled: true,
        },
      });
      for (const gmailMessageId of messageIds) {
        const message = await getGmailMetadataMessage(headers, gmailMessageId);
        if (!message) continue;
        if (
          !message.threadId ||
          message.labelIds?.includes("SENT") ||
          (!message.labelIds?.includes("INBOX") &&
            !message.labelIds?.includes("SPAM"))
        ) {
          continue;
        }
        const from = parseHeader(message.payload?.headers, "From");
        const subject = parseHeader(message.payload?.headers, "Subject");
        const fromEmail = extractFromEmail(from);
        const fromDomain = fromEmail?.split("@")[1];
        const matchedRule =
          rules.find((rule) => {
            const matchesAddress =
              !rule.senderAddresses.length ||
              Boolean(fromEmail && rule.senderAddresses.includes(fromEmail));
            const matchesDomain =
              !rule.senderDomains.length ||
              Boolean(fromDomain && rule.senderDomains.includes(fromDomain));
            const matchesKeyword =
              !rule.keywords.length ||
              rule.keywords.some((keyword) =>
                subject?.toLowerCase().includes(keyword.toLowerCase()),
              );
            return matchesAddress && matchesDomain && matchesKeyword;
          }) ?? null;
        const threadLink = await prisma.gmailThreadTaskLink.findUnique({
          where: {
            integrationId_gmailThreadId: {
              integrationId: integration.id,
              gmailThreadId: message.threadId,
            },
          },
        });
        const projectId =
          threadLink?.projectId ?? matchedRule?.projectId ?? null;
        await prisma.gmailMessage.upsert({
          where: {
            integrationId_gmailMessageId: {
              integrationId: integration.id,
              gmailMessageId,
            },
          },
          create: {
            integrationId: integration.id,
            workspaceId: integration.workspaceId,
            gmailMessageId,
            gmailThreadId: message.threadId,
            internalDate: message.internalDate
              ? new Date(Number(message.internalDate))
              : null,
            fromEmail,
            subject,
            labelIds: message.labelIds ?? [],
            status: threadLink || matchedRule ? "needs_review" : "unmatched",
            matchedRuleId: matchedRule?.id ?? null,
            matchedRuleIntegrationId: matchedRule ? integration.id : null,
            projectId,
            projectWorkspaceId: projectId ? integration.workspaceId : null,
            suggestedTaskId: threadLink?.taskId ?? null,
            suggestedTaskProjectId: threadLink?.taskId
              ? threadLink.projectId
              : null,
          },
          update: {},
        });
        imported++;
      }
      const committed = await prisma.emailIntegration.updateMany({
        where: {
          id: integration.id,
          workspaceId: integration.workspaceId,
          syncLeaseUntil: leaseUntil,
        },
        data: {
          committedHistoryId: profile.historyId,
          lastSyncSucceededAt: new Date(),
          syncLeaseUntil: null,
          lastErrorCode: null,
        },
      });
      if (committed.count !== 1) continue;
      processed++;
    } catch (error) {
      await prisma.emailIntegration.updateMany({
        where: {
          id: integration.id,
          workspaceId: integration.workspaceId,
          syncLeaseUntil: leaseUntil,
        },
        data: {
          status:
            error instanceof GmailHistoryExpiredError
              ? "reconciliation_required"
              : "error",
          syncLeaseUntil: null,
          lastErrorCode:
            error instanceof GmailHistoryExpiredError
              ? "Gmail history expired; reconciliation required"
              : error instanceof Error
                ? error.message
                : "Gmail sync failed",
        },
      });
    }
  }

  return context.json({ processed, imported, eligible: integrations.length });
});

routes.get("/integrations/gmail/:integrationId/messages", async (context) => {
  const integrationId = Number(context.req.param("integrationId"));
  const workspaceId = context.req.query("workspaceId");
  const status = context.req.query("status");
  if (!workspaceId) {
    return context.json({ error: "Invalid workspace id" }, 400);
  }
  const result = await getOwnedIntegration(context, workspaceId, integrationId);
  if (!("integration" in result)) {
    return context.json({ error: result.error }, result.status);
  }
  const where: {
    integrationId: number;
    workspaceId: string;
    status?:
      | "needs_review"
      | "unmatched"
      | "processed"
      | "discarded"
      | "discovered";
  } = { integrationId, workspaceId };
  if (
    status === "needs_review" ||
    status === "unmatched" ||
    status === "processed" ||
    status === "discarded" ||
    status === "discovered"
  ) {
    where.status = status;
  }
  const messages = await prisma.gmailMessage.findMany({
    where,
    include: {
      project: { select: { id: true, name: true } },
      matchedRule: { select: { id: true, categoryName: true } },
      task: { select: { id: true, name: true } },
      suggestedTask: { select: { id: true, name: true } },
    },
    orderBy: [{ discoveredAt: "desc" }, { id: "desc" }],
    take: 100,
  });
  return context.json({ messages });
});

routes.post(
  "/integrations/gmail/messages/:messageId/review",
  async (context) => {
    const messageId = Number(context.req.param("messageId"));
    const body = await context.req.json().catch(() => ({}));
    const workspaceId =
      typeof body.workspaceId === "string" ? body.workspaceId : "";
    if (!workspaceId || !Number.isInteger(messageId) || messageId <= 0) {
      return context.json({ error: "Invalid review request" }, 400);
    }
    const authorization = await requireOwner(context, workspaceId);
    if ("error" in authorization) {
      return context.json({ error: authorization.error }, authorization.status);
    }
    const message = await prisma.gmailMessage.findFirst({
      where: { id: messageId, workspaceId },
      include: { integration: true },
    });
    if (!message) {
      return context.json({ error: "Gmail message not found" }, 404);
    }
    if (message.status === "processed" || message.status === "discarded") {
      return context.json({ error: "Gmail message already reviewed" }, 409);
    }

    if (body.action === "discard") {
      const discarded = await prisma.gmailMessage.updateMany({
        where: {
          id: message.id,
          integrationId: message.integrationId,
          workspaceId,
          status: message.status,
        },
        data: {
          status: "discarded",
          reviewedById: authorization.accountSession.userId,
          reviewedAt: new Date(),
          reviewerNote:
            typeof body.note === "string" && body.note.trim()
              ? body.note.trim().slice(0, 1000)
              : null,
        },
      });
      if (discarded.count !== 1) {
        return context.json({ error: "Gmail message already reviewed" }, 409);
      }
      return context.json({ messageId: message.id, status: "discarded" });
    }
    if (body.action !== "confirm") {
      return context.json({ error: "Invalid review action" }, 400);
    }
    const hasRequestedTaskId = body.taskId !== undefined;
    const requestedTaskId =
      typeof body.taskId === "number" &&
      Number.isInteger(body.taskId) &&
      body.taskId > 0
        ? body.taskId
        : null;
    if (hasRequestedTaskId && requestedTaskId === null) {
      return context.json({ error: "Invalid task id" }, 400);
    }

    const projectId =
      typeof body.projectId === "number" &&
      Number.isInteger(body.projectId) &&
      body.projectId > 0
        ? body.projectId
        : message.projectId;
    if (!projectId) {
      return context.json({ error: "A project is required" }, 400);
    }
    const project = await prisma.project.findUnique({
      where: { id_workspaceId: { id: projectId, workspaceId } },
    });
    if (!project) {
      return context.json({ error: "Project not found" }, 404);
    }
    const membership = await prisma.projectAutomationMember.findUnique({
      where: {
        projectId_automationId: {
          projectId,
          automationId: message.integration.automationId,
        },
      },
    });
    if (!membership || membership.workspaceId !== workspaceId) {
      return context.json(
        { error: "Gmail automation is not assigned to this project" },
        409,
      );
    }

    try {
      await prisma.$transaction(async (transaction) => {
        const claimed = await transaction.gmailMessage.updateMany({
          where: {
            id: message.id,
            integrationId: message.integrationId,
            workspaceId,
            status: message.status,
          },
          data: { status: "processed" },
        });
        if (claimed.count !== 1) {
          throw new GmailReviewConflictError("Gmail message already reviewed");
        }

        let taskId = requestedTaskId ?? message.suggestedTaskId;
        if (taskId) {
          const existingTask = await transaction.task.findUnique({
            where: { id_projectId: { id: taskId, projectId } },
          });
          if (!existingTask) {
            throw new GmailReviewConflictError("Suggested task not found");
          }
          const activity = await createProjectActivity(transaction, {
            projectId,
            taskId: existingTask.id,
            actorId: authorization.accountSession.userId,
            type: "task_updated",
            taskName: existingTask.name,
            details: {
              fromEmail: message.fromEmail,
              subject: message.subject,
              internalDate: message.internalDate?.toISOString() ?? null,
              gmailMessageId: message.gmailMessageId,
              gmailThreadId: message.gmailThreadId,
              gmailUrl: `${GMAIL_MESSAGE_WEB_URL}${encodeURIComponent(message.gmailMessageId)}`,
              approvedById: authorization.accountSession.userId,
            },
          });
          await transaction.projectActivity.update({
            where: { id: activity.id },
            data: {
              automationActorId: message.integration.automationId,
              automationActorProjectId: projectId,
              approvedById: authorization.accountSession.userId,
            },
          });
        } else {
          const taskName =
            typeof body.name === "string" && body.name.trim()
              ? body.name.trim().slice(0, 200)
              : message.subject?.trim().slice(0, 200) || "Tarefa do Gmail";
          const task = await transaction.task.create({
            data: {
              name: taskName,
              projectId,
              createdById: authorization.accountSession.userId,
              createdByAutomationId: message.integration.automationId,
              createdByAutomationProjectId: projectId,
            },
          });
          taskId = task.id;
          const activity = await createProjectActivity(transaction, {
            projectId,
            taskId: task.id,
            actorId: authorization.accountSession.userId,
            type: "task_created",
            taskName: task.name,
            details: {
              fromEmail: message.fromEmail,
              subject: message.subject,
              internalDate: message.internalDate?.toISOString() ?? null,
              gmailMessageId: message.gmailMessageId,
              gmailThreadId: message.gmailThreadId,
              gmailUrl: `${GMAIL_MESSAGE_WEB_URL}${encodeURIComponent(message.gmailMessageId)}`,
              approvedById: authorization.accountSession.userId,
            },
          });
          await transaction.projectActivity.update({
            where: { id: activity.id },
            data: {
              automationActorId: message.integration.automationId,
              automationActorProjectId: projectId,
              approvedById: authorization.accountSession.userId,
            },
          });
        }

        if (!taskId) {
          throw new Error("Gmail task could not be resolved");
        }
        const existingThreadLink =
          await transaction.gmailThreadTaskLink.findUnique({
            where: {
              integrationId_gmailThreadId: {
                integrationId: message.integrationId,
                gmailThreadId: message.gmailThreadId,
              },
            },
          });
        if (
          existingThreadLink &&
          (existingThreadLink.projectId !== projectId ||
            existingThreadLink.taskId !== taskId)
        ) {
          throw new GmailReviewConflictError(
            "Gmail thread is already linked to another task",
          );
        }
        if (!existingThreadLink) {
          await transaction.gmailThreadTaskLink.create({
            data: {
              integrationId: message.integrationId,
              workspaceId,
              gmailThreadId: message.gmailThreadId,
              projectId,
              taskId,
              linkedByUserId: authorization.accountSession.userId,
            },
          });
        }

        await transaction.gmailMessage.update({
          where: {
            id_integrationId: {
              id: message.id,
              integrationId: message.integrationId,
            },
          },
          data: {
            status: "processed",
            projectId,
            projectWorkspaceId: workspaceId,
            taskId,
            taskProjectId: taskId ? projectId : null,
            suggestedTaskId: taskId,
            suggestedTaskProjectId: taskId ? projectId : null,
            reviewedById: authorization.accountSession.userId,
            reviewedAt: new Date(),
            reviewerNote:
              typeof body.note === "string" && body.note.trim()
                ? body.note.trim().slice(0, 1000)
                : null,
            processedAt: new Date(),
          },
        });
      });
    } catch (error) {
      const failure = getGmailReviewFailureResponse(
        error,
        message.id,
        message.integrationId,
      );
      return context.json(failure.body, failure.status);
    }

    const updated = await prisma.gmailMessage.findUnique({
      where: {
        id_integrationId: {
          id: message.id,
          integrationId: message.integrationId,
        },
      },
      select: { status: true, taskId: true, projectId: true },
    });
    if (!updated || updated.status !== "processed") {
      console.error(
        "Gmail message review completed without a processed message",
        {
          messageId: message.id,
          integrationId: message.integrationId,
        },
      );
      return context.json({ error: "Could not approve Gmail message" }, 500);
    }
    return context.json({
      messageId: message.id,
      status: updated.status,
      taskId: updated.taskId,
      projectId: updated.projectId,
    });
  },
);

export { routes as gmailIntegrationRoutes };
