import {
  Box,
  Stack,
  Button,
  Select,
  MenuItem,
  Typography,
  IconButton,
  FormControl,
  ButtonGroup,
  ButtonBase,
  Tooltip,
} from "@mui/material";
import { ThemeSwitch } from "../ThemeSwitch";
import { useTranslation } from "react-i18next";
import type { TypeAccountSessionState, TypeWorkspaceMembership } from "@/types";
import AddOutlinedIcon from "@mui/icons-material/AddOutlined";
import EditOutlinedIcon from "@mui/icons-material/EditOutlined";
import DeleteOutlineIcon from "@mui/icons-material/DeleteOutline";
import PaletteOutlinedIcon from "@mui/icons-material/PaletteOutlined";
import WorkspacePremiumRoundedIcon from "@mui/icons-material/WorkspacePremiumRounded";
import PersonAddAltOutlinedIcon from "@mui/icons-material/PersonAddAltOutlined";
import GroupAddOutlinedIcon from "@mui/icons-material/GroupAddOutlined";

interface IWorkspaceSectionProps {
  accountSession: TypeAccountSessionState;
  accountWorkspaces: TypeWorkspaceMembership[];
  activeWorkspaceId: string | null;
  isLoadingWorkspaces: boolean;
  switchingWorkspaceId: string | null;
  onSwitchWorkspace: (workspaceId: string) => void;
  onCreateWorkspace: () => void;
  onRenameWorkspace: () => void;
  onDeleteWorkspace: (workspace: TypeWorkspaceMembership) => void;
  onInviteMember: () => void;
}


const WORKSPACE_NAME_SX = {
  minWidth: 0,
  overflow: "hidden",
  textOverflow: "ellipsis",
  whiteSpace: "nowrap",
} as const;

// Papel no workspace em um ícone só: medalha para quem é dono, pessoa convidada para membro.
// O nome do papel fica na dica e no rótulo acessível. Estilos inline porque as opções do
// seletor abrem num menu fora do painel do perfil.
function WorkspaceRoleIcon({ role, label }: { role: string; label: string }) {
  const Icon = role === "owner" ? WorkspacePremiumRoundedIcon : PersonAddAltOutlinedIcon;

  return (
    <Tooltip arrow title={label} placement="left">
      <Icon
        fontSize="small"
        role="img"
        aria-label={label}
        aria-hidden={false}
        sx={{
          flexShrink: 0,
          color: role === "owner" ? "var(--brand-text, var(--brand))" : "var(--muted)",
        }}
      />
    </Tooltip>
  );
}

export function ProfileWorkspaceSection({
  accountSession,
  accountWorkspaces,
  activeWorkspaceId,
  isLoadingWorkspaces,
  switchingWorkspaceId,
  onSwitchWorkspace,
  onCreateWorkspace,
  onRenameWorkspace,
  onDeleteWorkspace,
  onInviteMember,
}: IWorkspaceSectionProps) {
  const { t } = useTranslation();
  const activeWorkspace = accountWorkspaces.find(
    (workspace) => workspace.id === activeWorkspaceId,
  );

  return (
    <>
      <Box
        className="profile-workspace"
        sx={{
          "& .workspace-action": {
            opacity: 0,
            pointerEvents: "none",
            transition: "opacity 120ms ease",
          },
          "&:hover .workspace-action, &:focus-within .workspace-action": {
            opacity: 1,
            pointerEvents: "auto",
          },
          "&:hover .workspace-invite-action, &:focus-within .workspace-invite-action":
            {
              display: "inline-flex",
            },
          "@media (hover: none)": {
            "& .workspace-action": {
              opacity: 1,
              pointerEvents: "auto",
            },
            "& .workspace-invite-action": {
              display: "inline-flex",
            },
          },
        }}
      >
        <Typography
          id="active-workspace-label"
          variant="overline"
          color="text.secondary"
        >
          {t("account.workspaceLabel")}
        </Typography>
        <Stack direction="row" spacing={0.5} alignItems="center">
          {accountWorkspaces.length > 1 ? (
            <FormControl size="small" fullWidth>
              <Select
                value={activeWorkspaceId ?? ""}
                aria-labelledby="active-workspace-label"
                onChange={(event) => onSwitchWorkspace(event.target.value)}
                disabled={isLoadingWorkspaces || switchingWorkspaceId !== null}
              >
                {accountWorkspaces.map((workspace) => (
                  <MenuItem key={workspace.id} value={workspace.id}>
                    <Stack direction="row" spacing={1} alignItems="center" sx={{ minWidth: 0 }}>
                      <WorkspaceRoleIcon role={workspace.role} label={t(`account.role.${workspace.role}`)} />
                      <Box component="span" sx={WORKSPACE_NAME_SX}>{workspace.name}</Box>
                    </Stack>
                  </MenuItem>
                ))}
              </Select>
            </FormControl>
          ) : (
            <Typography
              variant="body1"
              noWrap
              sx={{
                flex: 1,
                minHeight: 40,
                display: "flex",
                alignItems: "center",
                px: "calc(0.5rem + 1px)",
                gap: 1,
              }}
            >
              {activeWorkspace?.role ? (
                <WorkspaceRoleIcon
                  role={activeWorkspace.role}
                  label={t(`account.role.${activeWorkspace.role}`)}
                />
              ) : null}
              <Box component="span" sx={WORKSPACE_NAME_SX}>{accountSession.workspaceName}</Box>
            </Typography>
          )}
          <IconButton
            className="workspace-action"
            size="small"
            aria-label={t("account.workspaceCreate")}
            title={t("account.workspaceCreate")}
            onClick={onCreateWorkspace}
          >
            <AddOutlinedIcon fontSize="small" />
          </IconButton>
          {activeWorkspace?.role === "owner" ? (
            <IconButton
              className="workspace-action"
              size="small"
              aria-label={t("account.workspaceRename")}
              title={t("account.workspaceRename")}
              onClick={onRenameWorkspace}
            >
              <EditOutlinedIcon fontSize="small" />
            </IconButton>
          ) : null}
          {accountWorkspaces.length > 1 && activeWorkspace?.role === "owner" ? (
            <IconButton
              className="workspace-action"
              size="small"
              color="error"
              aria-label={t("account.workspaceDelete")}
              title={t("account.workspaceDelete")}
              onClick={() => onDeleteWorkspace(activeWorkspace)}
            >
              <DeleteOutlineIcon fontSize="small" />
            </IconButton>
          ) : null}
        </Stack>
        {activeWorkspace?.role === "owner" ? (
          <Button
            className="workspace-action workspace-invite-action"
            size="small"
            startIcon={<GroupAddOutlinedIcon />}
            onClick={onInviteMember}
            sx={{ display: "none", mt: 1 }}
          >
            {t("notifications.manageInvites")}
          </Button>
        ) : null}
      </Box>
    </>
  );
}

