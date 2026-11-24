import type { TypeLocalTask, TypeLocalTaskStatus } from "./localData";

export type TypeTasksByStatus = Record<TypeLocalTaskStatus, TypeLocalTask[]>;
