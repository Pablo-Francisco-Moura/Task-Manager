import { TabButton } from "../TabButton";
import { useMainStore } from "@/store/mainStore";
import { useTranslation } from "react-i18next";
import { useProjectStore } from "@/store/projectStore";
import styles from "./TabBar.module.css";
import FolderOutlinedIcon from "@mui/icons-material/FolderOutlined";
import ChecklistOutlinedIcon from "@mui/icons-material/ChecklistOutlined";
import GroupsOutlinedIcon from "@mui/icons-material/GroupsOutlined";
import MailOutlineIcon from "@mui/icons-material/MailOutline";

export function TabBar() {
  const selectedTab = useMainStore((s) => s.selectedTab);
  const setSelectedTab = useMainStore((s) => s.setSelectedTab);
  const activeWorkspaceId = useProjectStore((state) => state.activeWorkspaceId);
  const workspaceRole = useProjectStore((state) => state.workspaceRole);

  const { t } = useTranslation();

  return (
    <nav
      aria-label={t("navigation.mainLabel")}
      className={`${styles.navigation} app-nav`}
    >
      <TabButton
        label={t("navigation.projects")}
        icon={<FolderOutlinedIcon />}
        onClick={() => setSelectedTab("project")}
        selected={
          selectedTab === "project" ||
          (selectedTab === "members" && !activeWorkspaceId)
        }
      />
      <TabButton
        label={t("navigation.tasks")}
        icon={<ChecklistOutlinedIcon />}
        onClick={() => setSelectedTab("task")}
        selected={selectedTab === "task"}
      />
      {activeWorkspaceId ? (
        <TabButton
          label={t("navigation.members")}
          icon={<GroupsOutlinedIcon />}
          onClick={() => setSelectedTab("members")}
          selected={selectedTab === "members"}
        />
      ) : null}
      {activeWorkspaceId && workspaceRole === "owner" ? (
        <TabButton
          label={t("navigation.gmail")}
          icon={<MailOutlineIcon />}
          onClick={() => setSelectedTab("gmail")}
          selected={selectedTab === "gmail"}
        />
      ) : null}
    </nav>
  );
}
