import ArrowDownwardIcon from "@mui/icons-material/ArrowDownward";
import HorizontalRuleIcon from "@mui/icons-material/HorizontalRule";
import PriorityHighIcon from "@mui/icons-material/PriorityHigh";
import type { TypeLocalTaskPriority } from "@/types";

export const TASK_PRIORITY_ICONS = {
  low: ArrowDownwardIcon,
  normal: HorizontalRuleIcon,
  high: PriorityHighIcon,
} satisfies Record<TypeLocalTaskPriority, typeof ArrowDownwardIcon>;