interface IPreferencesSectionProps {
  language: "pt" | "en";
  onSelectLanguage: (language: "pt" | "en") => void;
  onOpenColorSettings: () => void;
}

export function ProfilePreferencesSection({
  language,
  onSelectLanguage,
  onOpenColorSettings,
}: IPreferencesSectionProps) {
  const { t } = useTranslation();

  return (
    <Box
      className="profile-preferences"
      sx={{ minWidth: 240, px: 2, py: 0.65 }}
    >
      <Typography variant="overline" color="text.secondary">
        {t("profile.preferences")}
      </Typography>
      <Stack
        className="profile-preference-row profile-language-row"
        direction="row"
        alignItems="center"
        justifyContent="space-between"
        spacing={1}
        onClick={() => onSelectLanguage(language === "pt" ? "en" : "pt")}
        sx={{ mt: 0.5 }}
      >
        <ButtonBase
          className="profile-preference-label"
          onClick={(event) => {
            event.stopPropagation();
            onSelectLanguage(language === "pt" ? "en" : "pt");
          }}
        >
          <Typography variant="body1">{t("app.language")}</Typography>
        </ButtonBase>
        <ButtonGroup
          size="small"
          aria-label={t("app.language")}
          onClick={(event) => event.stopPropagation()}
        >
          <Button
            aria-pressed={language === "pt"}
            onClick={() => onSelectLanguage("pt")}
            variant={language === "pt" ? "contained" : "outlined"}
          >
            PT
          </Button>
          <Button
            aria-pressed={language === "en"}
            onClick={() => onSelectLanguage("en")}
            variant={language === "en" ? "contained" : "outlined"}
          >
            EN
          </Button>
        </ButtonGroup>
      </Stack>
      <Box sx={{ mt: 1 }}>
        <ThemeSwitch label={t("theme.label")} />
      </Box>
      <ButtonBase
        className="profile-preference-row profile-color-row"
        onClick={onOpenColorSettings}
        sx={{ mt: 1 }}
      >
        <Typography variant="body1">{t("colors.label")}</Typography>
        <Stack direction="row" spacing={0.75} alignItems="center">
          {/* Mesmo degradê do título do app: ícone pintado pelo gradiente SVG, texto por background-clip. */}
          <svg width="0" height="0" aria-hidden="true" style={{ position: "absolute" }}>
            <linearGradient id="profile-customize-gradient" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0" style={{ stopColor: "var(--brand-text, var(--brand))" }} />
              {[0.25, 0.5, 0.75].map((step) => (
                <stop
                  key={step}
                  offset={step}
                  style={{
                    stopColor: `color-mix(in oklch, var(--brand-text, var(--brand)) ${100 - step * 100}%, var(--accent))`,
                  }}
                />
              ))}
              <stop offset="1" style={{ stopColor: "var(--accent)" }} />
            </linearGradient>
          </svg>
          <PaletteOutlinedIcon fontSize="small" sx={{ fill: "url(#profile-customize-gradient)" }} />
          <Typography variant="button" className="profile-customize-label">
            {t("colors.customize")}
          </Typography>
        </Stack>
      </ButtonBase>
    </Box>
  );
}
