import type { Prisma } from "@prisma/client";

export type TypeProjectAccessClient = Pick<
  Prisma.TransactionClient,
  "workspaceMember"
>;

export type TypeProjectActivityClient = Pick<
  Prisma.TransactionClient,
  "projectActivity" | "user"
>;
