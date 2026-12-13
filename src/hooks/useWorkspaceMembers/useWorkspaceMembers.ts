import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/axios";
import { QUERY_KEYS } from "@/constants/queryKeys";
import { useProjectStore } from "@/store/projectStore";
import { hasStoredAccountSession } from "@/lib/accountWorkspaceApi";
import type { TypeWorkspaceRoster } from "@/types/workspaceMembers";

// Mesma consulta da tela de membros: o react-query reaproveita o cache entre as duas.
export function useWorkspaceMembers() {
  const activeWorkspaceId = useProjectStore((state) => state.activeWorkspaceId);
  const { data } = useQuery({
    queryKey: [QUERY_KEYS.MEMBERS, activeWorkspaceId],
    enabled: activeWorkspaceId !== null && hasStoredAccountSession(),
    staleTime: 5 * 60 * 1000,
    queryFn: async () => {
      const response = await api.get<TypeWorkspaceRoster>(
        `/session/workspace/${activeWorkspaceId}/members`,
      );
      return response.data;
    },
  });

  return data?.members ?? [];
}
