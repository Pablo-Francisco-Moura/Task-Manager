DO $$
BEGIN
    IF EXISTS (
        SELECT 1
        FROM "project_automation_members" pam
        JOIN "projects" p ON p."id" = pam."projectId"
        JOIN "workspace_automations" wa ON wa."id" = pam."automationId"
        WHERE p."workspaceId" <> wa."workspaceId"
    ) THEN
        RAISE EXCEPTION 'Cannot enforce workspace isolation: automation membership crosses workspaces';
    END IF;
    IF EXISTS (
        SELECT 1
        FROM "email_integrations" ei
        JOIN "workspace_automations" wa ON wa."id" = ei."automationId"
        WHERE ei."workspaceId" <> wa."workspaceId"
    ) THEN
        RAISE EXCEPTION 'Cannot enforce workspace isolation: email integration and automation differ';
    END IF;
    IF EXISTS (
        SELECT 1
        FROM "gmail_monitor_rules" r
        JOIN "email_integrations" ei ON ei."id" = r."integrationId"
        JOIN "projects" p ON p."id" = r."projectId"
        WHERE ei."workspaceId" <> p."workspaceId"
    ) THEN
        RAISE EXCEPTION 'Cannot enforce workspace isolation: Gmail rule project and integration differ';
    END IF;
    IF EXISTS (
        SELECT 1
        FROM "gmail_messages" m
        JOIN "email_integrations" ei ON ei."id" = m."integrationId"
        LEFT JOIN "projects" p ON p."id" = m."projectId"
        LEFT JOIN "gmail_monitor_rules" r ON r."id" = m."matchedRuleId"
        LEFT JOIN "tasks" st ON st."id" = m."suggestedTaskId"
        LEFT JOIN "tasks" t ON t."id" = m."taskId"
        WHERE (p."id" IS NOT NULL AND p."workspaceId" <> ei."workspaceId")
           OR (r."id" IS NOT NULL AND r."integrationId" <> m."integrationId")
           OR (st."id" IS NOT NULL AND st."projectId" <> m."projectId")
           OR (t."id" IS NOT NULL AND t."projectId" <> m."projectId")
    ) THEN
        RAISE EXCEPTION 'Cannot enforce workspace isolation: Gmail message references cross workspaces or projects';
    END IF;
    IF EXISTS (
        SELECT 1
        FROM "gmail_thread_task_links" l
        JOIN "email_integrations" ei ON ei."id" = l."integrationId"
        JOIN "projects" p ON p."id" = l."projectId"
        JOIN "tasks" t ON t."id" = l."taskId"
        WHERE ei."workspaceId" <> p."workspaceId"
           OR t."projectId" <> l."projectId"
    ) THEN
        RAISE EXCEPTION 'Cannot enforce workspace isolation: Gmail thread link references a different project';
    END IF;
    IF EXISTS (
        SELECT 1
        FROM "tasks" t
        JOIN "projects" p ON p."id" = t."projectId"
        JOIN "workspace_automations" wa ON wa."id" = t."createdByAutomationId"
        WHERE wa."workspaceId" <> p."workspaceId"
    ) THEN
        RAISE EXCEPTION 'Cannot enforce workspace isolation: task automation creator belongs to another workspace';
    END IF;
    IF EXISTS (
        SELECT 1
        FROM "tasks" t
        WHERE t."createdByAutomationId" IS NOT NULL
          AND NOT EXISTS (
              SELECT 1
              FROM "project_automation_members" pam
              WHERE pam."projectId" = t."projectId"
                AND pam."automationId" = t."createdByAutomationId"
          )
    ) THEN
        RAISE EXCEPTION 'Cannot enforce workspace isolation: task creator automation is not assigned to its project';
    END IF;
    IF EXISTS (
        SELECT 1
        FROM "project_activities" a
        JOIN "projects" p ON p."id" = a."projectId"
        JOIN "workspace_automations" wa ON wa."id" = a."automationActorId"
        WHERE wa."workspaceId" <> p."workspaceId"
    ) THEN
        RAISE EXCEPTION 'Cannot enforce workspace isolation: activity automation actor belongs to another workspace';
    END IF;
    IF EXISTS (
        SELECT 1
        FROM "project_activities" a
        WHERE a."automationActorId" IS NOT NULL
          AND NOT EXISTS (
              SELECT 1
              FROM "project_automation_members" pam
              WHERE pam."projectId" = a."projectId"
                AND pam."automationId" = a."automationActorId"
          )
    ) THEN
        RAISE EXCEPTION 'Cannot enforce workspace isolation: activity actor automation is not assigned to its project';
    END IF;
