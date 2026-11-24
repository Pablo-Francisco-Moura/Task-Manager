import { create } from "zustand";
import type { TypeTab } from "@/types/Main";
import {
  DEFAULT_SELECTED_TAB,
  SELECTED_TAB_STORAGE_KEY,
} from "@/constants/app";

interface IMainState {
  selectedTab: TypeTab;
  setSelectedTab: (tab: TypeTab) => void;
}

export const useMainStore = create<IMainState>((set) => ({
  selectedTab: DEFAULT_SELECTED_TAB,
  setSelectedTab: (tab) => {
    set({ selectedTab: tab });
    try {
      if (typeof window !== "undefined") {
        window.localStorage.setItem(SELECTED_TAB_STORAGE_KEY, tab);
      }
    } catch {
      // Keep navigation usable when browser storage is unavailable.
    }
  },
}));
