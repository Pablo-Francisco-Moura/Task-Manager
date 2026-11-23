ALTER TABLE "tasks"
DROP CONSTRAINT "tasks_automation_creator_project_check",
ADD CONSTRAINT "tasks_automation_creator_project_check"
CHECK (
    ("createdByAutomationId" IS NULL AND "createdByAutomationProjectId" IS NULL)
    OR (
        "createdByAutomationId" IS NOT NULL
        AND "createdByAutomationProjectId" IS NOT NULL
        AND "createdByAutomationProjectId" = "projectId"
    )
);

ALTER TABLE "project_activities"
DROP CONSTRAINT "project_activities_automation_actor_project_check",
ADD CONSTRAINT "project_activities_automation_actor_project_check"
CHECK (
    ("automationActorId" IS NULL AND "automationActorProjectId" IS NULL)
    OR (
        "automationActorId" IS NOT NULL
        AND "automationActorProjectId" IS NOT NULL
        AND "automationActorProjectId" = "projectId"
    )
);

ALTER TABLE "gmail_messages"
DROP CONSTRAINT "gmail_messages_project_workspace_check",
ADD CONSTRAINT "gmail_messages_project_workspace_check"
CHECK (
    ("projectId" IS NULL AND "projectWorkspaceId" IS NULL)
    OR (
        "projectId" IS NOT NULL
        AND "projectWorkspaceId" IS NOT NULL
        AND "projectWorkspaceId" = "workspaceId"
    )
),
DROP CONSTRAINT "gmail_messages_matched_rule_integration_check",
ADD CONSTRAINT "gmail_messages_matched_rule_integration_check"
CHECK (
    ("matchedRuleId" IS NULL AND "matchedRuleIntegrationId" IS NULL)
    OR (
        "matchedRuleId" IS NOT NULL
        AND "matchedRuleIntegrationId" IS NOT NULL
        AND "matchedRuleIntegrationId" = "integrationId"
    )
),
DROP CONSTRAINT "gmail_messages_suggested_task_project_check",
ADD CONSTRAINT "gmail_messages_suggested_task_project_check"
CHECK (
    ("suggestedTaskId" IS NULL AND "suggestedTaskProjectId" IS NULL)
    OR (
        "suggestedTaskId" IS NOT NULL
        AND "suggestedTaskProjectId" IS NOT NULL
        AND "projectId" IS NOT NULL
        AND "suggestedTaskProjectId" = "projectId"
    )
),
DROP CONSTRAINT "gmail_messages_task_project_check",
ADD CONSTRAINT "gmail_messages_task_project_check"
CHECK (
    ("taskId" IS NULL AND "taskProjectId" IS NULL)
    OR (
        "taskId" IS NOT NULL
        AND "taskProjectId" IS NOT NULL
        AND "projectId" IS NOT NULL
        AND "taskProjectId" = "projectId"
    )
);