END $$;

-- DropForeignKey
ALTER TABLE "project_automation_members" DROP CONSTRAINT "project_automation_members_projectId_fkey";

-- DropForeignKey
ALTER TABLE "project_automation_members" DROP CONSTRAINT "project_automation_members_automationId_fkey";

-- DropForeignKey
ALTER TABLE "tasks" DROP CONSTRAINT "tasks_createdByAutomationId_fkey";

-- DropForeignKey
ALTER TABLE "project_activities" DROP CONSTRAINT "project_activities_automationActorId_fkey";

-- DropForeignKey
ALTER TABLE "email_integrations" DROP CONSTRAINT "email_integrations_automationId_fkey";

-- DropForeignKey
ALTER TABLE "gmail_monitor_rules" DROP CONSTRAINT "gmail_monitor_rules_integrationId_fkey";

-- DropForeignKey
ALTER TABLE "gmail_monitor_rules" DROP CONSTRAINT "gmail_monitor_rules_projectId_fkey";

-- DropForeignKey
ALTER TABLE "gmail_messages" DROP CONSTRAINT "gmail_messages_integrationId_fkey";

-- DropForeignKey
ALTER TABLE "gmail_messages" DROP CONSTRAINT "gmail_messages_matchedRuleId_fkey";

-- DropForeignKey
ALTER TABLE "gmail_messages" DROP CONSTRAINT "gmail_messages_projectId_fkey";

-- DropForeignKey
ALTER TABLE "gmail_messages" DROP CONSTRAINT "gmail_messages_suggestedTaskId_fkey";

-- DropForeignKey
ALTER TABLE "gmail_messages" DROP CONSTRAINT "gmail_messages_taskId_fkey";

-- DropForeignKey
ALTER TABLE "gmail_thread_task_links" DROP CONSTRAINT "gmail_thread_task_links_integrationId_fkey";

-- DropForeignKey
ALTER TABLE "gmail_thread_task_links" DROP CONSTRAINT "gmail_thread_task_links_projectId_fkey";

-- DropForeignKey
ALTER TABLE "gmail_thread_task_links" DROP CONSTRAINT "gmail_thread_task_links_taskId_fkey";

-- DropIndex
DROP INDEX "gmail_monitor_rules_projectId_idx";

-- DropIndex
DROP INDEX "gmail_messages_matchedRuleId_idx";

-- DropIndex
DROP INDEX "gmail_messages_projectId_status_idx";

-- AlterTable
ALTER TABLE "project_automation_members" ADD COLUMN     "workspaceId" UUID;

-- AlterTable
ALTER TABLE "tasks" ADD COLUMN     "createdByAutomationProjectId" INTEGER;

-- AlterTable
ALTER TABLE "project_activities" ADD COLUMN     "automationActorProjectId" INTEGER;

-- AlterTable
ALTER TABLE "gmail_monitor_rules" ADD COLUMN     "workspaceId" UUID;

-- AlterTable
ALTER TABLE "gmail_messages" ADD COLUMN     "matchedRuleIntegrationId" INTEGER,
ADD COLUMN     "projectWorkspaceId" UUID,
ADD COLUMN     "suggestedTaskProjectId" INTEGER,
ADD COLUMN     "taskProjectId" INTEGER,
ADD COLUMN     "workspaceId" UUID;

-- AlterTable
ALTER TABLE "gmail_thread_task_links" ADD COLUMN     "workspaceId" UUID;

UPDATE "project_automation_members" pam
SET "workspaceId" = wa."workspaceId"
FROM "workspace_automations" wa
WHERE wa."id" = pam."automationId";

UPDATE "gmail_monitor_rules" r
SET "workspaceId" = ei."workspaceId"
FROM "email_integrations" ei
WHERE ei."id" = r."integrationId";

UPDATE "gmail_messages" m
SET "workspaceId" = ei."workspaceId"
FROM "email_integrations" ei
WHERE ei."id" = m."integrationId";

UPDATE "gmail_messages" m
SET "projectWorkspaceId" = p."workspaceId"
FROM "projects" p
WHERE p."id" = m."projectId";

UPDATE "gmail_messages" m
SET "matchedRuleIntegrationId" = r."integrationId"
FROM "gmail_monitor_rules" r
WHERE r."id" = m."matchedRuleId";

UPDATE "gmail_messages" m
SET "suggestedTaskProjectId" = t."projectId"
FROM "tasks" t
WHERE t."id" = m."suggestedTaskId";

