import type { IColorSettings } from "./color";

export type TypeTheme = "light" | "dark";

export interface IThemeContext {
  theme: TypeTheme;
  colorSettings: IColorSettings;
  toggleTheme: () => void;
  setColorSettings: (settings: IColorSettings) => void;
}
