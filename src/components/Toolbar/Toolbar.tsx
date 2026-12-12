import { useQuery } from "@tanstack/react-query";
import { useTasks } from "@/hooks/useTasks";
import { useEffect } from "react";
import { QUERY_KEYS } from "@/constants/queryKeys";
import { useProjects } from "@/hooks/useProjects";
import { useTranslation } from "react-i18next";
import { useProjectStore } from "@/store/projectStore";
import { getProjectActivityUnreadCount } from "@/lib/accountWorkspaceApi";
import { TaskFilters } from "@/components/Tasks/TaskFilters";
import Select, { SelectChangeEvent } from "@mui/material/Select";
import type {
  TypeLocalProject,
  TypeLocalTaskStatus,
  TypeLocalTaskPriority,
} from "@/types/localData";
import Badge from "@mui/material/Badge";
import AddIcon from "@mui/icons-material/Add";
import IconButton from "@mui/material/IconButton";
import MenuItem from "@mui/material/MenuItem";
import InputLabel from "@mui/material/InputLabel";
import FormControl from "@mui/material/FormControl";
import ChatOutlinedIcon from "@mui/icons-material/ChatOutlined";
import Tooltip from "@mui/material/Tooltip";

interface IProps {
  openAddTask: boolean;
  search: string;
  statusFilter: TypeLocalTaskStatus | "all";
  priorityFilter: TypeLocalTaskPriority | "all";
  onOpenChat: () => void;
  onToggleAddTask: () => void;
  onSearchChange: (value: string) => void;
  onStatusFilterChange: (value: TypeLocalTaskStatus | "all") => void;
  onPriorityFilterChange: (value: TypeLocalTaskPriority | "all") => void;
}

