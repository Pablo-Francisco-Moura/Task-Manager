import type { TypeMemberProject } from "./workspaceMembers";

export type TypeGmailIntegrationStatus =
  | "pending_setup"
  | "active"
  | "paused"
  | "reauthorization_required"
  | "reconciliation_required"
  | "error"
  | "disconnected";

export type TypeGmailCategoryPreset = {
  id: string;
  translationKey: string;
  defaultKeywords: readonly string[];
};

export type TypeGmailIntegration = {
  id: number;
  emailAddress: string;
  status: TypeGmailIntegrationStatus;
  includeSpam: boolean;
  lastSyncStartedAt: string | null;
  lastSyncSucceededAt: string | null;
  lastErrorCode: string | null;
  disconnectedAt: string | null;
  updatedAt: string;
};

export type TypeGmailRule = {
  id: number;
  integrationId: number;
  projectId: number;
  workspaceId: string;
  categoryName: string;
  keywords: string[];
  senderAddresses: string[];
  senderDomains: string[];
  enabled: boolean;
  includeInbox: boolean;
  includeSpam: boolean;
  createdAt: string;
  updatedAt: string;
  project: { id: number; name: string };
};

export type TypeGmailMessage = {
  id: number;
  integrationId: number;
  workspaceId: string;
  gmailMessageId: string;
  gmailThreadId: string;
  internalDate: string | null;
  fromEmail: string | null;
  subject: string | null;
  labelIds: string[];
  status: string;
  projectId: number | null;
  projectWorkspaceId: string | null;
  discoveredAt: string;
  project: { id: number; name: string } | null;
  matchedRule: { id: number; categoryName: string } | null;
  task: { id: number; name: string } | null;
  suggestedTask: { id: number; name: string } | null;
};

export type TypeGmailStatusResponse = {
  automationId: string | null;
  integration: TypeGmailIntegration | null;
  configuration: { configured: boolean };
};

export type TypeGmailRulesResponse = { rules: TypeGmailRule[] };

export type TypeGmailMessagesResponse = { messages: TypeGmailMessage[] };

export type TypeGmailProjectsResponse = {
  projects: TypeMemberProject[];
};

export type TypeGmailOAuthStartResponse = { authorizationUrl: string };

export type TypeGmailRuleCreationResponse = { rule: { id: number } };

export type TypeGoogleOAuthTokenResponse = {
  access_token?: string;
  refresh_token?: string;
};

export type TypeGoogleOAuthProfileResponse = { email?: string };

export type TypeGmailProfileResponse = { historyId?: string };

export type TypeGmailHistoryResponse = {
  history?: Array<{
    messagesAdded?: Array<{ message?: { id?: string } }>;
  }>;
  nextPageToken?: string;
};

export type TypeGmailMessageListResponse = {
  messages?: Array<{ id?: string }>;
  nextPageToken?: string;
};

export type TypeGmailMetadataMessage = {
  id?: string;
  threadId?: string;
  internalDate?: string;
  labelIds?: string[];
  payload?: { headers?: Array<{ name?: string; value?: string }> };
};
