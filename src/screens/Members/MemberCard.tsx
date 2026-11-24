import {
  Box,
  Chip,
  Stack,
  Tooltip,
  IconButton,
  Typography,
} from "@mui/material";
import { useTranslation } from "react-i18next";
import { getWorkspaceMemberColor } from "@/utils/workspaceMemberColors";
import type {
  TypeWorkspaceMember,
  TypeWorkspaceAutomationMember,
} from "@/types";
import EditOutlinedIcon from "@mui/icons-material/EditOutlined";
import GroupOutlinedIcon from "@mui/icons-material/GroupOutlined";
import DeleteOutlineIcon from "@mui/icons-material/DeleteOutline";
import AlternateEmailIcon from "@mui/icons-material/AlternateEmail";
import PaletteOutlinedIcon from "@mui/icons-material/PaletteOutlined";
import SmartToyOutlinedIcon from "@mui/icons-material/SmartToyOutlined";
import FolderOpenOutlinedIcon from "@mui/icons-material/FolderOpenOutlined";
import LinkOutlinedIcon from "@mui/icons-material/LinkOutlined";
import LinkOffOutlinedIcon from "@mui/icons-material/LinkOffOutlined";

interface IProps {
  member: TypeWorkspaceMember | TypeWorkspaceAutomationMember;
  canManage: boolean;
  onRemove: (member: TypeWorkspaceMember) => void;
  onEditColor: (member: TypeWorkspaceMember) => void;
  onManageProjects: (
    member: TypeWorkspaceMember | TypeWorkspaceAutomationMember,
  ) => void;
  onConnectGmail?: (member: TypeWorkspaceAutomationMember) => void;
  onDisconnectGmail?: (member: TypeWorkspaceAutomationMember) => void;
}

export function MemberCard({
  member,
  canManage,
  onRemove,
  onEditColor,
  onManageProjects,
  onConnectGmail,
  onDisconnectGmail,
}: IProps) {
  const { t, i18n } = useTranslation();

  return (
    <Box
      component="article"
      sx={{
        border: 1,
        borderColor: "divider",
        borderRadius: 1,
        backgroundColor: "background.paper",
        p: { xs: 1.5, sm: 2 },
      }}
    >
      <Stack
        direction={{ xs: "column", sm: "row" }}
        spacing={2}
        alignItems={{ xs: "stretch", sm: "flex-start" }}
      >
        <Box sx={{ flex: 1, minWidth: 0 }}>
          <Stack direction="row" spacing={1} alignItems="center">
            {member.kind === "automation" ? (
              <SmartToyOutlinedIcon fontSize="small" color="action" />
            ) : (
              <GroupOutlinedIcon fontSize="small" color="action" />
            )}
            {member.kind === "user" ? (
              <Box
                component="span"
                role="img"
                aria-label={t("members.chatColor", {
                  color:
                    member.colorIndex === 0
                      ? t("members.ownerChatColor")
                      : member.colorIndex,
                })}
                title={t("members.chatColor", {
                  color:
                    member.colorIndex === 0
                      ? t("members.ownerChatColor")
                      : member.colorIndex,
                })}
                sx={{
                  width: 12,
                  height: 12,
                  flex: "0 0 auto",
                  borderRadius: "50%",
                  bgcolor: getWorkspaceMemberColor(member.colorIndex),
                }}
              />
            ) : null}
            <Typography variant="subtitle2" fontWeight={700}>
              {member.displayName}
            </Typography>
            {member.isCurrentUser ? (
              <Chip
                size="small"
                color="primary"
                variant="outlined"
                label={t("members.you")}
              />
            ) : null}
            <Chip
              size="small"
              variant="outlined"
              label={
                member.kind === "automation"
                  ? t("members.automation")
                  : t(`account.role.${member.role}`)
              }
            />
          </Stack>
          <Stack
            sx={{ mt: 0.5 }}
            spacing={0.5}
            direction="row"
            alignItems="center"
          >
            {member.kind === "user" ? (
              <AlternateEmailIcon fontSize="small" color="action" />
            ) : null}
            <Typography variant="caption" color="text.secondary">
              {member.kind === "user" && member.username
                ? `@${member.username} · `
                : ""}
              {t(
                member.kind === "automation"
                  ? "members.created"
                  : "members.joined",
                {
                  date: new Intl.DateTimeFormat(i18n.language, {
                    dateStyle: "medium",
                  }).format(
                    new Date(
                      member.kind === "automation"
                        ? member.createdAt
                        : member.joinedAt,
                    ),
                  ),
                },
              )}
            </Typography>
          </Stack>
          {member.kind === "automation" ? (
            <Typography variant="caption" color="text.secondary" sx={{ mt: 0.5 }}>
              {member.gmailIntegration?.emailAddress
                ? `${member.gmailIntegration.emailAddress} · ${member.gmailIntegration.status}`
                : t("members.gmailNotConnected")}
            </Typography>
          ) : null}
          <Stack
            sx={{ mt: 1 }}
            spacing={0.75}
            flexWrap="wrap"
            direction="row"
            useFlexGap
            alignItems="center"
          >
            <FolderOpenOutlinedIcon fontSize="small" color="action" />
            {member.role === "owner" ? (
              <Typography variant="caption" color="text.secondary">
                {t("members.allProjects")}
              </Typography>
            ) : member.projects.length ? (
              member.projects.map((project) => (
                <Chip key={project.id} size="small" label={project.name} />
              ))
            ) : (
              <Typography variant="caption" color="text.secondary">
                {t("members.noProjects")}
              </Typography>
            )}
          </Stack>
        </Box>
        {canManage &&
        (member.kind === "automation" ||
          (member.kind === "user" && member.role === "member")) ? (
          <Stack direction="row" spacing={0.5} justifyContent="flex-end">
            {member.kind === "automation" && onConnectGmail ? (
              <Tooltip title={t("members.connectGmail")}>
                <IconButton
                  aria-label={`${t("members.connectGmail")}: ${member.displayName}`}
                  onClick={() => onConnectGmail(member)}
                >
                  <LinkOutlinedIcon />
                </IconButton>
              </Tooltip>
            ) : null}
            {member.kind === "automation" &&
            member.gmailIntegration &&
            onDisconnectGmail ? (
              <Tooltip title={t("members.disconnectGmail")}>
                <IconButton
                  color="error"
                  aria-label={`${t("members.disconnectGmail")}: ${member.displayName}`}
                  onClick={() => onDisconnectGmail(member)}
                >
                  <LinkOffOutlinedIcon />
                </IconButton>
              </Tooltip>
            ) : null}
            {member.kind === "user" ? (
              <Tooltip title={t("members.editChatColor")}>
                <IconButton
                  aria-label={`${t("members.editChatColor")}: ${member.displayName}`}
                  onClick={() => onEditColor(member)}
                >
                  <PaletteOutlinedIcon />
                </IconButton>
              </Tooltip>
            ) : null}
            <Tooltip title={t("members.manageProjects")}>
              <IconButton
                aria-label={`${t("members.manageProjects")}: ${member.displayName}`}
                onClick={() => onManageProjects(member)}
              >
                <EditOutlinedIcon />
              </IconButton>
            </Tooltip>
            {member.kind === "user" ? (
              <Tooltip title={t("members.remove")}>
                <IconButton
                  color="error"
                  aria-label={`${t("members.remove")}: ${member.displayName}`}
                  onClick={() => onRemove(member)}
                >
                  <DeleteOutlineIcon />
                </IconButton>
              </Tooltip>
            ) : null}
          </Stack>
        ) : null}
      </Stack>
    </Box>
  );
}
