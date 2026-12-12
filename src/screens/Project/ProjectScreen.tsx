"use client";

import { Dialog } from "@mui/material";
import { useState } from "react";
import { Projects } from "@/components/Projects/Projects";
import { ProjectForm } from "@/components/ProjectForm/ProjectForm";
import { useProjects } from "@/hooks";
import { useTranslation } from "react-i18next";
import { useProjectStore } from "@/store/projectStore";
import styles from "./ProjectScreen.module.css";
import AddIcon from "@mui/icons-material/Add";
import { SearchField } from "@/components/SearchField";

export function ProjectScreen() {
  const [openAddProject, toggleOpenAddProject] = useState(false);
  const [search, setSearch] = useState("");

  const { t } = useTranslation();
  const { projects } = useProjects();
  const activeWorkspaceId = useProjectStore((state) => state.activeWorkspaceId);
  const workspaceRole = useProjectStore((state) => state.workspaceRole);
  const canManageProjects =
    activeWorkspaceId === null || workspaceRole === "owner";

  return (
    <section className={`${styles.projectScreen} screen-content`}>
      <div className="screen-heading project-toolbar">
        {projects && projects.length > 0 && (
          <SearchField
            className="project-search"
            label={t("project.search")}
            value={search}
            onChange={setSearch}
            sx={{ flex: "0 1 20rem", width: "100%" }}
          />
        )}
        {projects && (
          <p className="project-count" aria-live="polite">
            <span className="project-count-value">{projects.length}</span>
            {t(
              projects.length === 1
                ? "project.count.singular"
                : "project.count.plural",
            )}
          </p>
        )}
        {canManageProjects ? (
          <button
            type="button"
            className="primary-action"
            onClick={() => toggleOpenAddProject(!openAddProject)}
            aria-expanded={openAddProject}
          >
            <AddIcon fontSize="small" />
            <span>{t("project.addShort")}</span>
          </button>
        ) : null}
      </div>
      <Dialog open={openAddProject} onClose={() => toggleOpenAddProject(false)}>
        <ProjectForm toggleOpenAddProject={toggleOpenAddProject} />
      </Dialog>

      <Projects
        openAddProject={openAddProject}
        toggleOpenAddProject={toggleOpenAddProject}
        canManageProjects={canManageProjects}
        search={search}
      />
    </section>
  );
}