UPDATE "gmail_messages" m
SET "taskProjectId" = t."projectId"
FROM "tasks" t
WHERE t."id" = m."taskId";

UPDATE "gmail_thread_task_links" l
SET "workspaceId" = ei."workspaceId"
FROM "email_integrations" ei
WHERE ei."id" = l."integrationId";

UPDATE "tasks"
SET "createdByAutomationProjectId" = "projectId"
WHERE "createdByAutomationId" IS NOT NULL;

UPDATE "project_activities"
SET "automationActorProjectId" = "projectId"
WHERE "automationActorId" IS NOT NULL;

ALTER TABLE "project_automation_members" ALTER COLUMN "workspaceId" SET NOT NULL;
ALTER TABLE "gmail_monitor_rules" ALTER COLUMN "workspaceId" SET NOT NULL;
ALTER TABLE "gmail_messages" ALTER COLUMN "workspaceId" SET NOT NULL;
ALTER TABLE "gmail_thread_task_links" ALTER COLUMN "workspaceId" SET NOT NULL;

ALTER TABLE "tasks"
ADD CONSTRAINT "tasks_automation_creator_project_check"
CHECK (
    ("createdByAutomationId" IS NULL AND "createdByAutomationProjectId" IS NULL)
    OR ("createdByAutomationId" IS NOT NULL AND "createdByAutomationProjectId" = "projectId")
);

ALTER TABLE "project_activities"
ADD CONSTRAINT "project_activities_automation_actor_project_check"
CHECK (
    ("automationActorId" IS NULL AND "automationActorProjectId" IS NULL)
    OR ("automationActorId" IS NOT NULL AND "automationActorProjectId" = "projectId")
);

ALTER TABLE "gmail_messages"
ADD CONSTRAINT "gmail_messages_project_workspace_check"
CHECK (
    ("projectId" IS NULL AND "projectWorkspaceId" IS NULL)
    OR ("projectId" IS NOT NULL AND "projectWorkspaceId" = "workspaceId")
),
ADD CONSTRAINT "gmail_messages_matched_rule_integration_check"
CHECK (
    ("matchedRuleId" IS NULL AND "matchedRuleIntegrationId" IS NULL)
    OR ("matchedRuleId" IS NOT NULL AND "matchedRuleIntegrationId" = "integrationId")
),
ADD CONSTRAINT "gmail_messages_suggested_task_project_check"
CHECK (
    ("suggestedTaskId" IS NULL AND "suggestedTaskProjectId" IS NULL)
    OR ("suggestedTaskId" IS NOT NULL AND "projectId" IS NOT NULL AND "suggestedTaskProjectId" = "projectId")
),
ADD CONSTRAINT "gmail_messages_task_project_check"
CHECK (
    ("taskId" IS NULL AND "taskProjectId" IS NULL)
    OR ("taskId" IS NOT NULL AND "projectId" IS NOT NULL AND "taskProjectId" = "projectId")
);

-- CreateIndex
CREATE UNIQUE INDEX "projects_id_workspaceId_key" ON "projects"("id", "workspaceId");

-- CreateIndex
CREATE UNIQUE INDEX "workspace_automations_id_workspaceId_key" ON "workspace_automations"("id", "workspaceId");

-- CreateIndex
CREATE INDEX "project_automation_members_projectId_workspaceId_idx" ON "project_automation_members"("projectId", "workspaceId");

-- CreateIndex
CREATE UNIQUE INDEX "tasks_id_projectId_key" ON "tasks"("id", "projectId");

-- CreateIndex
CREATE UNIQUE INDEX "email_integrations_automationId_workspaceId_key" ON "email_integrations"("automationId", "workspaceId");

-- CreateIndex
CREATE UNIQUE INDEX "email_integrations_id_workspaceId_key" ON "email_integrations"("id", "workspaceId");

-- CreateIndex
CREATE INDEX "gmail_monitor_rules_projectId_workspaceId_idx" ON "gmail_monitor_rules"("projectId", "workspaceId");

-- CreateIndex
CREATE UNIQUE INDEX "gmail_monitor_rules_id_integrationId_key" ON "gmail_monitor_rules"("id", "integrationId");

-- CreateIndex
CREATE INDEX "gmail_messages_matchedRuleId_matchedRuleIntegrationId_idx" ON "gmail_messages"("matchedRuleId", "matchedRuleIntegrationId");

