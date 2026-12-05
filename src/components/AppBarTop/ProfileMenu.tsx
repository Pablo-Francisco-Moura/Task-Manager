import {
  Box,
  Menu,
  MenuItem,
  TextField,
  InputAdornment,
  IconButton,
  Tooltip,
  Typography,
  ListItemIcon,
  ListItemText,
  ButtonBase,
} from "@mui/material";
import {
  ProfileWorkspaceSection,
  ProfilePreferencesSection,
} from "./ProfileMenuSections";
import { useTranslation } from "react-i18next";
import { useEffect, useState } from "react";
import { MAX_NAME_LENGTH } from "@/constants";
import type {
  TypeAccountDialogMode,
  TypeGuestProfileState,
  TypeAccountSessionState,
  TypeWorkspaceMembership,
} from "@/types";
import EditOutlinedIcon from "@mui/icons-material/EditOutlined";
import LogoutOutlinedIcon from "@mui/icons-material/LogoutOutlined";
import CheckOutlinedIcon from "@mui/icons-material/CheckOutlined";
import CloseIcon from "@mui/icons-material/Close";
import styles from "./ProfileMenu.module.css";

interface IProps {
  anchor: HTMLElement | null;
  language: "pt" | "en";
  guestProfile: TypeGuestProfileState;
  isSigningOut: boolean;
  workspaceError: string | null;
  accountSession: TypeAccountSessionState | null;
  accountWorkspaces: TypeWorkspaceMembership[];
  activeWorkspaceId: string | null;
  isLoadingWorkspaces: boolean;
  switchingWorkspaceId: string | null;
  onClose: () => void;
  onSignOut: () => void;
  onSaveProfileName: (name: string) => Promise<boolean>;
  onInviteMember: () => void;
  onSelectLanguage: (language: "pt" | "en") => void;
  onSwitchWorkspace: (workspaceId: string) => void;
  onCreateWorkspace: () => void;
  onRenameWorkspace: (name: string) => Promise<boolean>;
  onDeleteWorkspace: (workspace: TypeWorkspaceMembership) => void;
  onOpenAccountDialog: (mode: TypeAccountDialogMode) => void;
  onOpenColorSettings: () => void;
}

