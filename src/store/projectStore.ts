import { create } from "zustand";
import {
  selectedProjectStorageKey,
  selectedProjectByWorkspaceStorageKey,
} from "@/constants/app";
import type { TypeLocalProject } from "@/types/localData";

interface IProjectState {
  workspaceRole: "owner" | "member" | null;
  selectedProject: TypeLocalProject | null;
  selectedProjectId: number | null;
  activeWorkspaceId: string | null;
  preferencesLoaded: boolean;
  requestedActivityProjectId: number | null;
  setWorkspaceRole: (role: "owner" | "member" | null) => void;
  setSelectedProject: (project: TypeLocalProject | null) => void;
  setSelectedProjectId: (projectId: number | null) => void;
  setPreferencesLoaded: () => void;
  setActiveWorkspaceId: (workspaceId: string | null) => void;
  requestActivityForProject: (projectId: number) => void;
  clearRequestedActivityProject: () => void;
}

function readProjectMap(): Record<string, number> {
  try {
    const parsed = JSON.parse(
      window.localStorage.getItem(selectedProjectByWorkspaceStorageKey) ?? "{}",
    ) as unknown;
    return parsed && typeof parsed === "object"
      ? (parsed as Record<string, number>)
      : {};
  } catch {
    return {};
  }
}

/** Projeto que o usuário tinha escolhido neste workspace (null se nunca escolheu). */
export function readStoredProjectId(workspaceId: string): number | null {
  if (typeof window === "undefined") return null;
  const projectId = readProjectMap()[workspaceId];

  return Number.isSafeInteger(projectId) && projectId > 0 ? projectId : null;
}

export const useProjectStore = create<IProjectState>((set, get) => ({
  workspaceRole: null,
  selectedProject: null,
  selectedProjectId: null,
  activeWorkspaceId: null,
  preferencesLoaded: false,
  requestedActivityProjectId: null,
  setSelectedProject: (project) => {
    set({ selectedProject: project, selectedProjectId: project?.id ?? null });
    try {
      if (typeof window !== "undefined") {
        if (project) {
          window.localStorage.setItem(
            selectedProjectStorageKey,
            String(project.id),
          );
          const workspaceId = get().activeWorkspaceId;
          if (workspaceId) {
            window.localStorage.setItem(
              selectedProjectByWorkspaceStorageKey,
              JSON.stringify({ ...readProjectMap(), [workspaceId]: project.id }),
            );
          }
        } else {
          // Limpar a seleção (troca de workspace, workspace sem projetos) não apaga o projeto lembrado de cada
          // workspace: ele volta quando o usuário retorna a esse workspace.
          window.localStorage.removeItem(selectedProjectStorageKey);
        }
      }
    } catch {
      // Keep project selection usable when browser storage is unavailable.
    }
  },
  setSelectedProjectId: (projectId) => set({ selectedProjectId: projectId }),
  setActiveWorkspaceId: (workspaceId) =>
    set({ activeWorkspaceId: workspaceId }),
  setWorkspaceRole: (workspaceRole) => set({ workspaceRole }),
  requestActivityForProject: (requestedActivityProjectId) =>
    set({ requestedActivityProjectId }),
  clearRequestedActivityProject: () =>
    set({ requestedActivityProjectId: null }),
  setPreferencesLoaded: () => set({ preferencesLoaded: true }),
}));
