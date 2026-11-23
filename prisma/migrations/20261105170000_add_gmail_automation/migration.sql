-- CreateEnum
CREATE TYPE "WorkspaceAutomationKind" AS ENUM ('gmail_assistant');

-- CreateEnum
CREATE TYPE "GmailIntegrationStatus" AS ENUM ('pending_setup', 'active', 'paused', 'reauthorization_required', 'reconciliation_required', 'error', 'disconnected');

-- CreateEnum
CREATE TYPE "GmailMessageStatus" AS ENUM ('discovered', 'needs_review', 'unmatched', 'bulk_filtered', 'ignored', 'processed', 'retryable_error', 'permanent_error');

-- AlterTable
ALTER TABLE "tasks" ADD COLUMN     "createdByAutomationId" UUID;

-- AlterTable
ALTER TABLE "project_activities" ADD COLUMN     "approvedById" UUID,
ADD COLUMN     "automationActorId" UUID;

-- CreateTable
CREATE TABLE "workspace_automations" (
    "id" UUID NOT NULL,
    "workspaceId" UUID NOT NULL,
    "kind" "WorkspaceAutomationKind" NOT NULL,
    "displayName" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "workspace_automations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "project_automation_members" (
    "projectId" INTEGER NOT NULL,
    "automationId" UUID NOT NULL,
    "joinedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "project_automation_members_pkey" PRIMARY KEY ("projectId","automationId")
);