-- CreateIndex
CREATE INDEX "gmail_messages_projectId_projectWorkspaceId_status_idx" ON "gmail_messages"("projectId", "projectWorkspaceId", "status");

-- CreateIndex
CREATE INDEX "gmail_messages_suggestedTaskId_suggestedTaskProjectId_idx" ON "gmail_messages"("suggestedTaskId", "suggestedTaskProjectId");

-- CreateIndex
CREATE INDEX "gmail_messages_taskId_taskProjectId_idx" ON "gmail_messages"("taskId", "taskProjectId");

-- CreateIndex
CREATE UNIQUE INDEX "gmail_messages_id_integrationId_key" ON "gmail_messages"("id", "integrationId");

-- AddForeignKey
ALTER TABLE "project_automation_members" ADD CONSTRAINT "project_automation_members_projectId_workspaceId_fkey" FOREIGN KEY ("projectId", "workspaceId") REFERENCES "projects"("id", "workspaceId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_automation_members" ADD CONSTRAINT "project_automation_members_automationId_workspaceId_fkey" FOREIGN KEY ("automationId", "workspaceId") REFERENCES "workspace_automations"("id", "workspaceId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_createdByAutomationId_fkey" FOREIGN KEY ("createdByAutomationId") REFERENCES "workspace_automations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_createdByAutomationProjectId_createdByAutomationId_fkey" FOREIGN KEY ("createdByAutomationProjectId", "createdByAutomationId") REFERENCES "project_automation_members"("projectId", "automationId") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_activities" ADD CONSTRAINT "project_activities_automationActorId_fkey" FOREIGN KEY ("automationActorId") REFERENCES "workspace_automations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_activities" ADD CONSTRAINT "project_activities_automationActorProjectId_automationActo_fkey" FOREIGN KEY ("automationActorProjectId", "automationActorId") REFERENCES "project_automation_members"("projectId", "automationId") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "email_integrations" ADD CONSTRAINT "email_integrations_automationId_workspaceId_fkey" FOREIGN KEY ("automationId", "workspaceId") REFERENCES "workspace_automations"("id", "workspaceId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "gmail_monitor_rules" ADD CONSTRAINT "gmail_monitor_rules_integrationId_workspaceId_fkey" FOREIGN KEY ("integrationId", "workspaceId") REFERENCES "email_integrations"("id", "workspaceId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "gmail_monitor_rules" ADD CONSTRAINT "gmail_monitor_rules_projectId_workspaceId_fkey" FOREIGN KEY ("projectId", "workspaceId") REFERENCES "projects"("id", "workspaceId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "gmail_messages" ADD CONSTRAINT "gmail_messages_integrationId_workspaceId_fkey" FOREIGN KEY ("integrationId", "workspaceId") REFERENCES "email_integrations"("id", "workspaceId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "gmail_messages" ADD CONSTRAINT "gmail_messages_matchedRuleId_matchedRuleIntegrationId_fkey" FOREIGN KEY ("matchedRuleId", "matchedRuleIntegrationId") REFERENCES "gmail_monitor_rules"("id", "integrationId") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "gmail_messages" ADD CONSTRAINT "gmail_messages_projectId_projectWorkspaceId_fkey" FOREIGN KEY ("projectId", "projectWorkspaceId") REFERENCES "projects"("id", "workspaceId") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "gmail_messages" ADD CONSTRAINT "gmail_messages_suggestedTaskId_suggestedTaskProjectId_fkey" FOREIGN KEY ("suggestedTaskId", "suggestedTaskProjectId") REFERENCES "tasks"("id", "projectId") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "gmail_messages" ADD CONSTRAINT "gmail_messages_taskId_taskProjectId_fkey" FOREIGN KEY ("taskId", "taskProjectId") REFERENCES "tasks"("id", "projectId") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "gmail_thread_task_links" ADD CONSTRAINT "gmail_thread_task_links_integrationId_workspaceId_fkey" FOREIGN KEY ("integrationId", "workspaceId") REFERENCES "email_integrations"("id", "workspaceId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "gmail_thread_task_links" ADD CONSTRAINT "gmail_thread_task_links_projectId_workspaceId_fkey" FOREIGN KEY ("projectId", "workspaceId") REFERENCES "projects"("id", "workspaceId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "gmail_thread_task_links" ADD CONSTRAINT "gmail_thread_task_links_taskId_projectId_fkey" FOREIGN KEY ("taskId", "projectId") REFERENCES "tasks"("id", "projectId") ON DELETE CASCADE ON UPDATE CASCADE;
