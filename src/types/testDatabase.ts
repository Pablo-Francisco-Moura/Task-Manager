import type { Prisma, PrismaClient, Project, Task } from "@prisma/client";

export type TypeTestPrisma = Omit<PrismaClient, "project" | "task"> & {
  project: Omit<PrismaClient["project"], "create" | "createMany"> & {
    create(args: { data: Record<string, unknown> }): Promise<Project>;
    createMany(args: {
      data: Record<string, unknown>[];
    }): Promise<Prisma.BatchPayload>;
  };
  task: Omit<PrismaClient["task"], "create" | "createMany"> & {
    create(args: { data: Record<string, unknown> }): Promise<Task>;
    createMany(args: {
      data: Record<string, unknown>[];
    }): Promise<Prisma.BatchPayload>;
  };
};
