import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { QUERY_KEYS } from "@/constants";
import {
  createTaskNote,
  deleteTaskNote,
  getTaskNotes,
  updateTaskNote,
  type TypeTaskNote,
} from "./taskNotes.api";

export function useTaskNotes(taskId: number | undefined, enabled: boolean) {
  const queryClient = useQueryClient();
  const queryKey = [QUERY_KEYS.TASK_NOTES, taskId];

  const query = useQuery({
    queryKey,
    queryFn: () => getTaskNotes(taskId as number),
    enabled: enabled && !!taskId,
  });

  const setNotes = (update: (notes: TypeTaskNote[]) => TypeTaskNote[]) =>
    queryClient.setQueryData<TypeTaskNote[]>(queryKey, (current) => update(current ?? []));

  const create = useMutation({
    mutationFn: (content: string) => createTaskNote(taskId as number, content),
    onSuccess: (note) => setNotes((notes) => [...notes, note]),
  });

  const update = useMutation({
    mutationFn: ({ id, content }: { id: number; content: string }) =>
      updateTaskNote(taskId as number, id, content),
    onSuccess: (note) => setNotes((notes) => notes.map((item) => (item.id === note.id ? note : item))),
  });

  const remove = useMutation({
    mutationFn: (id: number) => deleteTaskNote(taskId as number, id),
    onSuccess: (_result, id) => setNotes((notes) => notes.filter((item) => item.id !== id)),
  });

  return { notes: query.data ?? [], isLoading: query.isLoading, isError: query.isError, create, update, remove };
}
