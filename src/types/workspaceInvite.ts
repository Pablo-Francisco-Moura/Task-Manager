export type TypeWorkspaceInviteStatus =
  | "pending"
  | "revoked"
  | "expired"
  | "accepted"
  | "declined";

export interface IProjectOption {
  id: number;
  name: string;
}

export interface ISentWorkspaceInvite {
  id: number;
  status: TypeWorkspaceInviteStatus;
  projects: IProjectOption[];
  createdAt: string;
  expiresAt: string;
  projectIds: number[];
  targetUser: {
    username: string | null;
    displayName: string;
  };
}

export interface IWorkspaceInviteFeedItem {
  id: number;
  status: TypeWorkspaceInviteStatus;
  readAt: string | null;
  projects: Array<{ id: number; name: string }>;
  createdAt: string;
  projectIds: number[];
  workspace: {
    id: string;
    name: string;
    kind: "personal" | "shared";
    createdAt: string;
  };
  createdBy: {
    id: string;
    username: string | null;
    displayName: string;
  };
}

export interface IWorkspaceInviteTarget {
  id: string;
  displayName: string;
  username: string;
  hasActiveInvite: boolean;
  activeInviteProjectIds: number[];
}

export interface ICreateWorkspaceInviteResponse {
  id: number;
  status: TypeWorkspaceInviteStatus;
  updatedExisting: boolean;
}

export interface IWorkspaceInvitesResponse {
  invites: ISentWorkspaceInvite[];
}

export interface IWorkspaceInviteFeedResponse {
  invites: IWorkspaceInviteFeedItem[];
}

export interface IWorkspaceInviteReadResponse {
  readAt: string;
}
