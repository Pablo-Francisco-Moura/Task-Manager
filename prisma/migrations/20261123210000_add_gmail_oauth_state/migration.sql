CREATE TABLE "gmail_oauth_states" (
    "id" UUID NOT NULL,
    "workspaceId" UUID NOT NULL,
    "automationId" UUID NOT NULL,
    "initiatedByUserId" UUID NOT NULL,
    "stateHash" TEXT NOT NULL,
    "redirectUri" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "consumedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "gmail_oauth_states_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "gmail_oauth_states_stateHash_key"
ON "gmail_oauth_states"("stateHash");
CREATE INDEX "gmail_oauth_states_expiresAt_idx"
ON "gmail_oauth_states"("expiresAt");
CREATE INDEX "gmail_oauth_states_workspaceId_initiatedByUserId_idx"
ON "gmail_oauth_states"("workspaceId", "initiatedByUserId");

ALTER TABLE "gmail_oauth_states"
ADD CONSTRAINT "gmail_oauth_states_workspaceId_fkey"
FOREIGN KEY ("workspaceId") REFERENCES "workspaces"("id")
ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "gmail_oauth_states"
ADD CONSTRAINT "gmail_oauth_states_automationId_workspaceId_fkey"
FOREIGN KEY ("automationId", "workspaceId")
REFERENCES "workspace_automations"("id", "workspaceId")
ON DELETE CASCADE ON UPDATE CASCADE;