export function Toolbar({
  openAddTask,
  search,
  statusFilter,
  priorityFilter,
  onOpenChat,
  onToggleAddTask,
  onSearchChange,
  onStatusFilterChange,
  onPriorityFilterChange,
}: IProps) {
  const selectedProject = useProjectStore((s) => s.selectedProject);
  const selectedProjectId = useProjectStore((s) => s.selectedProjectId);
  const preferencesLoaded = useProjectStore((s) => s.preferencesLoaded);
  const setSelectedProject = useProjectStore((s) => s.setSelectedProject);
  const workspaceRole = useProjectStore((state) => state.workspaceRole);

  const { t } = useTranslation();
  const { projects, isLoading } = useProjects();
  const { tasks } = useTasks(selectedProject?.id);
  const { data: unreadCount = 0, isError: isUnreadCountError } = useQuery({
    queryKey: [QUERY_KEYS.ACTIVITY_UNREAD, selectedProject?.id],
    queryFn: () => {
      if (!selectedProject) {
        throw new Error("A project must be selected to count unread activity");
      }
      return getProjectActivityUnreadCount(selectedProject.id);
    },
    enabled: workspaceRole !== null && selectedProject !== null,
    refetchInterval: 10_000,
    refetchOnWindowFocus: true,
  });

  useEffect(() => {
    if (!preferencesLoaded) return;

    if (projects && projects.length > 0) {
      const projectToSelect =
        projects.find(
          (project: TypeLocalProject) => project.id === selectedProjectId,
        ) ??
        projects.find(
          (project: TypeLocalProject) => project.id === selectedProject?.id,
        ) ??
        projects[0];
      if (
        selectedProject?.id !== projectToSelect.id ||
        selectedProjectId !== projectToSelect.id
      ) {
        setSelectedProject(projectToSelect);
      }
    } else if (projects && projects.length === 0) {
      setSelectedProject(null);
    }
  }, [
    projects,
    preferencesLoaded,
    selectedProject,
    selectedProjectId,
    setSelectedProject,
  ]);

  const handleChange = (event: SelectChangeEvent) => {
    const id = Number(event.target.value);
    const project =
      projects?.find((item: TypeLocalProject) => item.id === id) || null;
    setSelectedProject(project);
  };

  return (
    <div className="task-project-toolbar">
      <FormControl className="task-project-select" sx={{ minWidth: 0 }}>
        <InputLabel
          id="task-project-select-label"
          shrink
          sx={{
            color: "var(--muted)",
            "&.Mui-focused": { color: "var(--accent)" },
          }}
        >
          {t("project.label")}
        </InputLabel>
        <Select
          labelId="task-project-select-label"
          label={t("project.label")}
          value={selectedProject?.id?.toString() ?? ""}
          onChange={handleChange}
          renderValue={() =>
            selectedProject ? (
              <Tooltip
                title={
                  selectedProject.name
                }
                slotProps={{
                  tooltip: {
                    sx: {
                      maxWidth: "min(32rem, calc(100vw - 32px))",
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                      whiteSpace: "nowrap",
                    },
                  },
                }}
              >
                <span className="task-project-name">
                  {selectedProject.name}
                </span>
              </Tooltip>
            ) : (
              t("project.select")
            )
          }
          disabled={!projects || projects.length === 0 || isLoading}
          displayEmpty
          MenuProps={{
            PaperProps: {
              sx: {
                backgroundColor: "var(--background)",
                maxWidth: "min(24vw, 20rem)",
                color: "var(--foreground)",
                "@media (max-width: 640px)": {
                  maxWidth: "calc(100vw - 32px)",
                },
                "& .MuiMenuItem-root": {
                  minWidth: 0,
                  maxWidth: "100%",
                  backgroundColor: "var(--surface)",
                  "& .task-project-menu-name": {
                    boxSizing: "border-box",
                    display: "block",
                    width: "100%",
                    minWidth: 0,
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                    whiteSpace: "nowrap",
                  },
                },
                "& .MuiMenuItem-root:hover": {
                  backgroundColor: "var(--brand-soft)",
                },
              },
            },
          }}
          sx={{
            color: "var(--foreground)",
            ".MuiOutlinedInput-notchedOutline": {
              borderColor: "var(--line)",
            },
            "&:not(.Mui-disabled):hover .MuiOutlinedInput-notchedOutline": {
              borderColor: "var(--accent)",
            },
            "&.Mui-disabled .MuiOutlinedInput-notchedOutline": {
              borderColor: "var(--line)",
            },
            "& .MuiSvgIcon-root": {
              color: "var(--foreground)",
            },
            "&.Mui-focused .MuiOutlinedInput-notchedOutline": {
              borderColor: "var(--accent)",
              borderWidth: 2,
            },
          }}
        >
          <MenuItem value="" disabled>
            {isLoading
              ? t("project.loading")
              : projects?.length === 0
                ? t("project.noneAvailable")
                : t("project.select")}
          </MenuItem>
          {projects &&
            projects.map((project: TypeLocalProject) => (
              <MenuItem key={project.id} value={project.id.toString()}>
                <Tooltip
                  title={
                    project.name
                  }
                  slotProps={{
                    tooltip: {
                      sx: {
                        maxWidth: "min(32rem, calc(100vw - 32px))",
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                        whiteSpace: "nowrap",
                      },
                    },
                  }}
                >
                  <span className="task-project-name task-project-menu-name">
                    {project.name}
                  </span>
                </Tooltip>
              </MenuItem>
            ))}
        </Select>
      </FormControl>
      <div className="screen-heading task-summary-heading">
        {tasks && (
          <p className="task-count" aria-live="polite">
            <span className="task-count-value">{tasks.length}</span>
            {t(
              tasks.length === 1 ? "task.count.singular" : "task.count.plural",
            )}
          </p>
        )}
        <div className="flex flex-nowrap items-center gap-2">
          {tasks && tasks.length > 0 ? (
            <TaskFilters
              search={search}
              statusFilter={statusFilter}
              priorityFilter={priorityFilter}
              onSearchChange={onSearchChange}
              onStatusFilterChange={onStatusFilterChange}
              onPriorityFilterChange={onPriorityFilterChange}
            />
          ) : null}
          {workspaceRole !== null ? (
            <Tooltip
              title={
                isUnreadCountError
                  ? t("activity.unreadLoadError")
                  : t("activity.title")
              }
            >
              <IconButton
                className="task-toolbar-action task-chat-action"
                aria-label={
                  isUnreadCountError
                    ? t("activity.unreadLoadError")
                    : unreadCount > 0
                      ? t("activity.unreadCount", { count: unreadCount })
                      : t("activity.title")
                }
                onClick={onOpenChat}
                disabled={!selectedProject || isLoading}
              >
                <Badge badgeContent={unreadCount} color="error" max={99}>
                  <ChatOutlinedIcon />
                </Badge>
              </IconButton>
            </Tooltip>
          ) : null}
          {tasks && tasks.length > 0 ? (
            <button
              type="button"
              className="primary-action task-toolbar-action"
              onClick={onToggleAddTask}
              aria-expanded={openAddTask}
              disabled={!selectedProject || isLoading}
            >
              <AddIcon fontSize="small" />
              <span>{t("task.create.short")}</span>
            </button>
          ) : null}
        </div>
      </div>
    </div>
  );
}