export function ProfileMenu({
  anchor,
  language,
  isSigningOut,
  guestProfile,
  workspaceError,
  accountSession,
  accountWorkspaces,
  activeWorkspaceId,
  isLoadingWorkspaces,
  switchingWorkspaceId,
  onClose,
  onSignOut,
  onSaveProfileName,
  onInviteMember,
  onSelectLanguage,
  onSwitchWorkspace,
  onCreateWorkspace,
  onRenameWorkspace,
  onDeleteWorkspace,
  onOpenAccountDialog,
  onOpenColorSettings,
}: IProps) {
  const { t } = useTranslation();
  const [isEditingProfileName, setIsEditingProfileName] = useState(false);
  const [editedProfileName, setEditedProfileName] = useState("");
  const [isSavingProfileName, setIsSavingProfileName] = useState(false);
  const currentProfileName =
    accountSession?.displayName || guestProfile.displayName || "";
  const visibleProfileName = currentProfileName || t("profile.unnamed");

  useEffect(() => {
    if (!anchor) setIsEditingProfileName(false);
  }, [anchor]);

  const startEditingProfileName = () => {
    setEditedProfileName(currentProfileName);
    setIsEditingProfileName(true);
  };

  const cancelEditingProfileName = () => {
    setEditedProfileName(currentProfileName);
    setIsEditingProfileName(false);
  };

  const saveEditedProfileName = async () => {
    if (isSavingProfileName) return;
    setIsSavingProfileName(true);
    try {
      if (await onSaveProfileName(editedProfileName)) {
        setIsEditingProfileName(false);
      }
    } finally {
      setIsSavingProfileName(false);
    }
  };

  return (
    <Menu
      anchorEl={anchor}
      open={Boolean(anchor)}
      onClose={onClose}
      anchorOrigin={{ vertical: "bottom", horizontal: "right" }}
      transformOrigin={{ vertical: "top", horizontal: "right" }}
      slotProps={{
        paper: { className: styles.menuPaper },
        list: { className: styles.menuList },
      }}
    >
      <Box className={styles.profileHeader}>
        <Typography variant="overline" color="text.secondary">
          {accountSession ? t("profile.account") : t("profile.guest")}
        </Typography>
        {isEditingProfileName ? (
          <form
            className={styles.profileNameForm}
            onSubmit={(event) => {
              event.preventDefault();
              void saveEditedProfileName();
            }}
            noValidate
          >
            <TextField
              autoFocus
              fullWidth
              variant="standard"
              disabled={isSavingProfileName}
              value={editedProfileName}
              onChange={(event) => setEditedProfileName(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Escape") cancelEditingProfileName();
              }}
              inputProps={{
                "aria-label": t("account.displayName"),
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
                              isSavingProfileName ||
                              !editedProfileName.trim() ||
                              editedProfileName.trim() ===
                                currentProfileName.trim()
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
                          onClick={cancelEditingProfileName}
                          disabled={isSavingProfileName}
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
                  fontSize: "0.95rem",
                },
                "& .MuiInput-underline:before, & .MuiInput-underline:after": {
                  display: "none",
                },
              }}
            />
          </form>
        ) : (
          <ButtonBase
            className={styles.profileNameAction}
            aria-label={t("profile.editName")}
            title={t("profile.editName")}
            onClick={startEditingProfileName}
          >
            <Typography variant="body1" sx={{ flex: 1 }} noWrap>
              {visibleProfileName}
            </Typography>
            <Box className={styles.profileNameEdit}>
              <EditOutlinedIcon fontSize="small" />
            </Box>
          </ButtonBase>
        )}
      </Box>
      {accountSession ? (
        <ProfileWorkspaceSection
          accountSession={accountSession}
          isMenuOpen={Boolean(anchor)}
          accountWorkspaces={accountWorkspaces}
          activeWorkspaceId={activeWorkspaceId}
          isLoadingWorkspaces={isLoadingWorkspaces}
          switchingWorkspaceId={switchingWorkspaceId}
          onSwitchWorkspace={onSwitchWorkspace}
          onCreateWorkspace={onCreateWorkspace}
          onRenameWorkspace={onRenameWorkspace}
          onDeleteWorkspace={onDeleteWorkspace}
          onInviteMember={onInviteMember}
        />
      ) : null}
      {workspaceError ? (
        <Box sx={{ maxWidth: 280, px: 2, py: 1 }}>
          <Typography variant="caption" color="error.main">
            {workspaceError}
          </Typography>
        </Box>
      ) : null}
      <ProfilePreferencesSection
        language={language}
        onSelectLanguage={onSelectLanguage}
        onOpenColorSettings={() => {
          onClose();
          onOpenColorSettings();
        }}
      />
      {accountSession ? (
        <MenuItem
          className={styles.menuItem}
          onClick={onSignOut}
          disabled={isSigningOut}
        >
          <ListItemIcon>
            <LogoutOutlinedIcon fontSize="small" />
          </ListItemIcon>
          <ListItemText>
            {isSigningOut ? t("common.saving") : t("account.signOut")}
          </ListItemText>
        </MenuItem>
      ) : null}
      {!accountSession ? (
        <Box className={styles.accountActions}>
          <MenuItem
            className={styles.menuItem}
            onClick={() => onOpenAccountDialog("signIn")}
          >
            {t("account.signIn.button")}
          </MenuItem>
          <MenuItem
            className={styles.menuItem}
            onClick={() => onOpenAccountDialog("signUp")}
          >
            {t("account.create.button")}
          </MenuItem>
        </Box>
      ) : null}
    </Menu>
  );
}