-- CreateTable
CREATE TABLE "email_integrations" (
    "id" SERIAL NOT NULL,
    "workspaceId" UUID NOT NULL,
    "automationId" UUID NOT NULL,
    "connectedByUserId" UUID NOT NULL,
    "emailAddress" TEXT NOT NULL,
    "encryptedRefreshToken" TEXT,
    "tokenKeyVersion" INTEGER,
    "status" "GmailIntegrationStatus" NOT NULL DEFAULT 'pending_setup',
    "includeSpam" BOOLEAN NOT NULL DEFAULT true,
    "committedHistoryId" TEXT,
    "syncLeaseUntil" TIMESTAMPTZ(3),
    "lastSyncStartedAt" TIMESTAMPTZ(3),
    "lastSyncSucceededAt" TIMESTAMPTZ(3),
    "lastErrorCode" TEXT,
    "disconnectedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "email_integrations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "gmail_monitor_rules" (
    "id" SERIAL NOT NULL,
    "integrationId" INTEGER NOT NULL,
    "projectId" INTEGER NOT NULL,
    "categoryName" TEXT NOT NULL,
    "keywords" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "senderAddresses" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "senderDomains" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "enabled" BOOLEAN NOT NULL DEFAULT false,
    "includeInbox" BOOLEAN NOT NULL DEFAULT true,
    "includeSpam" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "gmail_monitor_rules_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "gmail_messages" (
    "id" SERIAL NOT NULL,
    "integrationId" INTEGER NOT NULL,
    "gmailMessageId" TEXT NOT NULL,
    "gmailThreadId" TEXT NOT NULL,
    "internalDate" TIMESTAMPTZ(3),
    "fromEmail" TEXT,
    "subject" TEXT,
    "labelIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "status" "GmailMessageStatus" NOT NULL DEFAULT 'discovered',
    "matchedRuleId" INTEGER,
    "projectId" INTEGER,
    "suggestedTaskId" INTEGER,
    "taskId" INTEGER,
    "reviewedById" UUID,
    "reviewerNote" TEXT,
    "attemptCount" INTEGER NOT NULL DEFAULT 0,
    "nextAttemptAt" TIMESTAMPTZ(3),
    "lastErrorCode" TEXT,
    "discoveredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "reviewedAt" TIMESTAMPTZ(3),
    "processedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "gmail_messages_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "gmail_thread_task_links" (
    "id" SERIAL NOT NULL,
    "integrationId" INTEGER NOT NULL,
    "gmailThreadId" TEXT NOT NULL,
    "projectId" INTEGER NOT NULL,
    "taskId" INTEGER NOT NULL,
    "linkedByUserId" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "gmail_thread_task_links_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "workspace_automations_workspaceId_idx" ON "workspace_automations"("workspaceId");

-- CreateIndex
CREATE UNIQUE INDEX "workspace_automations_workspaceId_kind_key" ON "workspace_automations"("workspaceId", "kind");

-- CreateIndex
CREATE INDEX "project_automation_members_automationId_idx" ON "project_automation_members"("automationId");

-- CreateIndex
CREATE UNIQUE INDEX "email_integrations_workspaceId_key" ON "email_integrations"("workspaceId");

-- CreateIndex
CREATE UNIQUE INDEX "email_integrations_automationId_key" ON "email_integrations"("automationId");

-- CreateIndex
CREATE INDEX "email_integrations_status_lastSyncSucceededAt_idx" ON "email_integrations"("status", "lastSyncSucceededAt");

-- CreateIndex
CREATE INDEX "email_integrations_connectedByUserId_idx" ON "email_integrations"("connectedByUserId");

-- CreateIndex
CREATE INDEX "gmail_monitor_rules_projectId_idx" ON "gmail_monitor_rules"("projectId");

-- CreateIndex
CREATE UNIQUE INDEX "gmail_monitor_rules_integrationId_projectId_categoryName_key" ON "gmail_monitor_rules"("integrationId", "projectId", "categoryName");

-- CreateIndex
CREATE INDEX "gmail_messages_integrationId_status_discoveredAt_idx" ON "gmail_messages"("integrationId", "status", "discoveredAt");

-- CreateIndex
CREATE INDEX "gmail_messages_matchedRuleId_idx" ON "gmail_messages"("matchedRuleId");

-- CreateIndex
CREATE INDEX "gmail_messages_projectId_status_idx" ON "gmail_messages"("projectId", "status");

-- CreateIndex
CREATE INDEX "gmail_messages_reviewedById_idx" ON "gmail_messages"("reviewedById");

-- CreateIndex
CREATE UNIQUE INDEX "gmail_messages_integrationId_gmailMessageId_key" ON "gmail_messages"("integrationId", "gmailMessageId");

-- CreateIndex
CREATE INDEX "gmail_thread_task_links_projectId_idx" ON "gmail_thread_task_links"("projectId");

-- CreateIndex
CREATE INDEX "gmail_thread_task_links_taskId_idx" ON "gmail_thread_task_links"("taskId");

-- CreateIndex
CREATE INDEX "gmail_thread_task_links_linkedByUserId_idx" ON "gmail_thread_task_links"("linkedByUserId");

-- CreateIndex
CREATE UNIQUE INDEX "gmail_thread_task_links_integrationId_gmailThreadId_key" ON "gmail_thread_task_links"("integrationId", "gmailThreadId");

-- CreateIndex
CREATE INDEX "project_activities_automationActorId_idx" ON "project_activities"("automationActorId");

-- CreateIndex
CREATE INDEX "project_activities_approvedById_idx" ON "project_activities"("approvedById");

-- AddForeignKey
ALTER TABLE "workspace_automations" ADD CONSTRAINT "workspace_automations_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_automation_members" ADD CONSTRAINT "project_automation_members_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_automation_members" ADD CONSTRAINT "project_automation_members_automationId_fkey" FOREIGN KEY ("automationId") REFERENCES "workspace_automations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_createdByAutomationId_fkey" FOREIGN KEY ("createdByAutomationId") REFERENCES "workspace_automations"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_activities" ADD CONSTRAINT "project_activities_automationActorId_fkey" FOREIGN KEY ("automationActorId") REFERENCES "workspace_automations"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_activities" ADD CONSTRAINT "project_activities_approvedById_fkey" FOREIGN KEY ("approvedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "email_integrations" ADD CONSTRAINT "email_integrations_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "email_integrations" ADD CONSTRAINT "email_integrations_automationId_fkey" FOREIGN KEY ("automationId") REFERENCES "workspace_automations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "email_integrations" ADD CONSTRAINT "email_integrations_connectedByUserId_fkey" FOREIGN KEY ("connectedByUserId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "gmail_monitor_rules" ADD CONSTRAINT "gmail_monitor_rules_integrationId_fkey" FOREIGN KEY ("integrationId") REFERENCES "email_integrations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "gmail_monitor_rules" ADD CONSTRAINT "gmail_monitor_rules_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "gmail_messages" ADD CONSTRAINT "gmail_messages_integrationId_fkey" FOREIGN KEY ("integrationId") REFERENCES "email_integrations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "gmail_messages" ADD CONSTRAINT "gmail_messages_matchedRuleId_fkey" FOREIGN KEY ("matchedRuleId") REFERENCES "gmail_monitor_rules"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "gmail_messages" ADD CONSTRAINT "gmail_messages_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "gmail_messages" ADD CONSTRAINT "gmail_messages_suggestedTaskId_fkey" FOREIGN KEY ("suggestedTaskId") REFERENCES "tasks"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "gmail_messages" ADD CONSTRAINT "gmail_messages_taskId_fkey" FOREIGN KEY ("taskId") REFERENCES "tasks"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "gmail_messages" ADD CONSTRAINT "gmail_messages_reviewedById_fkey" FOREIGN KEY ("reviewedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "gmail_thread_task_links" ADD CONSTRAINT "gmail_thread_task_links_integrationId_fkey" FOREIGN KEY ("integrationId") REFERENCES "email_integrations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "gmail_thread_task_links" ADD CONSTRAINT "gmail_thread_task_links_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "gmail_thread_task_links" ADD CONSTRAINT "gmail_thread_task_links_taskId_fkey" FOREIGN KEY ("taskId") REFERENCES "tasks"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "gmail_thread_task_links" ADD CONSTRAINT "gmail_thread_task_links_linkedByUserId_fkey" FOREIGN KEY ("linkedByUserId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
