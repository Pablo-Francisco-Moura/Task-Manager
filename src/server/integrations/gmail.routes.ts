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

export { routes as gmailIntegrationRoutes };
