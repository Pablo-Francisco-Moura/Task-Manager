import {
  Box,
  Stack,
  Button,
  Select,
  MenuItem,
  TextField,
  Typography,
  IconButton,
  InputAdornment,
  FormControl,
  ButtonGroup,
  ButtonBase,
  Tooltip,
} from "@mui/material";
import { ThemeSwitch } from "../ThemeSwitch";
import { useTranslation } from "react-i18next";
import { useEffect, useState } from "react";
import { MAX_NAME_LENGTH } from "@/constants";
import type { TypeAccountSessionState, TypeWorkspaceMembership } from "@/types";
import AddOutlinedIcon from "@mui/icons-material/AddOutlined";
import EditOutlinedIcon from "@mui/icons-material/EditOutlined";
import DeleteOutlineIcon from "@mui/icons-material/DeleteOutline";
import PaletteOutlinedIcon from "@mui/icons-material/PaletteOutlined";
import GroupAddOutlinedIcon from "@mui/icons-material/GroupAddOutlined";
import CheckOutlinedIcon from "@mui/icons-material/CheckOutlined";
import CloseIcon from "@mui/icons-material/Close";
import styles from "./ProfileMenu.module.css";

interface IWorkspaceSectionProps {
  accountSession: TypeAccountSessionState;
  isMenuOpen: boolean;
  accountWorkspaces: TypeWorkspaceMembership[];
  activeWorkspaceId: string | null;
  isLoadingWorkspaces: boolean;
  switchingWorkspaceId: string | null;
  onInviteMember: () => void;
  onSwitchWorkspace: (workspaceId: string) => void;
  onCreateWorkspace: () => void;
  onRenameWorkspace: (name: string) => Promise<boolean>;
  onDeleteWorkspace: (workspace: TypeWorkspaceMembership) => void;
}

export function ProfileWorkspaceSection({
  accountSession,
  isMenuOpen,
  accountWorkspaces,
  activeWorkspaceId,
  isLoadingWorkspaces,
  switchingWorkspaceId,
  onInviteMember,
  onSwitchWorkspace,
  onCreateWorkspace,
  onRenameWorkspace,
  onDeleteWorkspace,
}: IWorkspaceSectionProps) {
  const { t } = useTranslation();
  const [isEditingWorkspaceName, setIsEditingWorkspaceName] = useState(false);
  const [editedWorkspaceName, setEditedWorkspaceName] = useState("");
  const [isSavingWorkspaceName, setIsSavingWorkspaceName] = useState(false);
  const activeWorkspace = accountWorkspaces.find(
    (workspace) => workspace.id === activeWorkspaceId,
  );
  const currentWorkspaceName =
    activeWorkspace?.name || accountSession.workspaceName;

  useEffect(() => {
    if (!isMenuOpen) setIsEditingWorkspaceName(false);
  }, [isMenuOpen]);

  const startEditingWorkspaceName = () => {
    setEditedWorkspaceName(currentWorkspaceName);
    setIsEditingWorkspaceName(true);
  };

  const cancelEditingWorkspaceName = () => {
    setEditedWorkspaceName(currentWorkspaceName);
    setIsEditingWorkspaceName(false);
  };

  const saveEditedWorkspaceName = async () => {
    if (isSavingWorkspaceName) return;
    setIsSavingWorkspaceName(true);
    try {
      if (await onRenameWorkspace(editedWorkspaceName)) {
        setIsEditingWorkspaceName(false);
      }
    } finally {
      setIsSavingWorkspaceName(false);
    }
  };

  return (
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
            visibility: "visible",
          },
        "@media (hover: none)": {
          "& .workspace-action": {
            opacity: 1,
            pointerEvents: "auto",
          },
          "& .workspace-invite-action": {
            visibility: "visible",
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
        {isEditingWorkspaceName ? (
          <form
            className={styles.profileNameForm}
            style={{ flex: 1, minWidth: 0 }}
            onSubmit={(event) => {
              event.preventDefault();
              void saveEditedWorkspaceName();
            }}
            noValidate
          >
            <TextField
              autoFocus
              fullWidth
              variant="standard"
              disabled={isSavingWorkspaceName}
              value={editedWorkspaceName}
              onChange={(event) => setEditedWorkspaceName(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Escape") cancelEditingWorkspaceName();
              }}
              inputProps={{
                "aria-label": t("account.workspaceName"),
                maxLength: MAX_NAME_LENGTH,
              }}
              InputProps={{
                endAdornment: (
                  <InputAdornment position="end">
                    <span className={styles.profileNameActions}>
                      <Tooltip arrow title={t("common.save")}>
                        <span>
                          <IconButton
                            type="submit"
                            aria-label={t("common.save")}
                            disabled={
                              isSavingWorkspaceName ||
                              !editedWorkspaceName.trim() ||
                              editedWorkspaceName.trim() ===
                                currentWorkspaceName.trim()
                            }
                            size="small"
                            className={styles.profileNameSave}
                          >
                            <CheckOutlinedIcon fontSize="small" />
                          </IconButton>
                        </span>
                      </Tooltip>
                      <Tooltip arrow title={t("common.undo")}>
                        <IconButton
                          type="button"
                          aria-label={t("common.undo")}
                          onClick={cancelEditingWorkspaceName}
                          disabled={isSavingWorkspaceName}
                          size="small"
                          className={styles.profileNameUndo}
                        >
                          <CloseIcon fontSize="small" />
                        </IconButton>
                      </Tooltip>
                    </span>
                  </InputAdornment>
                ),
              }}
              className={styles.profileNameInput}
              sx={{
                "& .MuiInputBase-root": {
                  color: "var(--foreground)",
                  fontSize: "0.875rem",
                },
                "& .MuiInput-underline:before, & .MuiInput-underline:after": {
                  display: "none",
                },
              }}
            />
          </form>
        ) : accountWorkspaces.length > 1 ? (
          <FormControl size="small" fullWidth>
            <Select
              value={activeWorkspaceId ?? ""}
              aria-labelledby="active-workspace-label"
              onChange={(event) => onSwitchWorkspace(event.target.value)}
              disabled={isLoadingWorkspaces || switchingWorkspaceId !== null}
            >
              {accountWorkspaces.map((workspace) => (
                <MenuItem key={workspace.id} value={workspace.id}>
                  {workspace.name} · {t(`account.role.${workspace.role}`)}
                </MenuItem>
              ))}
            </Select>
          </FormControl>
        ) : (
          <Typography variant="body2" sx={{ flex: 1 }} noWrap>
            {accountSession.workspaceName}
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
            onClick={startEditingWorkspaceName}
            disabled={isEditingWorkspaceName}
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
          sx={{ display: "inline-flex", visibility: "hidden", mt: 1 }}
        >
          {t("notifications.manageInvites")}
        </Button>
      ) : null}
    </Box>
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
          <PaletteOutlinedIcon fontSize="small" />
          <Typography variant="button">{t("colors.customize")}</Typography>
        </Stack>
      </ButtonBase>
    </Box>
  );
}
