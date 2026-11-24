import type {
  IColorSettings,
  TypeTheme,
  IThemeColors,
} from "@/types";

export const REQUIRED_TEXT_CONTRAST = 4.5;
export const REQUIRED_UI_CONTRAST = 3;

export const COLOR_CONTRAST_SEARCH_STEPS = 1000;
export const COLOR_BRAND_SOFT_MIX_MAX = 0.12;
export const COLOR_BRAND_SOFT_MIX_STEP = 0.002;
export const COLOR_ACCENT_HOVER_STEPS = 160;
export const COLOR_ACCENT_HOVER_SCALE = 1000;
export const WORKSPACE_MEMBER_BASE_COLORS = [
  "#b42318",
  "#b54708",
  "#7a5a00",
  "#3f6212",
  "#027a7a",
  "#175cd3",
  "#6941c6",
  "#a11574",
  "#475467",
] as const;
export const WORKSPACE_MEMBER_COLOR_COUNT = 10;

export const WORKSPACE_MEMBER_COLOR_INDICES = [
  1, 2, 3, 4, 5, 6, 7, 8, 9,
] as const;

export const DEFAULT_COLOR_SETTINGS: IColorSettings = {
  brand: "#2d8f6b",
  accent: "#2d43b4",
};

export const BASE_THEME_COLORS: Record<
  TypeTheme,
  Pick<
    IThemeColors,
    "background" | "surface" | "foreground" | "muted" | "line" | "danger"
  >
> = {
  light: {
    background: "#ffffff",
    surface: "#f4f6f3",
    foreground: "#202925",
    muted: "#626d66",
    line: "#dce3dd",
    danger: "#b53d35",
  },
  dark: {
    background: "#121815",
    surface: "#27332d",
    foreground: "#edf2ee",
    muted: "#a6b2aa",
    line: "#708176",
    danger: "#ff9388",
  },
};
