import { useTranslation } from "react-i18next";
import AddIcon from "@mui/icons-material/Add";

interface IProps {
  hasTasks: boolean;
  onAddTask: () => void;
}

export function TaskEmptyState({ hasTasks, onAddTask }: IProps) {
  const { t } = useTranslation();

  return hasTasks ? (
    <div className="empty-state">
      <h3>{t("task.noMatches")}</h3>
    </div>
  ) : (
    <div className="empty-state task-empty-state">
      <button type="button" className="primary-action" onClick={onAddTask}>
        <AddIcon fontSize="small" />
        <span>{t("task.create.short")}</span>
      </button>
      <h3>{t("task.empty")}</h3>
    </div>
  );
}
