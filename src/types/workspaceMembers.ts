export type TypeMemberProject = { id: number; name: string };

export type TypeWorkspaceMemberColorIndex =
  | 0
  | 1
  | 2
  | 3
  | 4
  | 5
  | 6
  | 7
  | 8
  | 9;

export type TypeWorkspaceMemberIdentity = {
  userId: string;
  role: "owner" | "member";
  joinedAt: Date | string;
  colorIndex?: number | null;
};

export type TypeWorkspaceMember = {
  kind: "user";
  role: "owner" | "member";
  userId: string;
  username: string | null;
  joinedAt: string;
  projects: TypeMemberProject[];
  colorIndex: TypeWorkspaceMemberColorIndex;
  displayName: string;
  isCurrentUser: boolean;
};

export type TypeWorkspaceAutomationMember = {
  kind: "automation";
  role: "automation";
  projects: TypeMemberProject[];
  createdAt: string;
  colorIndex: 0;
  displayName: string;
  automationId: string;
  isCurrentUser: false;
  gmailIntegration: {
    id: number;
    emailAddress: string;
    status:
      | "pending_setup"
      | "active"
      | "paused"
      | "reauthorization_required"
      | "reconciliation_required"
      | "error"
      | "disconnected";
    disconnectedAt: string | null;
  } | null;
};

export type TypeWorkspaceRosterMember =
  | TypeWorkspaceMember
  | TypeWorkspaceAutomationMember;

export type TypeWorkspaceRoster = {
  members: TypeWorkspaceRosterMember[];
  projects: TypeMemberProject[];
};
