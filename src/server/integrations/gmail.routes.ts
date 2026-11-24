import { Hono, type Context } from "hono";
import { getCookie } from "hono/cookie";
import { randomBytes } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { ACCOUNT_SESSION_COOKIE_NAME } from "@/constants/session";
import { getAccountSessionByToken } from "@/server/session/session.helpers";
import {
  decryptGmailToken,
  encryptGmailToken,
  hashOAuthState,
  validateSecretKey,
  verifyOAuthState,
} from "./gmailCrypto";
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
  if (!providedToken) return { error: "Account session required" as const, status: 401 as const };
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
  if (!membership) return { error: "Workspace is not available" as const, status: 404 as const };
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

  const authorizationUrl = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  authorizationUrl.searchParams.set("client_id", process.env.GOOGLE_GMAIL_CLIENT_ID!);
  authorizationUrl.searchParams.set("redirect_uri", process.env.GMAIL_OAUTH_REDIRECT_URI!);
  authorizationUrl.searchParams.set("response_type", "code");
  authorizationUrl.searchParams.set("scope", "openid email https://www.googleapis.com/auth/gmail.readonly");
  authorizationUrl.searchParams.set("access_type", "offline");
  authorizationUrl.searchParams.set("prompt", "consent");
  authorizationUrl.searchParams.set("include_granted_scopes", "true");
  authorizationUrl.searchParams.set("state", state);

  return context.json({ authorizationUrl: authorizationUrl.toString(), expiresAt });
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
  const tokens = (await tokenResponse.json()) as {
    refresh_token?: string;
    access_token?: string;
  };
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
  const profile = (await profileResponse.json()) as {
    email?: string;
  };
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
      const refreshToken = decryptGmailToken(
        integration.encryptedRefreshToken,
      );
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
        typeof item !== "string" ||
        !item.trim() ||
        item.trim().length > 200,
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
  if (!isUuid(workspaceId) || !Number.isInteger(integrationId) || integrationId <= 0) {
    return { status: 400 as const, error: "Invalid integration or workspace id" };
  }
  const authorization = await requireOwner(context, workspaceId);
  if ("error" in authorization) return authorization;
  const integration = await prisma.emailIntegration.findUnique({
    where: { id_workspaceId: { id: integrationId, workspaceId } },
  });
  if (!integration) return { status: 404 as const, error: "Gmail integration not found" };
  return { integration, accountSession: authorization.accountSession };
}

routes.get(
  "/integrations/gmail/:integrationId/rules",
  async (context) => {
    const integrationId = Number(context.req.param("integrationId"));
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
    const rules = await prisma.gmailMonitorRule.findMany({
      where: { integrationId, workspaceId },
      include: { project: { select: { id: true, name: true } } },
      orderBy: { createdAt: "asc" },
    });
    return context.json({ rules });
  },
);

routes.post(
  "/integrations/gmail/:integrationId/rules",
  async (context) => {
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
    if ("error" in result) {
      return context.json({ error: result.error }, result.status);
    }
    const categoryName = parseRuleText(body.categoryName);
    const projectId =
      typeof body.projectId === "number" &&
      Number.isInteger(body.projectId) &&
      body.projectId > 0
        ? body.projectId
        : null;
    const keywords = parseRuleStringArray(body.keywords ?? []);
    const senderAddresses = parseRuleStringArray(body.senderAddresses ?? []);
    const senderDomains = parseRuleStringArray(body.senderDomains ?? []);
    if (!categoryName || !projectId || !keywords || !senderAddresses || !senderDomains) {
      return context.json({ error: "Invalid Gmail rule" }, 400);
    }
    const project = await prisma.project.findUnique({
      where: { id_workspaceId: { id: projectId, workspaceId: resolvedWorkspaceId } },
    });
    if (!project) {
      return context.json({ error: "Project not found" }, 404);
    }
    try {
      const rule = await prisma.gmailMonitorRule.create({
        data: {
          integrationId,
          projectId,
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
      return context.json({ rule }, 201);
    } catch {
      return context.json({ error: "Gmail rule already exists" }, 409);
    }
  },
);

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
    if ("error" in result) {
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
      if (!categoryName) return context.json({ error: "Invalid Gmail rule" }, 400);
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
    if ("enabled" in body && typeof body.enabled === "boolean") data.enabled = body.enabled;
    if ("includeInbox" in body && typeof body.includeInbox === "boolean") data.includeInbox = body.includeInbox;
    if ("includeSpam" in body && typeof body.includeSpam === "boolean") data.includeSpam = body.includeSpam;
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

export { routes as gmailIntegrationRoutes };
